#!/usr/bin/env python3
"""Build costcosdesk.com — static site generator, stdlib only.

Reads Markdown pages from content/, renders them with templates/base.html
and templates/style.css, and writes the finished site to public/.

Also generates:
  - public/sitemap.xml  (published pages only, canonical 200 URLs)
  - public/robots.txt   (open to Google and AI bots, lists the sitemap)
  - public/llms.txt     (real pages only, no invented URLs)
  - public/404.html     (Cloudflare Pages serves it with status 404)

Usage: python3 build.py
Run from the repo root. No pip installs, no network access needed. (On the live build it also
asks the live site which pages changed; see IndexNow. It works without that.)
"""

import json
import os
import re
import shutil
import sys
import time
import hashlib
import urllib.request
import html as html_lib
from datetime import date, timedelta

SITE_URL = "https://costcosdesk.com"
SITE_NAME = "Costco's Desk"
CONTENT_DIR = "content"
TEMPLATE_DIR = "templates"
OUT_DIR = "public"

# ---------------------------------------------------------------------------
# Topics: the menu, the homepage shelves and the "More on ..." links
# ---------------------------------------------------------------------------
# (id, name, [(slug, short label), ...]). To add a guide, put its slug in a
# list here, or set "topic: gas" and "label: Short name" in its frontmatter.
# A guide with neither is listed under "More guides", so none is ever lost.
TOPICS = [
    ("membership", "Membership", [
        ("costco-membership-benefits-worth-it", "Is a membership worth it?"),
        ("costco-executive-membership-perks", "Executive membership perks"),
        ("do-you-need-a-membership-to-shop-at-costco", "Shopping without a membership"),
        ("sams-club-vs-costco", "Sam's Club vs Costco"),
    ]),
    ("payment", "Payment", [
        ("what-credit-cards-does-costco-take", "Cards and payments Costco takes"),
        ("does-costco-take-ebt", "Does Costco take EBT?"),
        ("does-costco-take-apple-pay", "Does Costco take Apple Pay?"),
        ("does-costco-take-mastercard", "Does Costco take Mastercard?"),
    ]),
    ("hours", "Store hours", [
        ("costco-hours", "Store hours: open now?"),
        ("costco-holiday-hours", "Holiday hours and closed days"),
        ("is-costco-open-on-memorial-day", "Is Costco open on Memorial Day?"),
        ("is-costco-open-on-july-4th", "Is Costco open on July 4th?"),
        ("is-costco-open-on-labor-day", "Is Costco open on Labor Day?"),
    ]),
    ("gas", "Gas", [
        ("costco-gas-hours", "Gas station hours"),
        ("costco-gas-price-today", "Gas price today"),
        ("is-costco-gas-cheaper", "Is Costco gas cheaper?"),
    ]),
    ("food", "Food", [
        ("costco-food-court-prices", "Food court prices"),
        ("costco-food-court-nutrition", "Food court calories and nutrition"),
        ("how-much-is-a-costco-pizza", "How much is a Costco pizza?"),
        ("is-costco-rotisserie-chicken-healthy", "Is the rotisserie chicken healthy?"),
        ("costco-pumpkin-pie", "Pumpkin pie"),
    ]),
    ("health", "Health", [
        ("costco-pharmacy-hours", "Pharmacy hours"),
        ("costco-eye-exam", "Eye exam cost"),
        ("costco-hearing-aid-center", "Hearing Aid Center"),
        ("are-costco-hearing-aids-good", "Are the hearing aids good?"),
    ]),
    ("services", "Services", [
        ("costco-return-policy", "Return policy"),
        ("costco-price-adjustment", "Price adjustment"),
        ("does-costco-have-scan-and-go", "Scan and go and pickup"),
        ("costco-car-buying", "Car buying"),
        ("does-costco-install-car-batteries", "Car batteries"),
        ("does-costco-do-oil-changes", "Oil changes and brakes"),
        ("costco-tires", "Tires and installation"),
        ("costco-travel-deals", "Travel deals"),
        ("does-costco-allow-dogs", "Are dogs allowed?"),
        ("costco-dog-food", "Dog food"),
        ("costco-pet-insurance", "Pet insurance"),
        ("costco-pet-insurance-reviews", "Pet insurance reviews"),
        ("best-costco-mattress", "Best mattress"),
    ]),
]
# Pages that are not guides and so never appear in a topic.
SITE_PAGES = ("index", "about-us", "contact-us")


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
                  r'<img src="\2" alt="\1" width="1600" height="900" loading="lazy">', text)
    # Links: [text](url)
    text = re.sub(r'\[([^\]]+)\]\(([^)]+)\)',
                  lambda m: link(m.group(2), m.group(1)), text)
    # Bold: **text**
    text = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', text)
    # Italic: *text*
    text = re.sub(r'\*([^*]+)\*', r'<em>\1</em>', text)
    # Inline code: `code`
    text = re.sub(r'`([^`]+)`', r'<code>\1</code>', text)
    # Bare official URLs (URLs already inside a tag are skipped)
    text = BARE_URL_RE.sub(autolink, text)
    return text


# ---------------------------------------------------------------------------
# Outside links: official sites only, always nofollow
# ---------------------------------------------------------------------------
# A source is linked only when the site belongs to Costco, to a government, or
# to the company that runs the program being described. Guides, blogs, news
# and forums are named in the text but never linked. Subdomains are included.
OFFICIAL_DOMAINS = (
    # Costco
    "costco.com", "costco.ca", "costcotravel.com", "costcoauto.com",
    "costcobusinesscentre.ca", "costcobusinessdelivery.com", "costco.com.au", "costco-travel-us-mbr.custhelp.com",
    # Companies that run a program our pages describe
    "citi.com", "figopetinsurance.com", "samsclub.com", "walmart.com", "autozone.com", "interstatebatteries.com", "petsmart.com", "lowes.com",
    "nationsbenefits.com", "instacart.com",
    "support.apple.com",
)
BARE_URL_RE = re.compile(r'(?<!["\'=>])https?://[^\s<>"]+')
# A line in a page's Sources list: Name, "Title" (note): URL (note)
# The URL is an outside page or one of our own pages (/slug/).
SOURCE_RE = re.compile(r'^(.+?):\s+(https?://\S+|/[a-z0-9-]+/)((?:\s.*)?)$')


def is_official(url):
    host = re.sub(r'^https?://([^/?#:]+).*$', r'\1', url).lower()
    return host.endswith(".gov") or any(
        host == d or host.endswith("." + d) for d in OFFICIAL_DOMAINS)


def link(url, label):
    """One link. url and label are already HTML-escaped."""
    if not url.startswith("http"):
        return f'<a href="{url}">{label}</a>'
    if not is_official(url):
        return label
    return f'<a href="{url}" rel="nofollow noopener">{label}</a>'


def autolink(match):
    """Link a bare URL, leaving sentence punctuation after it outside."""
    url, tail = match.group(0), ""
    while url[-1] in ".,;:!?" or (url[-1] == ")" and url.count(")") > url.count("(")):
        url, tail = url[:-1], url[-1] + tail
    return link(url, url) + tail


def source_item(text):
    """Render one Sources line: the title is the link, the raw URL is hidden.

    The quoted title becomes the link; a source without a quoted title is
    linked by its whole name. Any other shape falls back to inline().
    """
    m = SOURCE_RE.match(text)
    if not m or "](" in text or "://" in m.group(1) or "://" in m.group(3):
        return inline(text)
    name, url, note = m.groups()
    q = re.match(r'^(.*?")(.+?)("(?![\w]).*)$', name)
    before, title, after = q.groups() if q else ("", name, "")
    return (inline(before) + link(html_lib.escape(url, quote=True), inline(title))
            + inline(after) + inline(note))


def md_to_html(md):
    lines = md.splitlines()
    out = []
    i = 0
    in_code = False
    code_buf = []
    para = []
    in_sources = False  # inside the page's "## Sources" section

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
            if level <= 2:
                in_sources = m.group(2).strip() == "Sources"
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
            table = ['<div class="table-wrap"><table>', "<thead><tr>" +
                     "".join("<th>" + inline(c) + "</th>" for c in header) + "</tr></thead>",
                     "<tbody>"]
            for row in rows:
                table.append("<tr>" + "".join("<td>" + inline(c) + "</td>" for c in row) + "</tr>")
            table.append("</tbody></table></div>")
            out.append("\n".join(table))
            continue

        # Unordered list
        if re.match(r'^[-*]\s+', stripped):
            flush_para()
            items = []
            while i < len(lines) and re.match(r'^[-*]\s+', lines[i].strip()):
                items.append(re.sub(r'^[-*]\s+', '', lines[i].strip()))
                i += 1
            render = source_item if in_sources else inline
            out.append("<ul>" + "".join("<li>" + render(it) + "</li>" for it in items) + "</ul>")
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
STORE_HOURS = os.path.join("data", "warehouse-hours.json")


def store_hours_tokens():
    """State choices, warehouse count and date for the open-now tool."""
    with open(STORE_HOURS, encoding="utf-8") as f:
        data = json.load(f)
    return {
        "{{sh_states}}": "\n        ".join(f'<option value="{s}">{s}</option>' for s in data["states"]),
        "{{sh_count}}": str(sum(map(len, data["states"].values()))),
        "{{sh_checked}}": long_date(data["checked"]),
    }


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
        **store_hours_tokens(),
        "{{rt_last_date}}": long_date((bought + timedelta(days=90)).isoformat()),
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
# Guides, topics and page furniture
# ---------------------------------------------------------------------------
def collect_guides():
    """Sort every guide into its topic. Returns [(id, name, [guide, ...])]."""
    guides = {}
    for fname in sorted(os.listdir(CONTENT_DIR)):
        if not fname.endswith(".md"):
            continue
        with open(os.path.join(CONTENT_DIR, fname), encoding="utf-8") as f:
            meta, _ = parse_frontmatter(f.read())
        slug = meta.get("slug", fname[:-3])
        if slug in SITE_PAGES or meta.get("noindex", "").strip().lower() == "true":
            continue
        title = meta.get("title", slug)
        guides[slug] = {
            "slug": slug, "title": title,
            "label": meta.get("label") or re.split(r"[:?]", title)[0],
            "topic": meta.get("topic", ""),
            "description": meta.get("description", ""),
            "checked": meta.get("last_verified", ""),
        }
    topics = []
    for topic_id, name, entries in TOPICS:
        found = []
        for slug, label in entries:
            if slug in guides:
                guide = guides.pop(slug)
                guide["label"] = label
                found.append(guide)
        for slug in [k for k, g in guides.items() if g["topic"] == topic_id]:
            found.append(guides.pop(slug))
        if found:
            topics.append((topic_id, name, found))
    if guides:
        print("note: no topic set, listed under More guides:", ", ".join(guides))
        topics.append(("more", "More guides", list(guides.values())))
    return topics


def guide_links(guides):
    return "".join('<li><a href="/' + g["slug"] + '/">'
                   + html_lib.escape(g["label"], quote=False) + "</a></li>" for g in guides)


def nav_html(topics):
    arrow = ('<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" '
             'fill="none" stroke="currentColor" stroke-width="2"/></svg>')
    return "<ul>" + "\n".join(
        '<li><a class="nav-top" href="/#' + tid + '">' + name + arrow + "</a><ul>"
        + guide_links(guides) + "</ul></li>" for tid, name, guides in topics) + "</ul>"


# The picture on each homepage topic card. A new topic uses its first guide.
TOPIC_PICTURES = {
    "payment": "does-costco-take-apple-pay", "gas": "costco-gas-hours",
    "health": "costco-eye-exam", "services": "costco-travel-deals",
}


def thumb(slug):
    """Small picture for a homepage card, or nothing when there is none."""
    src = "/assets/images/thumb/" + slug + ".webp"
    if not os.path.exists(src[1:]):
        return ""
    with open(os.path.join(CONTENT_DIR, slug + ".md"), encoding="utf-8") as f:
        alt = parse_frontmatter(f.read())[0].get("image_alt", "")
    return ('<img src="' + src + '" alt="' + html_lib.escape(alt, quote=True)
            + '" width="640" height="360" loading="lazy">')


def topic_card(tid, name, group):
    return ('<section class="topic" id="' + tid + '">' + thumb(TOPIC_PICTURES.get(tid, group[0]["slug"]))
            + "<h3>" + name + "</h3><ul>" + guide_links(group) + "</ul></section>")


def homepage_tokens(guides):
    """Savings, recalls and recently checked guides for the homepage."""
    esc = html_lib.escape
    with open(os.path.join("data", "deals.json"), encoding="utf-8") as f:
        deals = json.load(f)
    with open(os.path.join("data", "recalls.json"), encoding="utf-8") as f:
        recalls = json.load(f)
    month_day = lambda iso: long_date(iso).rsplit(",", 1)[0]
    cards = "\n".join(
        '<li class="deal"><p class="deal-type">' + esc(d["type"]) + "</p><p class=\"deal-price\"><strong>"
        + esc(d["big"]) + "</strong>" + (" " + esc(d["small"]) if d["small"] else "") + "</p><h3>"
        + esc(d["name"]) + "</h3><p>" + esc(d["detail"]) + '</p><p class="deal-where"><span>' + esc(d["where"])
        + "</span>" + (" <span>Item " + esc(d["item"]) + "</span>" if d["item"] else "") + "</p></li>" for d in deals["items"])
    recent = sorted(guides, key=lambda g: g["checked"], reverse=True)[:4]
    return {
        **store_hours_tokens(),
        "{{deals_from}}": deals["valid_from"], "{{deals_to}}": deals["valid_to"],
        "{{deals_checked}}": long_date(deals["checked"]), "{{deals_source}}": esc(deals["source"]),
        "{{deals_until}}": "Through " + month_day(deals["valid_to"]),
        "{{deal_cards}}": cards,
        "{{latest_recall}}": esc(recalls[0]["title"]),
        "{{recalls_checked}}": "Updated " + month_day(deals["checked"]),
        "{{recall_list}}": "\n".join(
            '<li><time datetime="' + r["date"] + '">' + month_day(r["date"]) + '</time><a href="'
            + esc(r["url"]) + '" rel="nofollow noopener">' + esc(r["title"]) + "</a></li>" for r in recalls),
        "{{recent_guides}}": "\n".join(
            '<li><a href="/' + g["slug"] + '/">' + thumb(g["slug"]) + "<strong>" + esc(g["label"], quote=False)
            + "</strong><span>Checked " + month_day(g["checked"]) + "</span></a></li>" for g in recent),
    }


def site_tokens(topics):
    """Values shared by every page, filled in from the guides themselves."""
    guides = [g for _, _, group in topics for g in group]
    index = [{"l": g["label"], "t": g["title"], "d": g["description"],
              "u": "/" + g["slug"] + "/"} for g in guides]
    return {
        "{{nav}}": nav_html(topics),
        "{{footer_topics}}": "\n".join(
            '<li><a href="/#' + tid + '">' + name + "</a></li>" for tid, name, _ in topics),
        "{{guide_count}}": str(len(guides)),
        "{{guide_directory}}": "\n".join(
            topic_card(tid, name, group) for tid, name, group in topics),
        "{{search_index}}": json.dumps(index, ensure_ascii=False).replace("</", "<\\/"),
        **homepage_tokens(guides),
    }


def long_date(iso):
    try:
        d = date.fromisoformat(iso)
    except ValueError:
        return iso
    return d.strftime("%B ") + str(d.day) + d.strftime(", %Y")


def add_heading_ids(html):
    """Give every h2 an id. Returns (html, [(id, heading html), ...])."""
    found = []

    def repl(m):
        text = html_lib.unescape(re.sub(r"<[^>]+>", "", m.group(1)))
        base = re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")[:60].strip("-")
        anchor, n = base or "section", 2
        while anchor in [f[0] for f in found] or 'id="' + anchor + '"' in html:
            anchor, n = base + "-" + str(n), n + 1
        found.append((anchor, re.sub(r"</?a\b[^>]*>", "", m.group(1))))
        return '<h2 id="' + anchor + '">' + m.group(1) + "</h2>"

    return re.sub(r"<h2>(.*?)</h2>", repl, html, flags=re.S), found


def guide_layout(slug, content_html, image_html, last_verified, topics):
    """Arrange a page: picture, title card, contents list, more guides."""
    content_html, headings = add_heading_ids(content_html)
    head, sep, body = content_html.partition("</h1>")
    if not sep:
        head, body = "", content_html
    topic = next((t for t in topics if slug in [g["slug"] for g in t[2]]), None)
    crumbs = related = jump = ""
    if topic:
        tid, name, group = topic
        crumbs = ('<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/#'
                  + tid + '">' + name + "</a></nav>\n")
        others = [g for g in group if g["slug"] != slug]
        if others:
            related = ('\n<aside class="related"><div class="shelf"><h2>More on ' + name.lower()
                       + "</h2><ul>" + guide_links(others) + "</ul></div></aside>")
        tool = re.search(r'<div class="tool" id="([^"]+)">\s*<h2[^>]*>(.*?)</h2>', body, re.S)
        if tool:
            jump = ('<a class="tool-jump" href="#' + tool.group(1) + '">Try the tool: '
                    + tool.group(2) + "</a>")
        if len(headings) > 3:
            toc = ('<details class="toc"><summary>On this page</summary><ol>' + "".join(
                '<li><a href="#' + a + '">' + t + "</a></li>" for a, t in headings) + "</ol></details>\n")
            cut = min(p for p in (body.find("<h2"), body.find('<div class="tool"')) if p != -1)
            body = body[:cut] + toc + body[cut:]
    author = '<span>Researched by <a href="/about-us/#founder">Hadeed</a></span>' if topic else ""
    checked = ("<span>Last checked " + html_lib.escape(long_date(last_verified)) + "</span>"
               if last_verified else "")
    byline = '\n<div class="byline">' + author + checked + jump + "</div>" if checked or jump else ""
    return (image_html + '<article class="guide">\n' + crumbs + head + sep + byline
            + '\n<div class="guide-body">' + body.strip() + "</div>" + related + "\n</article>")


# ---------------------------------------------------------------------------
# Link previews and schema, the same on every page
# ---------------------------------------------------------------------------
PUBLISHER = {
    "@type": "Organization", "@id": SITE_URL + "/#organization", "name": SITE_NAME,
    "url": SITE_URL + "/",
    "logo": {"@type": "ImageObject", "url": SITE_URL + "/assets/images/costcos-desk-logo.png",
             "width": 512, "height": 512},
}
AUTHOR = {
    "@type": "Person", "@id": SITE_URL + "/about-us/#founder", "name": "Hadeed",
    "jobTitle": "Founder and researcher", "url": SITE_URL + "/about-us/#founder",
    "sameAs": ["https://www.linkedin.com/in/rana-hadi-19b945370"],
}


def page_url(slug):
    return SITE_URL + ("/" if slug == "index" else "/" + slug + "/")


def social_tags(slug, title, description, image, image_alt):
    """Tags for shared links. They do not all read WebP, so they get a JPG.

    A page with no picture of its own shows the site's card.
    """
    if image:
        share, height = image.replace("/images/", "/images/share/").replace(".webp", ".jpg"), "675"
    else:
        share, height = "/assets/images/share/costcos-desk.jpg", "630"
        image_alt = SITE_NAME + ", an independent guide for Costco shoppers"
    esc = lambda s: html_lib.escape(s, quote=True)
    tags = [
        ("og:type", "article" if image else "website"), ("og:site_name", SITE_NAME),
        ("og:title", title), ("og:description", description), ("og:url", page_url(slug)),
        ("og:image", SITE_URL + share), ("og:image:width", "1200"), ("og:image:height", height),
        ("og:image:alt", image_alt),
    ]
    return ("\n".join('<meta property="%s" content="%s">' % (k, esc(v)) for k, v in tags)
            + '\n<meta name="twitter:card" content="summary_large_image">')


def page_schema(slug, title, description, image, image_alt, published, checked, topics):
    """JSON-LD for the page: site details on the homepage; article, breadcrumb
    and main picture on every guide. FAQs stay in their own file."""
    url = page_url(slug)
    if slug == "index":
        graph = [dict(PUBLISHER, founder=AUTHOR),
                 {"@type": "WebSite", "@id": url + "#website", "url": url, "name": SITE_NAME,
                  "description": description, "inLanguage": "en-US",
                  "publisher": {"@id": PUBLISHER["@id"]}}]
    else:
        topic = next((t for t in topics if slug in [g["slug"] for g in t[2]]), None)
        if not topic:
            return ""
        picture = {"@type": "ImageObject", "@id": url + "#picture", "url": SITE_URL + image,
                   "width": 1600, "height": 900, "caption": image_alt}
        graph = [
            {"@type": "WebPage", "@id": url, "url": url, "name": title, "description": description,
             "inLanguage": "en-US", "isPartOf": {"@type": "WebSite", "@id": SITE_URL + "/#website",
                                                 "url": SITE_URL + "/", "name": SITE_NAME},
             "breadcrumb": {"@id": url + "#breadcrumb"}},
            {"@type": "Article", "@id": url + "#article", "headline": title, "description": description,
             "mainEntityOfPage": {"@id": url}, "author": AUTHOR, "publisher": PUBLISHER,
             "datePublished": published, "dateModified": max(published, checked),
             "articleSection": topic[1], "inLanguage": "en-US"},
            {"@type": "BreadcrumbList", "@id": url + "#breadcrumb", "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE_URL + "/"},
                {"@type": "ListItem", "position": 2, "name": topic[1], "item": SITE_URL + "/#" + topic[0]},
                {"@type": "ListItem", "position": 3, "name": title}]},
        ]
        if image:
            graph[0]["primaryImageOfPage"] = picture
            graph[1]["image"] = {"@id": picture["@id"]}
    return ('<script type="application/ld+json">'
            + json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False)
            + "</script>")


# ---------------------------------------------------------------------------
# Page rendering
# ---------------------------------------------------------------------------
def load_template():
    with open(os.path.join(TEMPLATE_DIR, "base.html"), encoding="utf-8") as f:
        return f.read()


def build_page(path, template, topics, tokens):
    with open(path, encoding="utf-8") as f:
        raw = f.read()
    meta, body = parse_frontmatter(raw)
    slug = meta.get("slug", os.path.splitext(os.path.basename(path))[0])
    title = meta.get("title", slug)
    description = meta.get("description", "")
    last_verified = meta.get("last_verified", "")
    page_date = meta.get("date", "")

    content_html = md_to_html_with_tools(
        body, {**price_example_tokens(), **tokens})

    # Optional picture from frontmatter (image + image_alt), shown above
    # the title card. It is the first thing on screen, so it is not lazy.
    image = meta.get("image", "")
    image_alt = meta.get("image_alt", "")
    image_html = ""
    if image:
        small = image.replace(".webp", "-800.webp")
        share = SITE_URL + image.replace("/images/", "/images/share/").replace(".webp", ".jpg")
        alt = html_lib.escape(image_alt, quote=True)
        # Licensed photos carry their photographer: "name|photo page|license|license page"
        credit = ""
        if meta.get("image_credit"):
            who, page_url, lic, lic_url = meta["image_credit"].split("|")
            credit = ('<figcaption>Photo: <a href="' + page_url + '" rel="nofollow noopener">'
                      + html_lib.escape(who) + '</a>, <a href="' + lic_url + '" rel="nofollow noopener">'
                      + lic + "</a>. Cropped, with a title added.</figcaption>")
        image_html = (
            '<figure class="guide-image"><img src="' + image + '" srcset="' + small + " 800w, "
            + image + ' 1600w" sizes="(min-width: 778px) 730px, 100vw" alt="' + alt
            + '" width="1600" height="900" fetchpriority="high">' + credit + "</figure>\n"
        )
    og_image_html = social_tags(slug, title, description, image, image_alt)
    page_graph = page_schema(slug, title, description, image, image_alt,
                             page_date, last_verified, topics)
    if page_graph:
        og_image_html += "\n" + page_graph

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

    if slug != "index":
        content_html = guide_layout(slug, content_html, image_html, last_verified, topics)

    if slug == "index":
        canonical = SITE_URL + "/"
        out_path = os.path.join(OUT_DIR, "index.html")
    else:
        canonical = SITE_URL + "/" + slug + "/"
        out_path = os.path.join(OUT_DIR, slug, "index.html")

    page_html = template
    if slug == "index":  # the homepage has the email form higher up
        page_html = page_html.replace("{{newsletter}}", "")
    page_html = page_html.replace("{{site_name}}", SITE_NAME)
    page_html = page_html.replace("{{title}}", html_lib.escape(title))
    page_html = page_html.replace("{{description}}", html_lib.escape(description))
    page_html = page_html.replace("{{canonical}}", canonical)
    # Legal pages (noindex: true) get a robots noindex tag and are kept
    # out of the sitemap — they are never submitted for indexing.
    noindex = meta.get("noindex", "").strip().lower() == "true"
    robots_meta = (
        '<meta name="robots" content="noindex">' if noindex
        else '<meta name="robots" content="max-image-preview:large">'
    )
    page_html = page_html.replace("{{robots_meta}}", robots_meta)
    page_html = page_html.replace("{{og_image}}", og_image_html)
    page_html = page_html.replace("{{content}}", content_html)
    for token, value in tokens.items():
        page_html = page_html.replace(token, value)
    page_html = page_html.replace("{{schema}}", schema_html)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(speed_up(page_html))

    return {
        "slug": slug,
        "title": title,
        "description": description,
        "date": page_date,
        "last_verified": last_verified,
        "canonical": canonical,
        "noindex": noindex,
        "image": image,
    }


# ---------------------------------------------------------------------------
# Speed: nothing on a page waits for a second file before it can be drawn
# ---------------------------------------------------------------------------
SCRIPT_RE = re.compile(r'<script src="(/(?:tools|live)\.js)" defer></script>\n?')


def page_css():
    """templates/style.css without comments and spare spaces."""
    with open(os.path.join(TEMPLATE_DIR, "style.css"), encoding="utf-8") as f:
        css = re.sub(r"/\*.*?\*/", "", f.read(), flags=re.S)
    css = re.sub(r"\s+", " ", css)
    return re.sub(r" ?([{};,]) ?", r"\1", css).strip()


def speed_up(page_html):
    """Put the CSS in the page, and load the tool scripts after the first paint.

    The tools show a worked example in plain HTML, so nothing is missing
    while their script loads.
    """
    sheet = '<link rel="stylesheet" href="/style.css">'
    if page_html.count(sheet) != 1:
        sys.exit("speed_up: the stylesheet link was not found once")
    page_html = page_html.replace(sheet, "<style>" + page_css() + "</style>")
    scripts = list(dict.fromkeys(SCRIPT_RE.findall(page_html)))
    if not scripts:
        return page_html
    # A version in the address, so a new page never runs with an old cached script.
    for i, src in enumerate(scripts):
        with open(os.path.join(TEMPLATE_DIR, src[1:]), "rb") as f:
            scripts[i] = src + "?v=" + hashlib.sha256(f.read().replace(b"\r\n", b"\n")).hexdigest()[:8]
    loader = (
        "<script>requestAnimationFrame(function(){setTimeout(function(){"
        + json.dumps(scripts) + ".forEach(function(u){var s=document.createElement(\"script\");"
        "s.src=u;s.async=false;document.body.appendChild(s)})},0)})</script>\n")
    page_html = SCRIPT_RE.sub("", page_html)
    return page_html.replace("</body>", loader + "</body>")


# ---------------------------------------------------------------------------
# 404 page
# ---------------------------------------------------------------------------
def write_404(template, tokens):
    """Write public/404.html from templates/404.html.

    Without this file Cloudflare Pages answers every unknown URL with the
    homepage and status 200 (a soft 404). The page has no canonical and no
    checked date, and it is never added to the sitemap or llms.txt.
    """
    with open(os.path.join(TEMPLATE_DIR, "404.html"), encoding="utf-8") as f:
        content_html = f.read().strip()
    page_html = template.replace('<link rel="canonical" href="{{canonical}}">\n', "")
    for token, value in {
        "{{site_name}}": SITE_NAME,
        "{{title}}": "Page not found",
        "{{description}}": "There is no page at this address.",
        "{{robots_meta}}": '<meta name="robots" content="noindex">',
        "{{og_image}}": "",
        "{{schema}}": "",
        "{{content}}": '<article class="guide">\n' + content_html + "\n</article>",
        **tokens,
    }.items():
        page_html = page_html.replace(token, value)
    if "{{" in page_html:
        sys.exit("404 page: a template token was not filled in")
    with open(os.path.join(OUT_DIR, "404.html"), "w", encoding="utf-8") as f:
        f.write(speed_up(page_html))


# ---------------------------------------------------------------------------
# Sitemap / robots.txt / llms.txt
# ---------------------------------------------------------------------------
def write_sitemap(pages):
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
             ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">']
    for p in pages:
        lastmod = max(p["date"] or "", p.get("last_verified") or "") or str(date.today())
        lines.append("  <url>")
        lines.append("    <loc>" + p["canonical"] + "</loc>")
        lines.append("    <lastmod>" + lastmod + "</lastmod>")
        if p.get("image"):
            # The main picture, then every picture inside the guide.
            with open(os.path.join(CONTENT_DIR, p["slug"] + ".md"), encoding="utf-8") as f:
                inside = re.findall(r"!\[[^\]]*\]\((/assets/[^)]+)\)", f.read())
            for src in dict.fromkeys([p["image"]] + inside):
                lines.append("    <image:image><image:loc>" + SITE_URL + src
                             + "</image:loc></image:image>")
        lines.append("  </url>")
    lines.append("</urlset>")
    with open(os.path.join(OUT_DIR, "sitemap.xml"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


# Every crawler is allowed. These are also named one by one, because some
# site checkers look for the name and some bots only obey a group of their own.
ROBOTS_ALLOWED = (
    ("Search engines", ("Googlebot", "Googlebot-Image", "Bingbot", "DuckDuckBot",
                        "Applebot", "YandexBot")),
    ("AI search and chat assistants", ("OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot",
                                       "Claude-User", "PerplexityBot", "Perplexity-User",
                                       "DuckAssistBot", "MistralAI-User", "Amazonbot",
                                       "meta-externalfetcher")),
    ("AI training crawlers", ("GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended",
                              "meta-externalagent", "CCBot")),
)


def write_robots():
    lines = ["User-agent: *", "Allow: /", ""]
    for group, bots in ROBOTS_ALLOWED:
        lines += ["# " + group] + ["User-agent: " + b for b in bots] + ["Allow: /", ""]
    lines.append("Sitemap: " + SITE_URL + "/sitemap.xml")
    with open(os.path.join(OUT_DIR, "robots.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def write_llms(pages):
    lines = [
        "# " + SITE_NAME,
        "",
        "> A guide to Costco policies, prices, hours, and services — answers",
        "> checked against Costco's own pages where possible, in plain words.",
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
    """Copy the CSS, the tools JS and the icon into public/."""
    for name in ("style.css", "tools.js", "live.js", "favicon.svg", "favicon.ico", "apple-touch-icon.png"):
        src = os.path.join(TEMPLATE_DIR, name)
        dst = os.path.join(OUT_DIR, name)
        if os.path.exists(src):
            with open(src, "rb") as f:
                data = f.read()
            with open(dst, "wb") as f:
                f.write(data)
    shutil.copyfile(STORE_HOURS, os.path.join(OUT_DIR, "warehouse-hours.json"))
    # Page images and their small versions: assets/images/ -> public/assets/images/
    shutil.copytree(os.path.join("assets", "images"), os.path.join(OUT_DIR, "assets", "images"),
                    dirs_exist_ok=True)


# ---------------------------------------------------------------------------
# IndexNow: tell Bing (and the other IndexNow engines) what changed
# ---------------------------------------------------------------------------
# Each build compares its pages with the live site's page-hashes.json and lists
# the new, changed and removed ones in indexnow.json. Once that build is live,
# functions/api/indexnow.js sends the list. Google does not use IndexNow.
# The key is public by design: the engines read it from /<key>.txt.
INDEXNOW_KEY = "dcfc1e36592489af719d9f4ead256707"


def page_hash(page_html):
    """Hash of what the page says. The menu, footer, stylesheet and the
    "More on ..." links are left out: they change without the page changing."""
    title = re.search(r"<title>.*?</title>", page_html, re.S)
    desc = re.search(r'<meta name="description"[^>]*>', page_html)
    body = re.search(r"<main.*?</main>", page_html, re.S)
    text = " ".join(m.group(0) for m in (title, desc, body) if m)
    text = re.sub(r'<aside class="related">.*?</aside>', "", text, flags=re.S)
    text = re.sub(r"\?v=\w+", "", text)
    return hashlib.sha256(" ".join(text.split()).encode("utf-8")).hexdigest()[:16]


def live_json(name):
    req = urllib.request.Request(SITE_URL + "/" + name + "?v=" + str(int(time.time())),
                                 headers={"User-Agent": "Mozilla/5.0 (compatible; site build)"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def changed_urls(new, old):
    """old and new are {url: hash}. New and edited pages, then removed ones."""
    return [u for u in new if old.get(u) != new[u]] + [u for u in old if u not in new]


def write_indexnow(pages):
    new = {}
    for p in pages:
        path = p["canonical"].replace(SITE_URL, "").strip("/")
        with open(os.path.join(OUT_DIR, path, "index.html"), encoding="utf-8") as f:
            new[p["canonical"]] = page_hash(f.read())
    urls = []
    # Only the live site's own build needs the list; a preview or a local build
    # must never make one. A failed lookup must never stop a build.
    if os.environ.get("CF_PAGES_BRANCH") == "main":
        try:
            urls = changed_urls(new, live_json("page-hashes.json"))
            last = live_json("indexnow.json")
            if time.time() - last.get("built", 0) < 2 * 3600:
                urls += [u for u in last.get("urls", []) if u not in urls]
        except Exception as e:
            print("IndexNow: no live list to compare with:", e, file=sys.stderr)
            today = str(date.today())
            urls = urls or [p["canonical"] for p in pages
                            if max(p["date"] or "", p.get("last_verified") or "") >= today]
    for name, data in (("page-hashes.json", new),
                       ("indexnow.json", {"built": int(time.time()), "key": INDEXNOW_KEY, "urls": urls})):
        with open(os.path.join(OUT_DIR, name), "w", encoding="utf-8") as f:
            json.dump(data, f, indent=1)
    with open(os.path.join(OUT_DIR, INDEXNOW_KEY + ".txt"), "w", encoding="utf-8") as f:
        f.write(INDEXNOW_KEY)
    print("IndexNow: %d page(s) to send" % len(urls))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    template = load_template()
    topics = collect_guides()
    tokens = site_tokens(topics)
    tokens["{{newsletter}}"] = render_tool("newsletter", {})
    pages = []
    md_files = sorted(
        f for f in os.listdir(CONTENT_DIR)
        if f.endswith(".md")
    )
    if not md_files:
        print("No pages in content/ — nothing to build.", file=sys.stderr)
        sys.exit(1)
    for fname in md_files:
        page = build_page(os.path.join(CONTENT_DIR, fname), template, topics, tokens)
        pages.append(page)
        print("built:", page["canonical"])
    # Homepage first in sitemap, then the rest by slug.
    pages.sort(key=lambda p: (0 if p["slug"] == "index" else 1, p["slug"]))
    copy_static()
    # Noindex pages (legal pages) are built but never listed in the sitemap.
    write_sitemap([p for p in pages if not p.get("noindex")])
    write_robots()
    write_llms(pages)
    write_404(template, tokens)
    write_indexnow([p for p in pages if not p.get("noindex")])
    print(f"Done: {len(pages)} page(s) -> {OUT_DIR}/")


if __name__ == "__main__":
    main()
