"use client";

import { useCallback, useEffect, useState } from "react";
import { nodeSummaries, pct, roundRows, type Dir, type RoundRecord, type Verdict, type ViewRow } from "@/lib/fl/roundMath";

// Every finished federated round, newest first and open; older rounds collapsed.
// Verdict arrows on top, raw numbers collapsed. Data: /api/fl/rounds.

export const DIR_COLOR: Record<Dir, string> = { up: "var(--success)", down: "var(--danger)", same: "var(--muted)", na: "var(--muted)" };
export const DIR_ARROW: Record<Dir, string> = { up: "▲", down: "▼", same: "●", na: "○" };
const ROUNDS_POLL_MS = 10_000;

export interface RoundsState { rounds: RoundRecord[]; nextRound: number | null; error: string | null }

/** Polls the round history (new rounds appear after the runner's 'done' post). */
export function useRounds(): RoundsState {
  const [s, setS] = useState<RoundsState>({ rounds: [], nextRound: null, error: null });
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/fl/rounds", { cache: "no-store" });
      if (!res.ok) {
        setS((p) => ({ ...p, error: `Round history unavailable (HTTP ${res.status})` }));
        return;
      }
      const j = (await res.json()) as { rounds?: RoundRecord[]; nextRound?: number };
      setS({ rounds: j.rounds ?? [], nextRound: j.nextRound ?? null, error: null });
    } catch {
      setS((p) => ({ ...p, error: "Round history unavailable (console unreachable)" }));
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, ROUNDS_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);
  return s;
}

export function VerdictText({ v }: { v: Verdict }) {
  return <span style={{ color: DIR_COLOR[v.dir] }}>{DIR_ARROW[v.dir]} {v.text}</span>;
}

function RowLine({ r, prevName }: { r: ViewRow; prevName: string }) {
  return (
    <div className="mt-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-muted">{r.label}</span>
        <span className="font-mono text-foreground">{pct(r.prev)} → {pct(r.next)}</span>
      </div>
      <div className="flex flex-wrap justify-between gap-x-2 font-mono">
        <span>vs {prevName} <VerdictText v={r.vsPrev} /></span>
        <span>vs base <VerdictText v={r.vsBase} /></span>
      </div>
      {r.tooFew.length > 0 && (
        <div className="text-muted">
          too few to score: {r.tooFew.map((f) => `${f.cls} (${f.n} test example${f.n === 1 ? "" : "s"})`).join(", ")}
        </div>
      )}
    </div>
  );
}

function RawNumbers({ r }: { r: RoundRecord }) {
  const tests = r.extras?.tests ?? [];
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-muted">Raw numbers</summary>
      {tests.length > 0 && (
        <table className="mt-1 w-full border-collapse font-mono">
          <thead>
            <tr className="border-b border-border text-left text-muted">
              <th className="py-1">Node</th><th>Test</th><th>Test examples (person/vehicle/animal/package)</th>
              <th>Base</th><th>Prev</th><th>New</th><th>New, all classes</th><th>New 95%</th>
            </tr>
          </thead>
          <tbody>
            {tests.map((t) => (
              <tr key={t.node + t.test} className="border-b border-border">
                <td className="py-1 text-foreground">{t.node}</td><td className="text-muted">{t.test}</td>
                <td>{t.perClass.join(" / ")}</td><td>{pct(t.base.value)}</td><td>{pct(t.prev.value)}</td>
                <td className="text-foreground">{pct(t.next.value)}</td><td>{pct(t.next.all)}</td>
                <td>{t.next.ci95 ? `${pct(t.next.ci95[0])}–${pct(t.next.ci95[1])}` : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <pre className="mt-1 max-h-64 overflow-auto text-muted">{JSON.stringify(r, null, 1)}</pre>
    </details>
  );
}

function RoundSection({ r, open }: { r: RoundRecord; open: boolean }) {
  const rows = roundRows(r);
  const prevName = r.prevRound === 0 ? "base" : `round ${r.prevRound}`;
  const nodes = [...new Set(rows.map((x) => x.node))].sort();
  const origin = r.runId === "saved" ? " · saved model" : r.runId ? ` · run ${r.runId}` : "";
  return (
    <details open={open} className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer">
        <span className="font-sans text-sm text-foreground">Round {r.round}</span>
        <span className="text-muted"> · from {prevName}{origin}{r.finished ? ` · finished ${r.finished}` : ""}</span>
        <span className="ml-2 font-mono">
          {rows.filter((x) => x.test === "own").map((x) => (
            <span key={x.node} className="mr-2" style={{ color: DIR_COLOR[x.vsPrev.dir] }} title={`Node ${x.node} own camera vs ${prevName}`}>
              {x.node} {DIR_ARROW[x.vsPrev.dir]}
            </span>
          ))}
        </span>
      </summary>
      {rows.length === 0 ? (
        <p className="mt-2 text-muted">No scores recorded for this round.</p>
      ) : (
        <>
          <ul className="mt-2 list-disc pl-4 text-foreground">
            {nodeSummaries(rows, r.prevRound).map((t) => <li key={t}>{t}</li>)}
          </ul>
          <div className="mt-2 grid gap-2 md:grid-cols-3">
            {nodes.map((n) => (
              <div key={n} className="rounded-lg border border-border p-2">
                <span className="text-foreground">Node {n}</span>
                {rows.filter((x) => x.node === n).map((x) => <RowLine key={x.test} r={x} prevName={prevName} />)}
              </div>
            ))}
          </div>
          {!rows[0].scoredOnly && (
            <p className="mt-1 text-muted">Class counts for this round have not arrived from the PC yet (fl_own/round_sync.py); own-camera scores appear once they do.</p>
          )}
        </>
      )}
      <RawNumbers r={r} />
    </details>
  );
}

export function RoundHistory({ state }: { state: RoundsState }) {
  const newestFirst = [...state.rounds].sort((a, b) => b.round - a.round);
  return (
    <section className="card p-4 text-xs">
      <h2 className="font-sans text-base font-medium text-foreground">Round history</h2>
      <p className="text-muted">
        Balanced accuracy of each round&apos;s new global model, by node. ▲ better · ▼ worse · ● inside the 95% noise.
        Classes with fewer than 10 test examples are &quot;too few to score&quot; and left out. Own camera = agreement with YOLO, not truth.
      </p>
      {state.error && <p className="mt-2 text-danger">{state.error}</p>}
      {!state.error && newestFirst.length === 0 && <p className="mt-2 text-muted">No finished rounds recorded yet.</p>}
      <div className="mt-3 flex flex-col gap-2">
        {newestFirst.map((r, i) => <RoundSection key={r.round} r={r} open={i === 0} />)}
      </div>
    </section>
  );
}
