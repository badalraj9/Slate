# Slate

## GRADE workspace

Use Library to make a project or a board. Board IDs are stable lowercase slugs. Rename changes the display name. Open another board before archiving the current one. New tab opens a browser tab. Select objects before opening Library to copy, move or link them across boards in the same project. Transfers copy descendants and internal edges, assign new IDs and clear aliases. Moves block on external connections and unresolved proposals. The destination is saved first so a race can leave a copy in both places.

| Action | Shortcut |
| --- | --- |
| Commands, themes, layout audit and exports | Ctrl J |
| Board search | Ctrl K |
| Library | Ctrl Shift P |
| Commit and browse | Ctrl S |
| Toggle 12 px snap / temporarily bypass | Shift G / hold Ctrl |
| Start presenting frames | Shift Enter |
| Change slide / exit | Left or right / Escape |
| Bold or italic selection while editing | Ctrl B / Ctrl I |

Use Command on macOS. Commands can insert a table or three swimlanes. Double-click cells to edit. Select a frame to save a reusable template, then find its name in the shape library. Exports use a simplified diagram rendering and include descendants of selected frames. SVG keeps vector shapes. PNG and single-page PDF are rasterized up to 8192 pixels on the longest side and 24 megapixels total.

Text is wrapped and fitted for display without saving changes to older drafts. Check layout reports visible overflow and estimated graph issues. Spacing repair and automatic routing show before and after counts before applying. Undo works on each batch. Crossing counts are estimates. Geometry is skipped above 1500 nodes, 400 cards or 250 edges.

### Agent navigation

Restart the MCP connection after upgrading. Set BOARD_AGENT to label the agent. Recent activity is indicated for up to 45 seconds after a successful call. Listening indicates a waiting sync call. Follow tracks proposals and pointers. Replay reconstructs recorded proposals, excluding reverted items and manual drawing history.

- list_boards returns the active board and project board IDs, names, counts and revisions.
- open_board takes id. create_board takes an unused id, creates a review board and switches to it.
- board_context accepts optional id, frame and offset. Inspect a linked board without switching. Results are paged in groups of 16.
- edit_plan supports board NODE_ID BOARD_ID to propose a board link. Use validate_board first for the current revision.
- sketch_plan returns compact geometry checks on new diagrams. Text measurements in MCP are estimates. The browser uses canvas font metrics.

## Projects and versions

Click the board name or use Ctrl+S to open version history. Press ? for shortcuts. Ctrl+Shift+P opens projects. Each project has separate boards, assets, history and agent signals. This is local organization, not an authentication boundary.

The default project retains the existing board directory. Other projects live under BOARD_ROOT/projects/<project>. Web links use ?project=studio&sheet=flow. MCP starts on BOARD_NAME and stays within BOARD_PROJECT. Each stdio connection can open another board independently. For Codex, merge the following into the agent-board server configuration and reconnect.

    env = { BOARD_PROJECT = "studio", BOARD_NAME = "flow" }

Use slate_sync to confirm the target. Versions capture the whole graph including notes, messages and asset references. Resolve pending proposals first. Drafts autosave independently. Browse a version read-only, press V for node differences and Escape to return. Restore requires a clean draft and preserves the review log and all versions. Back up both the board directory and its project's assets.

For existing objects, edit_plan takes revision, rationale and a multiline plan. Use validate_board for the revision. Set dryRun to true for a preview without a proposal. Otherwise the batch always awaits approval, even in Apply mode. The review panel opens a visual preview. Use node IDs or persistent aliases and edge IDs.

    move @pay.checkout 40 0
    rename @pay.checkout Review order
    connect @pay.checkout @pay.authorize Confirm
    remove @old.master cascade

Movement offsets are relative. A frame move includes its contents. Cascade uses the current geometric hierarchy, and deletion includes incident links. Inspect the preview before accepting.


A local-first visual storyboard shared between you and AI agents over MCP. One JSON graph is the source of truth; the browser draws it, agents read and propose against it, and nothing runs as a separate backend service.

## Quick start

```bash
npm install
npm run dev      # UI + /api/board at http://localhost:5173
npm run mcp      # stdio MCP server (manual terminal use)
npm test         # store and MCP stdio tests
```

`npm run dev` is required: the Vite dev middleware owns all filesystem access and streams file updates to the browser via /api/events. The production build is static only.

## Plan visually and talk in Codex

1. Start the local canvas with `npm run dev`. Leave that terminal open.
2. Add images, notes or shapes. Drag from a right dot to a left dot to connect ideas. Double-click the connection label to describe the relationship. Select an item and choose the sliders icon for details. Hover over the bottom dock to see tool names and shortcuts.
3. Select up to 12 items and choose **Focus for Codex**. The focus stays on the local board across reloads. Clear it with the focus badge at the top left.
4. Ping Codex in chat, for example “Look at my focus and sketch two alternatives.” The button itself does not contact a model.
5. Open **Proposals and history** in the upper right to review suggestions. Changes stream to the canvas as they are saved. Accept keeps subsequent edits on a visible suggestion. Revert checks for conflicts first.

### Editing shortcuts

| Action | Keys or gesture |
| --- | --- |
| Sticky note, text, box, oval, frame, island | S, T, R, O, F, N |
| Erase ink | E, then click or sweep across strokes. Escape exits. One sweep is one undo step. Locked, pending and connected strokes stay in place. |
| Draw and annotate | P, then choose pen, arrow, ring or box. Escape exits |
| Edit a title or link | Double-click the label. Enter saves, Shift+Enter inserts a line and Escape cancels |
| Select multiple items | Ctrl-click or Cmd-click. Shift-drag to select an area |
| Align, arrange or wrap | Select items and use the selection toolbar. Ctrl+G adds a frame |
| Duplicate including internal links | Ctrl+D |
| Undo or redo | Ctrl+Z and Ctrl+Shift+Z, or Ctrl+Y |
| Search titles and notes | Ctrl+K, arrows, Enter |
| Fit the board | 0 |
| Remove selected items | Delete or Backspace |

On macOS use Cmd in place of Ctrl. History covers the last 80 local canvas edits in this tab. Reloading clears it. Focus, mode and proposal decisions have separate controls. Undo preserves unrelated edits and stops if another edit changed the same item or added a dependent link.

Frames contain items by center point. The smallest containing frame wins. Move the frame to move its contents. Removing the frame leaves those items in place.

Paste, drop or choose images. The browser stores a PNG copy up to 1600 pixels on the longest side. Keep your originals. Marks whose centers fall on an image follow that image when moved or resized in the canvas. Drag a mark clear of the image to detach it. Copying an image card shares its asset slot. Removing cards leaves local image bytes available for undo.

### Codex access

From the project root, `npm run codex:board` starts an installed Codex CLI with a session-specific MCP configuration. It does not change global settings or attach tools to an existing chat. For a chat with shell access, use the local one-shot client instead. It reads the same board and supports text responses.

```powershell
node scripts/board.mjs
'{"revision":20}' | node scripts/board.mjs get_changes_since -
'{"id":"REPLACE_WITH_ITEM_ID","nearby":3}' | node scripts/board.mjs get_region -
```

Replace 20 with the last revision you saw. With multiple boards, use the same BOARD_ROOT and BOARD_NAME for both processes. The default root is .agent-board under the project directory.

### Keeping context small

- Start with `find_ideas`. It returns saved focus, counts and a page of top-level items. Use query for a text search or frame for its direct children.
- `get_changes_since` returns net edits and deletions across the last 100 revisions. If expired, start again with `find_ideas`. For another page, keep the original revision and use the returned next value as offset. Restart if the result revision changed.
- `get_region` reads one item, direct contents, connections, marks and optionally nearby items. Mark bounds are percentages from the top left in left, top, right, bottom order. Arrow tips have a separate percentage pair. Older images without dimension metadata use the card's image area as an approximation.
- `inspect_reference` requests one raster image by node ID when the visual content matters.
- `sketch_plan` adds labeled shapes and arrows under a single proposal. Use new IDs and board coordinates.
- `npm run benchmark` generates a temporary graph, measures actual stdio response text and removes the graph. Optional Python tiktoken and the o200k_base vocabulary enable token counts. Counts exclude tool schemas, conversation, image tokens and protocol framing.

Run `npm test` for all tests, including the loopback integration test. Use `npm run test:offline` in environments that prohibit loopback. Run `npm run build` to type-check and build the static UI.

## MCP client config

Register the stdio server with your agent client. Use absolute paths and the direct Node + tsx entry point — **`npm run mcp` prints a lifecycle banner to stdout and will break MCP framing**. Env vars: `BOARD_ROOT` (defaults to `<repo>/.agent-board`) and `BOARD_NAME` (defaults to `default`).

Find your Node executable with `Get-Command node` on Windows or `which node` on macOS/Linux.

```json
{
  "mcpServers": {
    "agent-board": {
      "command": "C:\\path\\to\\node.exe",
      "args": [
        "D:\\projects\\board\\node_modules\\tsx\\dist\\cli.mjs",
        "D:\\projects\\board\\src\\server\\mcp.ts"
      ],
      "cwd": "D:\\projects\\board",
      "env": {
        "BOARD_ROOT": "D:\\projects\\board\\.agent-board",
        "BOARD_NAME": "default"
      }
    }
  }
}
```

On macOS/Linux, use `command: "/usr/local/bin/node"` and forward-slash paths. Multiple agents can point at the same `BOARD_ROOT`; writes serialize through `.history/.board.lock`.

## Tools

| Tool | What it does |
| --- | --- |
| `get_board_overview` | Compact topology: node IDs, titles, types, statuses, anchors, locks, labelled edges, `revision`, `mode`, pending changes. Use when full topology is needed. |
| `get_node_details` | Full node: human notes, `agentNotes`, file anchors, asset metadata, connected edges, pending change. |
| `get_path_context` | Directed shortest path between two node IDs. |
| `add_agent_note` | Append a finding/question/warning; optionally set status on an unlocked node. |
| `propose_change` | Ghost proposal in `review`, or grouped `changeId` apply in `apply`. |
| `propose_asset_replacement` | Swap an existing slot from a local `sourcePath`; hashes and snapshots bytes. |
| `import_asset` | Add a new asset node from a local `sourcePath`. |
| `list_changes` | List changes with status, affected entities, rationale, rejection reason. |

Notes never overwrite human prose: agents append to `agentNotes`. Locked nodes and edges are read-only for rename, delete, rewire, relabel, and status changes — agents can still append notes.

## Modes

- **Review** — `propose_change` creates a dashed ghost island/edge. Proposed additions are marked as ghosts and replacement images are staged until approval; the UI shows the rationale with **Accept ✓ / Revert ✗** on the ghost card.
- **Apply** — the change is applied optimistically under one `changeId`, carries a `pending` badge, and is revertible. Revert restores only the touched nodes/edges/asset slots from the change record in `board.json`, so reverting one agent's change does not clobber another's. Conflicting edits block the revert until resolved.

Toggle mode from the tool dock. Agents read the current mode from `get_board_overview`.

## What lives in `.agent-board/`

```text
.agent-board/
├── boards/default/board.json   # graph, revision, mode, change records — source of truth
├── assets/<slot>/<hash>.<ext>  # imported/replacement asset bytes
└── .history/
    ├── <changeId>.json         # scoped before/after snapshots + rejection reasons
    ├── assets/<sha256>         # previous asset bytes for instant rollback
    └── .board.lock             # transient Node-only lock file
```

Commit `boards/**/board.json` and `assets/` if you want the board and its assets versioned with the repo. Add `.agent-board/.history/` to `.gitignore` — it is derived revert state and the lock file should never be committed.

### Visual instructions

Double-click a mark or item to open Details. Pick Keep, Change, Remove, Replace or Explore and write the instruction in its notes. Click the active intent again to clear it without deleting the notes. Intent labels describe requests and do not execute edits or enforce locks. For a precise target, end a new arrow inside the image. Existing arrows retain their previous links until moved.

Copy brief exports open instructions for the item and its attached marks. The review panel can copy all open instructions. Set status to Done to hide a request from open briefs, or choose Not started to reopen.

Agents can call `get_brief` with optional `ids` (marks or images), `since` (board revision), `offset`, `limit` and `includeDone`. Follow `next` before advancing the revision. A stale journal returns a full refresh. Use `get_changes_since` to track removals and cleared intents. Reply with `add_agent_note` on the item ID. Image coordinates are percentages measured from the top left. No image bytes are sent in the brief.

### Short board conversations

Select an item and click **Discuss this item**. Enter posts a message, Shift+Enter adds a line. The conversation stays on that item. Open history to jump to conversations. New reply counts and unposted drafts last for the current page session. Messages are saved locally. Posting does not start an agent.

**Agent listening** appears while a client has an active wait on this board. During that window a message, focus change or instruction edit can reach the agent without another chat ping. Outside that window, tell the agent to check Slate. No background model runs in Slate.

- Use `npm run codex:lean` to start a Codex session with seven planning tools. For other MCP clients append `--lean` after `src/server/mcp.ts`. The full server remains available.
- For a current chat with shell access, `node scripts/board.mjs slate_sync` reads the inbox. To wait once after revision 68, use `node scripts/board.mjs slate_sync '{"since":68,"wait":30}'`. The npm shortcut is `npm run --silent sync`.
- In MCP start with `slate_sync`. Use the last **sync** revision as `since`, including after you post a reply. Read every page with the same starting revision and `offset=next`. Restart paging if the result revision changes. A reset returns the current inbox after a journal gap. Use `get_node_details` when `more` is true.
- Reply via `add_agent_note` with `nodeId`, `text`, and `compact:true`. For a live exchange, pass `wait` between 1 and 45 seconds with `since`. Stop on idle unless the user requested continued monitoring. A revision-only result means no relevant human updates. Use the full server's `get_changes_since` for arbitrary board edits.

### Fast dashboard feedback

Use MCP `sketch_plan` with a rationale and marks to create one proposal containing numbered pins and matching notes. Coordinates are percentages from the top left of the displayed image, excluding its caption. Omit target for a single image or a single focused image. For multiple references, supply the target node ID. Pins and notes are placed at proposal time and do not track later image moves.

```json
{"rationale":"Review navigation","marks":[{"x":8,"y":24,"text":"Keep the logo at its current size."}]}
```

For repeated calls from a shell, keep `node scripts/board.mjs --session` running. After `ready`, send one JSON array per line such as `["slate_sync",{}]` or `["sketch_plan",{"rationale":"Review","marks":[{"x":50,"y":20,"text":"Simplify the heading"}]}]`. Send `quit` to close. The normal stdio MCP entry point remains unchanged.

### Compact MCP commands

Use the optional `plan` field of `sketch_plan` instead of the item, link and mark arrays. The rationale is still required. Each line is one typed command and text after the arguments is literal. No code is executed. A plan is one reviewable transaction.

- `flow 20 100 Login|Verify email|Dashboard` creates connected rectangles, six per row. The numbers are the starting x and y. Use 2–60 titles separated by pipes.
- `grid 20 100 3 Discover|Design|Build|Test` places 2–60 unconnected cards in 1–20 columns, starting at x=20 and y=100.
- `branch 20 300 Paid?|Yes>Ship|No>Retry` places the decision at x=20 and y=300, with 2–12 labeled paths to the right. Separate each label from its outcome with `>`.
- `box a 20 100 Login` creates a rectangle with ID a. Other shapes are sticky, text, frame and ellipse. Connect two IDs with `link a b Next`.
- `mark 8 25 Collapse navigation` places a numbered annotation. Use only marks in this mode, with coordinates in percent from 0 to 100. The optional target applies to the whole request.
- Keep using the arrays for explicit sizes, colors and multiline titles.

Run `node scripts/bench-commands.mjs` with Python tiktoken available for an isolated comparison. Counts cover serialized tool names and arguments using o200k_base. The extra schema cost is reported separately. Times are medians of 11 warm MCP calls per format, including local storage and excluding model generation and rendering. The benchmark checks graph equivalence after normalizing generated IDs.

### Automatic layouts for agents

Start a sketch_plan plan with `layout` when the arrangement matters more than exact coordinates. This example builds one reversible proposal.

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

- `layout right` or `layout below` positions the entire block beside the current focus, or beside the board if focus is empty. An optional existing board ID after the direction overrides focus. Placement skips occupied space at commit time. Existing items are left in place.
- Each line adds a block to an implicit column. Nest `row` and `col` up to eight levels and close each with `end`. A title adds an automatically sized frame. Omit the title for spacing without a visible frame.
- `box`, `text`, `sticky`, and `ellipse` accept pipe-separated name:Title pairs in a horizontal row. Names are local to the request. Reference a pre-existing node with @ followed by its board ID in a link.
- `graph` takes the same pairs and calculates columns from links between cards on that line. `path a b d` adds two Next links. `link a b Approved` sets a custom label. References can cross groups. For cycles, use explicit rows or columns. Layout controls positions, not connector routing.
- The limit is 200 objects including frames and links. Invalid references or groups reject the entire plan. Placement leaves other objects untouched and does not rearrange them later.

### Multi-batch diagrams and verification

In a fresh MCP session, set a unique namespace on each layout batch to export its local card names. A later plan can use @namespace.name as an anchor or link endpoint. Local names still work without a namespace. Duplicate exports fail before writing. Copies do not inherit aliases.

```json
{"rationale":"Payment","namespace":"pay","color":"#96daba","outline":true,"plan":"layout\nbox a:Cart|b:Pay\nlink a b Total\npaint #f7b675 b"}
{"rationale":"Fulfilment","namespace":"ship","plan":"layout below @pay.b\nbox c:Pack|d:Ship\nlink @pay.b c Paid\npath c d"}
```

Call `validate_board` once after the last batch. Use `limit:0` for counts only, or up to 10 examples per issue. Edge numbers are one-based in the current revision. Isolated cards include legends. Counts are geometry estimates using stored dimensions. Crossings count pairs of paths with a proper intersection, excluding shared endpoints and coincident runs. Label widths are estimated. This does not test text clipping. The geometry pass is skipped above 1,500 nodes, 400 cards or 250 edges. Explicit straight, elbow and curved routes remain selectable. Unspecified paths use automatic routing on supported boards.

`node scripts/bench-delivery.mjs [path-to-delivery-board.json]` replays the specific 60-object demo on a temporary board and checks every labeled connection by endpoint title. Counts use o200k_base for serialized MCP names, arguments and response text only. Timings exclude startup and generation. The live board is never written.
