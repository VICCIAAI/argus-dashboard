// Run: node --experimental-strip-types --test tests/roundMath.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accuracySeries, cleanSync, mergeRunnerDone, mergeSync, nextRound, nodeSummaries, roundRows, verdict,
  type RoundRecord, type SyncRecord,
} from "../lib/fl/roundMath.ts";

const score = (value: number | null, lo?: number, hi?: number) => ({ value, ci95: lo === undefined ? null : [lo, hi!] as [number, number] });

test("verdict is gray when the change is inside the wider 95% half-interval", () => {
  const v = verdict(score(0.446, 0.417, 0.854), score(0.457, 0.431, 0.872));
  assert.equal(v.dir, "same");
  assert.equal(v.text, "+1.1 (within noise)");
});

test("verdict is up or down when the change beats the noise", () => {
  assert.equal(verdict(score(0.539, 0.5, 0.6), score(0.912, 0.85, 0.94)).dir, "up");
  assert.equal(verdict(score(0.9, 0.88, 0.92), score(0.5, 0.48, 0.52)).dir, "down");
});

test("verdict is not scored when a value is missing", () => {
  assert.equal(verdict(score(null), score(0.5)).dir, "na");
});

const sync = (round: number, extra: Partial<SyncRecord> = {}): SyncRecord => ({
  round, prevRound: round - 1, runId: `run${round}`,
  nodes: { A: { train: 10 } },
  tests: [
    { node: "C", test: "own", perClass: [280, 12, 0, 1], tooFew: [{ cls: 3, n: 1 }],
      base: score(0.42, 0.38, 0.8), prev: score(0.446, 0.417, 0.854), next: score(0.457, 0.431, 0.872) },
    { node: "C", test: "human", perClass: [11, 92, 0, 0], tooFew: [], base: score(0.4), prev: score(0.4), next: score(0.5) },
  ],
  ...extra,
});

test("cleanSync drops the human-label test and rejects bad rounds", () => {
  const ok = cleanSync(sync(2));
  assert.ok(typeof ok !== "string");
  assert.deepEqual(ok.tests!.map((t) => t.test), ["own"]);
  assert.equal(typeof cleanSync({ round: 0, prevRound: -1 }), "string");
  assert.equal(typeof cleanSync({ round: 3, prevRound: 1 }), "string");
  assert.equal(typeof cleanSync(null), "string");
});

test("roundRows uses synced scores, names too-few classes, and never shows human", () => {
  const rows = roundRows({ round: 2, prevRound: 1, extras: sync(2) });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].test, "own");
  assert.deepEqual(rows[0].tooFew, [{ cls: "package", n: 1 }]);
  assert.equal(rows[0].vsPrev.dir, "same");
});

test("before class counts arrive, own camera shows no unfiltered headline or arrow; human never shows", () => {
  const rec: RoundRecord = { round: 2, prevRound: 1, runner: { rows: [
    { node: "C", test: "coco", base: 0.88, prev: 0.88, next: 0.868, vs_prev: "-1.2 (within noise)", verdict_prev: "same" },
    { node: "C", test: "own", base: 0.613, prev: 0.631, next: 0.305, vs_prev: "-32.6", verdict_prev: "down", vs_base: "-30.8", verdict_base: "down" },
    { node: "C", test: "human", base: 0.4, prev: 0.44, next: 0.47 },
  ] } };
  const rows = roundRows(rec);
  assert.deepEqual(rows.map((r) => r.test), ["coco", "own"]);
  assert.equal(rows[0].next, 0.868);
  assert.equal(rows[1].next, null);
  assert.equal(rows[1].vsPrev.dir, "na");
  const line = nodeSummaries(rows, 1)[0];
  assert.doesNotMatch(line, /worse/);
  assert.match(line, /own camera \(agreement with YOLO\) waiting for class counts/);
});

test("cleanSync drops malformed test entries instead of storing them", () => {
  const rec = cleanSync({ round: 3, prevRound: 2, tests: [{ node: "A", test: "own" }, sync(3).tests![0]] });
  assert.ok(typeof rec !== "string");
  assert.equal(rec.tests!.length, 1);
  assert.equal(roundRows({ round: 3, prevRound: 2, extras: rec }).length, 1);
});

test("runner 'done' and sync merge into one record per round, in order", () => {
  let r: RoundRecord[] = [];
  r = mergeSync(r, sync(2), 1);
  r = mergeRunnerDone(r, { round: 2, prevRound: 1, rows: [{ node: "A", test: "human" }, { node: "A", test: "own" }] }, "x", undefined, 2);
  r = mergeSync(r, sync(1), 3);
  assert.deepEqual(r.map((x) => x.round), [1, 2]);
  assert.ok(r[1].extras, "sync extras survive the runner post");
  assert.deepEqual(r[1].runner!.rows.map((x) => x.test), ["own"]);
  assert.equal(mergeRunnerDone(r, { rows: [] }, "y", undefined, 4), r, "a post without a round number changes nothing");
});

test("nextRound follows the newest finished round", () => {
  assert.equal(nextRound([]), 1);
  assert.equal(nextRound([{ round: 1, prevRound: 0 }, { round: 2, prevRound: 1 }]), 3);
  assert.equal(nextRound([{ round: 2, prevRound: 1 }], 3), 4);
});

test("accuracySeries starts at base and grows one point per synced round", () => {
  const s = accuracySeries([{ round: 2, prevRound: 1, extras: sync(2) }, { round: 1, prevRound: 0, extras: sync(1) }], "own");
  assert.deepEqual(s.map((x) => x.node), ["C"]);
  assert.deepEqual(s[0].points.map((p) => p[0]), ["base", "R1", "R2"]);
  assert.equal(s[0].points[0][1], 0.42);
});
