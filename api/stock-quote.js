/* Real (lightly delayed) stock quote + today's intraday candles, proxied
 * server-side so the browser never talks to Yahoo directly (avoids CORS
 * and keeps this to a small allow-list of real, liquid tickers).
 *
 * GET /api/stock-quote?symbol=TSLA
 *   -> { symbol, name, price, previousClose, dayHigh, dayLow, isOpen,
 *        regularStart, regularEnd, candles: [{t, c}], asOf }
 *
 * Source: Yahoo Finance's public chart endpoint (the same free, no-key
 * data source the trader-scanner/trader-entry skills use) — not an
 * official or paid real-time feed, so treat prices as a little delayed.
 */

const ALLOWED_SYMBOLS = ["TSLA", "AAPL", "NVDA", "MSFT", "AMZN", "GOOGL", "META", "AMD"];

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";

export default async function handler(req, res) {
  const symbol = String(req.query.symbol || "").toUpperCase();
  if (!ALLOWED_SYMBOLS.includes(symbol)) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(400).json({ error: `Unsupported symbol. Allowed: ${ALLOWED_SYMBOLS.join(", ")}` });
  }

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=5m&range=1d`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Yahoo HTTP ${r.status}`);
    const data = await r.json();
    const result = data?.chart?.result?.[0];
    if (!result) throw new Error("No chart data in response");

    const meta = result.meta;
    const timestamps = result.timestamp || [];
    const closes = result.indicators?.quote?.[0]?.close || [];
    const candles = timestamps
      .map((t, i) => ({ t, c: closes[i] }))
      .filter((p) => typeof p.c === "number");

    const nowSec = Math.floor(Date.now() / 1000);
    const regular = meta.currentTradingPeriod?.regular;
    const isOpen = !!(regular && nowSec >= regular.start && nowSec <= regular.end);

    res.setHeader("Cache-Control", "public, max-age=10, s-maxage=10, stale-while-revalidate=20");
    return res.status(200).json({
      symbol,
      name: meta.longName || meta.shortName || symbol,
      price: meta.regularMarketPrice,
      previousClose: meta.previousClose ?? meta.chartPreviousClose,
      dayHigh: meta.regularMarketDayHigh,
      dayLow: meta.regularMarketDayLow,
      isOpen,
      regularStart: regular?.start ?? null,
      regularEnd: regular?.end ?? null,
      candles,
      asOf: new Date().toISOString(),
    });
  } catch (err) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "Couldn't reach the market data source right now. Try again shortly.", detail: String(err.message || err) });
  }
}
