"use client";

import type { Experiment, Score, Step } from "@/components/fl/ExperimentTables";

// Plain local fine-tune cycles vs the same cycles with distillation toward the
// federated model (2026-11-29). Same reading as the cards above: green / red
// only when the difference is larger than the 95% intervals, otherwise gray.

const pct = (v: number) => `${Math.round(v * 100)}%`;

function find(steps: Step[], key: string): Step | undefined {
  return steps.find((s) => s.key === key);
}

function tone(plain: number, kd: number, noise: number): { color: string; arrow: string } {
  if (Math.abs(kd - plain) <= noise) return { color: "var(--muted)", arrow: "●" };
  return kd > plain ? { color: "var(--success)", arrow: "▲" } : { color: "var(--danger)", arrow: "▼" };
}

function noiseOf(a?: Score, b?: Score): number {
  return Math.max(a?.bal_pm ?? 0, b?.bal_pm ?? 0);
}

export function DistillationCompare({ data }: { data: Experiment }) {
  const d = data.distill;
  if (!d) return null;

  return (
    <div className="mt-6">
      <h2 className="font-sans text-base font-medium text-foreground">Distillation: does Node A keep its vehicles?</h2>
      <p className="mt-1 text-muted">
        Compared after cycle {d.cycles_done ?? "?"} on both sides (5 seeds, same first federated model): each local
        fine-tune also learns from the federated model, so classes a node has no data for are not forgotten. No class
        is left out. {d.settings}
      </p>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        {Object.entries(data.nodes).map(([name, block]) => {
          const plain = find(block.steps, d.plain_key);
          const kd = find(block.steps, d.distill_key);
          const pm = plain?.results.meva;
          const km = kd?.results.meva;
          if (!pm || !km) return null;
          const t = tone(pm.bal, km.bal, noiseOf(pm, km));
          const classes = Object.keys(km.recall);
          const vehicleFromCoco = name === "A";
          const verdict =
            t.arrow === "●"
              ? `${name}: no real change on its own test (${pct(pm.bal)} vs ${pct(km.bal)}).`
              : km.bal > pm.bal
                ? `${name} is better with distillation: ${pct(pm.bal)} → ${pct(km.bal)}.`
                : `${name} is worse with distillation: ${pct(pm.bal)} → ${pct(km.bal)}.`;
          return (
            <div key={name} className="rounded-xl border border-border p-3">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm text-foreground">Node {name}</h3>
                <span className="text-muted">plain → distillation</span>
              </div>
              <div className="mt-1 flex items-baseline gap-2 font-mono">
                <span className="text-lg text-muted">{pct(pm.bal)}</span>
                <span className="text-muted">→</span>
                <span className="text-3xl text-foreground">{pct(km.bal)}</span>
                <span className="text-lg" style={{ color: t.color }}>
                  {t.arrow} {km.bal >= pm.bal ? "+" : ""}
                  {Math.round((km.bal - pm.bal) * 100)}
                </span>
              </div>
              <p className="mt-1 text-foreground">{verdict}</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {classes.map((c) => {
                  const useCoco = vehicleFromCoco && c === "vehicle";
                  const a = useCoco ? plain?.results.coco?.recall.vehicle ?? 0 : pm.recall[c] ?? 0;
                  const b = useCoco ? kd?.results.coco?.recall.vehicle ?? 0 : km.recall[c] ?? 0;
                  const diff = b - a;
                  const color = Math.abs(diff) < 0.03 ? "var(--muted)" : diff > 0 ? "var(--success)" : "var(--danger)";
                  return (
                    <div key={c} className="rounded-lg border border-border px-2 py-1.5">
                      <div className="text-muted">{c}{useCoco ? " (COCO)" : ""}</div>
                      <div className="font-mono text-foreground">
                        {pct(a)} → {pct(b)}{" "}
                        <span style={{ color }}>{diff >= 0 ? "+" : ""}{Math.round(diff * 100)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              {vehicleFromCoco && (
                <p className="mt-2 text-muted">
                  A&apos;s vehicle score is measured on COCO vehicles; its own MEVA test has only 1 vehicle.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
