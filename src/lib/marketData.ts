// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
export interface RealQuote {
  price: number;
  change: number;
  percentChange: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: number | null;
}

export interface RealHistoryPoint {
  date: string;
  close: number;
}

/** Simple in-memory cache — same philosophy as rateLimit.ts: zero-setup,
 *  zero-cost, and specifically here to avoid burning the free tier's
 *  8 requests/minute on repeated identical requests within a short window. */
const cache = new Map<string, { data: unknown; expiresAt: number }>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry || Date.now() > entry.expiresAt) return null;
  return entry.data as T;
}
function setCached(key: string, data: unknown, ttlMs: number) {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

const QUOTE_TTL = 30_000; // 30s — quotes don't need to be fetched more often than this
const HISTORY_TTL = 6 * 60 * 60_000; // 6h — daily candles don't change intraday

function isErrorResponse(data: any): boolean {
  return !data || data.status === "error" || typeof data.code === "number";
}

/**
 * Batch-fetches real quotes for up to 120 tickers in a single request.
 * Returns a map of ticker -> RealQuote, omitting any ticker that isn't
 * covered on the free plan or otherwise failed — callers should treat a
 * missing key as "fall back to simulated for this one", not as an error.
 */
export async function getRealQuotes(tickers: string[], apiKey: string): Promise<Record<string, RealQuote>> {
  if (tickers.length === 0) return {};
  const cacheKey = `quotes:${[...tickers].sort().join(",")}`;
  const cached = getCached<Record<string, RealQuote>>(cacheKey);
  if (cached) return cached;

  const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(
    tickers.join(",")
  )}&apikey=${apiKey}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Twelve Data /quote responded ${res.status}`);
  const data = await res.json();

  const result: Record<string, RealQuote> = {};
  // Single-symbol requests return a flat object; multi-symbol returns one
  // object keyed by ticker. Normalize both shapes.
  const entries: [string, any][] =
    tickers.length === 1 ? [[tickers[0], data]] : Object.entries(data);

  entries.forEach(([ticker, q]) => {
    if (isErrorResponse(q)) return; // not covered on free plan — skip, don't throw
    const price = parseFloat(q.close);
    if (Number.isNaN(price)) return;
    result[ticker] = {
      price,
      change: parseFloat(q.change) || 0,
      percentChange: parseFloat(q.percent_change) || 0,
      open: parseFloat(q.open) || price,
      high: parseFloat(q.high) || price,
      low: parseFloat(q.low) || price,
      previousClose: parseFloat(q.previous_close) || price,
      volume: q.volume ? parseInt(q.volume, 10) : null,
    };
  });

  setCached(cacheKey, result, QUOTE_TTL);
  return result;
}

/** Fetches ~60 days of daily closes for one ticker. Returns null (not an
 *  error) if the symbol isn't covered on the free plan. */
export async function getRealHistory(ticker: string, apiKey: string): Promise<RealHistoryPoint[] | null> {
  const cacheKey = `history:${ticker}`;
  const cached = getCached<RealHistoryPoint[] | null>(cacheKey);
  if (cached !== null) return cached;

  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(
    ticker
  )}&interval=1day&outputsize=60&apikey=${apiKey}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Twelve Data /time_series responded ${res.status}`);
  const data = await res.json();

  if (isErrorResponse(data) || !Array.isArray(data.values)) {
    setCached(cacheKey, null, HISTORY_TTL);
    return null;
  }

  const points: RealHistoryPoint[] = data.values
    .map((v: any) => ({ date: v.datetime, close: parseFloat(v.close) }))
    .filter((p: RealHistoryPoint) => !Number.isNaN(p.close))
    .reverse(); // Twelve Data returns newest-first; charts want chronological

  setCached(cacheKey, points, HISTORY_TTL);
  return points;
}
