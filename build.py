#!/usr/bin/env python3
"""Build costcosdesk.com — static site generator, stdlib only.

Reads Markdown pages from content/, renders them with templates/base.html
and templates/style.css, and writes the finished site to public/.

Also generates:
  - public/sitemap.xml  (published pages only, canonical 200 URLs)
  - public/robots.txt   (open to Google and AI bots, lists the sitemap)
  - public/llms.txt     (real pages only, no invented URLs)

Usage: python3 build.py
Run from the repo root. No pip installs, no network access needed.
"""

import json
import os
import re
import shutil
import sys
import html as html_lib
from datetime import date, timedelta

SITE_URL = "https://costcosdesk.com"
SITE_NAME = "Costco's Desk"
CONTENT_DIR = "content"
TEMPLATE_DIR = "templates"
OUT_DIR = "public"


# ---------------------------------------------------------------------------
# Frontmatter
# ---------------------------------------------------------------------------
def parse_frontmatter(text):
    """Parse a simple YAML-style frontmatter block. Returns (meta, body)."""
    meta = {}
    if text.startswith("---\n"):
        end = text.find("\n---\n", 4)
        if end != -1:
            raw = text[4:end]
            body = text[end + 5:]
            for line in raw.splitlines():
                if ":" in line:
                    key, value = line.split(":", 1)
                    meta[key.strip()] = value.strip().strip('"').strip("'")
            return meta, body
    return meta, text


# ---------------------------------------------------------------------------
# Minimal Markdown -> HTML (covers what our pages use; nothing more)
# ---------------------------------------------------------------------------
def inline(text):
    """Inline formatting: bold, italic, code, links, images."""
    text = html_lib.escape(text, quote=False)
    # Images: ![alt](src)
    text = re.sub(r'!\[([^\]]*)\]\(([^)]+)\)',
                  r'<img src="\2" alt="\1" loading="lazy">', text)
    # Links: [text](url)
    text = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'<a href="\2">\1</a>', text)
    # Bold: **text**
    text = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', text)
    # Italic: *text*
    text = re.sub(r'\*([^*]+)\*', r'<em>\1</em>', text)
    # Inline code: `code`
    text = re.sub(r'`([^`]+)`', r'<code>\1</code>', text)
    return text


def md_to_html(md):
    lines = md.splitlines()
    out = []
    i = 0
    in_code = False
    code_buf = []
    para = []

    def flush_para():
        if para:
            out.append("<p>" + inline(" ".join(para)) + "</p>")
            para.clear()

    def is_table_row(line):
        return line.strip().startswith("|") and line.strip().endswith("|")

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        # Fenced code block
        if stripped.startswith("```"):
            if in_code:
                out.append("<pre><code>" + html_lib.escape("\n".join(code_buf)) + "</code></pre>")
                code_buf = []
                in_code = False
            else:
                flush_para()
                in_code = True
            i += 1
            continue
        if in_code:
            code_buf.append(line)
            i += 1
            continue

        # Blank line
        if not stripped:
            flush_para()
            i += 1
            continue

        # Headings
        m = re.match(r'^(#{1,4})\s+(.*)$', stripped)
        if m:
            flush_para()
            level = len(m.group(1))
            out.append(f"<h{level}>" + inline(m.group(2).strip()) + f"</h{level}>")
            i += 1
            continue

        # Horizontal rule
        if stripped in ("---", "***", "___"):
            flush_para()
            out.append("<hr>")
            i += 1
            continue

        # Blockquote
        if stripped.startswith("> "):
            flush_para()
            quote = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                quote.append(lines[i].strip()[1:].strip())
                i += 1
            out.append("<blockquote><p>" + inline(" ".join(quote)) + "</p></blockquote>")
            continue

        # Table (GFM)
        if is_table_row(line) and i + 1 < len(lines) and re.match(r'^\s*\|[\s:|-]+\|\s*$', lines[i + 1]):
            flush_para()
            header = [c.strip() for c in line.strip().strip("|").split("|")]
            i += 2  # skip header + separator
            rows = []
            while i < len(lines) and is_table_row(lines[i]):
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                i += 1
            table = ["<table>", "<thead><tr>" +
                     "".join("<th>" + inline(c) + "</th>" for c in header) + "</tr></thead>",
                     "<tbody>"]
            for row in rows:
                table.append("<tr>" + "".join("<td>" + inline(c) + "</td>" for c in row) + "</tr>")
            table.append("</tbody></table>")
            out.append("\n".join(table))
            continue

        # Unordered list
        if re.match(r'^[-*]\s+', stripped):
            flush_para()
            items = []
            while i < len(lines) and re.match(r'^[-*]\s+', lines[i].strip()):
                items.append(re.sub(r'^[-*]\s+', '', lines[i].strip()))
                i += 1
            out.append("<ul>" + "".join("<li>" + inline(it) + "</li>" for it in items) + "</ul>")
            continue

        # Ordered list
        if re.match(r'^\d+\.\s+', stripped):
            flush_para()
            items = []
            while i < len(lines) and re.match(r'^\d+\.\s+', lines[i].strip()):
                items.append(re.sub(r'^\d+\.\s+', '', lines[i].strip()))
                i += 1
            out.append("<ol>" + "".join("<li>" + inline(it) + "</li>" for it in items) + "</ol>")
            continue

        # Plain paragraph line
        para.append(stripped)
        i += 1

    flush_para()
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Interactive tools
# ---------------------------------------------------------------------------
# A page inserts a tool with a placeholder line in its Markdown:
#   <!-- tool:price-calculator -->
# The block is loaded verbatim from templates/tools/<name>.html and spliced
# into the HTML after Markdown conversion, so the tool's raw HTML is never
# escaped by the Markdown parser. Tool JS lives in templates/tools.js and is
# copied to public/tools.js like the CSS.
TOOL_RE = re.compile(r'<!--\s*tool:([a-z0-9-]+)\s*-->')

# Price-calculator example, recomputed at every build so it is always
# "10 days ago": paid $49.99, now $39.99 -> $10.00 refund, 20 days left.
def price_example_tokens():
    today = date.today()
    bought = today - timedelta(days=10)
    last = bought + timedelta(days=30)
    fmt = lambda d: d.strftime("%b %-d, %Y") if os.name != "nt" else d.strftime("%b %d, %Y").replace(" 0", " ")
    return {
        "{{pa_example_date_iso}}": bought.isoformat(),
        "{{pa_example_date}}": fmt(bought),
        "{{pa_last_date}}": fmt(last),
        "{{pa_days_left}}": str((last - today).days),
    }


def render_tool(name, tokens):
    path = os.path.join(TEMPLATE_DIR, "tools", name + ".html")
    with open(path, encoding="utf-8") as f:
        html = f.read()
    for token, value in tokens.items():
        html = html.replace(token, value)
    return html


def md_to_html_with_tools(md, tokens):
    """Convert Markdown to HTML, splicing tool blocks in at placeholders."""
    parts = TOOL_RE.split(md)
    out = []
    for i, part in enumerate(parts):
        if i % 2 == 1:
            out.append(render_tool(part, tokens))
        else:
            out.append(md_to_html(part))
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Page rendering
# ---------------------------------------------------------------------------
def load_template():
    with open(os.path.join(TEMPLATE_DIR, "base.html"), encoding="utf-8") as f:
        return f.read()


def build_page(path, template):
    with open(path, encoding="utf-8") as f:
        raw = f.read()
    meta, body = parse_frontmatter(raw)
    slug = meta.get("slug", os.path.splitext(os.path.basename(path))[0])
    title = meta.get("title", slug)
    description = meta.get("description", "")
    last_verified = meta.get("last_verified", "")
    page_date = meta.get("date", "")

    content_html = md_to_html_with_tools(body, price_example_tokens())

    # Optional hero image from frontmatter (image + image_alt), shown
    # right after the H1. Pages without the fields build unchanged.
    image = meta.get("image", "")
    image_alt = meta.get("image_alt", "")
    og_image_html = ""
    if image:
        hero_html = (
            '<figure class="page-hero"><img src="' + html_lib.escape(image, quote=True)
            + '" alt="' + html_lib.escape(image_alt, quote=True)
            + '" width="1200" height="675" loading="lazy"></figure>'
        )
        if "</h1>" in content_html:
            content_html = content_html.replace("</h1>", "</h1>\n" + hero_html, 1)
        else:
            content_html = hero_html + "\n" + content_html
        og_image_html = (
            '<meta property="og:image" content="' + SITE_URL
            + html_lib.escape(image, quote=True) + '">'
        )

    # Optional per-page JSON-LD schema file (e.g. FAQPage), kept verbatim.
    schema_html = ""
    schema_file = meta.get("schema", "")
    if schema_file:
        schema_path = os.path.join(CONTENT_DIR, schema_file)
        if os.path.exists(schema_path):
            with open(schema_path, encoding="utf-8") as f:
                schema_json = f.read().strip()
            # Validate it parses; keep the exact text otherwise.
            json.loads(schema_json)
            schema_html = '<script type="application/ld+json">\n' + schema_json + "\n</script>"

    if slug == "index":
        canonical = SITE_URL + "/"
        out_path = os.path.join(OUT_DIR, "index.html")
    else:
        canonical = SITE_URL + "/" + slug + "/"
        out_path = os.path.join(OUT_DIR, slug, "index.html")

    page_html = template
    page_html = page_html.replace("{{site_name}}", SITE_NAME)
    page_html = page_html.replace("{{title}}", html_lib.escape(title))
    page_html = page_html.replace("{{description}}", html_lib.escape(description))
    page_html = page_html.replace("{{canonical}}", canonical)
    # Legal pages (noindex: true) get a robots noindex tag and are kept
    # out of the sitemap — they are never submitted for indexing.
    noindex = meta.get("noindex", "").strip().lower() == "true"
    robots_meta = (
        '<meta name="robots" content="noindex">' if noindex else ""
    )
    page_html = page_html.replace("{{robots_meta}}", robots_meta)
    page_html = page_html.replace("{{og_image}}", og_image_html)
    page_html = page_html.replace("{{content}}", content_html)
    page_html = page_html.replace("{{last_verified}}", html_lib.escape(last_verified))
    page_html = page_html.replace("{{schema}}", schema_html)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(page_html)

    return {
        "slug": slug,
        "title": title,
        "description": description,
        "date": page_date,
        "last_verified": last_verified,
        "canonical": canonical,
        "noindex": noindex,
    }


# ---------------------------------------------------------------------------
# Sitemap / robots.txt / llms.txt
# ---------------------------------------------------------------------------
def write_sitemap(pages):
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for p in pages:
        lastmod = p["date"] or str(date.today())
        lines.append("  <url>")
        lines.append("    <loc>" + p["canonical"] + "</loc>")
        lines.append("    <lastmod>" + lastmod + "</lastmod>")
        lines.append("  </url>")
    lines.append("</urlset>")
    with open(os.path.join(OUT_DIR, "sitemap.xml"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def write_robots():
    content = (
        "User-agent: *\n"
        "Allow: /\n"
        "\n"
        "# AI crawlers are welcome: the site is open to Google and AI bots.\n"
        "User-agent: GPTBot\n"
        "Allow: /\n"
        "\n"
        "User-agent: ClaudeBot\n"
        "Allow: /\n"
        "\n"
        "User-agent: Google-Extended\n"
        "Allow: /\n"
        "\n"
        "User-agent: CCBot\n"
        "Allow: /\n"
        "\n"
        "User-agent: PerplexityBot\n"
        "Allow: /\n"
        "\n"
        "Sitemap: " + SITE_URL + "/sitemap.xml\n"
    )
    with open(os.path.join(OUT_DIR, "robots.txt"), "w", encoding="utf-8") as f:
        f.write(content)


def write_llms(pages):
    lines = [
        "# " + SITE_NAME,
        "",
        "> A guide to Costco policies, prices, hours, and services — answers",
        "> verified against official Costco sources, written in plain words.",
        "",
        "## Pages",
        "",
    ]
    for p in pages:
        lines.append("- [" + p["title"] + "](" + p["canonical"] + "): " + p["description"])
    lines.append("")
    lines.append("## Optional")
    lines.append("")
    lines.append("- [Sitemap](" + SITE_URL + "/sitemap.xml)")
    with open(os.path.join(OUT_DIR, "llms.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def copy_static():
    """Copy the CSS and the tools JS into public/ so pages can reference them."""
    for name in ("style.css", "tools.js"):
        src = os.path.join(TEMPLATE_DIR, name)
        dst = os.path.join(OUT_DIR, name)
        if os.path.exists(src):
            with open(src, "rb") as f:
                data = f.read()
            with open(dst, "wb") as f:
                f.write(data)
    # Page images: assets/images/ -> public/assets/images/
    images_src = os.path.join("assets", "images")
    if os.path.isdir(images_src):
        images_dst = os.path.join(OUT_DIR, "assets", "images")
        os.makedirs(images_dst, exist_ok=True)
        for name in sorted(os.listdir(images_src)):
            src = os.path.join(images_src, name)
            if os.path.isfile(src):
                shutil.copyfile(src, os.path.join(images_dst, name))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    template = load_template()
    pages = []
    md_files = sorted(
        f for f in os.listdir(CONTENT_DIR)
        if f.endswith(".md")
    )
    if not md_files:
        print("No pages in content/ — nothing to build.", file=sys.stderr)
        sys.exit(1)
    for fname in md_files:
        page = build_page(os.path.join(CONTENT_DIR, fname), template)
        pages.append(page)
        print("built:", page["canonical"])
    # Homepage first in sitemap, then the rest by slug.
    pages.sort(key=lambda p: (0 if p["slug"] == "index" else 1, p["slug"]))
    copy_static()
    # Noindex pages (legal pages) are built but never listed in the sitemap.
    write_sitemap([p for p in pages if not p.get("noindex")])
    write_robots()
    write_llms(pages)
    print(f"Done: {len(pages)} page(s) -> {OUT_DIR}/")


if __name__ == "__main__":
    main()
