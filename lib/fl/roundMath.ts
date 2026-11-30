// Pure helpers for the federated round history and the Learn More tab.
// No imports on purpose: tests run this file directly with Node's type stripping.

export const CLASS_NAMES = ["person", "vehicle", "animal", "package"] as const;
export const LN4 = Math.log(4); // val loss of a model that guesses evenly among 4 classes
export const SHOWN_TESTS = ["coco", "own"] as const; // never "human" (no hand labels)
export const TEST_LABEL: Record<string, string> = {
  coco: "COCO photos (truth)",
  own: "own camera (agreement with YOLO)",
};

export type Dir = "up" | "down" | "same" | "na";
export interface Score { value: number | null; ci95?: [number, number] | null; all?: number | null; recall?: Record<string, number | null> }
export interface SyncTest {
  node: string; test: string; perClass: number[]; tooFew: { cls: number; n: number }[];
  base: Score; prev: Score; next: Score;
}
export interface SyncNode {
  train?: number; perClass?: number[]; keptEpoch?: number; maxEpochs?: number; updateNorm?: number;
  updatePct?: number; fedavgWeight?: number | null; valN?: number; valBefore?: number; valAfter?: number; valGlobal?: number;
}
export interface SyncRecord {
  round: number; prevRound: number; runId?: string; finished?: string | null; minTest?: number;
  startNorm?: number; newNorm?: number; globalMove?: number; source?: string;
  nodes?: Record<string, SyncNode>; tests?: SyncTest[];
}
export interface RunnerRow {
  node: string; test: string; label?: string; base: number | null; prev: number | null; next: number | null;
  vs_base?: string; vs_prev?: string; verdict_base?: string; verdict_prev?: string;
}
export interface RoundRecord {
  round: number; prevRound: number; runId?: string; finished?: string | null; savedAt?: number;
  runner?: { rows: RunnerRow[]; nodes?: Record<string, Record<string, unknown>> };
  extras?: SyncRecord;
}
export interface Verdict { dir: Dir; delta: number | null; text: string }
export interface ViewRow {
  node: string; test: string; label: string; base: number | null; prev: number | null; next: number | null;
  vsBase: Verdict; vsPrev: Verdict; tooFew: { cls: string; n: number }[]; scoredOnly: boolean;
}

const half = (s: Score): number | null =>
  s.ci95 && s.ci95.length === 2 ? (s.ci95[1] - s.ci95[0]) / 2 : null;

/** Same rule as the runner (round_report.verdict): a change counts only when it is
 *  larger than the wider of the two 95% half-intervals; otherwise "within noise". */
export function verdict(prev: Score, next: Score): Verdict {
  const a = prev.value, b = next.value;
  if (a == null || b == null) return { dir: "na", delta: null, text: "not scored" };
  const d = b - a;
  const pts = `${d >= 0 ? "+" : ""}${(d * 100).toFixed(1)}`;
  const noise = Math.max(half(prev) ?? 0, half(next) ?? 0);
  if (Math.abs(d) <= noise) return { dir: "same", delta: d, text: `${pts} (within noise)` };
  return { dir: d > 0 ? "up" : "down", delta: d, text: pts };
}

const RUNNER_DIR: Record<string, Dir> = { up: "up", down: "down", same: "same" };
const PENDING_TEXT = "waiting for class counts";

/** One row per node and test, from the synced extras (classes with too few test
 *  examples left out) or, until they arrive, the runner's own rows. Never "human". */
export function roundRows(r: RoundRecord): ViewRow[] {
  const tests = r.extras?.tests?.filter((t) => (SHOWN_TESTS as readonly string[]).includes(t.test));
  if (tests?.length) {
    return tests.map((t) => ({
      node: t.node, test: t.test, label: TEST_LABEL[t.test] ?? t.test,
      base: t.base.value, prev: t.prev.value, next: t.next.value,
      vsBase: verdict(t.base, t.next), vsPrev: verdict(t.prev, t.next),
      tooFew: (t.tooFew ?? []).map((f) => ({ cls: CLASS_NAMES[f.cls] ?? String(f.cls), n: f.n })),
      scoredOnly: true,
    }));
  }
  // Until the class counts arrive, the runner's numbers include classes with too few
  // test examples, so no headline number or arrow is shown for own camera. COCO has
  // 150 examples per class, so the runner's own COCO verdict already stands.
  const pending: Verdict = { dir: "na", delta: null, text: PENDING_TEXT };
  return (r.runner?.rows ?? [])
    .filter((x) => (SHOWN_TESTS as readonly string[]).includes(x.test))
    .map((x) => {
      const safe = x.test === "coco";
      return {
        node: x.node, test: x.test, label: TEST_LABEL[x.test] ?? x.test,
        base: safe ? x.base : null, prev: safe ? x.prev : null, next: safe ? x.next : null,
        vsBase: safe ? { dir: RUNNER_DIR[x.verdict_base ?? ""] ?? "na", delta: null, text: x.vs_base ?? "" } : pending,
        vsPrev: safe ? { dir: RUNNER_DIR[x.verdict_prev ?? ""] ?? "na", delta: null, text: x.vs_prev ?? "" } : pending,
        tooFew: [], scoredOnly: false,
      };
    });
}

const isScore = (s: unknown): s is Score =>
  !!s && typeof s === "object" && ((s as Score).value === null || typeof (s as Score).value === "number");

function isSyncTest(t: unknown): t is SyncTest {
  if (!t || typeof t !== "object") return false;
  const x = t as SyncTest;
  return typeof x.node === "string" && typeof x.test === "string" && Array.isArray(x.perClass)
    && x.perClass.every((n) => typeof n === "number") && isScore(x.base) && isScore(x.prev) && isScore(x.next)
    && (x.tooFew === undefined || Array.isArray(x.tooFew));
}

/** Plain-English line per node: what got better or worse than the previous round. */
export function nodeSummaries(rows: ViewRow[], prevRound: number): string[] {
  const nodes = [...new Set(rows.map((r) => r.node))].sort();
  return nodes.map((n) => {
    const mine = rows.filter((r) => r.node === n);
    const ups = mine.filter((r) => r.vsPrev.dir === "up").map((r) => r.label);
    const downs = mine.filter((r) => r.vsPrev.dir === "down").map((r) => r.label);
    const prevName = prevRound === 0 ? "the base model" : `round ${prevRound}`;
    let s = `Node ${n}: `;
    s += ups.length ? `better than ${prevName} on ${ups.join(", ")}` : `no real change vs ${prevName}`;
    if (downs.length) s += `; worse on ${downs.join(", ")}`;
    const waiting = mine.filter((r) => r.vsPrev.text === PENDING_TEXT).map((r) => r.label);
    if (waiting.length) s += `; ${waiting.join(", ")} waiting for class counts`;
    return s;
  });
}

/** Store update from the runner's 'done' post. Keeps any synced extras. */
export function mergeRunnerDone(
  rounds: RoundRecord[], results: { round?: unknown; prevRound?: unknown; rows?: unknown },
  runId: string | undefined, nodes: Record<string, Record<string, unknown>> | undefined, now: number,
): RoundRecord[] {
  const round = Number(results.round);
  if (!Number.isInteger(round) || round < 1 || !Array.isArray(results.rows)) return rounds;
  const rows = (results.rows as RunnerRow[]).filter((x) => x && x.test !== "human");
  const old = rounds.find((r) => r.round === round);
  const rec: RoundRecord = {
    ...old, round, prevRound: Number(results.prevRound ?? round - 1), runId: runId ?? old?.runId,
    savedAt: now, runner: { rows, nodes },
  };
  return [...rounds.filter((r) => r.round !== round), rec].sort((a, b) => a.round - b.round);
}

/** Validates a round_sync record; returns an error string or the cleaned record. */
export function cleanSync(x: unknown): SyncRecord | string {
  if (!x || typeof x !== "object") return "body must be an object";
  const r = x as SyncRecord;
  if (!Number.isInteger(r.round) || r.round < 1 || r.round > 10_000) return "round must be a positive integer";
  if (!Number.isInteger(r.prevRound) || r.prevRound !== r.round - 1) return "prevRound must be round - 1";
  if (r.tests !== undefined && !Array.isArray(r.tests)) return "tests must be a list";
  if (r.nodes !== undefined && (typeof r.nodes !== "object" || r.nodes === null || Array.isArray(r.nodes))) {
    return "nodes must be an object";
  }
  const tests = (r.tests ?? []).filter(isSyncTest).filter((t) => t.test !== "human")
    .map((t) => ({ ...t, tooFew: t.tooFew ?? [] }));
  return { ...r, tests };
}

/** Store update from round_sync. Keeps the runner rows of that round. */
export function mergeSync(rounds: RoundRecord[], s: SyncRecord, now: number): RoundRecord[] {
  const old = rounds.find((r) => r.round === s.round);
  const rec: RoundRecord = {
    ...old, round: s.round, prevRound: s.prevRound, runId: s.runId ?? old?.runId,
    finished: s.finished ?? old?.finished ?? null, savedAt: now, extras: s,
  };
  return [...rounds.filter((r) => r.round !== s.round), rec].sort((a, b) => a.round - b.round);
}

/** Round number the next Start would run. */
export function nextRound(rounds: RoundRecord[], liveRound?: unknown): number {
  const live = Number.isInteger(liveRound) ? (liveRound as number) : 0;
  return Math.max(0, live, ...rounds.map((r) => r.round)) + 1;
}

/** Balanced accuracy (scored classes) per node for one test across rounds: base,
 *  then each synced round's new model. One series per node. */
export function accuracySeries(rounds: RoundRecord[], test: string): { node: string; points: [string, number | null][] }[] {
  const synced = rounds.filter((r) => r.extras?.tests?.length).sort((a, b) => a.round - b.round);
  if (!synced.length) return [];
  const nodes = [...new Set(synced.flatMap((r) => r.extras!.tests!.map((t) => t.node)))].sort();
  return nodes.map((node) => {
    const first = synced[0].extras!.tests!.find((t) => t.node === node && t.test === test);
    const points: [string, number | null][] = [["base", first?.base.value ?? null]];
    for (const r of synced) {
      const t = r.extras!.tests!.find((x) => x.node === node && x.test === test);
      points.push([`R${r.round}`, t?.next.value ?? null]);
    }
    return { node, points };
  });
}

export const pct = (v: number | null | undefined, digits = 1): string =>
  typeof v === "number" ? `${(v * 100).toFixed(digits)}%` : "-";
