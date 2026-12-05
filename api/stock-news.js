/* Real recent news headlines for a given stock, proxied server-side.
 * GET /api/stock-news?symbol=TSLA -> { symbol, items: [{title, source, link, date}] }
 *
 * Source: Google News RSS, filtered to "<SYMBOL> stock" from the last 2
 * days — free, no key, same spirit as this project's own election
 * news-ticker bot (scripts/fetch-updates.mjs) and the trader-news skill's
 * headline tracking. Titles are reformatted into {headline, source}.
 */

const ALLOWED_SYMBOLS = ["TSLA", "AAPL", "NVDA", "MSFT", "AMZN", "GOOGL", "META", "AMD"];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";

function decodeEntities(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function parseRss(xml) {
  const items = [];
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const rawTitle = decodeEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [, ""])[1]);
    const link = decodeEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [, ""])[1]);
    const pubDateRaw = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [, ""])[1];
    if (!rawTitle || !link) continue;
    // Google News titles end in " - Publisher Name"
    const splitAt = rawTitle.lastIndexOf(" - ");
    const title = splitAt > 0 ? rawTitle.slice(0, splitAt) : rawTitle;
    const source = splitAt > 0 ? rawTitle.slice(splitAt + 3) : "News";
    items.push({ title, source, link, date: pubDateRaw ? new Date(pubDateRaw).toISOString() : null });
  }
  return items;
}

export default async function handler(req, res) {
  const symbol = String(req.query.symbol || "").toUpperCase();
  if (!ALLOWED_SYMBOLS.includes(symbol)) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(400).json({ error: `Unsupported symbol. Allowed: ${ALLOWED_SYMBOLS.join(", ")}` });
  }

  try {
    const q = encodeURIComponent(`${symbol} stock when:2d`);
    const url = `https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Google News HTTP ${r.status}`);
    const xml = await r.text();
    const items = parseRss(xml).slice(0, 8);

    res.setHeader("Cache-Control", "public, max-age=120, s-maxage=120, stale-while-revalidate=300");
    return res.status(200).json({ symbol, items, asOf: new Date().toISOString() });
  } catch (err) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "Couldn't fetch news right now. Try again shortly.", detail: String(err.message || err) });
  }
}
