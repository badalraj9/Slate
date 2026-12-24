<div align="center">

<img src="docs/assets/slate-banner.png" alt="Slate — Local-first visual board for humans and AI agent swarms" width="100%" />

<br />

[![MCP](https://img.shields.io/badge/MCP-Stdio%20Server-8961ed?style=flat-square)](src/server/mcp.ts)
[![React Flow](https://img.shields.io/badge/Canvas-React%20Flow%2012-141318?style=flat-square)](src/ui/App.tsx)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-3178c6?style=flat-square)](tsconfig.json)
[![Local-First](https://img.shields.io/badge/Storage-Local--First%20JSON-3b6e61?style=flat-square)](#architecture)
[![Tests](https://img.shields.io/badge/Tests-Vitest-6e9f18?style=flat-square)](#project-structure--tests)

**A local-first visual board shared between you and AI agents over MCP.**<br />
One JSON graph is the source of truth: the browser draws it, agents inspect and propose diffs against it, and nothing runs as a remote service.

[Quick Start](#quick-start) · [Features](#features) · [MCP Tools](#mcp-tools) · [Swarm Benchmarks](#swarm-benchmarks) · [Architecture](#architecture) · [Roadmap](#roadmap)

</div>

---

## Showcase

### Live Slate Workspace

<img src="docs/assets/app-live.png" alt="Live Slate UI showing the Studio / brand-dir board with embedded watch photography, floating dock, Draft version pill, and open Review drawer" width="100%" />

*Running Slate UI on `Studio / brand-dir` — light dot-grid canvas, embedded assets, floating tool dock, `Draft` version pill, and the open **Review** drawer with per-proposal `Accept ✓ / Revert ✗` controls.*

### Multi-Agent & Telemetry Renders

*Generated directly from the repository's live `.agent-board/` graphs, `.strata-bench/` telemetry, and `.conflict-bench/report.json` logs.*

| | |
| :---: | :---: |
| <img src="docs/assets/showcase-kinetic-board.png" alt="KINETIC single-board multi-agent showcase" width="100%" /> | <img src="docs/assets/showcase-multiboard-calder.png" alt="Multi-board project spread showing brand-dir and master hub" width="100%" /> |
| **Single-board swarm (`idea/default`)** — 7 agents, 51 nodes, 4 real JPEGs, and a reviewer verdict strip in one graph. | **Multi-board isolation** — separate domain boards (`brand-dir`, `ui-design`, `data-api`, …) linked from a master hub via board portals. |
| <img src="docs/assets/showcase-strata-ui.png" alt="STRATA st-ui board with design mockups and swarm metrics" width="100%" /> | <img src="docs/assets/showcase-conflict-safety.png" alt="Measured performance and T1-T6 concurrency audit dashboard" width="100%" /> |
| **Design system + telemetry (`st-ui`)** — 35 nodes, 2 JPG + 2 SVG mockups, paired with `.strata-bench/` call metrics. | **Measured performance & safety** — `--lean` vs `full` schema bytes, warm call latencies, 8-way contention, and honest T1–T6 audit results. |

---

## Why Slate?

Most diagram tools treat AI as a one-shot generator that overwrites the canvas. Most agent tools treat visuals as disposable chat attachments. Slate sits in between:

- **One durable graph, two interfaces.** Your browser reads and writes the exact `.agent-board/` JSON files that MCP agents read and propose against.
- **Review-first by default.** Agents stage dashed ghost proposals with rationales and visual diffs (`Accept ✓` / `Revert ✗`). Even in **Apply** mode, changes are grouped under a scoped `changeId` for selective rollback.
- **Built for multiple agents at once.** Separate boards per domain, per-agent `BOARD_AGENT` attribution, active/listening presence pills, compact paged reads, and atomic lock-serialized JSON writes keep swarms small in context and predictable on disk.
- **Honest scope.** Slate is a local dev-server tool (`vite.config.ts` hosts `/api/*`), not a hosted multiplayer SaaS with auth or CRDTs. Trade-offs and open gaps are documented below in [Swarm Benchmarks](#swarm-benchmarks) and [Roadmap](#roadmap).

---

## Features

- **Multi-Project & Board Library** (`src/server/projects.ts`, `src/server/catalog.ts`, `Library.tsx`) — Organize work into lowercase project slugs with optional icon/color branding (`project.json`). Create, duplicate, rename, star, and archive boards with live thumbnails (`<=180` nodes). Copy, move, or link selected objects across boards within a project.
- **Review vs Apply Modes** — Toggle modes from the UI. In **Review** mode, `propose_change` creates dashed ghost islands, edges, and staged image replacements. In **Apply** mode, changes apply optimistically under one `changeId` with conflict-checked revert. Note: `edit_plan` always stages a review-only proposal even in Apply mode.
- **Manual Versions & Diff Overlay** (`src/server/versions.ts`, `Desk.tsx`) — Commit immutable graph snapshots to `versions/<uuid>.json` with SHA-256 digests and mini-thumbnails. Scrub history read-only, press `V` for a node diff overlay, and restore from a clean draft (requires zero pending proposals).
- **Exports** (`src/ui/export.ts`) — Export the whole board or the current selection (plus descendants of selected frames, excluding folded frame children) as **SVG** (vector), **PNG** (raster), or **PDF** (single-page PDF-1.4 wrapping JPEG q=0.96). Raster output is capped at `8,192 px` longest side, `24 MP` total, max `2x` scale.
- **Auto-Fit & Geometry Validation** (`src/shared/fit.ts`, `src/shared/validate.ts`) — Browser uses canvas font metrics; MCP uses heuristic estimates. `fitLabel` wraps/resizes cards and expands frames. `validate_board` checks broken links, overlaps, containment, text fit risks, obstructions, crossings, and estimated label overlaps. Includes **21 shapes** across 5 families (`Basic`, `Flow`, `Architecture`, `Planning`, `Wireframe`), **6 typefaces** (`Sans`, `Editorial`, `Book`, `Mono`, `Hand`, `Rounded`), **9 card symbols**, **4 route modes** (`auto`, `curve`, `straight`, `elbow`), and magnetic alignment/equal-gap guides (`src/shared/magnet.ts`).
- **`BOARD_AGENT` Attribution & Presence** (`Pulse.tsx`, `Motion.tsx`) — Set `BOARD_AGENT` to label notes, changes, and animated `AgentCursor` pointers. Recent activity shows for `45 s` (`.active-*`, refreshed every `5 s`). Persisted participants are tracked in `.participant-*`. Includes **Follow** mode, **Jump to unread**, and **Replay proposals** (excluding reverted items and manual drawing history).
- **Live SSE Sync & Conversations** (`/api/events`, `slate_sync`) — Filesystem changes stream to the browser over Server-Sent Events (`updated`, `presence`, `pointer`) with `250–500 ms` polling fallback. Keep per-node **Chats** and visual intent labels (`Keep`, `Change`, `Remove`, `Replace`, `Explore`); while an agent holds a `slate_sync` wait (`1–45 s`), the UI shows **Agent listening**.
- **Compact DSLs** (`sketch_plan`, `edit_plan`) — Author multi-node diagrams with `layout` / `flow` / `grid` / `branch` / `mark` and cross-batch `@namespace.name` aliases, or stage relative batch edits (`move`, `resize`, `rename`, `paint`, `fill`, `board`, `remove`, `connect`, `unlink`, `rewire`, `label`, `route`) with `dryRun` previews.
- **`--lean` MCP Mode** — Pass `--lean` to `src/server/mcp.ts` to expose **13** core tools instead of **21**, cutting the `tools/list` schema payload from `18,378 B` to `8,953 B` (**-51.3%**).
- **One-Shot & Session Shell Client** (`scripts/board.mjs`) — Call any tool from a shell without an MCP client, or pass `--session` to keep an in-memory server process open across multiple JSON-array commands.
- **Presentation, Themes & Quiet Mode** (`Commands.tsx`, `Appearance.tsx`) — Present frames (`Glide` / `Fly` / `Cut`), toggle 3 canvas themes (`midnight`, `light` Porcelain, `paper`), insert tables or 3-lane swimlanes, save frames as reusable shape-library templates, press `\` for quiet mode, and adjust button size (`75–115%`) and panel opacity (`0–100%`).

---

## Quick Start

Requires Node.js (20+ recommended).

```bash
npm install
npm run dev           # UI + /api/* middleware at http://localhost:5173
```

Common commands:

```bash
npm test              # Full Vitest suite (includes loopback live test)
npm run test:offline  # Vitest excluding tests/live.test.ts
npm run build         # Type-check (tsc --noEmit) + static Vite build (dist-ui/)
npm run benchmark     # Measure stdio MCP response bytes on a temp graph
npm run codex:board   # Launch Codex CLI with full 21-tool session MCP config
npm run codex:lean    # Launch Codex CLI with lean 13-tool session MCP config
```

Shell client (reads the same `.agent-board/` files, no separate MCP host needed):

```bash
# Single call
node scripts/board.mjs slate_sync '{"since":20,"wait":30}'
npm run --silent sync

# Persistent session (send one JSON array per line after "ready", "quit" to exit)
node scripts/board.mjs --session
["list_boards",{}]
["board_context",{"frame":"hub"}]
```

> **Note:** `npm run dev` is required for live reading, saving, uploads, and SSE streaming. `npm run build` outputs a static `dist-ui/` bundle with no backend API bundled.

---

## Connect an MCP Client

> **Do not use `npm run mcp` in MCP client configs.** It prints a lifecycle banner to `stdout`, which breaks MCP stdio JSON-RPC framing. Always invoke Node with `node_modules/tsx/dist/cli.mjs` and `src/server/mcp.ts` (or `node --import tsx src/server/mcp.ts`).

### Antigravity / Claude / Generic MCP JSON

Replace `/path/to/node` and `/path/to/slate` with your local paths (find Node with `which node` on macOS/Linux or `Get-Command node` on Windows). On Windows, escape backslashes in JSON strings.

```json
{
  "mcpServers": {
    "agent-board": {
      "command": "/path/to/node",
      "args": [
        "/path/to/slate/node_modules/tsx/dist/cli.mjs",
        "/path/to/slate/src/server/mcp.ts"
      ],
      "cwd": "/path/to/slate",
      "env": {
        "BOARD_ROOT": "/path/to/slate/.agent-board",
        "BOARD_PROJECT": "default",
        "BOARD_NAME": "default",
        "BOARD_AGENT": "architect"
      }
    }
  }
}
```

Append `"--lean"` to `args` to expose only the 13 core planning/review tools (`-51.3%` schema size).

### Codex (`config.toml`)

```toml
[mcp_servers.agent-board]
command = "/path/to/node"
args = [
  "/path/to/slate/node_modules/tsx/dist/cli.mjs",
  "/path/to/slate/src/server/mcp.ts",
  "--lean"
]
cwd = "/path/to/slate"
env = { BOARD_ROOT = "/path/to/slate/.agent-board", BOARD_PROJECT = "default", BOARD_NAME = "default", BOARD_AGENT = "codex" }
```

### OpenCode (`opencode.jsonc`)

```jsonc
{
  "mcp": {
    "agent-board": {
      "type": "local",
      "command": [
        "/path/to/node",
        "/path/to/slate/node_modules/tsx/dist/cli.mjs",
        "/path/to/slate/src/server/mcp.ts"
      ],
      "environment": {
        "BOARD_ROOT": "/path/to/slate/.agent-board",
        "BOARD_PROJECT": "default",
        "BOARD_NAME": "default",
        "BOARD_AGENT": "opencode"
      }
    }
  }
}
```

### Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `BOARD_ROOT` | `<cwd>/.agent-board` | Base directory containing boards, assets, projects, and `.history/`. |
| `BOARD_PROJECT` | `default` | Project slug (`[a-z0-9][a-z0-9_-]{0,39}`; Windows reserved names blocked). |
| `BOARD_NAME` | `default` | Initial board slug opened when an MCP connection starts. |
| `BOARD_AGENT` | MCP client `name`, then `agent` | Display name (≤48 chars) used for attribution, notes, and live presence. |

Each stdio MCP connection can switch boards inside its `BOARD_PROJECT` independently via `open_board`. Browser links select a project and board with `?project=<project>&sheet=<board>`.

---

## Architecture

<img src="docs/assets/architecture.png" alt="Slate local-first architecture showing browser UI, Vite dev middleware, .agent-board JSON store, and MCP stdio server" width="100%" />

Both the browser UI and MCP stdio servers share the same on-disk JSON graph. The Vite dev middleware (`vite.config.ts`) owns HTTP routes for the browser:

- `GET/POST /api/board` — read/write board state (`12.5 MB` body cap; uploads validate PNG headers)
- `GET/POST /api/workspace` — projects, library, presence, versions (`?manage`, `?presence`, `?library`, `?version=<id>`)
- `GET /api/image` — asset bytes served with `Content-Security-Policy: default-src 'none'; sandbox` and `nosniff`
- `GET /api/events` — SSE stream (`updated`, `presence`, `pointer`) using `fs.watch` + `250–500 ms` polling fallback

### `.agent-board/` Storage Layout

```text
.agent-board/
├── boards/<board>/
│   ├── board.json              # Default project graph, revision, mode, change log
│   └── versions/<uuid>.json    # Committed manual version snapshots (SHA-256)
├── assets/<slot>/<hash>.<ext>  # Imported/replacement image bytes
├── .history/
│   ├── <changeId>.json         # Scoped before/after snapshots + rejection reasons
│   ├── assets/<sha256>         # Previous asset bytes for instant rollback
│   └── .board.lock             # Transient project-wide atomic write lock
└── projects/<project>/         # Non-default projects (same layout + project.json)
    ├── project.json
    ├── boards/<board>/board.json
    ├── assets/
    └── .history/
```

Commit `board.json`, `versions/`, and `assets/` if you want your boards versioned with the repository. Keep `.history/`, `.pointer`, `.waiting-*`, `.active-*`, `.participant-*`, and `*.tmp-*` ignored (already configured in [`.gitignore`](.gitignore)).

---

## MCP Tools

`src/server/tools.ts` currently registers **21 tools** in full mode and **13 tools** in `--lean` mode (`8` tools are full-only).

| Tool | `--lean` | Purpose | Key Params |
| --- | :---: | --- | --- |
| `list_boards` | Yes | List non-archived boards in the project (`[id, name, count, revision]`) | — |
| `open_board` | Yes | Switch **this connection only** to a board ID in the project | `id` |
| `create_board` | Yes | Create a blank review board and switch this connection to it | `id` |
| `board_context` | Yes | Compact paged summary of active or linked board (`16/page`) | `id?`, `frame?`, `offset?` |
| `find_ideas` | Yes | Saved focus, counts, top-level/frame browse, title/note search | `query?`, `frame?`, `offset?`, `limit?` |
| `get_region` | Yes | Item context: frame children, linked neighbors, ink `percentLTRB`, nearest | `id`, `nearby?`, `offset?`, `limit?` |
| `get_node_details` | Yes | Full node metadata, connected edges, asset meta, pending change | `nodeId` |
| `inspect_reference` | Yes | Load one raster image (`png`/`jpeg`/`webp`) as base64 content | `nodeId` |
| `sketch_plan` | Yes | Propose items/shapes/frames/links, `layout`, `reuse` template, or numbered `marks` | `rationale`, `namespace?`, `color?`, `outline?`, `reuse?`, `plan?`, `target?`, `marks?`, `items?`, `links?` |
| `edit_plan` | Yes | Stage one review-only batch edit (even in Apply mode) | `revision`, `plan` (≤16k chars), `rationale`, `dryRun?` |
| `add_agent_note` | Yes | Append finding/question/warning (`compact:true` returns ~`14 B`) | `nodeId`, `text`, `kind?`, `status?`, `compact?`, `author?` |
| `validate_board` | Yes | Integrity, overlaps, containment, text fit risks, crossings, routing | `limit?` (`0–10`, default `2`) |
| `slate_sync` | Yes | Conversation inbox; live wait (`1–45 s`) or `6 s` canvas `point` highlight | `point?`, `since?`, `wait?`, `offset?` |
| `get_brief` | No | Open visual instructions with image-relative regions and replies | `ids?`, `since?`, `includeDone?`, `offset?`, `limit?` |
| `get_board_overview` | No | Full topology: nodes, edges, file anchors, locks, pending changes | — |
| `get_path_context` | No | Directed shortest path between two nodes with labeled edges | `from`, `to` |
| `get_changes_since` | No | Net edits/removals across the last `100` revisions (paged) | `revision`, `offset?`, `limit?` |
| `propose_change` | No | Ghost proposal in `review`, grouped optimistic `changeId` in `apply` | `rationale`, `patch`, `kind?`, `author?` |
| `propose_asset_replacement` | No | Replace asset slot from local `sourcePath` (SHA-256 + rollback snapshot) | `slot`, `sourcePath`, `rationale`, `mime?`, `width?`, `height?`, `kind?`, `author?` |
| `import_asset` | No | Import new asset node from local `sourcePath` (SHA-256 into `assets/`) | `sourcePath`, `rationale`, `title?`, `humanNotes?`, `position?`, `mime?`, `width?`, `height?`, `kind?`, `author?` |
| `list_changes` | No | List recorded changes with status, affected IDs, rationale, rejection | `status?` |

> Notes never overwrite human prose — agents append to `agentNotes`. Locked nodes and edges reject rename, delete, rewire, relabel, and status changes, while still allowing `add_agent_note`.

---

## Compact Planning & Editing DSLs

### `sketch_plan` — Auto-Layout & Multi-Batch Diagrams

Start `plan` with `layout` (`layout right` or `layout below`, optionally targeting `@id`) to let Slate compute non-overlapping placement across up to `200` objects (frames + links included). Nest `row` and `col` up to `8` levels and close each with `end`.

```text
layout right
col Checkout
row Payment options
graph a:Checkout|b:Card|c:Cash|d:Receipt
path a b d
path a c d
end
sticky tax:Confirm local tax|refund:Decide refund policy
end
```

Set a unique `namespace` on each batch to export aliases for later plans (`@pay.b`):

```json
{"rationale":"Payment","namespace":"pay","color":"#96daba","outline":true,"plan":"layout\nbox a:Cart|b:Pay\nlink a b Total\npaint #f7b675 b"}
{"rationale":"Fulfilment","namespace":"ship","plan":"layout below @pay.b\nbox c:Pack|d:Ship\nlink @pay.b c Paid\npath c d"}
```

Coordinate-mode commands are also supported inside `sketch_plan.plan` (one literal command per line):

```text
flow 20 100 Login|Verify email|Dashboard
grid 20 260 3 Discover|Design|Build|Test
branch 20 420 Paid?|Yes>Ship|No>Retry
mark 8 25 Collapse navigation
```

For quick image annotations, pass `marks` (`0–100%` coordinates from the image top-left, excluding caption):

```json
{"rationale":"Review header","target":"asset-node-id","marks":[{"x":8,"y":24,"text":"Keep the logo at its current size."}]}
```

### `edit_plan` — Reviewable Batch Edits on Existing Objects

Call `validate_board` first to read the current `revision`. Pass `dryRun: true` to preview without creating a proposal; otherwise `edit_plan` stages a single review-only proposal (even in Apply mode). Relative moves include geometric children, and `remove ... cascade` removes descendants and incident links.

Supported verbs: `move`, `resize`, `rename`, `paint`, `fill on|off`, `board <slug>`, `remove [cascade]`, `connect`, `unlink`, `rewire`, `label`, `route auto|curve|straight|elbow`.

```text
move @pay.checkout 40 0
resize @pay.checkout 240 120
rename @pay.checkout Review order
paint #96daba @pay.checkout
connect @pay.checkout @pay.authorize Confirm
route edge-12 elbow
board @pay.hub billing
remove @old.master cascade
```

---

## Editing & Keyboard Shortcuts

Use `Cmd` in place of `Ctrl` on macOS.

| Action | Shortcut |
| --- | --- |
| Commands, themes, layout audit & exports | `Ctrl + J` |
| Search board titles and notes | `Ctrl + K` |
| Commit / open version history | `Ctrl + S` |
| Library / projects | `Ctrl + Shift + P` |
| Undo / Redo (`80`-step in-tab) | `Ctrl + Z` / `Ctrl + Shift + Z` (or `Ctrl + Y`) |
| Duplicate / Frame selection / Select all | `Ctrl + D` / `Ctrl + G` / `Ctrl + A` |
| Bold / Italic while editing a label | `Ctrl + B` / `Ctrl + I` (`Enter` save, `Shift + Enter` newline, `Esc` cancel) |
| Present frames (`←`/`→`/`Space` slide, `Esc` exit) | `Shift + Enter` |
| Toggle `12 px` snap / temporarily bypass snap | `Shift + G` / hold `Ctrl` or `Meta` |
| Quiet mode (hide/restore controls) | `\` |
| Pan / Select (clear or close) | `H` / `Esc` |
| Sticky, Text, Box, Oval, Frame, Island | `S`, `T`, `R`, `O`, `F`, `N` |
| Pen (hold `400 ms` to straighten) / Eraser | `P` / `E` |
| Shape library / Quick radial wheel | `/` / hold `Q` |
| Exploded view / Compare diff / Spotlight | `X` / `V` / `Space` |
| Fit board / Delete selection / Shortcuts modal | `0` / `Delete` or `Backspace` / `?` |
| Clone selection | `Alt + drag` |

---

## Swarm Benchmarks

All numbers below come directly from the checked-in benchmark artifacts: `.strata-bench/`, `.idea-bench/`, and `.conflict-bench/report.json`. No estimates or cherry-picked runs.

### Payload & Latency

| Metric | Measured Value | Source |
| --- | --- | --- |
| `tools/list` schema (`full`, 21 tools) | `18,378 B` (`~4,595` est. tok) | `.strata-bench/` |
| `tools/list` schema (`--lean`, 13 tools) | `8,953 B` (`~2,239` est. tok, **`-51.3%`**) | `.strata-bench/` |
| `add_agent_note` (`compact: true` vs full echo) | `14–15 B` vs `1,003 B` (**`-98.6%`**) | `.strata-bench/` |
| Cold MCP handshake | `1.19–1.65 s` (`.strata-bench/`), `1.09–2.41 s` (`.idea-bench/`), `2.51–2.65 s` (8-way boot) | `.strata-bench/`, `.idea-bench/`, `.conflict-bench/` |
| Warm call avg (8 agents, 7 boards, 112 calls) | `22.4 ms/call` (`2,513.4 ms` total; 100 ok, 12 err) | `.strata-bench/` |
| Warm call avg (7 agents, 1 board, 35 calls) | `37.2 ms/call` (`1,303.3 ms` total; 0 errors) | `.idea-bench/` |
| Uncontended baseline write | `29.2 ms` | `.conflict-bench/` |
| `validate_board` across 7 boards (256 nodes, 167 edges) | `64 ms` total `serverMs` | `.strata-bench/telemetry-st-qa.json` |

*In `.strata-bench/`, the 12 errors came from caller mistakes (`import_asset` path-root mismatches, unknown node IDs, overlapping pending proposals on `edit_plan`, and an invalid enum case) rather than lost writes.*

### Concurrency Audit (`.conflict-bench/report.json`, 8 agents, 218 calls)

| Test | Status | What Happened |
| --- | :---: | --- |
| **T1** — 8-way optimistic race | **PASS** | `edit_plan` race: `1` ok, `7` `revision_mismatch` (`7/7` rebase retries ok). `propose_change`: `1` ok, `7` `change_conflict`. Contended `n=8`: med `160.8 ms`, p95 `276.7 ms`, max `319.6 ms`. |
| **T2** — Stale `edit_plan` feedback | **FAIL** | Correctly rejected, but returns `internal_error` (`"Stale revision. Refresh first."`) without the latest revision or delta payload; manual retry succeeded. |
| **T3** — Spatial zone/bbox leases | **FAIL** | No zone claim/release lease tool exists — only `.waiting-*` / `.active-*` presence markers. |
| **T4** — Post-crash stale lock recovery | **FAIL** | Lock cleaned & `board.json` stayed valid (`0` leftover `.tmp`), but recovery waited `5,057.2 ms`: `5` writes ok, `2` hit `lock_timeout` (`5,040.7` / `5,041.3 ms`). |
| **T5** — Review-mode race & amend | **FAIL** | Same new node: `1` ok / `3` `validation_error`; existing node: `0` ok / `4` `validation_error`; amending an agent's own pending proposal is blocked (`"Resolve overlapping proposals first"`). |
| **T6** — 8-way stress (`80W + 80R`) | **PASS** | `0` anomalies, all `80` writes landed (`rev 38 → 118`). Writes: min `26.6` / med `139.8` / p95 `428.3` / max `502.2 ms`. Reads: min `9.3` / med `33.9` / p95 `53.1` / max `59.0 ms`. |

---

## Roadmap

Known limitations verified in the current codebase:

- **Per-project lock serialization** (`src/server/store.ts`) — One `.history/.board.lock` serializes writes across all boards in the same project (`5,000 ms` acquire timeout, `5,000 ms` stale sweep, `20 ms` poll). Splitting locks per board and adding faster dead-PID recovery would eliminate T4 timeouts.
- **Typed conflict deltas & draft amend/withdraw** (`src/server/tools.ts`) — Stale `edit_plan` errors should include the latest revision and changed IDs (T2), `propose_change` lacks `expectedRevision`, and agents need a way to amend or withdraw their own pending ghost proposals (T5).
- **Spatial zone leases** — No claim/TTL bounding-box lease tool exists yet (T3); multi-agent zoning is convention-only.
- **`import_asset` path root** (`src/server/store.ts`) — `sourcePath` resolves relative to `BOARD_ROOT` (or `BOARD_ROOT/projects/<project>`), not the repository root; paths outside that root are rejected.
- **Scale & geometry caps** — `App.tsx` enables `onlyRenderVisibleElements` above `200` nodes and skips auto-routing above `250` edges or `1,500` nodes. `validate_board` skips geometry checks above `1,500` nodes, `400` cards, or `250` edges.
- **Cross-board move atomicity & in-tab undo** — Cross-board `move` writes the destination board first, so a concurrent race can leave a copy on both boards. Browser undo/redo keeps `80` steps in memory per tab (cleared on reload).
- **Version restore preconditions & export fidelity** — Version commit/restore requires zero pending proposals, and restore requires a clean draft. PNG/PDF exports use simplified SVG-to-canvas rasterization capped at `8,192 px` / `24 MP`.
- **Dev-only backend & no auth** — `/api/*` lives in Vite dev middleware (`dist-ui/` is static only), with a `12.5 MB` request body limit. Projects provide local organization, not an authentication boundary.

---

## Project Structure & Tests

```text
src/
├── server/   # 11 files — mcp.ts, tools.ts, store.ts, projects.ts, catalog.ts,
│             #   versions.ts, editPlan.ts, layoutPlan.ts, plan.ts, inbox.ts, callouts.ts
├── shared/   # 16 files — schema, types, fit, validate, routes, shapes, magnet,
│             #   lettering, symbols, brief, marks, paths, spatial, creative, labels, layout
└── ui/       # 13 files + 25 components — App.tsx, api.ts, export.ts, history.ts,
              #   routing.ts, stroke.ts, Library, Desk, Commands, Appearance, Motion, Pulse
scripts/      # 7 files — board.mjs, benchmark.mjs, bench-commands.mjs, bench-delivery.mjs,
              #   audit.mjs, audit-recovery.mjs, audit-ui.mjs
tests/        # 8 files — creative, layoutPlan, live, mcp.e2e, plan, planning, store, validation
docs/assets/  # README logo, banner, architecture diagram, live screenshot, showcase PNGs
```

Run `npm test` for all 8 Vitest suites (including the loopback integration test), or `npm run test:offline` when loopback sockets are restricted.

### Contributing & License

Keep changes focused, run `npm run test:offline && npm run build`, and add tests under `tests/` for server or geometry changes. This package is currently marked `"private": true` in [`package.json`](package.json) and does not include a `LICENSE` file.
