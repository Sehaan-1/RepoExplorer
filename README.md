<div align="center">

<img src="public/repo-explorer-logo.svg" alt="RepoExplorer" width="96" />

# RepoExplorer

[![GitHub](https://img.shields.io/badge/GitHub-Sehaan--1%2FRepoExplorer-0C3A78?style=flat&logo=github)](https://github.com/Sehaan-1/RepoExplorer)
[![License](https://img.shields.io/badge/License-GPLv3-0C3A78?style=flat)](LICENSE)
[![Theme](https://img.shields.io/badge/Theme-Horizon-0C3A78?style=flat&labelColor=0A0D14)](#design-system--horizon)
[![Backend](https://img.shields.io/badge/Backend-None-2F8FD8?style=flat&labelColor=0A0D14)](#architecture)

**Turn any GitHub organization into an interactive intelligence dashboard — repositories, contributor networks, activity trends, risk metrics, and governance health — entirely in your browser.**

</div>

---

## What it's for

- **Maintainers & org admins** triage risk: bus factor, single points of failure, dead issues, zombie PRs, license gaps.
- **Contributors** find active, healthy projects and see who really builds them.
- **Analysts & auditors** compare portfolios across multiple orgs — velocity, tech-stack mix, growth timeline — and share a snapshot URL.

There is no server, no account, and no install step: a static bundle talks straight to GitHub's APIs. An optional Personal Access Token raises the quota to 5,000 req/hr and unlocks private-repo visibility.

## Feature tour

| Surface | What you get |
| --- | --- |
| **Overview** | Org stats, creation timeline (month/year), tech-stack mix, coverage badges |
| **Repositories** | Virtualized sortable table, live filter, activity classification, health & bus-factor, CSV export |
| **Contributors** | Leaderboards, cross-repo connector & cross-org detection, Markdown profile reports |
| **Network** | D3 force graph of contributor ↔ repository collaboration |
| **Analytics** | Issue/PR velocity, acceptance rate, merge-time trends |
| **Governance** | Dead issues, zombie PRs, stale-issue ratio, license gaps |
| **Everywhere** | Night/paper themes, shareable analysis URLs, learn mode |

## Demo

A ~20 second walkthrough of the core flow in the Horizon theme: load an organization,
filter the virtualized repository table, open the D3 contributor network, and toggle
between the night and paper themes.

![RepoExplorer walkthrough](docs/demo-walkthrough.gif)

For a slower, full-product tour (1:47, 1600×1000 H.264), watch
[demo-walkthrough.mp4](docs/demo-walkthrough.mp4): loading an organization,
filtering and sorting repositories, opening a contributor profile, exploring the
D3 network, loading issue/PR analytics, running a governance audit, and switching
to the paper theme.

## Quick start

**Prerequisite:** Node.js `^20.19.0` or `>=22.12.0` (Node 22 in CI), with npm.

```bash
git clone https://github.com/Sehaan-1/RepoExplorer.git
cd RepoExplorer
npm install
npm run dev          # → http://localhost:5173
```

| Task | Command |
| --- | --- |
| Development server | `npm run dev` |
| Production build | `npm run build` |
| Unit & component tests | `npm test -- --run` |
| End-to-end (Playwright) | `npm run test:e2e` |
| Lint / types | `npm run lint` · `npm run typecheck` |
| GraphQL codegen | `npm run codegen` |

## Architecture

RepoExplorer is a static SPA with three layers in the browser — UI, state, services — and
GitHub itself as the only backend. Nothing is proxied, stored server-side, or required
outside the tab.

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#0A0D14","primaryColor":"#0C3A78","primaryTextColor":"#F6F1E4","primaryBorderColor":"#2F8FD8","lineColor":"#2F8FD8","clusterBkg":"#0F1626","clusterBorder":"#24334E","edgeLabelBackground":"#0A0D14","fontFamily":"IBM Plex Mono, monospace","fontSize":"13px"}}}%%
flowchart TD
    subgraph BROWSER["BROWSER · static bundle · zero backend"]
        subgraph UI["UI — React 18 · Vite · Tailwind · Horizon theme"]
            NAV["Navbar · night/paper toggle"]
            VIEWS["Overview · Repositories · Contributors<br/>Network · Analytics · Governance"]
        end
        subgraph LOGIC["State & logic"]
            CTX["AppContext<br/>orgs · analysis · rate limit"]
            HOOKS["Sort · filter · virtualization"]
        end
        subgraph SVC["Services"]
            GQL["GraphQL client<br/>typed codegen operations"]
            REST["REST client<br/>anonymous · contributors · PAT check"]
            MODEL["Analytics model<br/>health · bus factor · trends"]
            IDB[("IndexedDB<br/>1h fresh · 24h SWR")]
            LS[("localStorage<br/>PAT · theme · recents")]
        end
    end
    subgraph GH["GITHUB"]
        GQLAPI(["GraphQL v4"])
        RESTAPI(["REST"])
    end

    VIEWS --> CTX
    CTX --> HOOKS
    CTX --> GQL
    CTX --> REST
    GQL --> GQLAPI
    REST --> RESTAPI
    GQLAPI --> MODEL
    RESTAPI --> MODEL
    MODEL --> IDB
    IDB -- "cache hit, fresh" --> CTX
    LS -- "PAT · theme" --> CTX
    MODEL -- "derived metrics" --> VIEWS
```

The same flow seen from the data side — cache first, authenticated batching second,
and honest coverage reporting when an endpoint fails or hits a cap:

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#0A0D14","primaryColor":"#0C3A78","primaryTextColor":"#F6F1E4","primaryBorderColor":"#2F8FD8","lineColor":"#2F8FD8","clusterBkg":"#0F1626","clusterBorder":"#24334E","edgeLabelBackground":"#0A0D14","fontFamily":"IBM Plex Mono, monospace","fontSize":"13px"}}}%%
flowchart LR
    IN["Org chips"] --> FRESH{"IndexedDB<br/>fresh within 1h?"}
    FRESH -- yes --> RENDER["Render analysis<br/>zero requests"]
    FRESH -- stale --> SWR["Serve stale + deduped refresh"] --> RENDER
    FRESH -- miss --> PAT{"PAT present?"}
    PAT -- yes --> QB["GraphQL batched queries<br/>5,000 req/hr"]
    PAT -- no --> RB["REST sampling<br/>60 req/hr anon"]
    QB --> NORM["Normalize · paginate with caps"]
    RB --> NORM
    NORM --> MODEL["Build analytics model"]
    MODEL --> STORE[("Cache write<br/>fingerprint-partitioned")]
    STORE --> RENDER
    NORM -- "endpoint failed or capped" --> PARTIAL["Partial-analysis badge<br/>completed / total per resource"]
    PARTIAL --> RENDER
```

### Data layer & cache

- **Typed GraphQL** (codegen operations) for org metadata, repositories, issues and PRs when a PAT is present; anonymous requests fall back to public REST.
- **Contributors always use REST** — GraphQL has no equivalent for repository-wide contribution counts, and commit-history sampling would misrepresent health metrics.
- Cache entries are partitioned by a SHA-256 credential fingerprint (never the raw PAT). Fresh entries skip the network; stale entries serve immediately while a deduplicated background refresh updates the cache.
- Refresh errors surface as `org-data-error` events and never replace usable stale data; cache misses return explicit rate-limit/HTTP/network codes.
- Run `npm run codegen` after changing GraphQL documents, then `npm run typecheck` for the strict TypeScript data layer.

## Data coverage & partial results

RepoExplorer analyzes live API responses; it is not a historical archive. Paginated
requests fetch 100 entries per page and stop at these safety caps:

| Resource | Anonymous | Authenticated |
| --- | ---: | ---: |
| Repositories per organization | 5 pages / 500 | 100 pages / 10,000 |
| Contributors per analyzed repository | 1 page / 100 | 10 pages / 1,000 |
| Issues per analyzed repository | 1 page / 100 | 10 pages / 1,000 |
| Pull requests per analyzed repository | 1 page / 100 | 10 pages / 1,000 |

- **Anonymous mode** loads at most 500 repositories per org and deep-dives only the top 10 (ranked by stars, forks, watchers, recency) — metrics describe that sample.
- **Authenticated mode** attempts every loaded repository visible to the PAT; caps still apply.
- **Failures reduce coverage:** rate limits, permissions, deleted resources, or network errors skip remaining requests; successful responses stay usable when a partial model can be built.
- **Coverage is surfaced, never hidden:** anonymous runs are marked **Standard Analysis**; affected pages show **Partial analysis** with per-resource completed/total badges. An authenticated analysis is "complete" only when every relevant endpoint finished cleanly.

## Security model

RepoExplorer has no backend. A PAT lives in `localStorage` and is sent only to
`https://api.github.com`. Browser storage is not a vault: same-origin scripts,
extensions, shared profiles, or a compromised device can read it, and cache TTLs
(1h fresh / 24h stale) are not secure deletion. Fingerprint partitioning prevents
cross-context reuse inside the app — it is not encryption.

- Use a **fine-grained, read-only** PAT with the shortest practical expiration and minimal repository scope; revoke it in GitHub when done.
- Deleting the PAT removes it from `localStorage` but does **not** revoke it on GitHub or erase cached private data.
- On a shared device, wipe both: **Settings → GitHub Authentication → Delete**, then **Settings → Data Cache → Clear All**.

## Design system — Horizon

The UI speaks in one palette: a liquid 4-stop gradient, 180°, from night ink to paper sand.

| Stop | Hex | RGB | Role |
| --- | --- | --- | --- |
| 0% | `#0A0D14` | 10 · 13 · 20 | Night canvas, ink, text on accent |
| 33% | `#0C3A78` | 12 · 58 · 120 | Deep horizon — paper-theme accent |
| 67% | `#2F8FD8` | 47 · 143 · 216 | Azure — links, focus, charts |
| 100% | `#EFC794` | 239 · 199 · 148 | Paper sand — night-theme accent, hero |

- **Type:** Space Grotesk for display numerals and headings, IBM Plex Mono for micro-labels, tables, and buttons — both self-hosted.
- **Themes:** *night* (ink canvas, sand accent) and *paper* (sand canvas, deep-blue accent), persisted across sessions; semantic status colors retuned per theme.
- **Texture:** a liquid gradient canvas with 2px dither grain inside the folder-paper artwork; folder-radius cards and hairline borders.
- **Accessibility:** `color-scheme`, `accent-color`, themed scrollbars/selection, visible focus rings, `prefers-reduced-motion` and forced-colors support, contrast-checked token pairs.

## Testing & quality

| Layer | Tool | Command | Covers |
| --- | --- | --- | --- |
| Unit & component | Vitest + React Testing Library | `npm test -- --run` | Bus-factor/risk scoring, GraphQL mappers, design-token primitives (30 files, 213 tests) |
| End-to-end | Playwright (Chromium) | `npm run test:e2e` | Org load → virtualized search/sort → D3 network → theme toggle, mocked fixtures |
| Types | TypeScript | `npm run typecheck` | `tsc --noEmit` |
| Lint | ESLint | `npm run lint` | Zero-warning gate |

Playwright runs against the production preview with all GitHub traffic mocked, so CI is
deterministic and token-free. `.github/workflows/ci.yml` runs typecheck, lint, Vitest,
`vite build`, and Playwright on every push and PR to `main`. Demo assets are regenerated
with the harness in `scripts/` (`record-demo.cjs`, `render-og.cjs`, `shoot.cjs`).

## Deployment

- **Vercel:** import the repository; the included [`vercel.json`](vercel.json) sets the Vite preset, `dist` output, and SPA rewrites.
- **GitHub Pages:** `.github/workflows/deploy.yml` builds with `VITE_BASE_PATH` and publishes via `actions/deploy-pages`.

Both serve the same static bundle; there is no backend to operate.

## License

Licensed under the **GNU General Public License v3.0**. See [LICENSE](LICENSE) for details.