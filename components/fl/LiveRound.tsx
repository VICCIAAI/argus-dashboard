"use client";

import { useCallback, useEffect, useState } from "react";
import { DIR_ARROW, DIR_COLOR, type RoundsState } from "@/components/fl/RoundHistory";
import { nodeSummaries, roundRows, type RunnerRow } from "@/lib/fl/roundMath";

// Start and watch a live federated round (Flower server on the PC, clients on
// the nodes). State comes from /api/fl/live, written by the PC runner.

type Row = { node: string; test: string; label: string; base: number | null; prev: number | null; next: number | null; vs_base: string; vs_prev: string; verdict_base: string; verdict_prev: string };
type Live = {
  phase: string; message?: string; error?: string | null; runnerOnline?: boolean; runId?: string;
  server?: { status?: string; round?: number; log?: string[] };
  nodes?: Record<string, { status?: string; train?: number; per_class?: number[]; val_loss?: number; update_norm?: number; sent?: boolean; received?: boolean }>;
  disk?: Record<string, { used?: string; free?: string; clips?: string; streaming?: string }>;
  results?: { rows?: Row[]; summary?: string[]; saved?: string; round?: number; prevRound?: number };
};

const ACTIVE = ["requested", "starting", "waiting", "training", "aggregating", "scoring"];
const PHASE_TEXT: Record<string, string> = {
  idle: "Ready", requested: "Start requested", starting: "Starting the Flower server on the PC",
  waiting: "Waiting for Nodes A, B and C to connect", training: "Nodes training on their own events",
  aggregating: "PC averaging the updates (weighted FedAvg)", scoring: "Scoring the new model on every node",
  done: "Round finished", error: "Stopped with an error",
};
const pct = (v: number | null | undefined) => (typeof v === "number" ? `${(v * 100).toFixed(1)}%` : "-");

export function LiveRound({ history }: { history?: RoundsState }) {
  const [s, setS] = useState<Live | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/fl/live", { cache: "no-store" });
      if (res.ok) setS(await res.json());
    } catch {
      /* keep the last state */
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 2000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function start() {
    setErr(null);
    setConfirm(false);
    const res = await fetch("/api/fl/live", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }),
    });
    if (!res.ok) setErr((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
    load();
  }

  const phase = s?.phase ?? "idle";
  const running = ACTIVE.includes(phase);
  const liveRoundNo = s?.results?.round;
  const nextNo = history?.nextRound ?? (typeof liveRoundNo === "number" ? liveRoundNo + 1 : null);
  const startLabel = nextNo ? `Start round ${nextNo}` : "Start next round";
  // Results of the last round: the saved record (classes with too few test examples
  // left out) when it exists, else the runner's rows. Never the human-label test.
  const resultRound = liveRoundNo ?? (history?.rounds.length ? Math.max(...history.rounds.map((r) => r.round)) : undefined);
  const prevNo = s?.results?.prevRound ?? (typeof resultRound === "number" ? resultRound - 1 : undefined);
  const saved = history?.rounds.find((r) => r.round === resultRound && r.extras?.tests?.length);
  const view = saved
    ? roundRows(saved)
    : roundRows({ round: resultRound ?? 0, prevRound: prevNo ?? 0, runner: { rows: (s?.results?.rows ?? []) as RunnerRow[] } });
  const prevLabel = prevNo === undefined ? "Previous" : prevNo === 0 ? "Base" : `Round ${prevNo}`;
  const nextLabel = resultRound === undefined ? "New" : `Round ${resultRound}`;
  return (
    <section className="card p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-sans text-base font-medium text-foreground">Federated round (live)</h2>
          <p className="text-muted">
            The Flower server on the PC averages (weighted FedAvg); Nodes A, B and C train on their own events.
            {nextNo && nextNo > 1 ? ` Next round starts from the round ${nextNo - 1} model.` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span style={{ color: s?.runnerOnline ? "var(--success)" : "var(--danger)" }}>
            ● PC runner {s?.runnerOnline ? "online" : "offline"}
          </span>
          {!confirm ? (
            <button
              className="rounded-lg bg-accent-dim px-3 py-2 text-foreground disabled:opacity-50"
              disabled={running || !s?.runnerOnline}
              onClick={() => setConfirm(true)}
            >
              {running ? "Round running…" : startLabel}
            </button>
          ) : (
            <span className="flex items-center gap-2">
              <span className="text-foreground">{nextNo ? `Start round ${nextNo} now?` : "Start the live round now?"} (about 3 minutes)</span>
              <button className="rounded-lg bg-success/20 px-3 py-2 text-success" onClick={start}>Yes, start</button>
              <button className="rounded-lg border border-border px-3 py-2 text-muted" onClick={() => setConfirm(false)}>Cancel</button>
            </span>
          )}
        </div>
      </div>
      {err && <p className="mt-2 rounded-lg border border-danger/40 bg-danger/10 p-2 text-danger">{err}</p>}
      <p className="mt-3 text-foreground">
        <b>{PHASE_TEXT[phase] ?? phase}</b>
        {s?.message ? ` · ${s.message}` : ""}
        {s?.runId ? ` · run ${s.runId}` : ""}
      </p>
      {phase === "error" && s?.error && <p className="mt-1 text-danger">{s.error}</p>}

      <div className="mt-3 grid gap-2 md:grid-cols-3">
        {["A", "B", "C"].map((n) => {
          const c = s?.nodes?.[n] ?? {};
          const d = s?.disk?.[n] ?? {};
          return (
            <div key={n} className="rounded-lg border border-border p-2">
              <div className="flex justify-between">
                <span className="text-foreground">Node {n}</span>
                <span className="text-muted">{c.status ?? "idle"}</span>
              </div>
              <div className="mt-1 font-mono text-muted">
                examples {c.train ?? "-"}
                {c.per_class ? ` (person ${c.per_class[0]}, vehicle ${c.per_class[1]}, animal ${c.per_class[2]}, package ${c.per_class[3]})` : ""}
                <br />
                val loss {typeof c.val_loss === "number" ? c.val_loss.toFixed(3) : "-"} · update size{" "}
                {typeof c.update_norm === "number" ? c.update_norm.toFixed(2) : "-"}
                <br />
                weights sent {c.sent ? "✓" : "-"} · global received {c.received ? "✓" : "-"}
              </div>
              <div className="mt-1 text-muted">
                SD card: used {d.used ?? "?"}, free {d.free ?? "?"}, clips {d.clips ?? "?"}, streaming {d.streaming ?? "?"}
              </div>
            </div>
          );
        })}
      </div>
      {s?.server?.log?.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-muted">Server log (PC)</summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap text-muted">{s.server.log.join("\n")}</pre>
        </details>
      ) : null}

      {view.length ? (
        <div className="mt-4">
          <h3 className="text-sm text-foreground">
            Results at a glance (base → {prevLabel.toLowerCase()} → {nextLabel.toLowerCase()})
          </h3>
          <ul className="mt-1 list-disc pl-4 text-foreground">
            {nodeSummaries(view, prevNo ?? 0).map((t) => <li key={t}>{t}</li>)}
          </ul>
          <table className="mt-2 w-full border-collapse">
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th className="py-1">Node</th><th>Test</th><th>Base</th><th>{prevLabel}</th><th>{nextLabel}</th><th>vs base</th><th>vs {prevLabel.toLowerCase()}</th>
              </tr>
            </thead>
            <tbody>
              {view.map((r) => (
                <tr key={r.node + r.test} className="border-b border-border">
                  <td className="py-1 text-foreground">{r.node}</td>
                  <td className="text-muted">
                    {r.label}
                    {r.tooFew.length > 0 && <div>too few to score: {r.tooFew.map((f) => `${f.cls} (${f.n})`).join(", ")}</div>}
                  </td>
                  <td className="font-mono">{pct(r.base)}</td>
                  <td className="font-mono">{pct(r.prev)}</td>
                  <td className="font-mono text-foreground">{pct(r.next)}</td>
                  <td style={{ color: DIR_COLOR[r.vsBase.dir] }}>{DIR_ARROW[r.vsBase.dir]} {r.vsBase.text}</td>
                  <td style={{ color: DIR_COLOR[r.vsPrev.dir] }}>{DIR_ARROW[r.vsPrev.dir]} {r.vsPrev.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="mt-2">
            <summary className="cursor-pointer text-muted">Raw numbers</summary>
            <pre className="mt-1 max-h-64 overflow-auto text-muted">{JSON.stringify(view, null, 1)}</pre>
          </details>
          <p className="mt-1 text-muted">
            Own camera = agreement with YOLO, not truth. Gray = inside the 95% noise.
            {saved ? " Classes with fewer than 10 test examples are left out." : " Class counts still syncing from the nodes."}
            {s?.results?.saved ? ` Saved: ${s.results.saved}` : ""}
          </p>
        </div>
      ) : null}
    </section>
  );
}
