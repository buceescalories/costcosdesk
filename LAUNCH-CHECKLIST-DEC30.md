# Launch Checklist — costcosdesk.com — 30 Dec 2026

**Status: READY TO LAUNCH.** Saari 28 pages likhi, fact-check, verify, tools aur images ke sath tayyar hain. **4 legal pages bhi tayyar hain** (Privacy Policy, Terms of Service, Disclaimer, Cookie Policy) — noindex, sitemap mein nahi, kabhi GSC submit nahi hongi. **About Us aur Contact Us bhi tayyar hain** (30 Dec) — dono indexable hain, sitemap mein aati hain. Aaj (30 Dec) launch ka din hai. **Kuch bhi live nahi hai** — `public/` mein abhi sirf 2 pages hain (homepage + price adjustment). Neeche steps aik aik karke karo.

**Ammara ke faislay (29 Dec):** unverified facts jaisi hain waisi hi rehne do (honestly labelled); launch 30 Dec; account: recette87@gmail.com. Sam's hearing fix done; EBT law resolved; meta + images improve ho gayi.

---

## Step 0 — llms.txt review (Ammara, deploy se PEHLE)

- Poori 29-page wali llms.txt yahan parhi hai: [costcosdesk-llms-full-preview-dec29.txt](sandbox://workspace/costcosdesk-llms-full-preview-dec29.txt)
- Repo mein abhi sirf 2-page wali llms.txt hai (`public/llms.txt`) — poori wali build ke baad banegi. (Note: launch build mein 4 legal pages + About Us + Contact Us bhi aayengi, to llms.txt mein 35 pages hongi.)
- Dekh lo: har page ka title + description sahi hai? Kuch hatana ya badalna hai to **deploy se pehle** bata do.
- **Ye step skip mat karna** — llms.txt deploy ke baad AI tools parhti hain.

## Step 1 — GitHub repo banao (Ammara)

- GitHub par sign-in karo (recette87@gmail.com).
- **New repository** banao: naam `costcosdesk` (ya jo naam pasand ho — naam badla to Step 2 ki command mein wahi naam likhna).
- Public repo theek hai (site ka code hai, koi secret nahi). Private bhi chalega, lekin public simple hai.
- **Koi file, README, ya .gitignore GitHub se add mat karna** — khaali repo chahiye, warna push mein conflict hoga.

## Step 2 — Local repo push karo (Ammara ke computer par, terminal mein)

Local repo tayyar hai: `~/workspace/costcosdesk-site/` — git init ho chuka, commit `1f6bfc1` ("CostcoDesk launch: 28 pages, tools, images, llms.txt"), 130 files, **koi remote nahi**.

```bash
cd ~/workspace/costcosdesk-site
git remote add origin https://github.com/<APNA-GITHUB-USERNAME>/costcosdesk.git
git push -u origin main
```

- `<APNA-GITHUB-USERNAME>` ki jagah apna GitHub username likhna.
- Push ke waqt GitHub sign-in maangega — apne account se sign-in karo.
- Push ke baad GitHub par check karo: 130 files dikhni chahiye (content/, drafts/, templates/, assets/images/, build.py, .github/workflows/).

## Step 3 — Cloudflare Pages connect karo (Ammara) — account: **buceescalories@gmail.com** (Ammara, Jan 1, 2027)

- Cloudflare dashboard → **Pages** → **Create application** → **Pages** → **Connect to Git**.
- GitHub account connect karo, repo `costcosdesk` select karo.
- **Settings (yeh exact hon):**
  - Framework preset: **None**
  - Build command: **`python3 build.py`** (Cloudflare build karta hai — `public/` repo mein commit nahi hoti; Jan 1, 2027 faisla)
  - Build output directory: **`public`**
  - Root directory: **/** (repo root)
- **Deploy** dabao. Pehla deploy sirf 2 pages ka hoga (homepage + price adjustment) — ye theek hai, Step 4 mein baaki 28 aayengi.
- Free preview URL milegi (jaise `costcosdesk.pages.dev`) — usay Step 5 mein test karna hai.

## Step 4 — SAB SE AHEM: 28 pages + 4 legal pages + About Us + Contact Us launch karo (Muse karega, Ammara approve karegi)

**Ye step bhoolna nahi — warna sirf 2 pages live honge!** Repo mein #2–#28, 4 legal pages aur About Us + Contact Us abhi `drafts/` mein hain. Launch par sab ko `content/` mein laana hai:

```bash
cd ~/workspace/costcosdesk-site
mv drafts/*.md content/          # README.md ko chor kar — woh page nahi hai
mv drafts/*.schema.json content/
python3 build.py                 # 35 pages banengi (homepage + 28 + 4 legal + About Us + Contact Us), exit 0 hona chahiye
git add -A
git commit -m "Launch: all 28 pages + 4 legal pages + About Us + Contact Us live"
git push
```

- `drafts/README.md` ko **mat** move karna — woh page nahi, sirf notes hain.
- **4 legal pages** (privacy-policy, terms-of-service, disclaimer, cookie-policy) bhi isi move mein `content/` mein jayengi — woh noindex hain (har page par `<meta name="robots" content="noindex">` lagta hai) aur sitemap mein nahi aati.
- **About Us aur Contact Us** bhi isi move mein `content/` mein jayengi — ye **indexable** hain (noindex nahi), sitemap mein aati hain, footer mein links hain.
- Push ke baad Cloudflare khud redeploy karega (1–2 minute).
- Us ke baad `drafts/` khaali hogi — daily drip khud ruk jayega jab tak naye pages na likhe jayein.

## Step 5 — Preview URL test karo (Muse)

Free preview URL (`*.pages.dev`) par check karna:
- [ ] 35 pages sab 200 (homepage + 28 + 4 legal + About Us + Contact Us) — koi 404 nahi
- [ ] Har page par image load ho rahi hai (28 images)
- [ ] 2–3 tools click karke test karo (jaise gas hours checker, pizza calculator, EBT checker)
- [ ] `/sitemap.xml` — 31 URLs (homepage + 28 launch pages + About Us + Contact Us; 4 legal pages sitemap mein nahi honi chahiye)
- [ ] 4 legal pages par `<meta name="robots" content="noindex">` hai (page source mein check karo)
- [ ] Footer mein About Us, Contact Us aur 4 legal pages ke links kaam karte hain
- [ ] `/robots.txt` — open, sitemap ka link hai
- [ ] `/llms.txt` — 35 pages listed
- [ ] Homepage se 28 pages ke links kaam karte hain

## Step 6 — Domain khareedo aur attach karo (Ammara)

- **costcosdesk.com khareedo — Ammara khud khareedti hain.** Domain tab hi khareedna jab preview URL test pass ho jaye (Step 5).
- Cloudflare Pages → project → **Custom domains** → **Set up a custom domain** → `costcosdesk.com` likho.
- Cloudflare DNS khud set kar dega (agar domain Cloudflare se khareeda) — SSL certificate khud ban jayega, thoda intezar karna (kuch minute se 1 ghanta).
- `www.costcosdesk.com` bhi add karna — www se bina-www par redirect set karo.

## Step 7 — Search Console verify karo (Ammara + Muse)

- Google Search Console (recette87@gmail.com) → **Add property** → Domain property `costcosdesk.com`.
- Verify karne ka tareeqa: **DNS TXT record** (Cloudflare DNS mein add karo — sab se saaf tareeqa; HTML file wala tareeqa bhi hai lekin us ke liye file `public/` mein daalni paregi).
- Verify hone ke baad **Sitemaps** mein submit karo: `https://costcosdesk.com/sitemap.xml`
- **Legal pages kabhi submit mat karo** — woh sitemap mein hain hi nahi aur noindex hain (standing rule: legal pages kabhi indexing ke liye submit nahi hoti).
- **About Us aur Contact Us aam pages ki tarah submit ho sakti hain** — woh sitemap mein hain aur indexable hain (legal pages se farq hai).
- **Note:** recette87 ki daily GSC quota chhoti hai aur sab sites share karti hain — pehle check karo ke pages khud index ho gaye hain ya nahi; jo page khud index ho gaya, usay dobara submit mat karo (quota bachta hai).

## Step 8 — GA4 lagao (Ammara + Muse)

- Google Analytics → naya GA4 property banao (costcosdesk.com) → **Measurement ID** milega (`G-XXXXXXXXXX`).
- ID milte hi `templates/base.html` mein `</head>` se just pehle GA4 snippet add karna hai, phir rebuild + commit + push:
  ```bash
  cd ~/workspace/costcosdesk-site
  python3 build.py
  git add -A && git commit -m "Add GA4" && git push
  ```
- Phir GA4 → **Realtime** mein check karo ke visits aa rahi hain.

## Step 9 — Launch ke baad final checks (Muse)

Asli domain `https://costcosdesk.com/` par:
- [ ] 35 pages sab 200 (homepage + 28 + 4 legal + About Us + Contact Us)
- [ ] Images load (28/28)
- [ ] Tools kaam karte hain (spot-check)
- [ ] sitemap.xml (31 URLs), robots.txt, llms.txt live
- [ ] 4 legal pages par noindex meta hai, sitemap mein nahi hain
- [ ] About Us aur Contact Us live hain aur sitemap mein hain
- [ ] Koi page 404 nahi, koi placeholder leak nahi (`{{` nazar nahi aana chahiye)
- [ ] GSC mein sitemap submitted (legal pages nahi), GA4 mein Realtime data

## Step 10 — Drip (launch ke baad)

- Launch ke baad `drafts/` khaali hai — daily-publish Action (roz 05:00 UTC) khud ruk jayega, kuch nahi karega.
- Naye pages jab likhe jayein, `drafts/` mein daalo — Action roz **1 page** publish karega (alphabetical order; file ka naam `01-...`, `02-...` ya slug se).
- **Workflow fix (29 Dec):** Action ab `drafts/README.md` skip karta hai aur page ki `.schema.json` bhi sath move karta hai — pehle ye dono bugs thay, theek kar diye gaye.

---

## Deadlines — launch par dobara check karna

Ye dates launch (30 Dec) par abhi live hain, lekin jald khatam ho rahi hain — in pages ko dates ke qareeb dobara check karna:

| Date | Kya khatam ho raha hai | Page |
|------|------------------------|------|
| **4 Jan 2027** | Volvo + VW Atlas Cross Sport specials khatam | #23 costco-car-buying |
| **6 Jan 2027** | Treasure Hunt Disney Deal book-by date | #24 costco-travel-deals |
| **18 Jan 2027** | Novaform ComfortGrande $499.99 sale khatam | #27 best-costco-mattress |

- **30 Dec launch par** ye sab abhi valid hain — kuch badalne ki zaroorat nahi.
- **Jan 4 / Jan 6 / Jan 18 ke baad** in pages ki woh lines purani ho jayengi — us waqt update karna (ya expiry se pehle).

## Agar kuch ghalat ho jaye

- **Push fail / sign-in issue:** GitHub username aur repo naam check karo (Step 2) — repo khaali hona chahiye tha, agar GitHub ne README add kar di to `git pull --rebase` phir push.
- **Cloudflare build fail:** Build command `python3 build.py` hona chahiye aur output dir `public` — agar build command khaali hai to `python3 build.py` likho.
- **Preview par 404:** Step 4 hua ya nahi check karo — drafts `content/` mein move hue?
- **Domain SSL pending:** 1 ghanta intezar karo, phir Cloudflare mein custom domain dobara check karo.
- **GSC quota khatam:** koi baat nahi — agle din submit karna; sitemap submit karne se pages khud bhi index hote hain.

## Kal ke baad (launch ke baad)

- GSC hafte mein 2 dafa: impressions + average position har page ki.
- Jo page aik hafte mein 10+ positions giray — foran fix karo (intent poora karo, fact theek karo, unique value add karo). Mahina wait mat karo.
- Month 1 ka faisla total clicks se nahi — kitne pages ne apni position hold/improve ki, us se hoga.
