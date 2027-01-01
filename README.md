# costcosdesk.com — Costco's Desk

A static guide site about Costco: policies, prices, hours, and services, in
plain words, verified against official Costco sources. US English.

- Domain: **costcosdesk.com** (not yet bought — Ammara buys it herself)
- Stack: Markdown content + `build.py` (Python 3, stdlib only) + Cloudflare Pages
- Launch: 28 pages live at launch, then 1 page per day via GitHub Actions
- No ads, no tracking scripts, no JavaScript frameworks

## Repo layout

```
content/     published pages (Markdown + frontmatter)
drafts/      finished pages waiting for the daily drip (see drafts/README.md)
templates/   base.html + style.css (mobile-first, ~760px container)
build.py     builds content/*.md into public/
public/      built site (committed, so Cloudflare can deploy with no build step)
.github/     daily-publish.yml — moves 1 draft to content/ per day
LAUNCH-PLAN.md  the 28 launch pages + drip order
```

## Setup — step by step

### 1. Create the GitHub repo and push this folder

```bash
cd costcosdesk-site
git init
git add -A
git commit -m "Initial skeleton: homepage + price adjustment page"
git branch -M main
git remote add origin https://github.com/<your-username>/costcosdesk.git
git push -u origin main
```

(Use your own GitHub username. Do not create the repo from a bot or a shared
account — it must be yours.)

### 2. Connect it in Cloudflare Pages

1. Cloudflare dashboard > Workers & Pages > Create > Pages > Connect to Git.
2. Pick the `costcosdesk` repo and the `main` branch.
3. Build settings:
   - **Build output directory:** `public`
   - **Build command:** leave empty (a prebuilt `public/` is committed), or set
     `python3 build.py` if you prefer Cloudflare to rebuild on every push.
4. Save and Deploy. You get a `*.pages.dev` preview URL first — check it
   before the real domain points here.

### 3. Buy costcosdesk.com and point DNS to Cloudflare Pages

1. Buy the domain from your usual registrar (Ammara buys domains herself).
2. In Cloudflare Pages, go to the project > Custom domains > Set up a custom
   domain > enter `costcosdesk.com` (and `www.costcosdesk.com`).
3. Cloudflare gives you the DNS records to add at your registrar, or it
   manages DNS itself if you move nameservers to Cloudflare. Follow the
   on-screen steps; HTTPS is issued automatically.
4. Check the live site loads over HTTPS before announcing anything.

### 4. Verify Search Console + GA4 on day one

1. Google Search Console: add the property `https://costcosdesk.com`, verify
   (DNS TXT record is the cleanest way), submit `https://costcosdesk.com/sitemap.xml`.
2. GA4: create the property, add the measurement ID to `templates/base.html`
   (the GA4 snippet goes just before `</head>`), rebuild, and confirm data
   is flowing.
3. Check each new URL in Search Console (URL Inspection) before requesting
   indexing — never spend the shared daily quota on a URL that is already
   indexed. Legal pages (privacy, terms) are never submitted.

### 5. How the daily drip works

- Finished pages go in `drafts/` (one file per page, filename = slug).
- Every day ~05:00 UTC, the `daily-publish` GitHub Action moves the oldest
  draft into `content/`, runs `build.py`, commits, and pushes. Cloudflare
  Pages deploys the new page automatically.
- One page per day, no manual work.
- **To pause it:** GitHub > Actions > Daily publish > Disable workflow.
  Re-enable it the same way. Nothing is published while it is disabled.
- **To publish a page right now:** move its file from `drafts/` to `content/`
  yourself, run `python3 build.py`, commit, and push.

### 6. How to add a new draft page

1. Copy `content/costco-price-adjustment.md` as a starting point, or write a
   new file `drafts/<slug>.md` with this frontmatter:

   ```yaml
   ---
   title: "Page Title (with main keyword)"
   description: "One-sentence summary for search results."
   slug: page-slug
   date: 2026-12-29
   last_verified: 2026-12-29
   ---
   ```

2. Write the body in Markdown: answer first, question-form headings
   (`## ...?`), FAQ section at the end, "Last verified" is added
   automatically from frontmatter.
3. Run the QA gate before the file goes into `drafts/`: competitor analysis
   written down (top 5, US), facts checked against official sources,
   title/meta/schema/alt text human-checked, no other page owning the intent.
4. If the page has FAQ schema, save it as `content/<slug>.schema.json` next
   to the page and add `schema: <slug>.schema.json` to the frontmatter.
   (Note: schema files live in `content/`; the drip moves only the `.md`
   file, so add the schema file to `content/` when the page is ready, or
   move both files together when publishing manually.)

## Building locally

```bash
python3 build.py        # builds into public/
python3 -m http.server --directory public 8000   # preview at http://localhost:8000
```

Requires Python 3 only. No pip installs, no Node, no network.

## The live homepage

- **Savings:** `data/deals.json` holds the current offers from Costco's
  Warehouse Savings page, with the dates they run. When Costco starts a new
  round, replace the items and the dates and push. After `valid_to` the cards
  hide themselves, so an old price is never shown.
- **Open or closed now:** worked out in the browser by `templates/live.js`
  from the hours and holiday calendar in `templates/tools.js`.
- **Recalls:** `functions/api/recalls.js` reads the U.S. Consumer Product
  Safety Commission and keeps the answer for six hours. `data/recalls.json`
  is the built-in list shown if that fails.
- **Card pictures:** `assets/images/thumb/<slug>.jpg`, 640 by 360.
