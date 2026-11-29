"use client";

import { useEffect, useState } from "react";
import { AMBER } from "@/lib/format";
import { ExperimentTables, type Experiment, type Score, type Step } from "@/components/fl/ExperimentTables";
import { DistillationCompare } from "@/components/fl/DistillationCompare";

// At-a-glance view of the 2026-11-29 training experiment (Gio: "digestible at
// a glance"). Everything shown is computed from the same file as the tables:
// GET /api/fl/experiment. A change counts as real only when "before" lies
// outside the 95% interval of "now"; otherwise it is shown gray.

const CHAIN = ["flr1", "local-meva", "F1", "L1", "F2", "L2", "F3", "L3"];
const SHORT: Record<string, string> = {
  flr1: "before", "local-meva": "local", F1: "fed 1", L1: "FT 1", F2: "fed 2", L2: "FT 2", F3: "fed 3", L3: "FT 3",
};
const GUESS = 1 / 3;
const pct = (v: number) => `${Math.round(v * 100)}%`;

type Dir = "up" | "down" | "flat";

function step(steps: Step[], key: string): Step | undefined {
  return steps.find((s) => s.key === key);
}

function lastKey(steps: Step[]): string {
  const keys = steps.map((s) => s.key).filter((k) => /^[FL]\d+$/.test(k));
  return keys[keys.length - 1] ?? "local-meva";
}

/** Real change only when "before" is outside the 95% interval of "now". */
function direction(before: number, now: Score): Dir {
  const half = typeof now.bal_pm === "number" ? now.bal_pm : 0;
  if (Math.abs(now.bal - before) <= half) return "flat";
  return now.bal > before ? "up" : "down";
}

const DIR_STYLE: Record<Dir, { color: string; arrow: string }> = {
  up: { color: "var(--success)", arrow: "▲" },
  down: { color: "var(--danger)", arrow: "▼" },
  flat: { color: "var(--muted)", arrow: "●" },
};

function verdict(node: string, before: number, now: Score, best: boolean, dir: Dir): string {
  const change = now.bal - before;
  const size = dir === "flat" ? "did not change beyond the noise" : change > 0.3 ? "got much better" : change > 0 ? "got better" : "got worse";
  return `${node} ${size}: ${pct(before)} → ${pct(now.bal)}${best ? ", the best it has been" : ""}.`;
}

function Sawtooth({ steps }: { steps: Step[] }) {
  const pts = CHAIN.map((k) => ({ k, s: step(steps, k)?.results.meva })).filter((p) => p.s) as { k: string; s: Score }[];
  const W = 320, H = 150, L = 30, R = 8, T = 10, B = 26;
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, pts.length - 1);
  const y = (v: number) => T + (1 - v) * (H - T - B);
  const color = (k: string) => (k.startsWith("F") ? "var(--series-2)" : k === "flr1" ? "var(--muted)" : "var(--series-1)");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Balanced accuracy per step">
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
          <text x={L - 4} y={y(v) + 3} textAnchor="end" fontSize={9} fill="var(--muted)">{pct(v)}</text>
        </g>
      ))}
      <line x1={L} x2={W - R} y1={y(GUESS)} y2={y(GUESS)} stroke="var(--muted)" strokeDasharray="3 3" strokeWidth={1} />
      <text x={W - R} y={y(GUESS) - 3} textAnchor="end" fontSize={8} fill="var(--muted)">guessing</text>
      <polyline
        fill="none"
        stroke="var(--muted)"
        strokeOpacity={0.5}
        strokeWidth={1.5}
        points={pts.map((p, i) => `${x(i)},${y(p.s.bal)}`).join(" ")}
      />
      {pts.map((p, i) => (
        <g key={p.k}>
          {typeof p.s.bal_pm === "number" && (
            <line x1={x(i)} x2={x(i)} y1={y(Math.min(1, p.s.bal + p.s.bal_pm))} y2={y(Math.max(0, p.s.bal - p.s.bal_pm))} stroke={color(p.k)} strokeWidth={1} />
          )}
          <circle cx={x(i)} cy={y(p.s.bal)} r={3.5} fill={color(p.k)}>
            <title>{`${SHORT[p.k]}: ${pct(p.s.bal)}`}</title>
          </circle>
          <text x={x(i)} y={H - 8} textAnchor="middle" fontSize={8} fill="var(--muted)">{SHORT[p.k]}</text>
        </g>
      ))}
    </svg>
  );
}

function ClassStrip({ before, now, warn }: { before?: Score; now?: Score; warn?: Record<string, string> }) {
  if (!before || !now) return null;
  return (
    <div className="mt-2 grid grid-cols-3 gap-2">
      {Object.keys(now.recall).map((c) => {
        const b = before.recall[c] ?? 0;
        const n = now.recall[c] ?? 0;
        const d = n - b;
        const w = warn?.[c];
        const color = w ? "var(--danger)" : Math.abs(d) < 0.02 ? "var(--muted)" : d > 0 ? "var(--success)" : "var(--danger)";
        return (
          <div key={c} className="rounded-lg border border-border px-2 py-1.5">
            <div className="text-muted">{c}</div>
            {w ? (
              <div className="font-mono" style={{ color }}>{w}</div>
            ) : (
              <div className="font-mono text-foreground">
                {pct(b)} → {pct(n)}{" "}
                <span style={{ color }}>{d >= 0 ? "+" : ""}{Math.round(d * 100)}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ExperimentResults() {
  const [data, setData] = useState<Experiment | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/fl/experiment", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) setError(body?.error ?? `HTTP ${res.status}`);
        else setData(body as Experiment);
      })
      .catch(() => {
        if (!cancelled) setError("Experiment results could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <section className="card p-4 text-xs text-muted">{error}</section>;
  if (!data) return <section className="card p-4 text-xs text-muted">Loading the training results…</section>;

  const nodes = Object.entries(data.nodes).map(([name, block]) => {
    const steps = block.steps;
    const before = step(steps, "flr1")?.results.meva;
    const lastK = lastKey(steps);
    const now = step(steps, lastK)?.results.meva;
    const local = step(steps, "local-meva")?.results.meva;
    const fed = steps.filter((s) => /^F\d+$/.test(s.key)).map((s) => s.results.meva?.bal ?? 0);
    const trained = steps.filter((s) => /^(F|L)\d+$|^local-/.test(s.key)).map((s) => s.results.meva?.bal ?? 0);
    const ownBefore = step(steps, "flr1")?.results.own;
    const ownNow = step(steps, lastK)?.results.own;
    const ownCounts = block.test_per_class.own ?? {};
    const ownMeasurable = Object.values(ownCounts).filter((v) => v >= 10).length >= 2;
    return { name, steps, before, now, local, fed, trained, ownBefore, ownNow, ownMeasurable, lastK };
  });

  const aSteps = data.nodes.A?.steps ?? [];
  const aFedVehicle = Math.max(
    0,
    ...aSteps.filter((s) => /^F\d+$/.test(s.key)).map((s) => s.results.coco?.recall.vehicle ?? 0),
  );
  const aNowVehicle = step(aSteps, lastKey(aSteps))?.results.coco?.recall.vehicle ?? 0;
  const fedMean = (i: number) => nodes.reduce((sum, n) => sum + (n.fed[i] ?? 0), 0) / nodes.length;
  const beats = nodes.filter((n) => n.now && n.local && n.now.bal - n.local.bal > (n.now.bal_pm ?? 0)).map((n) => n.name);
  const bestOwn = nodes.filter((n) => n.ownMeasurable && n.ownNow).sort((a, b) => b.ownNow!.bal - a.ownNow!.bal)[0];

  return (
    <section className="card p-4 text-xs">
      <h2 className="font-sans text-base font-medium text-foreground">Training results: what improved, what didn&apos;t</h2>
      <p className="mt-1 text-muted">
        Balanced accuracy on each node&apos;s own test set (MEVA security cameras, never trained on). 33% is guessing.
        Base classes only; the detector&apos;s class is not an input.
      </p>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-success/30 bg-success/10 p-3">
          <div className="font-medium text-success">Improved</div>
          <ul className="mt-1 list-disc pl-4 text-foreground">
            <li>
              Every node is far above where it started:{" "}
              {nodes.map((n) => `${n.name} ${pct(n.before?.bal ?? 0)} → ${pct(n.now?.bal ?? 0)}`).join(", ")}.
            </li>
            {beats.length > 0 && (
              <li>
                Federated + local fine-tune now beats local-only training on {beats.join(" and ")}.
              </li>
            )}
            <li>Node A learns vehicles from B and C through federation (up to {pct(aFedVehicle)}; alone it has none).</li>
          </ul>
        </div>
        <div className="rounded-xl border border-danger/30 bg-danger/10 p-3">
          <div className="font-medium text-danger">Didn&apos;t</div>
          <ul className="mt-1 list-disc pl-4 text-foreground">
            <li>
              The federated model alone stopped improving: {nodes[0]?.fed.map((_, i) => pct(fedMean(i))).join(" → ")} (mean of nodes).
            </li>
            <li>
              Node A forgets those vehicles in its own fine-tune ({pct(aFedVehicle)} → {pct(aNowVehicle)}).
            </li>
            <li style={{ color: AMBER }}>
              Our own cameras: still weak{bestOwn?.ownNow ? ` (best ${bestOwn.name} ${pct(bestOwn.ownNow.bal)})` : ""}.
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {nodes.map((n) => {
          if (!n.before || !n.now) return null;
          const dir = direction(n.before.bal, n.now);
          const st = DIR_STYLE[dir];
          const best = n.now.bal >= Math.max(...n.trained) - 1e-9;
          const beforeStep = step(n.steps, "flr1");
          const nowStep = step(n.steps, n.lastK);
          const warn =
            n.name === "A"
              ? { vehicle: `${pct(aFedVehicle)} → ${pct(aNowVehicle)} forgets` }
              : undefined;
          return (
            <div key={n.name} className="rounded-xl border border-border p-3">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm text-foreground">Node {n.name}</h3>
                <span className="text-muted">before → now</span>
              </div>
              <div className="mt-1 flex items-baseline gap-2 font-mono">
                <span className="text-lg text-muted">{pct(n.before.bal)}</span>
                <span className="text-muted">→</span>
                <span className="text-3xl text-foreground">{pct(n.now.bal)}</span>
                <span className="text-lg" style={{ color: st.color }}>
                  {st.arrow} {n.now.bal >= n.before.bal ? "+" : ""}
                  {Math.round((n.now.bal - n.before.bal) * 100)}
                </span>
              </div>
              {typeof n.now.bal_pm === "number" && (
                <div className="text-muted">now ± {Math.round(n.now.bal_pm * 100)} points (95%, 5 seeds)</div>
              )}
              <p className="mt-1 text-foreground">{verdict(n.name, n.before.bal, n.now, best, dir)}</p>

              <Sawtooth steps={n.steps} />
              <div className="flex gap-3 text-muted">
                <span><span style={{ color: "var(--series-2)" }}>●</span> federated</span>
                <span><span style={{ color: "var(--series-1)" }}>●</span> local / fine-tune</span>
              </div>

              <ClassStrip
                before={beforeStep?.results.meva}
                now={nowStep?.results.meva}
                warn={warn}
              />
              {n.name === "A" && (
                <div className="mt-2 rounded-lg border border-danger/40 bg-danger/10 px-2 py-1.5 text-danger">
                  Vehicles: learns them from B and C (up to {pct(aFedVehicle)}) but forgets them on its own
                  fine-tune ({pct(aNowVehicle)}). Measured on COCO vehicles; A&apos;s own MEVA test has 1 vehicle.
                </div>
              )}

              <div className="mt-2 rounded-lg border px-2 py-1.5" style={{ borderColor: AMBER, color: AMBER }}>
                Own cameras:{" "}
                {n.ownMeasurable && n.ownBefore && n.ownNow
                  ? `${pct(n.ownBefore.bal)} → ${pct(n.ownNow.bal)}, still weak`
                  : "not measurable (almost all one class)"}
              </div>
            </div>
          );
        })}
      </div>

      <DistillationCompare data={data} />

      <details className="mt-4">
        <summary className="cursor-pointer text-muted">Details: every step, every test set, confusion matrices</summary>
        <div className="mt-3">
          <ExperimentTables data={data} />
        </div>
      </details>
    </section>
  );
}
