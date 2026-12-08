<div align="center">

# OpenTerminal

**A Terminal‑style workspace for the rest of us — built entirely on free, public market data.**

Dark. Dense. Keyboard‑driven. Zero paid API keys, zero subscriptions.

[![Stack](https://img.shields.io/badge/stack-Next.js%20%2B%20Express%20%2B%20TypeScript-orange)](#tech-stack)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](#license)
[![No API Key Required](https://img.shields.io/badge/data-no%20API%20key%20required-brightgreen)](#data-sources)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-ff69b4.svg)](#contributing)

<a href="https://trendshift.io/repositories/215916?utm_source=trendshift-badge&utm_medium=badge&utm_campaign=badge-trendshift-215916" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/trendshift/repositories/215916/daily?language=TypeScript" alt="ErTasselli%2FOpenTerminal | Trendshift" width="250" height="55"/></a>

<br/>

<img src="docs/screenshots/dashboard.png" alt="OpenTerminal dashboard — live chart, quote panel, watchlist, news and macro indexes" width="100%" />

<sub>⭐ If this is useful to you, consider starring the repo — it genuinely helps other people find it.</sub>

</div>

<br/>

## Why OpenTerminal?

Real trading terminals cost **$2,000+ a month**. Most retail dashboards either lock the good stuff behind a paywall or run on a single flaky data source that breaks the moment you actually need it.

OpenTerminal takes a different approach: it stitches together several **free, publicly documented (or reverse‑engineered but widely used) market data endpoints** — the same ones that power major finance sites' own front ends — into one fast, keyboard‑first, widget‑based dashboard that runs entirely on your machine. Every data endpoint has an automatic fallback chain, so a single provider hiccup never takes the whole app down.

No signup. No credit card. No rate‑limited demo tier. Clone it, `npm install`, and you have a live terminal in under a minute.

<br/>

## ✨ Features

- **Connected research review** — reviewed change snapshots, chart event markers, a research inbox with iPhone offline capture/share extension, compound alerts, immutable forecast scorecards and weekly portfolio reports. [Workflow guide and limits](docs/research-workflow-suite.md).

- **Simple and professional interfaces** — switch between a focused home/watchlist/holdings experience and the full terminal. Save named page layouts with sidebar and visibility choices, optionally including appearance. Install the mobile web app on your Home Screen with a public offline fallback. [UI and mobile guide](docs/ui-modes-mobile.md).
- **Native iOS companion** — SwiftUI iPhone/iPad app with Keychain device login, shared watchlists, holdings, price alerts and trigger history, charts, research notes and optional APNs delivery. [Xcode project and setup](ios/README.md).
- **Mac Studio backend** — repo-local database/config/logs/backups, a double-click control menu, local-only access, optional login startup, and private HTTPS access from home or cellular through Tailscale. [Deployment guide](docs/mac-studio.md).

- **Workflow recovery and coverage** — persistent research drafts, optional UI preference sync, scheduled backups and complete migration, broader TODAY coverage, combined account exposure and technical-signal catch-up. [Usage and limits](docs/workflow-reliability.md).

- **Connected research and validation** — per-stock timelines and record links, private research search, peer fundamentals, thesis evidence monitors, account reconciliation, portfolio risk policies, option holdings and rolling sample-out strategy validation. [Usage and limits](docs/round-5.md).

- **Daily research and review** — TODAY workbench, versioned historical datasets, DCF and reverse DCF valuation, portfolio correlation/stress, independent paper trading, multicurrency consolidation, SEC paragraph reading/comparison and earnings thesis archives. [Panel guide and limits](docs/round-4.md).

- **Research workflow extensions** — grouped technical signals, versioned investment theses, trade reviews, rebalance simulations, SEC filing tracking, a background Web Push notification center, daily screener changes, and price-only strategy backtests with daily replay. [Setup, usage and limits](docs/round-3.md).

- 🔎 **Unified stock research** — open a symbol from watchlists, portfolios, news or command search; review charts, financials, events and notes, then create a symbol-bound alert. [Guide](docs/research-sync-mobile.md).
- 🔄 **Reviewed sync and version recovery** — preview changes, sync selected workspaces, and restore one of the last ten server snapshots. [Guide](docs/research-sync-mobile.md#reviewed-device-sync).
- 📱 **Mobile navigation** — holdings, alerts and events at your fingertips; single-column workspaces preserve desktop layouts. Search features and workspaces with Cmd/Ctrl+K. [Guide](docs/research-sync-mobile.md#desktop-and-phone).

- 🔔 **Price alerts** — persistent price/daily-change thresholds, pause/rearm controls, trigger history, in-app delivery and opt-in desktop notifications; checks run while the API is active. [Usage and limits](docs/price-alerts.md).
- ✏️ **Chart tools** — saved horizontal/trend lines with undo/delete controls, plus normalized overlays for the chart symbol and up to three comparison assets. [Usage](docs/chart-tools.md).
- 📄 **Trade CSV** — import from PORTFOLIO with column mapping, preview, duplicate detection and atomic ledger validation; export canonical CSV. Up to 512 KB / 5000 rows per import.
- 📡 **Data quality panel** — inspect watchlist retrieval age, provider observation times, stale fallbacks and request counters. Portfolio totals withhold incomplete valuations.
- 🖥️ **Widget-based workspace** — drag, resize, add, and remove panels (`react-grid-layout`); your layout is saved locally and restored on reload
- 🗞️ **Personal briefings** — watchlist movers, recent headlines, upcoming earnings and economic events; save historical snapshots and export text without an AI key.
- 🧮 **Options strategy builder** — editable multi-leg expiration payoffs, vertical/straddle/covered-call templates, break-even points and explicit unlimited-risk bounds; save scenarios to the journal.
- 💼 **Portfolio analytics** — record funding, dividends and splits; view cash-inclusive NAV, time-weighted returns, SPY price comparison, drawdown, holdings contribution and sector exposure. Long-only USD; incomplete funding or data is flagged.
- 📝 **Research journal** — save and edit per-symbol research/trade notes in the selected database, attach images, filter entries, and capture charts directly into the journal. Edits made while saving remain as a draft. Concurrent edits require reviewing the saved entry before replacing it, or keeping your draft as a new entry. Older local edit drafts also require this review; journal update API calls must include the `version` returned by the latest read. Restoring a backup invalidates earlier edit versions.
- 🧾 **Company financials** — quarterly/annual US GAAP statements from [SEC Company Facts](https://www.sec.gov/search-filings/edgar-application-programming-interfaces), with revenue growth, cash flow, margins and filing links.
- 📊 **Asset comparison** — compare 2–5 symbols on common dates, normalized to 100, with returns, drawdown and daily-sample volatility.
- 🗂️ **Multiple workspaces** — create named layouts from daily-market, research, options, or blank presets; switch, rename, duplicate, and import/export JSON. Existing layouts migrate automatically.
- ⌘K **global command palette** — instantly search stocks, ETFs, and crypto and jump straight to them
- 📈 **Professional charting** (via [`lightweight-charts`](https://github.com/tradingview/lightweight-charts)) — candlesticks, bars, line, area, volume, 8 timeframes (1D → MAX), and SMA / EMA / VWAP / Bollinger Bands / RSI / MACD indicators, each with a live hover legend showing OHLC, volume, and every active indicator's value under your cursor
- 💹 **Quote panel** — last / bid / ask / OHLC, volume, market cap, P/E, EPS, dividend yield, 52‑week range, beta, shares outstanding
- 📰 **News feed** — aggregated and de‑duplicated from multiple RSS sources, per‑symbol or global
- 🔎 **Full‑market screener** — filter by sector, market cap, % change, and volume across the entire US equity market, sortable on every column
- 🗺️ **Live sector heatmap** — treemap sized by market cap, colored by daily % change, refreshing every few seconds
- ⛓️ **Options chain** — calls and puts side‑by‑side with strike, bid/ask, volume, open interest, and ITM highlighting; optional Black-Scholes Greeks with editable assumptions and labeled provider/midpoint/user IV. [Usage and model limits](docs/option-greeks.md).
- 🪙 **Crypto board** — top assets with 7‑day sparklines, BTC/ETH dominance, and full OHLCV charting for any listed coin
- 🏦 **Macro dashboard** — live US Treasury yield curve, VIX, and major index/commodity proxies
- 💼 **Portfolio tracker** — log buy/sell transactions, track average cost, realized & unrealized P&L (persisted in the selected database)
- 📅 **Calendar** — economic events (Fed, ECB, CPI, NFP and more) with consensus forecast, previous reading and, for the major US/EU releases, the actual outcome; plus a per‑watchlist earnings calendar with click‑through history showing forecast vs. actual EPS for the last several quarters and the stock's next‑day price move
- 🤖 **AI research assistant** (optional) — server-collected quotes, SEC financials and headlines with numbered source citations and inspectable data; personal notes/holdings are opt-in. Source preview works without an AI key.
- ⚡ **Near real‑time updates** — quotes and indexes refresh every second with a subtle flash on change, so you always know what just moved
- ⌨️ **Keyboard shortcuts** everywhere — `⌘K` to search, `⌥1`–`⌥9` to add any widget

<br/>

## 📸 A closer look

### Charting

Candlesticks, bars, line, or area — 8 timeframes, six technical indicators, and a live legend under your cursor showing OHLC, volume, and every active indicator's value for the candle you're pointing at.

<img src="docs/screenshots/chart.png" alt="Candlestick chart with SMA/RSI/MACD indicators and hover legend" width="100%" />

<br/>

### Live sector heatmap

The whole US equity market as a treemap — sized by market cap, colored by daily % change, refreshing every few seconds so nothing you're watching ever goes stale.

<img src="docs/screenshots/heatmap.png" alt="Live sector heatmap of the US equity market" width="100%" />

<br/>

### Crypto

Top assets with 7‑day sparklines and BTC/ETH dominance — click through to full OHLCV candlestick charting for any listed coin, same charting engine as stocks.

<img src="docs/screenshots/crypto.png" alt="Crypto board with sparklines and dominance" width="100%" />

<br/>

### News

Headlines aggregated and de‑duplicated across multiple sources, filterable per‑symbol or global, so you're never digging through five tabs to catch up.

<img src="docs/screenshots/news.png" alt="Per-symbol and global news feed, aggregated and de-duplicated" width="100%" />

<br/>

## 🗂️ Data sources

No paid API, no keys, and no single point of failure — every endpoint has a fallback chain, and results are cached with a stale‑while‑revalidate strategy so a temporary outage never blanks out the UI.

| Data | Primary source | Fallback |
|---|---|---|
| Quotes (stocks/ETFs) | Nasdaq public quote API | Yahoo Finance → Stooq |
| Fundamentals (P/E, EPS, beta, div yield) | TradingView scanner API | — |
| Historical candles | Nasdaq chart API | Yahoo Finance → Stooq |
| Symbol search | TradingView symbol search | Yahoo Finance |
| Full‑market screener / heatmap | TradingView scanner API (live, whole US market) | — |
| Options chain | Nasdaq option‑chain API | Yahoo Finance |
| News | Yahoo Finance RSS | Google News RSS |
| Crypto quotes & board | CoinGecko | Binance public API |
| Crypto candles | Binance public API (klines) | — |
| Macro (Treasury yields, VIX) | FRED (Federal Reserve) | — |
| Economic calendar (schedule, forecast, previous) | Forex Factory public feed | — |
| Economic calendar (actual — Fed / ECB / CPI / NFP only) | FRED (Federal Reserve) | — |
| Earnings calendar (next/last date, EPS estimate) | TradingView scanner API | — |
| Earnings history (forecast vs. actual, surprise %) | Nasdaq earnings‑surprise API | — |

> ⚠️ These are public endpoints, not officially licensed data feeds — treat prices as delayed/indicative, not execution‑grade. See [`server/src/providers/`](server/src/providers) — each provider is a small, isolated module, so swapping or adding a data source is a 30‑minute job.

<br/>

## 🚀 Quick start

Requires Node.js 22.12 or newer.

```bash
git clone https://github.com/ErTasselli/openterminal.git
cd openterminal
npm install
npm run dev
```

- Web UI → **http://localhost:3000**
- API health → **http://localhost:4000/api/status**

Open the web UI and sign in. Set WEB_PASSWORD (12+ characters) and WEB_SESSION_SECRET (32+ characters), or use a strong API_KEY as the owner password and signing key. Without API_KEY, the generated key is saved in data/.api-key. The private API still uses a server-to-server key; browsers receive only an HttpOnly, SameSite session cookie.

### Optional: AI assistant

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npm run dev
```

Without a key, all other features and **Preview sources** still work; model-backed answers show an unavailable message. Enable **My notes** or **My portfolio** only when you want that data included in requests to the configured AI provider. Changing personal-data selections starts a fresh conversation.

See [the feature guide](docs/feature-progress.md#using-the-features) for workspaces, comparison, financials, journals, portfolio analytics, option strategies and personal briefings.

Two optional knobs for the assistant, both standard for the Anthropic SDK:

- `ANTHROPIC_BASE_URL` — point the assistant at an Anthropic-compatible endpoint (a self-hosted gateway, an EU-hosted relay, etc.) instead of api.anthropic.com.
- `ANTHROPIC_MODEL` — override the model sent in requests (default: `claude-opus-4-8`). Required when the endpoint behind `ANTHROPIC_BASE_URL` serves models under different ids.

### Optional: PostgreSQL

SQLite is the default. Set `DATABASE_URL` on the API to use PostgreSQL for server-side data. [Setup, Docker and SQLite import instructions](docs/postgresql.md) include the `db:migrate` command; existing data is not moved automatically.

### Web sign-in

Web pages and every proxied API request require a signed 12-hour owner session. Set `WEB_PASSWORD` and `WEB_SESSION_SECRET` on the web process; changing either invalidates existing sessions. Local default credentials come from `data/.api-key`. For HTTPS/reverse-proxy deployment, set `WEB_ORIGIN` to the public origin. Mutations require that Origin header, and login attempts are limited to 10 per minute per web process. `WEB_AUTH_DISABLED=1` is an explicit opt-out for isolated development only. This is a single-owner terminal; data is shared across that owner's sessions.

### Security defaults

- The API binds to `127.0.0.1` and only accepts browser requests from `http://localhost:3000` by default — nothing else on your network can reach it out of the box.
- The portfolio and AI endpoints require a shared secret. If you don't set `API_KEY` yourself, the API generates one on first run and saves it to `data/.api-key`; the bundled web app reads that file automatically, so local dev stays zero-config.
- To expose this beyond your own machine, set `API_HOST=0.0.0.0`, `API_KEY=<a-strong-secret>` (on both the api and web processes), and `WEB_ORIGIN=<your actual origin>` explicitly. Don't do this without also keeping dependencies patched — see [Known limitations](#known-limitations) below.
- The `/api/ai` rate limit (10 req/min) keys on `req.ip`. Calls made through the bundled web proxy all arrive from that proxy's own address, so by default every caller sharing it shares one bucket. If you're serving more than one real user through it, set `TRUST_PROXY=1` on the api process **only if** you also run your own reverse proxy in front of the web service that sets `X-Forwarded-For` from the real client and doesn't let visitors set it themselves — otherwise a caller can forge that header to dodge the limit.

<br/>

## 🐳 Docker

```bash
docker compose up --build
```

Server data persists in the `terminal-data` volume by default (SQLite, WAL mode). For PostgreSQL, use the [Compose override and migration guide](docs/postgresql.md). Ports are published on `127.0.0.1` only by default; see [Security defaults](#security-defaults) to expose it deliberately.

<br/>

## 🧱 Tech stack

| Layer | Stack |
|---|---|
| Frontend | Next.js 15 · React 19 · TypeScript · Tailwind CSS 4 · Zustand · TanStack Query |
| Charts | `lightweight-charts` (candles/indicators) · D3 (heatmap treemap) · Recharts (yield curve) |
| Backend | Node.js · Express · TypeScript |
| Database | SQLite (`better-sqlite3`, WAL mode), or optional PostgreSQL (`pg`) |
| AI | Anthropic Claude (optional) |

<br/>

## 📁 Project structure

```
├── server/                  # Express + TypeScript API
│   └── src/
│       ├── providers/       # nasdaq, tradingview, yahoo, stooq, fred, econcalendar, coingecko, binance, news
│       ├── routes/          # market, portfolio, ai
│       ├── cache.ts         # TTL cache with stale-while-revalidate fallback
│       └── db.ts            # SQLite (better-sqlite3, WAL)
└── web/                      # Next.js 15 + React 19 + Tailwind 4
    ├── components/           # TopBar, Sidebar, Workspace, CommandPalette
    ├── components/widgets/   # Chart, Quote, Watchlist, News, Screener, Heatmap, Crypto, Options, Macro, Portfolio, Calendar, AI
    ├── lib/                  # API client, technical indicators
    └── store/                # Zustand store (workspace layout, persisted)
```

Run tests with `npm test` (Vitest, no network calls). CI runs on every push — see [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

<br/>

## 🗺️ Roadmap

- [x] Chart drawing tools & multi‑asset comparison overlay
- [x] Black‑Scholes Greeks on the options chain
- [x] Price alerts with desktop notifications
- [x] PostgreSQL as an alternative to SQLite

Have an idea? [Open an issue](../../issues) — contributions are very welcome.

<br/>

## 🤝 Contributing

Pull requests are welcome, especially:
- New or more resilient data providers (`server/src/providers/`)
- New widgets (`web/components/widgets/`)
- Bug fixes and UI polish

Please open an issue first for anything non‑trivial so we can align on approach before you invest the time.

<br/>

## Known limitations

- Dependency advisories are checked with `npm audit` in CI. The maintenance update currently reports zero advisories, including development dependencies. Patched transitive PostCSS and qs versions are enforced by root overrides; keep the lockfile committed and use `npm ci` for repeatable installs.
- If you deploy behind a reverse proxy or load balancer, set `API_HOST`/`WEB_ORIGIN` to match, and terminate TLS in front of it — this project doesn't handle HTTPS itself.

<br/>

## ⚖️ Disclaimer

For personal and educational use only. Market data comes from public endpoints and may be delayed, incomplete, or occasionally wrong — **do not use this for real investment decisions**.

This project is not affiliated with, endorsed by, or sponsored by any of the data providers it connects to. It does not host or redistribute data to third parties — it's source code you run yourself, fetching data directly from the provider. Respect the terms of service of the underlying data providers; most free sources are licensed for personal/research use only and prohibit commercial redistribution.

## License

[MIT](LICENSE)

<br/>

<div align="center">

**star the repo** ⭐ — it's the best way to support the project.

</div>

### Server backups and migrations

Open BACKUP to download a private JSON snapshot (32 MB / 50000 rows maximum). Restore validates the checksum and schema before replacing server records in one transaction; type RESTORE to confirm. Keep a separate offline backup before restoring. Secrets and browser workspaces are excluded. SQLite and PostgreSQL apply numbered schema migrations automatically at startup and reject a database newer than the running application. Use native database backup tools for larger installations.

Watchlist groups and screener presets can be saved, loaded, renamed and deleted from their panels. Up to 20 of each are retained on this browser; groups capture up to 200 symbols and screener presets include filters and sort order. Saving with an existing selection updates that saved item.

### Device sync

DEVICE SYNC previews every upload/download before confirmation. Transfer an entire snapshot or upsert selected workspaces while keeping other destination data. Review changed fields, explicitly confirm replacements, and recover one of the last ten server versions. Concurrent changes invalidate previews. Includes workspaces, saved lists/presets and drawings; excludes deployment secrets, sessions and notification permissions. Server portfolios and journals already share the database. This remains a single-owner deployment. [Scope, history and limits](docs/research-sync-mobile.md#reviewed-device-sync).

### Repeating alerts and scheduled briefings

ALERTS supports price, daily percentage change and volume conditions. Set repeat cooldown to 0 for a one-shot rule, or 60–86400 seconds for repeating notifications while the condition remains met. Each trigger is persisted atomically; stale fallback quotes never trigger a rule.

SCHEDULES generates source-based reports into MY BRIEFING history while the API is running. Configure 1–12 symbols, local time, IANA timezone and calendar weekdays (including exchange holidays). Up to ten schedules are supported. A missed time catches up later on the same local date; older dates are not backfilled. Database claims prevent duplicate reports, failed runs retry up to three times with a delay, and abandoned claims become eligible after five minutes. Pause/resume or delete schedules in the panel. No external email/webhook is sent and no paid AI generation is used.

### Strategy risk scenarios

STRATEGY now aggregates signed position delta, gamma, theta, vega and rho across stock and standard option legs. Set common IV, continuous rate/dividend yield, spot and expiration assumptions, then vary spot, volatility and calendar days. The grid reports modeled P&L relative to entry premiums and uses intrinsic value after expiration. Save the complete assumptions, legs and scenario results to the journal. These are European Black–Scholes estimates; early assignment, margin, discrete dividends, fees and volatility skew are excluded.

### Holdings event center

HOLDING EVENTS combines expected earnings for up to 30 symbols (held names first) with high/medium impact macro events. Select a portfolio and optionally include the workspace watchlist. Related shares, fresh USD market values and cash-excluded portfolio weights are shown; incomplete valuations suppress all weights. Export the visible events as an iCalendar file with an optional 24-hour reminder, then import it into your calendar application.

Earnings sessions are unverified and exported as all-day dates. The economic source covers the current week, even when the 30-day view is selected. Missing provider data is reported rather than inferred. The latest 20 recorded dividend/split entries are historical only; upcoming corporate-action dates are unavailable. The event center supports up to 200 open holdings and 50000 trades/events per selected portfolio.

### Research workflow

Shared opportunity cards, explicit research-change checkpoints, on-demand weekly reviews, and immutable earnings expectations with SEC fiscal-period comparisons are available from company research. Opportunity and decision reviews appear in Today. The mobile inbox keeps local drafts for manual upload and lets you organize captures into research notes or opportunity cards. See [the research workflow guide](docs/research-workflow.md) for entry points, retention, source matching, and mobile support.
