// api/research.js — GET /api/research?marketplace=com&node=fashion/9056923011&view=new-releases&details=0&newDays=7
const { fetchAmazon, parseList, parseProduct, COUNTRY } = require("./_lib");

const VIEWS = { "new-releases":1, "movers-and-shakers":1, "bestsellers":1 };

module.exports = async (req, res) => {
  try {
    const q = req.query || {};
    const tld = String(q.marketplace || "com").replace(/[^a-z.]/g,"");
    const node = String(q.node || "").replace(/[^a-zA-Z0-9/\-]/g,"");     // e.g. "fashion/9056923011" or "books"
    const view = VIEWS[q.view] ? q.view : "new-releases";
    const details = Math.min(parseInt(q.details,10) || 0, 10);            // deep-scan top N (0 = off)
    const newDays = parseInt(q.newDays,10) || 7;
    if (!node) return json(res, 400, { error: "Missing 'node' (e.g. fashion/9056923011 or books)" });

    const listUrl = `https://www.amazon.${tld}/gp/${view}/${node}/`;
    const country = COUNTRY[tld];

    const html = await fetchAmazon(listUrl, { country });
    let items = parseList(html, tld);

    if (!items.length) {
      return json(res, 200, { source: listUrl, count: 0, items: [],
        warning: "No items parsed — Amazon may have returned a block/captcha page. Try again or enable render." });
    }

    // Optional deep scan: fetch top-N product pages for BSR + Date First Available + est. sales
    if (details > 0) {
      const top = items.slice(0, details);
      await Promise.all(top.map(async (it) => {
        try {
          const phtml = await fetchAmazon(`https://www.amazon.${tld}/dp/${it.asin}`, { country });
          const d = parseProduct(phtml, tld, it.asin);
          Object.assign(it, {
            bsr: d.bsr, bsrCategory: d.bsrCategory,
            dateFirstAvailable: d.dateFirstAvailable, daysOld: d.daysOld,
            reviews: d.reviews, price: d.price,
            estMonthlySales: d.estMonthlySales, estWeeklySales: d.estWeeklySales,
            isNew: d.daysOld != null && d.daysOld <= newDays
          });
        } catch (e) { it.detailError = e.message; }
      }));
    }

    // Cache at the CDN for 24h so repeat views cost 0 scraping credits
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=43200");
    return json(res, 200, {
      source: listUrl, marketplace: tld, view, node,
      count: items.length, deepScanned: details, newDays, items
    });
  } catch (e) {
    if (e.code === "NO_KEY") return json(res, 500, { error: "Server not configured: set SCRAPERAPI_KEY in environment variables." });
    return json(res, 502, { error: e.message || "Fetch failed", status: e.status || null });
  }
};

function json(res, code, obj){
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.end(JSON.stringify(obj));
}
