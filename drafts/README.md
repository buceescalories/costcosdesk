# Drip queue — drafts/

This folder holds finished, QA-passed pages that are NOT yet published.

## How it works

1. Write a new page as a Markdown file here, exactly like the files in `content/`
   (same frontmatter: title, description, slug, date, last_verified).
2. The daily GitHub Action (`.github/workflows/daily-publish.yml`, runs ~05:00 UTC)
   moves exactly ONE file — the oldest one in this folder — into `content/`,
   runs `build.py`, commits, and pushes. Cloudflare Pages then deploys it.
3. That is one new page per day. Nothing else to do.

## Rules

- Only put a page here AFTER it has passed the full QA gate: top-5 competitor
  analysis written down, facts checked against official sources, title/meta/
  schema/alt text human-checked, no other page owning the same intent.
- Never put a half-written page here. The workflow publishes whatever is oldest.
- The file name must match its slug, e.g. `does-costco-take-ebt.md`.
- To publish a page immediately instead of waiting for the drip, move the file
  into `content/` yourself, run `python3 build.py`, commit, and push.
- To pause the drip, disable the workflow in GitHub (Actions tab >
  Daily publish > Disable workflow). Re-enable it the same way.
- When this folder is empty, the workflow exits quietly and does nothing.
