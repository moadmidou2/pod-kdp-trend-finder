// api/product.js — GET /api/product?marketplace=com&asin=B0H6NPRTXR  (single-item BSR + Date First Available)
const { fetchAmazon, parseProduct, COUNTRY } = require("./_lib");

module.exports = async (req, res) => {
  try {
    const q = req.query || {};
    const tld = String(q.marketplace || "com").replace(/[^a-z.]/g,"");
    const asin = String(q.asin || "").replace(/[^A-Z0-9]/gi,"").toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(asin)) return json(res, 400, { error: "Invalid or missing 'asin'" });

    const html = await fetchAmazon(`https://www.amazon.${tld}/dp/${asin}`, { country: COUNTRY[tld] });
    const d = parseProduct(html, tld, asin);

    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=43200");
    return json(res, 200, d);
  } catch (e) {
    if (e.code === "NO_KEY") return json(res, 500, { error: "Server not configured: set SCRAPERAPI_KEY." });
    return json(res, 502, { error: e.message || "Fetch failed", status: e.status || null });
  }
};

function json(res, code, obj){
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.end(JSON.stringify(obj));
}
