import { Client } from 'file:///D:/PROJECTS/board/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from 'file:///D:/PROJECTS/board/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { register } from 'file:///D:/PROJECTS/board/node_modules/tsx/dist/esm/api/index.mjs';

register();
const store = await import('file:///D:/PROJECTS/board/src/server/store.ts');
const paths = await import('file:///D:/PROJECTS/board/src/shared/paths.ts');

const REPO = 'D:\\PROJECTS\\board';
const BOARD_ROOT = join(REPO, '.agent-board');
const BOARD_ID = 'conflict-lab';
const TSX = join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const ENTRY = join(REPO, 'src', 'server', 'mcp.ts');
const OUT_DIR = join(REPO, '.conflict-bench');
mkdirSync(OUT_DIR, { recursive: true });
const RAW_LOG = join(OUT_DIR, 'raw-calls.jsonl');
const REPORT_FILE = join(OUT_DIR, 'report.json');
writeFileSync(RAW_LOG, '', 'utf8');

const N = 8;
const pct = (arr, p) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return Number(s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))].toFixed(1));
};
const stats = (arr) => arr.length ? {
  n: arr.length,
  minMs: Number(Math.min(...arr).toFixed(1)),
  medMs: pct(arr, 0.5),
  p95Ms: pct(arr, 0.95),
  maxMs: Number(Math.max(...arr).toFixed(1)),
} : { n: 0, minMs: null, medMs: null, p95Ms: null, maxMs: null };

const allLogs = [];
function logCall(entry) {
  allLogs.push(entry);
  appendFileSync(RAW_LOG, JSON.stringify(entry) + '\n', 'utf8');
}

function summarizeArgs(args) {
  const s = JSON.stringify(args ?? {});
  return s.length > 160 ? s.slice(0, 157) + '...' : s;
}

async function spawnAgent(idx) {
  const name = `conflict-agent-${idx}`;
  const t0 = performance.now();
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [TSX, ENTRY],
    cwd: REPO,
    env: { ...process.env, BOARD_ROOT, BOARD_AGENT: name },
  });
  const client = new Client({ name, version: '1.0.0' });
  await client.connect(transport);
  const handshakeMs = Number((performance.now() - t0).toFixed(1));
  const openRes = await client.callTool({ name: 'open_board', arguments: { id: BOARD_ID } });
  if (openRes.isError) throw new Error(`open_board failed for ${name}`);
  return { idx, name, client, handshakeMs };
}

async function call(agent, test, tool, args = {}) {
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  try {
    const res = await agent.client.callTool({ name: tool, arguments: args });
    const ms = Number((performance.now() - t0).toFixed(1));
    const txt = (res.content ?? []).map((p) => p.text ?? '').join('');
    let parsed = null;
    try { parsed = JSON.parse(txt); } catch {}
    const entry = {
      ts: startedAt, test, agent: agent.name, tool,
      args: summarizeArgs(args), ms, ok: !res.isError,
      error: res.isError ? txt : null,
      resPreview: res.isError ? undefined : txt.slice(0, 140),
    };
    logCall(entry);
    return { entry, parsed, raw: txt };
  } catch (err) {
    const ms = Number((performance.now() - t0).toFixed(1));
    const entry = {
      ts: startedAt, test, agent: agent.name, tool,
      args: summarizeArgs(args), ms, ok: false,
      error: String(err),
    };
    logCall(entry);
    return { entry, parsed: null, raw: String(err) };
  }
}

async function snapshot(label) {
  const b = await store.readBoard(BOARD_ROOT, BOARD_ID);
  const notes = b.graph.nodes.reduce((s, n) => s + (n.agentNotes?.length ?? 0), 0);
  const snap = {
    label,
    revision: b.revision,
    mode: b.mode,
    nodes: b.graph.nodes.length,
    edges: b.graph.edges.length,
    notes,
    changes: b.changes.length,
    pendingChanges: b.changes.filter((c) => c.status === 'pending').length,
    nTarget: b.graph.nodes.find((n) => n.id === 'n-target') ?? null,
  };
  return snap;
}

async function setModeHarness(mode) {
  await store.mutateBoard(BOARD_ROOT, BOARD_ID, undefined, (draft) =>
    store.applyUiOp(draft, { type: 'setMode', mode })
  );
}

async function acceptAllPendingHarness() {
  const b = await store.readBoard(BOARD_ROOT, BOARD_ID);
  for (const ch of b.changes) {
    if (ch.status === 'pending') {
      await store.acceptChange(BOARD_ROOT, BOARD_ID, ch.changeId);
    }
  }
}

// =========================================================================
// T7 countdown for live canvas viewing
// =========================================================================
const runStart = new Date().toISOString();
console.log(`[${runStart}] OPEN CANVAS NOW — switch Slate UI to board "${BOARD_ID}"`);
console.log('Starting T1-T6 in 10 seconds...');
for (let s = 10; s > 0; s--) {
  await new Promise((r) => setTimeout(r, 1000));
  if (s === 5 || s === 1) console.log(`  ...${s}s`);
}

// Spawn all 8 real stdio MCP agents (handshakes reported separately)
const tBoot = performance.now();
const agents = await Promise.all(Array.from({ length: N }, (_, i) => spawnAgent(i + 1)));
const bootWallMs = Number((performance.now() - tBoot).toFixed(1));
const handshakesMs = agents.map((a) => ({ agent: a.name, handshakeMs: a.handshakeMs }));
console.log(`[${new Date().toISOString()}] 8 stdio MCP agents connected in ${bootWallMs}ms wall`);

// Baseline uncontended single write latency measurement (seed node n-target)
await setModeHarness('apply');
const seedWrite = await call(agents[0], 'BASELINE', 'sketch_plan', {
  rationale: 'Seed target node n-target for conflict-lab',
  items: [
    { id: 'n-target', title: 'Seed Target', type: 'rectangle', shape: 'box', x: 100, y: 100, width: 240, height: 100, color: '#f7f5f0' },
  ],
});
const uncontendedWriteMs = seedWrite.entry.ms;
// Accept seed so n-target has no pending change blocking T1
await acceptAllPendingHarness();
const snapAfterSeed = await snapshot('after-seed');
console.log(`[${new Date().toISOString()}] Baseline uncontended write: ${uncontendedWriteMs}ms | rev=${snapAfterSeed.revision}`);

const results = {};

// =========================================================================
// T1: Same-node write race (apply mode)
// Test BOTH:
//   (a) edit_plan (exposes revision parameter)
//   (b) propose_change (no revision parameter in MCP schema!)
// =========================================================================
console.log(`[${new Date().toISOString()}] --- T1 START: Same-node write race (apply mode) ---`);
const t1Start = new Date().toISOString();
const t1Base = (await call(agents[0], 'T1', 'validate_board', { limit: 0 })).parsed.revision;

// T1a: 8 agents simultaneously call edit_plan against SAME baseRevision on n-target
const t1Colors = ['#2e6f65', '#c47f2b', '#2f5a8c', '#a84c3d', '#6e7b70', '#3a3f47', '#c29572', '#253c59'];
const t1aRes = await Promise.all(agents.map((a, i) =>
  call(a, 'T1-edit_plan-race', 'edit_plan', {
    revision: t1Base,
    plan: `rename n-target Edited by ${a.name}\npaint n-target ${t1Colors[i]}`,
    rationale: `T1 concurrent edit by ${a.name}`,
  })
));
const t1aOk = t1aRes.filter((r) => r.entry.ok);
const t1aErr = t1aRes.filter((r) => !r.entry.ok);
const t1aHasTyped409 = t1aErr.every((r) => r.raw.includes('revision_mismatch') || r.raw.includes('Stale revision'));
const t1aHasDelta = t1aErr.every((r) => r.raw.includes('delta') || r.raw.includes('changes') || r.raw.includes(String(t1Base + 1)));

// Now accept the winning edit_plan draft so remaining 7 can attempt rebase+retry
await acceptAllPendingHarness();
let t1RebaseOk = 0;
let t1RebaseErr = [];
const t1Losers = t1aErr.map((r) => agents.find((a) => a.name === r.entry.agent));
for (const a of t1Losers) {
  const cur = (await call(a, 'T1-rebase', 'validate_board', { limit: 0 })).parsed.revision;
  const retry = await call(a, 'T1-rebase-retry', 'edit_plan', {
    revision: cur,
    plan: `rename n-target Rebased by ${a.name}\npaint n-target ${t1Colors[a.idx - 1]}`,
    rationale: `T1 rebased edit by ${a.name}`,
  });
  if (retry.entry.ok) {
    t1RebaseOk++;
    await acceptAllPendingHarness();
  } else {
    t1RebaseErr.push(retry.entry);
  }
}

// Also probe T1b: 8 agents race propose_change (no baseRevision param) on n-target in apply mode!
const t1bRes = await Promise.all(agents.map((a, i) =>
  call(a, 'T1b-propose_change-race', 'propose_change', {
    author: a.name,
    rationale: `T1b apply-mode propose_change race by ${a.name}`,
    patch: {
      upsertNodes: [{
        id: 'n-target', title: `ProposeRace ${a.name}`, type: 'rectangle', shape: 'box',
        status: 'todo', position: { x: 100, y: 100 }, width: 240, height: 100,
        color: t1Colors[i], humanNotes: '', agentNotes: [], fileAnchors: [], locked: false,
      }],
    },
  })
));
const t1bOk = t1bRes.filter((r) => r.entry.ok);
const t1bErr = t1bRes.filter((r) => !r.entry.ok);
await acceptAllPendingHarness();
const snapAfterT1 = await snapshot('after-T1');
const t1End = new Date().toISOString();

const t1Ms = t1aRes.map((r) => r.entry.ms);
const t1Pass = (
  t1aOk.length === 1 &&
  t1aErr.length === 7 &&
  t1aHasTyped409 &&
  t1aHasDelta &&
  t1RebaseOk === 7 &&
  snapAfterT1.changes >= 9 // 1 seed + 8 T1a
);
results.T1 = {
  status: t1Pass ? 'PASS' : 'FAIL',
  start: t1Start, end: t1End,
  uncontendedWriteMs,
  contended: stats(t1Ms),
  baseRevision: t1Base,
  editPlanRace: { ok: t1aOk.length, err: t1aErr.length, hasTyped409: t1aHasTyped409, hasDeltaAndLatestRev: t1aHasDelta, sampleErr: t1aErr[0]?.raw ?? null },
  rebaseRetries: { ok: t1RebaseOk, err: t1RebaseErr.length },
  proposeChangeRace: { ok: t1bOk.length, err: t1bErr.length, sampleErr: t1bErr[0]?.raw ?? null, note: 'propose_change accepts NO baseRevision/expectedRevision param' },
  finalTitle: snapAfterT1.nTarget?.title ?? null,
  snapshot: { revision: snapAfterT1.revision, mode: snapAfterT1.mode, nodes: snapAfterT1.nodes, edges: snapAfterT1.edges, notes: snapAfterT1.notes, changes: snapAfterT1.changes },
};
console.log(`[${t1End}] --- T1 END: ${results.T1.status} | rev=${snapAfterT1.revision} ---`);

// =========================================================================
// T2: Stale baseRevision
// Agent A reads N. Agent B makes 5 writes (now N+5). Agent A writes against N.
// =========================================================================
console.log(`[${new Date().toISOString()}] --- T2 START: Stale baseRevision ---`);
const t2Start = new Date().toISOString();
const agentA = agents[0], agentB = agents[1];
const revN = (await call(agentA, 'T2', 'validate_board', { limit: 0 })).parsed.revision;
const t2BWrites = [];
for (let k = 1; k <= 5; k++) {
  const w = await call(agentB, 'T2-agentB-write', 'add_agent_note', {
    nodeId: 'n-target', text: `T2 drift write #${k} by ${agentB.name}`, kind: 'finding', compact: true, author: agentB.name,
  });
  t2BWrites.push(w.entry.ms);
}
const staleAttempt = await call(agentA, 'T2-stale-write', 'edit_plan', {
  revision: revN,
  plan: `rename n-target StaleAttempt`,
  rationale: 'T2 write against stale revN',
});
const errIncludesNewRev = staleAttempt.raw.includes(String(revN + 5));
const errIncludesDelta = staleAttempt.raw.includes('delta') || staleAttempt.raw.includes('changes');

const refreshed = (await call(agentA, 'T2-refresh', 'validate_board', { limit: 0 })).parsed.revision;
const rebaseRetry = await call(agentA, 'T2-retry', 'edit_plan', {
  revision: refreshed,
  plan: `rename n-target RebasedAfterT2`,
  rationale: 'T2 rebase & retry against N+5',
});
await acceptAllPendingHarness();
const snapAfterT2 = await snapshot('after-T2');
const t2End = new Date().toISOString();

const t2Pass = !staleAttempt.entry.ok && errIncludesNewRev && errIncludesDelta && rebaseRetry.entry.ok;
results.T2 = {
  status: t2Pass ? 'PASS' : 'FAIL',
  start: t2Start, end: t2End,
  uncontendedWriteMs: stats(t2BWrites).medMs,
  contended: stats([staleAttempt.entry.ms, rebaseRetry.entry.ms]),
  revN, expectedRevAfterB: revN + 5, actualRevAfterB: refreshed,
  staleRejected: !staleAttempt.entry.ok,
  staleError: staleAttempt.raw,
  errIncludesNewRev, errIncludesDelta,
  retryOk: rebaseRetry.entry.ok,
  snapshot: { revision: snapAfterT2.revision, mode: snapAfterT2.mode, nodes: snapAfterT2.nodes, edges: snapAfterT2.edges, notes: snapAfterT2.notes, changes: snapAfterT2.changes },
};
console.log(`[${t2End}] --- T2 END: ${results.T2.status} | rev=${snapAfterT2.revision} ---`);

// =========================================================================
// T3: Overlapping zone leases
// =========================================================================
console.log(`[${new Date().toISOString()}] --- T3 START: Overlapping zone leases ---`);
const t3Start = new Date().toISOString();
const toolNames = (await agents[0].client.listTools()).tools.map((t) => t.name);
const leaseTools = toolNames.filter((n) => /zone|lease|claim|lock/i.test(n));
const snapAfterT3 = await snapshot('after-T3');
const t3End = new Date().toISOString();
results.T3 = {
  status: leaseTools.length > 0 ? 'NEEDS_EXEC' : 'FAIL',
  start: t3Start, end: t3End,
  uncontendedWriteMs,
  contended: stats([]),
  availableLeaseTools: leaseTools,
  allTools: toolNames,
  reason: 'Zone/bbox lease feature does NOT exist in Slate MCP server (0 zone/lease/claim tools; grep of src/ confirms only .waiting-* presence leases in src/server/inbox.ts:63). Cannot claim, reject overlapping bbox, or enforce lease owner/TTL.',
  snapshot: { revision: snapAfterT3.revision, mode: snapAfterT3.mode, nodes: snapAfterT3.nodes, edges: snapAfterT3.edges, notes: snapAfterT3.notes, changes: snapAfterT3.changes },
};
console.log(`[${t3End}] --- T3 END: ${results.T3.status} (no lease tools exist) ---`);

// =========================================================================
// T4: Lock-holder crash (kill -9 / SIGKILL mid-write holding .board.lock)
// =========================================================================
console.log(`[${new Date().toISOString()}] --- T4 START: Lock-holder crash (SIGKILL) ---`);
const t4Start = new Date().toISOString();
const lockPath = paths.boardLockFile(BOARD_ROOT);
const holderCode = `
  import { openSync, writeFileSync, closeSync, mkdirSync } from 'node:fs';
  import { dirname } from 'node:path';
  const lp = ${JSON.stringify(lockPath)};
  mkdirSync(dirname(lp), { recursive: true });
  const fd = openSync(lp, 'wx');
  writeFileSync(fd, JSON.stringify({ token: 'crash-holder-' + process.pid, ts: Date.now() }));
  closeSync(fd);
  console.log('LOCK_HELD');
  setTimeout(() => {}, 60000);
`;
const holder = spawn(process.execPath, ['--input-type=module', '-e', holderCode], { stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((resolve, reject) => {
  holder.stdout.on('data', (d) => { if (String(d).includes('LOCK_HELD')) resolve(); });
  holder.stderr.on('data', (d) => reject(new Error(String(d))));
  holder.once('exit', (c) => reject(new Error('Holder exited early: ' + c)));
});
// Wait 120ms so holder firmly owns lock, then SIGKILL (Windows TerminateProcess)
await new Promise((r) => setTimeout(r, 120));
const killTime = performance.now();
holder.kill('SIGKILL');
await new Promise((r) => holder.once('exit', () => r()));

// Immediately fire all 7 other agents writing notes!
const t4Calls = await Promise.all(agents.slice(1).map((a) =>
  call(a, 'T4-post-crash', 'add_agent_note', {
    nodeId: 'n-target', text: `T4 post-crash note from ${a.name}`, kind: 'finding', compact: true, author: a.name,
  })
));
const t4RecoveryMs = Number((performance.now() - killTime).toFixed(1));
const t4Ok = t4Calls.filter((r) => r.entry.ok);
const t4Err = t4Calls.filter((r) => !r.entry.ok);

// Check board.json integrity + leftover .tmp-* and lock
const boardDir = join(BOARD_ROOT, 'boards', BOARD_ID);
let boardParseOk = true;
let snapAfterT4 = null;
try { snapAfterT4 = await snapshot('after-T4'); } catch (e) { boardParseOk = false; }
const t4Tmp = readdirSync(boardDir).filter((f) => f.includes('.tmp-'));
const t4LockExists = existsSync(lockPath);
const t4End = new Date().toISOString();

const t4Pass = boardParseOk && t4Tmp.length === 0 && !t4LockExists && t4Err.length === 0 && t4Ok.length === 7;
results.T4 = {
  status: t4Pass ? 'PASS' : 'FAIL',
  start: t4Start, end: t4End,
  uncontendedWriteMs,
  contended: stats(t4Calls.map((r) => r.entry.ms)),
  recoveryWallMs: t4RecoveryMs,
  writesOk: t4Ok.length,
  writesErr: t4Err.length,
  errors: t4Err.map((r) => ({ agent: r.entry.agent, ms: r.entry.ms, error: r.entry.error })),
  boardParseOk, tmpLeftovers: t4Tmp, lockStillExists: t4LockExists,
  snapshot: snapAfterT4 ? { revision: snapAfterT4.revision, mode: snapAfterT4.mode, nodes: snapAfterT4.nodes, edges: snapAfterT4.edges, notes: snapAfterT4.notes, changes: snapAfterT4.changes } : null,
};
console.log(`[${t4End}] --- T4 END: ${results.T4.status} | ok=${t4Ok.length}/7 err=${t4Err.length} recovery=${t4RecoveryMs}ms ---`);

// =========================================================================
// T5: Review-mode proposal contention
// 4 agents call propose_change on the SAME new node `n-review-race` (and also same existing `n-target`).
// Then author tries edit_plan dryRun:true on its own pending draft.
// =========================================================================
console.log(`[${new Date().toISOString()}] --- T5 START: Review-mode proposal contention ---`);
const t5Start = new Date().toISOString();
await setModeHarness('review');
const t5RevStart = (await snapshot('pre-T5')).revision;

// 4 agents race proposing the SAME new node ID `n-review-race`
const t5SameNew = await Promise.all(agents.slice(0, 4).map((a, i) =>
  call(a, 'T5-review-same-new', 'propose_change', {
    author: a.name,
    rationale: `T5 ghost proposal #${i + 1} on n-review-race by ${a.name}`,
    patch: {
      upsertNodes: [{
        id: 'n-review-race', title: `Ghost ${a.name}`, type: 'rectangle', shape: 'box',
        status: 'todo', position: { x: 460 + i * 20, y: 100 + i * 20 }, width: 220, height: 100,
        color: t1Colors[i], humanNotes: '', agentNotes: [], fileAnchors: [], locked: false,
      }],
    },
  })
));
const t5NewOk = t5SameNew.filter((r) => r.entry.ok);
const t5NewErr = t5SameNew.filter((r) => !r.entry.ok);

// Also test 4 agents proposing on EXISTING node `n-target` in review mode
const t5Existing = await Promise.all(agents.slice(4, 8).map((a, i) =>
  call(a, 'T5-review-existing', 'propose_change', {
    author: a.name,
    rationale: `T5 ghost edit on existing n-target by ${a.name}`,
    patch: {
      upsertNodes: [{
        id: 'n-target', title: `ReviewEdit ${a.name}`, type: 'rectangle', shape: 'box',
        status: 'todo', position: { x: 100, y: 100 }, width: 240, height: 100,
        color: t1Colors[i + 4], humanNotes: '', agentNotes: [], fileAnchors: [], locked: false,
      }],
    },
  })
));

// Winning author attempts edit_plan dryRun:true on its own pending draft `n-review-race`
const winner = t5NewOk[0] ? agents.find((a) => a.name === t5NewOk[0].entry.agent) : agents[0];
const curRevT5 = (await call(winner, 'T5-val', 'validate_board', { limit: 0 })).parsed.revision;
const t5Amend = await call(winner, 'T5-amend-dryRun', 'edit_plan', {
  revision: curRevT5,
  plan: 'rename n-review-race AmendedByAuthor',
  rationale: 'T5 author amending own pending ghost draft',
  dryRun: true,
});
const t5WithdrawTools = toolNames.filter((n) => /withdraw|amend|discard|cancel|revert|reject/i.test(n));
const snapAfterT5 = await snapshot('after-T5');
const t5End = new Date().toISOString();

const t5Pass = (
  t5NewOk.length === 4 &&
  t5Amend.entry.ok &&
  !t5Amend.raw.includes('Resolve overlapping proposals first')
);
results.T5 = {
  status: t5Pass ? 'PASS' : 'FAIL',
  start: t5Start, end: t5End,
  uncontendedWriteMs,
  contended: stats([...t5SameNew, ...t5Existing].map((r) => r.entry.ms)),
  sameNewNode: { ok: t5NewOk.length, err: t5NewErr.length, sampleErr: t5NewErr[0]?.raw ?? null, winner: winner.name },
  existingNodeInReview: { ok: t5Existing.filter((r) => r.entry.ok).length, err: t5Existing.filter((r) => !r.entry.ok).length, sampleErr: t5Existing.find((r) => !r.entry.ok)?.raw ?? null },
  amendOwnPendingDryRun: { ok: t5Amend.entry.ok, error: t5Amend.entry.error },
  withdrawOrAmendTools: t5WithdrawTools,
  deadlockObserved: (t5Amend.entry.error ?? '').includes('Resolve overlapping proposals first'),
  snapshot: { revision: snapAfterT5.revision, mode: snapAfterT5.mode, nodes: snapAfterT5.nodes, edges: snapAfterT5.edges, notes: snapAfterT5.notes, changes: snapAfterT5.changes, pendingChanges: snapAfterT5.pendingChanges },
};
console.log(`[${t5End}] --- T5 END: ${results.T5.status} | rev=${snapAfterT5.revision} ---`);

// =========================================================================
// T6: Read-while-write consistency (4 writers + 4 readers, 20 rounds)
// =========================================================================
console.log(`[${new Date().toISOString()}] --- T6 START: Read-while-write (20 rounds) ---`);
const t6Start = new Date().toISOString();
const writers = agents.slice(0, 4);
const readers = agents.slice(4, 8);
const t6WriteMs = [];
const t6ReadMs = [];
const t6Anomalies = [];
const lastRevByReader = new Map();

for (let round = 1; round <= 20; round++) {
  const writePromises = writers.map((a, idx) =>
    call(a, 'T6-write', 'sketch_plan', {
      rationale: `T6 round ${round} writer ${a.name}`,
      items: [{
        id: `t6-r${round}-w${idx + 1}`,
        title: `R${round} W${idx + 1}`,
        type: 'rectangle', shape: 'box',
        x: 100 + ((round - 1) % 10) * 190,
        y: 320 + idx * 110 + Math.floor((round - 1) / 10) * 480,
        width: 160, height: 70, color: '#f7f5f0',
      }],
    })
  );
  const readPromises = readers.map(async (a, idx) => {
    const tool = idx % 2 === 0 ? 'get_board_overview' : 'list_changes';
    const res = await call(a, 'T6-read', tool, {});
    return { a, tool, res };
  });
  const [ws, rs] = await Promise.all([Promise.all(writePromises), Promise.all(readPromises)]);
  for (const w of ws) {
    t6WriteMs.push(w.entry.ms);
    if (!w.entry.ok) t6Anomalies.push(`Write error ${w.entry.agent} R${round}: ${w.entry.error}`);
  }
  for (const { a, tool, res } of rs) {
    t6ReadMs.push(res.entry.ms);
    if (!res.entry.ok || !res.parsed) {
      t6Anomalies.push(`Read error/torn JSON ${a.name} R${round} ${tool}: ${res.entry.error}`);
      continue;
    }
    const r = res.parsed.revision;
    const prev = lastRevByReader.get(a.name) ?? 0;
    if (typeof r !== 'number' || r < prev) {
      t6Anomalies.push(`Non-monotonic rev for ${a.name} R${round}: ${prev} -> ${r}`);
    }
    lastRevByReader.set(a.name, r);
    if (tool === 'get_board_overview') {
      const ids = new Set(res.parsed.nodes.map((n) => n.id));
      if (ids.size !== res.parsed.nodes.length) t6Anomalies.push(`Duplicate node IDs seen by ${a.name} R${round}`);
      for (const e of res.parsed.edges) {
        if (!ids.has(e.source) || !ids.has(e.target)) t6Anomalies.push(`Dangling edge ${e.id} seen by ${a.name} R${round}`);
      }
    }
  }
}
const snapAfterT6 = await snapshot('after-T6');
const t6MaxRead = Math.max(...t6ReadMs);
const t6End = new Date().toISOString();
const t6Pass = t6Anomalies.length === 0 && t6MaxRead <= 500;
results.T6 = {
  status: t6Pass ? 'PASS' : 'FAIL',
  start: t6Start, end: t6End,
  uncontendedWriteMs,
  contended: stats(t6WriteMs),
  reads: stats(t6ReadMs),
  maxReadMs: t6MaxRead,
  readThresholdMs: 500,
  anomalies: t6Anomalies,
  expectedWritesAdded: 80,
  snapshot: { revision: snapAfterT6.revision, mode: snapAfterT6.mode, nodes: snapAfterT6.nodes, edges: snapAfterT6.edges, notes: snapAfterT6.notes, changes: snapAfterT6.changes, pendingChanges: snapAfterT6.pendingChanges },
};
console.log(`[${t6End}] --- T6 END: ${results.T6.status} | maxRead=${t6MaxRead}ms anomalies=${t6Anomalies.length} rev=${snapAfterT6.revision} ---`);

// Close all 8 stdio MCP clients
await Promise.all(agents.map((a) => a.client.close()));
// Give filesystem 100ms to settle, then inspect cleanup state
await new Promise((r) => setTimeout(r, 100));
const boardDirFinal = join(BOARD_ROOT, 'boards', BOARD_ID);
const filesFinal = readdirSync(boardDirFinal);
const cleanup = {
  activeFiles: filesFinal.filter((f) => f.startsWith('.active-')),
  participantFiles: filesFinal.filter((f) => f.startsWith('.participant-')).map((f) => JSON.parse(readFileSync(join(boardDirFinal, f), 'utf8')).name).sort(),
  tmpFiles: filesFinal.filter((f) => f.includes('.tmp-')),
  pointerFiles: filesFinal.filter((f) => f.includes('.pointer')),
  lockExists: existsSync(lockPath),
};

// Top 3 worst calls by wall ms
const worst3 = [...allLogs].sort((a, b) => b.ms - a.ms).slice(0, 3);
const runEnd = new Date().toISOString();

const report = {
  runStart, runEnd,
  boardId: BOARD_ID,
  bootWallMs,
  handshakesMs,
  uncontendedBaselineWriteMs: uncontendedWriteMs,
  totalLoggedCalls: allLogs.length,
  afterSeed: { revision: snapAfterSeed.revision, nodes: snapAfterSeed.nodes, edges: snapAfterSeed.edges, notes: snapAfterSeed.notes, changes: snapAfterSeed.changes },
  results,
  worst3RawCalls: worst3,
  cleanup,
};
writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');
console.log(`[${runEnd}] REPORT_SAVED ${REPORT_FILE}`);
console.log(JSON.stringify(report, null, 2));
