"use client";

import { useState } from "react";
import { accuracySeries, CLASS_NAMES, LN4, pct, TEST_LABEL, type RoundRecord, type SyncNode } from "@/lib/fl/roundMath";
import type { RoundsState } from "@/components/fl/RoundHistory";

// Learn More: how a round works, drawn only from recorded rounds (/api/fl/rounds,
// filled by fl_own/round_sync.py). Same card styling as the live round card.

const NODE_COLOR: Record<string, string> = { A: "var(--series-1)", B: "var(--series-2)", C: "var(--series-3)" };
const CLASS_COLOR = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];
const num = (v: number | null | undefined, d = 3) => (typeof v === "number" ? v.toFixed(d) : "-");

function ClassMix({ perClass }: { perClass?: number[] }) {
  if (!perClass?.length) return <div className="text-muted">class mix not recorded</div>;
  const total = perClass.reduce((a, b) => a + b, 0) || 1;
  return (
    <div>
      <div className="mt-1 flex h-2.5 w-full gap-[2px] overflow-hidden rounded">
        {perClass.map((c, i) => c > 0 && (
          <div key={i} style={{ width: `${(100 * c) / total}%`, background: CLASS_COLOR[i] }} title={`${CLASS_NAMES[i]}: ${c}`} />
        ))}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-muted">
        {perClass.map((c, i) => (
          <span key={i}><span style={{ color: CLASS_COLOR[i] }}>■</span> {CLASS_NAMES[i]} {c}</span>
        ))}
      </div>
    </div>
  );
}

/** Val loss per node: before training (start model), after local training, after
 *  the new global; dashed line at ln 4 = what an even guess over 4 classes scores. */
function ValLossChart({ nodes }: { nodes: [string, SyncNode][] }) {
  const W = 760, rowH = 30, left = 70, right = 16, top = 24;
  const vals = nodes.flatMap(([, n]) => [n.valBefore, n.valAfter, n.valGlobal]).filter((v): v is number => typeof v === "number");
  const xmax = Math.max(LN4 * 1.15, ...vals) * 1.05;
  const x = (v: number) => left + ((W - left - right) * v) / xmax;
  const H = top + rowH * nodes.length + 22;
  const marks: { key: keyof SyncNode; label: string; fill: string; stroke: string }[] = [
    { key: "valBefore", label: "before local training", fill: "var(--surface)", stroke: "var(--muted)" },
    { key: "valAfter", label: "after local training", fill: "var(--accent)", stroke: "var(--accent)" },
    { key: "valGlobal", label: "new global", fill: "var(--success)", stroke: "var(--success)" },
  ];
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-3xl" role="img" aria-label="Validation loss before and after training per node">
        {[0, 0.5, 1, 1.5, 2, 2.5].filter((t) => t <= xmax).map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={top - 6} y2={H - 18} stroke="var(--chart-grid)" />
            <text x={x(t)} y={H - 4} fontSize="12" textAnchor="middle" fill="var(--muted)">{t}</text>
          </g>
        ))}
        <line x1={x(LN4)} x2={x(LN4)} y1={top - 10} y2={H - 18} stroke="var(--danger)" strokeDasharray="4 3" strokeWidth={1.5} />
        <text x={x(LN4) - 4} y={top - 10} fontSize="12" textAnchor="end" fill="var(--foreground)">ln 4 = 1.39 (even guess)</text>
        {nodes.map(([id, n], i) => {
          const y = top + rowH * i + rowH / 2;
          const pts = marks.map((m) => n[m.key]).filter((v): v is number => typeof v === "number");
          return (
            <g key={id}>
              <text x={8} y={y + 4} fontSize="13" fill="var(--foreground)">Node {id}</text>
              {pts.length > 1 && <line x1={x(Math.min(...pts))} x2={x(Math.max(...pts))} y1={y} y2={y} stroke="var(--chart-axis)" strokeWidth={2} />}
              {marks.map((m) => {
                const v = n[m.key];
                if (typeof v !== "number") return null;
                return (
                  <circle key={m.key} cx={x(v)} cy={y} r={5} fill={m.fill} stroke={m.stroke} strokeWidth={2}>
                    <title>{`Node ${id}, ${m.label}: ${v.toFixed(3)}`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>
      <div className="flex flex-wrap gap-x-4 text-muted">
        {marks.map((m) => (
          <span key={m.key}>
            <svg width="12" height="12" className="mr-1 inline"><circle cx="6" cy="6" r="4" fill={m.fill} stroke={m.stroke} strokeWidth={2} /></svg>
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Balanced accuracy per node across rounds for one test (base, R1, R2, ...). */
function AccuracyLines({ rounds, test }: { rounds: RoundRecord[]; test: string }) {
  const series = accuracySeries(rounds, test);
  if (!series.length) return null;
  const W = 400, H = 210, left = 38, right = 44, top = 12, bottom = 24;
  const labels = series[0].points.map((p) => p[0]);
  const vals = series.flatMap((s) => s.points.map((p) => p[1])).filter((v): v is number => typeof v === "number");
  const lo = Math.max(0, Math.floor((Math.min(...vals) - 0.05) * 10) / 10);
  const hi = Math.min(1, Math.ceil((Math.max(...vals) + 0.05) * 10) / 10);
  const x = (i: number) => left + ((W - left - right) * i) / Math.max(1, labels.length - 1);
  const y = (v: number) => top + ((H - top - bottom) * (hi - v)) / (hi - lo || 1);
  const step = hi - lo > 0.4 ? 0.2 : 0.1;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
  // Direct labels at the line ends; nodes that end on the same spot share one label.
  const ends = new Map<number, string[]>();
  for (const s of series) {
    const last = [...s.points].reverse().find((p) => typeof p[1] === "number");
    if (!last) continue;
    const key = Math.round(y(last[1] as number) / 8);
    ends.set(key, [...(ends.get(key) ?? []), s.node]);
  }
  return (
    <div className="rounded-lg border border-border p-2">
      <div className="text-foreground">{TEST_LABEL[test] ?? test}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Balanced accuracy per node, ${test} test`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" />
            <text x={left - 4} y={y(t) + 3} fontSize="11" textAnchor="end" fill="var(--muted)">{Math.round(t * 100)}%</text>
          </g>
        ))}
        {labels.map((l, i) => <text key={l} x={x(i)} y={H - 6} fontSize="11" textAnchor="middle" fill="var(--muted)">{l}</text>)}
        {series.map((s) => {
          const pts = s.points.map((p, i) => [i, p[1]] as const).filter((p): p is readonly [number, number] => typeof p[1] === "number");
          const last = pts[pts.length - 1];
          const shared = last ? ends.get(Math.round(y(last[1]) / 8)) ?? [s.node] : [];
          const labelHere = shared[0] === s.node;
          return (
            <g key={s.node}>
              <polyline points={pts.map(([i, v]) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={NODE_COLOR[s.node]} strokeWidth={2} />
              {pts.map(([i, v]) => (
                <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={NODE_COLOR[s.node]} stroke="var(--surface)" strokeWidth={2}>
                  <title>{`Node ${s.node}, ${labels[i]}: ${pct(v)}`}</title>
                </circle>
              ))}
              {last && labelHere && (
                <text x={x(last[0]) + 7} y={y(last[1]) + 4} fontSize="12" fill="var(--foreground)">{shared.join(" ")}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function NodeLegend({ ids }: { ids: string[] }) {
  return (
    <div className="flex gap-4 text-muted">
      {ids.map((n) => <span key={n}><span style={{ color: NODE_COLOR[n] }}>━</span> Node {n}</span>)}
    </div>
  );
}

export function LearnMore({ state }: { state: RoundsState }) {
  const synced = state.rounds.filter((r) => r.extras?.nodes).sort((a, b) => a.round - b.round);
  const [pick, setPick] = useState<number | null>(null);
  if (state.error) return <section className="card p-4 text-xs text-danger">{state.error}</section>;
  if (!synced.length) {
    return <section className="card p-4 text-xs text-muted">No round details recorded yet (they arrive from the PC after each round).</section>;
  }
  const cur = synced.find((r) => r.round === pick) ?? synced[synced.length - 1];
  const ex = cur.extras!;
  const nodes = Object.entries(ex.nodes ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const total = nodes.reduce((a, [, n]) => a + (n.train ?? 0), 0);
  const moveMax = Math.max(...synced.map((r) => r.extras?.globalMove ?? 0), 0.001);
  const startName = ex.prevRound === 0 ? "base" : `round ${ex.prevRound}`;

  return (
    <div className="flex flex-col gap-4">
      <section className="card p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-sans text-base font-medium text-foreground">1 · Local fine-tuning on each node</h2>
            <p className="text-muted">
              In round {cur.round} each node starts from the {startName} model and trains on its own camera events
              (labels from YOLO at confidence ≥ 0.6), keeping the epoch with the lowest val loss.
            </p>
          </div>
          <div className="flex gap-1">
            {synced.map((r) => (
              <button key={r.round} onClick={() => setPick(r.round)}
                className={`rounded-lg px-3 py-1.5 ${r.round === cur.round ? "bg-accent-dim text-foreground" : "border border-border text-muted"}`}>
                Round {r.round}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {nodes.map(([id, n]) => (
            <div key={id} className="rounded-lg border border-border p-2">
              <div className="flex justify-between">
                <span className="text-foreground">Node {id}</span>
                <span className="text-muted">{n.train ?? "-"} training examples</span>
              </div>
              <ClassMix perClass={n.perClass} />
              <div className="mt-2 font-mono text-muted">
                val loss {num(n.valBefore)} → <span className="text-foreground">{num(n.valAfter)}</span> (on {n.valN ?? "-"} held-out events)
                <br />
                update size {num(n.updateNorm, 2)} = <span className="text-foreground">{num(n.updatePct, 1)}%</span> of model size {num(ex.startNorm, 1)}
                <br />
                epochs kept <span className="text-foreground">{n.keptEpoch ?? "-"}</span> of {n.maxEpochs ?? 30}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <div className="text-foreground">Val loss, round {cur.round} (lower is better)</div>
          <ValLossChart nodes={nodes} />
        </div>
      </section>

      <section className="card p-4 text-xs">
        <h2 className="font-sans text-base font-medium text-foreground">2 · Federated learning (weighted FedAvg on the PC)</h2>
        <p className="text-muted">
          The Flower server on the PC averages the weights the nodes send. Each node counts in proportion to its examples:
          weight = examples / total. Camera data never leaves a node, only weights.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-border p-2">
            <div className="text-foreground">FedAvg weight per node, round {cur.round}</div>
            {nodes.map(([id, n]) => (
              <div key={id} className="mt-1.5">
                <div className="flex justify-between font-mono text-muted">
                  <span>Node {id}: {n.train ?? "-"} / {total}</span>
                  <span className="text-foreground">{pct(n.fedavgWeight)}</span>
                </div>
                <div className="mt-0.5 h-2 rounded bg-surface-raised">
                  <div className="h-2 rounded" style={{ width: `${100 * (n.fedavgWeight ?? 0)}%`, background: NODE_COLOR[id] }} />
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-border p-2">
            <div className="text-foreground">Global move per round</div>
            <p className="text-muted">L2 distance between the round&apos;s starting and new global weights.</p>
            {synced.map((r) => {
              const m = r.extras?.globalMove, s = r.extras?.startNorm;
              return (
                <div key={r.round} className="mt-1.5">
                  <div className="flex justify-between font-mono text-muted">
                    <span>Round {r.round}</span>
                    <span className="text-foreground">{num(m, 3)} ({m && s ? ((100 * m) / s).toFixed(1) : "-"}% of model size)</span>
                  </div>
                  <div className="mt-0.5 h-2 rounded bg-surface-raised">
                    <div className="h-2 rounded bg-accent" style={{ width: `${(100 * (m ?? 0)) / moveMax}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-foreground">Balanced accuracy, base → each round (one more point per round)</span>
          <NodeLegend ids={nodes.map(([id]) => id)} />
        </div>
        <div className="mt-1 grid gap-2 md:grid-cols-2">
          <AccuracyLines rounds={synced} test="coco" />
          <AccuracyLines rounds={synced} test="own" />
        </div>
        <p className="mt-1 text-muted">
          The COCO lines overlap: every node scores the same global model on the same COCO photos. Classes with fewer than 10
          test examples are left out (too few to score).
        </p>
      </section>

      <section className="card p-4 text-xs">
        <h2 className="font-sans text-base font-medium text-foreground">3 · Terms</h2>
        <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-muted">
          <li><span className="text-foreground">Update size</span>: L2 distance between the weights a node received and the weights it sent back, √Σ(w_sent − w_received)². Shown as % of the model&apos;s own L2 norm (≈ {num(ex.startNorm, 1)}).</li>
          <li><span className="text-foreground">Val loss</span>: mean cross-entropy, −log p(correct class), on the node&apos;s own held-out events (never trained on). ln 4 ≈ 1.39 is what a model spreading probability evenly over 4 classes scores.</li>
          <li><span className="text-foreground">Epochs kept</span>: training runs up to 30 epochs; the node keeps the epoch with the lowest val loss (early stopping).</li>
          <li><span className="text-foreground">Balanced accuracy</span>: mean recall over the scored classes, so a rare class counts as much as a common one. An arrow counts only when the change is bigger than the 95% interval.</li>
          <li><span className="text-foreground">Own camera</span>: agreement with YOLO on the node&apos;s own test events, not truth. COCO photos (a public labeled dataset) are the truth test.</li>
        </ul>
      </section>
    </div>
  );
}
