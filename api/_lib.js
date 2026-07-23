// api/_lib.js — shared scraping + parsing helpers (no external deps; Node 18+ global fetch)

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// tld -> ScraperAPI country code (only used if SCRAPERAPI_COUNTRY=1, may need a paid plan)
const COUNTRY = {
  "com":"us","co.uk":"uk","de":"de","fr":"fr","it":"it","es":"es","ca":"ca",
  "com.au":"au","co.jp":"jp","in":"in","com.mx":"mx","com.br":"br","nl":"nl",
  "se":"se","pl":"pl","com.tr":"tr","ae":"ae","sa":"sa","sg":"sg","com.be":"eu","eg":"eu"
};

function decode(s){
  return (s||"")
    .replace(/&amp;/g,"&").replace(/&#39;/g,"'").replace(/&#x27;/g,"'")
    .replace(/&quot;/g,'"').replace(/&lt;/g,"<").replace(/&gt;/g,">")
    .replace(/&nbsp;/g," ").trim();
}
function stripTags(s){ return (s||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim(); }

// Detect an Amazon block / captcha / empty page so we can fall back to another route
function looksBlocked(t){
  if (!t || t.length < 2500) return true;
  return /Enter the characters you see below|Type the characters you see|automated access|Robot Check|api-services-support@amazon/i.test(t);
}

// Fetch an Amazon URL.
//  - If SCRAPERAPI_KEY is set  -> use ScraperAPI (most reliable).
//  - Otherwise (FREE, no signup) -> try a direct fetch, then free public proxies as fallback.
async function fetchAmazon(targetUrl, opts = {}){
  const headers = { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" };
  const key = process.env.SCRAPERAPI_KEY;

  if (key){
    const p = new URLSearchParams({ api_key: key, url: targetUrl });
    if (opts.render) p.set("render", "true");
    if (process.env.SCRAPERAPI_COUNTRY === "1" && opts.country) p.set("country_code", opts.country);
    const r = await fetch("https://api.scraperapi.com/?" + p.toString(), { headers });
    if (!r.ok){ const e = new Error("ScraperAPI HTTP " + r.status); e.status = r.status; throw e; }
    return await r.text();
  }

  // FREE MODE — no key. Try direct, then public CORS/relay proxies.
  const routes = [
    targetUrl,
    "https://api.allorigins.win/raw?url=" + encodeURIComponent(targetUrl),
    "https://corsproxy.io/?url=" + encodeURIComponent(targetUrl),
    "https://thingproxy.freeboard.io/fetch/" + targetUrl
  ];
  let lastErr;
  for (const u of routes){
    try {
      const r = await fetch(u, { headers });
      if (!r.ok){ lastErr = new Error("HTTP " + r.status); continue; }
      const t = await r.text();
      if (looksBlocked(t)){ lastErr = new Error("blocked/empty response"); continue; }
      return t;
    } catch (e){ lastErr = e; }
  }
  const e = new Error("Free fetch failed (Amazon likely blocked the server IP). Add a free SCRAPERAPI_KEY for reliability. Last: " + (lastErr && lastErr.message));
  e.code = "FREE_BLOCKED";
  throw e;
}

// Parse an Amazon zg list page (new-releases / movers-and-shakers / bestsellers)
function parseList(html, tld){
  tld = tld || "com";
  const out = [];
  const parts = html.split('id="gridItemRoot"');
  for (let i = 1; i < parts.length; i++){
    const c = parts[i].slice(0, 3000);
    const asin = (c.match(/data-asin="([A-Z0-9]{10})"/) || [])[1];
    if (!asin) continue;
    const rank = parseInt(((c.match(/zg-bdg-text[^>]*>\s*#?([\d,]+)/) || [])[1] || "").replace(/,/g,""), 10) || (out.length + 1);
    const title = decode((c.match(/<img[^>]*\balt="([^"]*)"/) || [])[1] || "");
    let img = (c.match(/<img[^>]*\bsrc="([^"]+)"/) || [])[1] || "";
    img = img.replace(/\._AC_UL\d+_SR\d+,\d+_/, "._AC_UL400_");
    const href = (c.match(/href="([^"]*\/dp\/[A-Z0-9]{10}[^"]*)"/) || [])[1] || ("/dp/" + asin);
    const url = "https://www.amazon." + tld + decode(href);
    const rating = parseFloat((c.match(/(\d(?:\.\d)?)\s*out of 5 stars/) || [])[1]) || null;
    out.push({ rank, asin, title, image: img, url, rating });
  }
  return out.sort((a,b)=>a.rank-b.rank);
}

// Parse a product detail page for BSR, Date First Available, price, rating, reviews
function parseProduct(html, tld, asin){
  const win = (label, len) => { const i = html.indexOf(label); return i < 0 ? "" : stripTags(html.slice(i, i + len)); };

  // Best Sellers Rank (take the first/top-level rank)
  let bsr = null, bsrCat = null;
  const bsrText = win("Best Sellers Rank", 400) || win("Best Sellers Ranking", 400);
  const bm = bsrText.match(/#([\d,]+)\s+in\s+([A-Za-z&' ]+)/);
  if (bm){ bsr = parseInt(bm[1].replace(/,/g,""),10); bsrCat = bm[2].trim(); }

  // Date First Available — value sits far from its label (long bidi span), so jump across tags to the first date
  let dateFirstAvailable = null, daysOld = null;
  const dm = html.match(/Date First Available[\s\S]{0,600}?([A-Z][a-z]{2,8}\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Z][a-z]{2,8}\s+\d{4})/i)
          || html.match(/First Available[\s\S]{0,400}?([A-Z][a-z]{2,8}\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Z][a-z]{2,8}\s+\d{4})/i);
  if (dm){
    const clean = dm[1].replace(/\s+/g, " ").replace(",", "");
    const t = Date.parse(clean);
    if (!isNaN(t)){ dateFirstAvailable = dm[1].replace(/\s+/g, " "); daysOld = Math.floor((Date.now() - t) / 86400000); }
  }

  const rating = parseFloat((html.match(/(\d(?:\.\d)?)\s*out of 5 stars/) || [])[1]) || null;
  const reviews = parseInt(((html.match(/([\d,]+)\s*ratings?/) || [])[1] || "").replace(/,/g,""),10) || null;
  let price = (html.match(/class="a-price[^"]*"[^>]*>\s*<span[^>]*class="a-offscreen">([^<]+)</) || [])[1] || null;

  const est = estSales(bsr);
  return { asin, bsr, bsrCategory: bsrCat, dateFirstAvailable, daysOld, rating, reviews, price,
           estMonthlySales: est.monthly, estWeeklySales: est.weekly };
}

// Rough, category-agnostic BSR -> sales estimate. Clearly an approximation.
function estSales(bsr){
  if (!bsr || bsr <= 0) return { monthly: null, weekly: null };
  const monthly = Math.max(1, Math.round(100000 * Math.pow(bsr, -0.75)));
  return { monthly, weekly: Math.max(1, Math.round(monthly / 4.3)) };
}

module.exports = { UA, COUNTRY, decode, stripTags, fetchAmazon, parseList, parseProduct, estSales };
