"use client";

import { useEffect, useState } from "react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { byTicker } from "@/lib/companies";
import { flagFor } from "@/lib/flags";
import { seedInitialSeries } from "@/lib/livePrice";
import { RealQuote, RealHistoryPoint } from "@/lib/marketData";
import LiveChart from "./LiveChart";

interface Props {
  selected: string[];
  spotlight: string;
}

interface SimQuote {
  price: number;
  change: number;
  percentChange: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
}

function simulatedQuote(ticker: string): SimQuote {
  const series = seedInitialSeries(ticker, 30);
  const price = series[series.length - 1];
  const previousClose = series[series.length - 2] ?? price;
  const change = price - previousClose;
  return {
    price,
    change,
    percentChange: previousClose ? (change / previousClose) * 100 : 0,
    open: series[0],
    high: Math.max(...series),
    low: Math.min(...series),
    previousClose,
  };
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-mono text-[14px] font-semibold text-text">{value}</div>
      <div className="font-mono text-[9.5px] text-text-dim uppercase tracking-wide mt-0.5">{label}</div>
    </div>
  );
}

function SourceTag({ real }: { real: boolean }) {
  return (
    <span
      className={`font-mono text-[9px] uppercase tracking-wider rounded-[2px] px-1.5 py-0.5 border ${
        real ? "text-green border-green/40 bg-green/10" : "text-amber border-amber/40 bg-amber/10"
      }`}
    >
      {real ? "Real" : "Simulated"}
    </span>
  );
}

export default function MarketDataCenter({ selected, spotlight }: Props) {
  const watchTickers = selected.length ? selected : ["AAPL", "JPM", "TSLA", "NVO"];

  const [realQuotes, setRealQuotes] = useState<Record<string, RealQuote>>({});
  const [quotesAvailable, setQuotesAvailable] = useState(false);
  const [quotesNote, setQuotesNote] = useState<string | null>(null);

  const [realHistory, setRealHistory] = useState<RealHistoryPoint[] | null>(null);
  const [historyAvailable, setHistoryAvailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function fetchQuotes() {
      try {
        const res = await fetch("/api/market-data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "quotes", tickers: watchTickers }),
        });
        const data = await res.json();
        if (cancelled) return;
        setQuotesAvailable(Boolean(data.available));
        setRealQuotes(data.quotes ?? {});
        setQuotesNote(data.note ?? null);
      } catch {
        if (!cancelled) {
          setQuotesAvailable(false);
          setQuotesNote("Could not reach the market data service.");
        }
      }
    }
    fetchQuotes();
    const interval = setInterval(fetchQuotes, 30_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(watchTickers)]);

  useEffect(() => {
    let cancelled = false;
    async function fetchHistory() {
      setHistoryAvailable(false);
      try {
        const res = await fetch("/api/market-data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "history", ticker: spotlight }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (data.available && Array.isArray(data.points) && data.points.length > 0) {
          setRealHistory(data.points);
          setHistoryAvailable(true);
        } else {
          setRealHistory(null);
          setHistoryAvailable(false);
        }
      } catch {
        if (!cancelled) {
          setRealHistory(null);
          setHistoryAvailable(false);
        }
      }
    }
    fetchHistory();
    return () => {
      cancelled = true;
    };
  }, [spotlight]);

  const spotlightQuote: SimQuote = realQuotes[spotlight] ?? simulatedQuote(spotlight);
  const spotlightIsReal = Boolean(realQuotes[spotlight]);
  const spotlightCompany = byTicker[spotlight];
  const up = spotlightQuote.change >= 0;

  return (
    <div>
      <p className="text-text-dim text-[12.5px] leading-relaxed mb-4">
        Real data via Twelve Data&apos;s free tier where the symbol is covered (mainly US-listed
        stocks and ADRs); everything else falls back to a clearly-labeled simulation.
        {!quotesAvailable && quotesNote && (
          <span className="block font-mono text-[10.5px] text-text-faint mt-1.5">{quotesNote}</span>
        )}
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Quote window */}
        <div className="bg-panel-alt border border-border rounded-[4px] p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="font-mono text-[11px] text-text-dim">
              {flagFor(spotlightCompany?.country ?? "")} {spotlight} quote
            </p>
            <SourceTag real={spotlightIsReal} />
          </div>
          <div className="flex items-baseline gap-2 mb-3">
            <span className="font-mono text-[22px] font-semibold text-text">
              ${spotlightQuote.price.toFixed(2)}
            </span>
            <span className={`font-mono text-[13px] ${up ? "text-green" : "text-rose"}`}>
              {up ? "▲" : "▼"} {Math.abs(spotlightQuote.percentChange).toFixed(2)}%
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <StatTile label="Open" value={`$${spotlightQuote.open.toFixed(2)}`} />
            <StatTile label="Prev Close" value={`$${spotlightQuote.previousClose.toFixed(2)}`} />
            <StatTile label="High" value={`$${spotlightQuote.high.toFixed(2)}`} />
            <StatTile label="Low" value={`$${spotlightQuote.low.toFixed(2)}`} />
          </div>
        </div>

        {/* History / live tick window */}
        <div className="lg:col-span-2 bg-panel-alt border border-border rounded-[4px] p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="font-mono text-[11px] text-text-dim">
              {historyAvailable ? "60-day price history" : "Simulated real-time tick"}
            </p>
            <SourceTag real={historyAvailable} />
          </div>
          {historyAvailable && realHistory ? (
            <div className="h-[150px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={realHistory} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                  <defs>
                    <linearGradient id="historyFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4FD1C5" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#4FD1C5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" hide />
                  <YAxis domain={["auto", "auto"]} hide />
                  <Tooltip
                    contentStyle={{
                      background: "#050608",
                      border: "1px solid #232838",
                      borderRadius: 3,
                      fontFamily: "var(--font-mono)",
                      fontSize: 11,
                    }}
                    formatter={(value: number) => [`$${value.toFixed(2)}`, "Close"]}
                  />
                  <Area type="monotone" dataKey="close" stroke="#4FD1C5" strokeWidth={1.6} fill="url(#historyFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <LiveChart ticker={spotlight} />
          )}
        </div>
      </div>

      {/* Watchlist window */}
      <div className="bg-panel-alt border border-border rounded-[4px] p-4 mt-4">
        <p className="font-mono text-[11px] text-text-dim mb-3">Watchlist</p>
        <div className="flex flex-col divide-y divide-border-soft">
          {watchTickers.map((t) => {
            const company = byTicker[t];
            if (!company) return null;
            const q: SimQuote = realQuotes[t] ?? simulatedQuote(t);
            const isReal = Boolean(realQuotes[t]);
            const rowUp = q.change >= 0;
            return (
              <div key={t} className="flex items-center justify-between py-2.5 gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[14px]">{flagFor(company.country)}</span>
                  <span className="font-mono text-[12px] font-semibold text-text w-14 flex-shrink-0">
                    {t}
                  </span>
                  <span className="text-[12px] text-text-dim truncate hidden sm:inline">
                    {company.name}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 flex-shrink-0">
                  <SourceTag real={isReal} />
                  <span className="font-mono text-[13px] text-text w-16 text-right">
                    ${q.price.toFixed(2)}
                  </span>
                  <span
                    className={`font-mono text-[11.5px] w-16 text-right ${rowUp ? "text-green" : "text-rose"}`}
                  >
                    {rowUp ? "▲" : "▼"} {Math.abs(q.percentChange).toFixed(2)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
