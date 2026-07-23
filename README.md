# POD / KDP Trend & Breakout Finder (free, online)

An online web tool (no browser extension) that pulls Amazon's **Hot New Releases**,
**Movers & Shakers**, and **Best Sellers** for any POD/KDP category + marketplace, and
(optionally) enriches each item with **BSR**, **Date First Available**, and a rough
**sales estimate** — so you can spot products listed in the last few days that are already selling.

## Why it needs a backend
A website can't read Amazon directly from the browser (CORS + bot-blocking) — that's why
the browser extension exists. This project ships a tiny **serverless backend** that fetches
Amazon server-side through a scraping API, so the whole thing runs $0 on free tiers.

## Stack (all free)
- **Frontend:** `index.html` (static, no build)
- **Backend:** `/api/research` and `/api/product` — Node serverless functions, **zero npm deps**
- **Scraping:** works with **NO key and NO signup** — the backend fetches Amazon directly and, if the server IP is blocked, automatically falls back to free public proxies. A free [ScraperAPI](https://www.scraperapi.com) key is an **optional** reliability upgrade.
- **Caching:** responses are CDN-cached 24h (`s-maxage=86400`) so repeat views are instant and free.

## Deploy (no signup needed)

### Just deploy to Vercel (free "Hobby" plan)
Option A — CLI:
```bash
npm i -g vercel
cd this-folder
vercel            # follow prompts; then `vercel --prod`
```
Option B — Git: push this folder to GitHub, then "Import Project" on vercel.com.

Open your Vercel URL — it works immediately, no keys required.

### Optional: add a key if Amazon starts blocking the server
Free direct/proxy fetching can occasionally be blocked from datacenter IPs. If results stop coming back, add a free ScraperAPI key:
In Vercel → Project → **Settings → Environment Variables**:
| Name | Value |
|------|-------|
| `SCRAPERAPI_KEY` | *your free ScraperAPI key* |

Redeploy. When the key is present the backend uses ScraperAPI automatically; when absent it stays in free mode.

## Optional env vars
| Name | Purpose |
|------|---------|
| `SCRAPERAPI_KEY` | Optional — enables ScraperAPI mode for higher reliability |
| `SCRAPERAPI_COUNTRY=1` | With a key: send marketplace country to ScraperAPI (geotargeting; may need a paid plan) |

## API
- `GET /api/research?marketplace=com&node=fashion/9056923011&view=new-releases&details=0&newDays=7`
  - `node`: category path — e.g. `fashion/9056923011` (Women's Novelty Tees), `fashion/9056987011` (Men's Novelty Tees), `books`, `digital-text`
  - `view`: `new-releases` | `movers-and-shakers` | `bestsellers`
  - `details`: `0` (fast list) or `5`/`10` (deep-scan top N for BSR + Date First Available)
- `GET /api/product?marketplace=com&asin=B0XXXXXXXX` → BSR, Date First Available, price, rating, sales estimate for one item

## Request budget
No-key mode: unlimited (just direct/proxy fetches) — only limited by how often Amazon lets the server through.
If you add a ScraperAPI key, credit use is: list scan = **1 request** (cached 24h), deep scan top 10 = **11**, per-row 🔍 = **1**. Caching + off-by-default deep scan keeps you well inside the free ~1,000/mo.

## Notes & limits
- **Sales numbers are rough BSR-based estimates**, not exact (Amazon never publishes unit sales).
- **Date First Available / BSR parsing is tuned for English marketplaces** (.com/.co.uk/.ca/.com.au). Other locales may need localized label strings in `api/_lib.js`.
- Amazon markup changes over time; if parsing returns 0 items, update the selectors in `api/_lib.js` (`parseList`) — they're isolated and documented.
- Respect Amazon's Terms of Service; this is intended for personal product research at low volume.

## Files
```
index.html        # frontend UI
api/_lib.js        # shared fetch + parse + sales-estimate helpers
api/research.js    # list endpoint (New Releases / Movers / Best Sellers)
api/product.js     # single-product BSR + Date First Available
vercel.json        # function config
package.json       # node engine (no deps)
```
