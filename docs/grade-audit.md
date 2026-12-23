# Slate GRADE · power-user audit

**Baseline** d006e03 · Windows · Node 20.19.2 · local stdio MCP · 1215 × 686 in-app browser

**Verdict** — I would use this build for solo planning and reviewed batches. I would avoid simultaneous writers on important work until the lock is fixed. Scope prioritizes personal use with coding agents. Discoverability and launch readiness are out of scope. These are measurements of one setup, not general hardware guarantees.

[Raw results](grade-results.json) · [Storage probes](../scripts/audit-recovery.mjs) · [MCP benchmark](../scripts/audit.mjs) · [Canvas benchmark](../scripts/audit-ui.mjs)

## What to fix first

| Order | Evidence | Consequence | Change and acceptance test |
|---|---|---|---|
| P0 · Writer ownership | Two runs lost an acknowledged edit | Two agents or a slow filesystem can silently overwrite work | Use an exclusive transactional store or fenced writer with compare-and-swap. Hold a writer for 6.5 and 15 seconds, kill one, and verify no two successes share a revision and every successful edit survives. |
| P1 · Rendered geometry | 0 stored overlaps, 7 rendered pairs, 13 labels on cards | Clean validation can still give you a messy board | Give rendering, layout, routing, export and MCP one geometry model. Send measured bounds only for changed labels. Verify Gate 1–5 and run the 246-object regression at fit and reading zoom. |
| P1 · Overview speed | 14.6 updates/s on Atelier and 6.1 at 1,000 cards | Panning to locate a section is the slowest part of navigation | Render simplified silhouettes and connection bundles at low zoom. Keep detailed DOM for nearby and selected objects. Target p95 ≤33 ms at overview and ≤25 ms in detail on this machine. |
| P1 · Partial validation | 250 nodes / 225 links checked. 280 / 252 skipped geometry | Seemingly faster checks stop answering the important questions | Keep inexpensive bounds and overlap tests running with a spatial index, partition route checks and report coverage explicitly. A board with 251 links must still detect a planted overlap. |
| P1 · Agent continuity | Moving a card advanced the revision but returned no moved ID in sync | An agent waiting on instructions can miss a layout-only change | Offer an opt-in compact geometry delta with stable references and relative moves. Test moving a focused card and reconnecting after journal expiry. |
| P2 · Review, visual hierarchy and navigation | Stale frame membership, tiny titles, obstructed neighbors, 900 of 1,000 cards mounted at fit | The user has to zoom, check dependencies and infer what will be changed | Recompute affected descendants at approval and request review when membership changes. Make fit include all bounds, use persistent section headings, and avoid covering the next card with tools. |

## Reliability and recovery

In [store.ts](../src/server/store.ts) the lock expires after five seconds by age. There is no renewal or final ownership check before writing the draft. The token check during cleanup protects the lock file, not the write.

**Reproduced twice** with [audit-recovery.mjs](../scripts/audit-recovery.mjs). A acquires revision 15 and stays active for 6.5 s. B starts at 5.25 s with the same expected revision and takes over. Both return success at 16. Only A's slow edit remains. The injected delay represents a stall. This establishes a failure condition, not its frequency during ordinary use. The full test suite passed 87/87 and did not detect it.

| Probe | Observed result |
|---|---|
| 10 competing writes from one revision without delay | 1 accepted, 9 revision mismatches |
| Undo followed by redo | Graph matched the original edit |
| Undo after a concurrent rename | Blocked, newer work kept |
| Reject an edited ghost proposal | Blocked. Approval retained the human edit |
| Restore over an uncommitted change | Blocked |
| Restore a saved graph after another commit | Exact graph match |
| Add a child after proposing frame deletion | Approval removed the frame and left the later child loose. No child data was lost. |
| Move a card without adding an instruction | Sync returned only revision 3, consistent with the instruction-only filter in [inbox.ts](../src/server/inbox.ts) |

Two other risks came from code inspection. A cross-board move in [catalog.ts](../src/server/catalog.ts) writes the destination first. An interrupted move may leave two copies, so retry should use a transaction ID. The stdio connection in [tools.ts](../src/server/tools.ts) owns a mutable active board. A fresh CLI invocation starts again at its configured board. Pass a board precondition on writes to prevent applying a valid revision to a different board. Neither is evidence of a lost live edit.

## Browser performance

The table shows production-bundled React and Slate code with an instrumented test component. Each run applied 36 viewport steps at overview and 36 at 0.9 zoom. The rate is completed viewport steps per second including a browser animation frame, not native GPU frame rate. The same projection, minimap and interactions stayed mounted. The development build includes React development overhead. Single foreground runs, no throttling or simultaneous agent load. Short p95 samples are directional.

| Cards or objects | Links | Production overview /s | Production detail /s | Overview p95 | Detail p95 | Dev overview /s |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 90 | 29.1 | 51.1 | 48.2 ms | 26.2 ms | 13.3 |
| 246 Atelier | 168 | 14.6 | 75.1 | 85.0 ms | 30.2 ms | 5.5 |
| 500 | 450 | 8.7 | 57.3 | 165.8 ms | 25.4 ms | 3.7 |
| 1,000 | 900 | 6.1 | 53.8 | 220.3 ms | 23.8 ms | 2.3 |

The synthetic boards use ten columns and independent horizontal flows. At detail zoom only 20 nodes remained mounted on the two largest boards and four on Atelier. At fit zoom 900 nodes were mounted on the 1,000-card board. The narrow fixture exceeds the height supported by the 0.04 minimum zoom. [App.tsx](../src/ui/App.tsx) turns culling on above 200 nodes. Test this separately from an actual rendering optimization. Changing the threshold alone cannot reduce work when everything is visible.

**Design and interaction** — The dark canvas and instrument dock work at reading size. At overview the four large sections were distinguishable by position, but their headings shrank to hairlines. Keep section titles readable in screen space and fade secondary metadata before the title. Ctrl K found Gate 2. Its floating selection bar covered the label on Gate 1. Search results also showed the old broken separator while the selected card showed the repaired one. Use the same display conversion in search, presentation and canvas. Position the selection bar against available space around nearby content. For a focused editing workflow, the next improvement is less obstruction, not more controls.

## Why the layout disagrees with itself

Atelier revision 193 had 246 objects, including 32 frames, and 168 connectors. No broken endpoints. At overview, none of 214 non-frame title elements extended outside its own parent. That check alone missed overlapping **parents**. The five Gate capsules were stored at 215 × 74 with vertical pitch 116. The fitted cards grew into neighboring rows. [App.tsx](../src/ui/App.tsx) fits copies for display. [validate.ts](../src/shared/validate.ts) runs on saved rectangles. [fit.ts](../src/shared/fit.ts) measures browser fonts in the UI and estimates widths in Node.

| Test on a copy | Card pairs intersecting | Connector labels touching cards | Estimated crossings | Estimated obstructed paths |
|---|---:|---:|---:|---:|
| Browser before repair | 7 | 13 | 13 | 2 |
| Browser after spacing repair | 0 | 12 | 22 | 3 |
| After undo | 7 | 13 | — | — |

The browser detected 163 affected objects before applying repair. Counts use axis-aligned rendered bounds with more than 0.5 CSS px of intersection on both axes. Rounded corners can make bounds conservative. Production reproduced the original 7 and 13. The repair/undo comparison ran in development. On a separate Node copy the same repair touched 179 objects and took estimated crossings from 13 to 31. These are different measurement paths. Neither repair was saved to the live board.

**Proposed rule** — Fit text, resolve sibling collisions, grow containing frames, route connectors and place labels as a single candidate. Score before and after in rendered geometry. Never silently accept a regression in label overlap, obstruction or crossing count. Show the specific tradeoff if none of the candidates improves all constraints.

## MCP economics and architecture

Warm local round-trip medians in milliseconds. Each series had one warm-up and seven measurements, except five validations and three dry edits. The write column is a direct store mutation of one position, excluding transport and browser paint.

| Board | Idle sync | Context | Validate | Dry edit | Write | Board JSON |
|---|---:|---:|---:|---:|---:|---:|
| 100 | 3.1 | 3.0 | 13.8 | 11.0 | 17.9 | 26 KB |
| Atelier | 11.6 | 12.4 | 135.6 | 151.4 | 49.3 | 445 KB |
| 250 | 3.9 | 3.6 | 18.8 | 21.8 | 19.8 | 66 KB |
| 280 | 4.0 | 4.4 | 4.7* | 8.0* | 26.4 | 74 KB |
| 500 | 5.8 | 6.3 | 7.1* | 13.4* | 29.8 | 132 KB |
| 1,000 | 13.4 | 10.7 | 13.1* | 25.9* | 43.5 | 265 KB |

\* Geometry skipped. Limits are 250 edges, 400 non-frame/non-ink cards or 1,500 nodes. The UI also drops shared planned drawing above 250 edges or 1,500 nodes. The default route can then differ from the small-board path.

A fresh stdio connection plus tool listing took 1.02 s. The lean tool list serialized to 2,236 tokens. Creating 61 objects and 53 links took 61.7 ms over warm MCP. The measured create, validate and two-object edit payloads totaled 911 tokens. Human approval and session overhead are excluded.

| Operation | Request | Response |
|---|---:|---:|
| Create 61 objects | 613 | 73 |
| Verify new board | 12 | 82 |
| Two-object edit proposal | 38 | 93 |
| Idle sync on Atelier | 13 | 5 |
| Board context on Atelier | 10 | 197 |
| One region on Atelier | 14 | 1,131 |
| Validate Atelier | 12 | 82 |

Counts use Python tiktoken o200k_base on serialized tool name plus arguments and the returned text. They exclude outer protocol framing, model reasoning, caching and client context. A region and validation serve different questions. Use validation for totals and read a region only when the details are needed. In the existing command benchmark, 30 linked boxes dropped from 1,148 JSON input tokens to 136 with flow, while median latency went from 21.0 to 19.7 ms.

**Where overhead remains** — The 100-card graph grew from 26,060 to 75,692 serialized bytes after 50 accepted single-card renames. Idle sync remained about 4 ms. Listing 21 boards with thumbnails took a median 128 ms. On first load the browser made two full board requests in production and three in development. The initial fetch and SSE connection both trigger reads. Separate the graph from historical proposal payloads, cache compact board summaries by revision, and use deltas for live updates. Benchmark before changing the command grammar again.

## Retest plan

1. **Protect writes first.** Add the slow-writer reproduction to regression testing, plus abrupt process death and concurrent restore. Require distinct monotonic revisions or a rejected writer.
2. **Share geometry.** Add a rendered-bounds fixture, coverage flags, a non-regression guard for repairs and incremental card movement feedback. Include the specific Gate stack and a 251-edge collision case.
3. **Make overview cheap.** Compare low-detail rendering with the same 36-step test, then measure pointer-to-paint latency during drag and incoming changes. Require full-board fit on tall layouts.
4. **Reduce context overhead.** Test revision-keyed deltas, compact schema discovery and one-call targeted verification. Keep approval, undo and recovery tests passing.

Run from the repository root. The snapshot argument is optional. The UI harness creates its own temporary root and uses port 5196. Open each sample in a foreground tab and click **Measure pan** after the initial fit settles. Stop the harness when finished. Do not use the live server as the benchmark target.

```powershell
node node_modules/vitest/vitest.mjs run
node --import tsx scripts/audit-recovery.mjs
node --import tsx scripts/audit.mjs planning-preview-backup/pre-audit-r193/slate/boards/default/board.json
node scripts/bench-commands.mjs
$env:AUDIT_BUILD='production'
node --import tsx scripts/audit-ui.mjs planning-preview-backup/pre-audit-r193/slate
# Open /?sheet=sample100, /?sheet=sample500, /?sheet=sample1000 and /?sheet=default
```

Omit AUDIT_BUILD for development. The recovery probe deliberately stalls a temporary transaction. A successful process exit means the probe ran, not that the race is fixed. No production fixes, authentication review, networked deployment tests or multi-hour soak were part of this pass.
