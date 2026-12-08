"use client";
import {OpportunityBoard} from "../OpportunityPlan";
import { useI18n } from "../../lib/use-i18n";

import { usePollingQuery as useQuery } from "../../lib/use-polling-query";
import { useState } from "react";
import { apiGet, fmt, fmtBig, pctClass, type Quote } from "../../lib/api";
import { normalizeSymbol, symbolsParam } from "../../lib/symbol";
import { useTerminal } from "../../store/terminal";
import {quoteQuality} from "../../lib/valuation";
import SavedControls from "../SavedControls";
import Flash from "../Flash";
import DataStatus from "../DataStatus";
import { useAdaptiveRefresh } from "../../lib/use-adaptive-refresh";
import { useSharedWatchlist } from "../../lib/use-shared-watchlist";
import SharedWatchlistControls from "../SharedWatchlistControls";

export default function WatchlistWidget() {
  const { t: ui, locale } = useI18n();

  const polling = useAdaptiveRefresh();
  const watchlist = useTerminal((s) => s.watchlist);
  const shared = useSharedWatchlist();
  const addToWatchlist = shared.add;
  const removeFromWatchlist = shared.remove;
  const setActiveSymbol = useTerminal((s) => s.setActiveSymbol);
  const activeSymbol = useTerminal(s => s.activeSymbol);
  const [input, setInput] = useState("");
  const [invalid, setInvalid] = useState(false);

  const { data = [], error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["watchlist", watchlist.join(",")],
    queryFn: () => apiGet<Quote[]>(`/api/quotes?symbols=${symbolsParam(watchlist)}`),
    enabled: watchlist.length > 0 && polling.active,
    refetchInterval: polling.interval,
  });

  return (
    <div ref={polling.ref}>
      <SharedWatchlistControls />
      <OpportunityBoard symbols={watchlist}/>
      {shared.mutation.error && <p role="alert">{shared.mutation.error.message}</p>}
      {!shared.id && <SavedControls kind="groups" value={watchlist} onLoad={value=>useTerminal.getState().setWatchlist(value as string[])} />}
      <form
        className="flex gap-1 p-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim()) return;
          const sym = normalizeSymbol(input);
          if (!sym) {
            setInvalid(true);
            return;
          }
          addToWatchlist(sym);
          setInput("");
        }}
      >
        <input
          aria-label={ui("Add ticker")}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setInvalid(false);
          }}
          placeholder={ui("Add ticker…")}
          title={invalid ? ui("Not a valid ticker symbol") : undefined}
          aria-invalid={invalid}
          className={`flex-1 ${invalid ? "!border-[var(--down)]" : ""}`}
        />
        <button className="term-btn" type="submit" aria-label={ui("Add ticker")} title={ui("Add ticker")}>+</button>
      </form>
      {watchlist.length > 0 ? <DataStatus hasData={data.length > 0} loading={isLoading} fetching={isFetching} error={error} stale={data.some(quote => quote.stale)} updatedAt={Math.min(...data.map(quote => Date.parse(quote.retrievedAt ?? "")).filter(Number.isFinite))} onRefresh={refetch} /> : <p className="p-2 dim">{ui("Your watchlist is empty. Add a symbol above.")}</p>}
      <table className="data-table">
        <thead>
          <tr><th>{ui("Sym")}</th><th>{ui("Last")}</th><th>{ui("Chg%")}</th><th>{ui("Vol")}</th><th>{ui("Actions")}</th></tr>
        </thead>
        <tbody>
          {watchlist.map((sym) => {
            const q = data.find((d) => d.symbol === sym);
            return (
              <tr key={sym} className={activeSymbol === sym ? "watchlist-active" : ""} onClick={() => setActiveSymbol(sym)}>
                <td className="font-bold"><button aria-label={ui("Select {symbol}", { symbol: sym })} aria-pressed={activeSymbol === sym} className="amber watchlist-symbol" onClick={e => { e.stopPropagation(); setActiveSymbol(sym); }}>{sym}</button></td>
                <td title={quoteQuality(q) ? ui(quoteQuality(q)!) : ui("Retrieved {time}; indicative feed", { time: q?.retrievedAt ? new Date(q.retrievedAt).toLocaleString(locale) : ui("unknown") })}><Flash value={q?.price}>{fmt(q?.price)}</Flash>{quoteQuality(q)&&<span className="amber"> ⚠</span>}</td>
                <td className={pctClass(q?.changePercent)}>
                  <Flash value={q?.changePercent}>{fmt(q?.changePercent)}%</Flash>
                </td>
                <td>{fmtBig(q?.volume)}</td>
                <td>
                  <button className="term-btn" aria-label={ui("Research {symbol}", { symbol: sym })} onClick={e => { e.stopPropagation(); useTerminal.getState().openResearch(sym); }}>{ui("Research")}</button>{" "}
                  <button
                    aria-label={ui("Remove {symbol} from watchlist", { symbol: sym })}
                    title={ui("Remove {symbol} from watchlist", { symbol: sym })}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFromWatchlist(sym);
                    }}
                    className="dim hover:text-[var(--down)]"
                  >
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
