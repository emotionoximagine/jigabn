// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { NextRequest, NextResponse } from "next/server";
import { getRealQuotes, getRealHistory } from "@/lib/marketData";
import { checkRateLimit, clientKeyFromRequest } from "@/lib/rateLimit";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const rl = checkRateLimit(clientKeyFromRequest(req, "market-data"), 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({
        available: false,
        note: `Rate limit reached — try again in ${rl.resetInSeconds}s.`,
      });
    }

    const body = await req.json();
    const apiKey = process.env.MARKET_DATA_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ available: false, note: "No MARKET_DATA_API_KEY configured." });
    }

    if (body.type === "quotes") {
      const tickers: string[] = Array.isArray(body.tickers) ? body.tickers.slice(0, 20) : [];
      try {
        const quotes = await getRealQuotes(tickers, apiKey);
        return NextResponse.json({ available: true, quotes });
      } catch (err) {
        console.error("Market data quotes failed:", err);
        return NextResponse.json({ available: false, note: "Live quote fetch failed." });
      }
    }

    if (body.type === "history") {
      const ticker: string = typeof body.ticker === "string" ? body.ticker : "";
      try {
        const points = await getRealHistory(ticker, apiKey);
        return NextResponse.json({ available: points !== null, points: points ?? [] });
      } catch (err) {
        console.error("Market data history failed:", err);
        return NextResponse.json({ available: false, note: "Live history fetch failed.", points: [] });
      }
    }

    return NextResponse.json({ available: false, note: "Unknown request type." });
  } catch {
    return NextResponse.json({ available: false, note: "Request could not be processed." });
  }
}
