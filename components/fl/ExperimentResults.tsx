"use client";

import { useEffect, useState } from "react";

// The base-class training experiment (2026-11-29): every step per node on
// three fixed test sets. Data: GET /api/fl/experiment (a file compiled on the
// PC). Read-only; nothing here trains or changes a node.

type Score = {
  bal: number;
  bal_pm?: number | null;
  ci?: [number, number] | null;
  acc: number;
  recall: Record<string, number>;
  precision?: Record<string, number | null>;
  confusion?: Record<string, Record<string, number>>;
  seeds: number;
};

type TestKey = "meva" | "coco" | "own";
type Step = { key: string; label: string; results: Partial<Record<TestKey, Score>> };
type NodeBlock = { test_per_class: Partial<Record<TestKey, Record<string, number>>>; steps: Step[] };
type Experiment = {
  generated_at: string;
  notes: string[];
  tests: Record<TestKey, string>;
  nodes: Record<string, NodeBlock>;
  a_vehicle: { step: string; coco: number | null; own: number | null }[];
};

const TESTS: TestKey[] = ["meva", "coco", "own"];

function fmtScore(s: Score | undefined): string {
  if (!s) return "-";
  const b = s.bal.toFixed(3);
  if (typeof s.bal_pm === "number") return `${b} ± ${s.bal_pm.toFixed(3)}`;
  if (s.ci) return `${b} [${s.ci[0].toFixed(2)}-${s.ci[1].toFixed(2)}]`;
  return b;
}

function Confusion({ m }: { m: Record<string, Record<string, number>> }) {
  const rows = Object.keys(m);
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(m[r]))));
  return (
    <table className="mt-1 text-[11px]">
      <thead>
        <tr>
          <th className="pr-2 text-left text-muted">true ↓ / said →</th>
          {cols.map((c) => (
            <th key={c} className="px-1 text-right text-muted">{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r}>
            <td className="pr-2 text-foreground">{r}</td>
            {cols.map((c) => (
              <td key={c} className={`px-1 text-right ${c === r ? "text-success" : "text-muted"}`}>
                {m[r][c] ?? 0}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ExperimentResults() {
  const [data, setData] = useState<Experiment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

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

  if (error) {
    return (
      <section className="card p-4 text-xs">
        <h2 className="text-sm text-foreground">Training experiment (MEVA / COCO)</h2>
        <p className="mt-2 text-muted">{error}</p>
      </section>
    );
  }
  if (!data) {
    return (
      <section className="card p-4 text-xs">
        <p className="text-muted">Loading experiment results…</p>
      </section>
    );
  }

  return (
    <section className="card p-4 text-xs">
      <h2 className="text-sm text-foreground">Training experiment: local fine-tune and federated cycles</h2>
      <p className="mt-1 text-muted">
        Balanced accuracy on each node&apos;s fixed test sets (0.333 = guessing with 3 classes). ± is the 95% interval
        over seeds; [a-b] is a 95% bootstrap interval for a single model. Click a step for its confusion matrices.
        Compiled {data.generated_at}.
      </p>
      <ul className="mt-2 list-disc pl-4 text-muted">
        {data.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>

      {Object.entries(data.nodes).map(([node, block]) => (
        <div key={node} className="mt-4">
          <h3 className="text-sm text-foreground">Node {node}</h3>
          <p className="text-muted">
            Test events:{" "}
            {TESTS.map((t) => {
              const c = block.test_per_class[t];
              return c
                ? `${data.tests[t]}: ${Object.entries(c)
                    .filter(([, v]) => v)
                    .map(([k, v]) => `${k} ${v}`)
                    .join(", ")}`
                : null;
            })
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full min-w-[720px] border-collapse">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th className="py-1 pr-2">Step</th>
                  {TESTS.map((t) => (
                    <th key={t} className="py-1 pr-2">{data.tests[t]}</th>
                  ))}
                  <th className="py-1">Recall per class ({data.tests.meva})</th>
                </tr>
              </thead>
              <tbody>
                {block.steps.map((step) => {
                  const id = `${node}-${step.key}`;
                  const meva = step.results.meva;
                  return (
                    <tr key={step.key} className="border-b border-border align-top">
                      <td className="py-1 pr-2 text-foreground">
                        <button
                          className="text-left underline-offset-2 hover:underline"
                          onClick={() => setOpen(open === id ? null : id)}
                        >
                          {step.label}
                        </button>
                        {open === id && (
                          <div className="mt-1">
                            {TESTS.map((t) => {
                              const m = step.results[t]?.confusion;
                              return m ? (
                                <div key={t} className="mt-1">
                                  <span className="text-muted">{data.tests[t]} (seed 0)</span>
                                  <Confusion m={m} />
                                </div>
                              ) : null;
                            })}
                          </div>
                        )}
                      </td>
                      {TESTS.map((t) => (
                        <td key={t} className="py-1 pr-2 font-mono">{fmtScore(step.results[t])}</td>
                      ))}
                      <td className="py-1 text-muted">
                        {meva
                          ? Object.entries(meva.recall)
                              .map(([k, v]) => `${k} ${typeof v === "number" ? v.toFixed(2) : "-"}`)
                              .join(", ")
                          : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <div className="mt-4">
        <h3 className="text-sm text-foreground">Node A vehicle recall</h3>
        <p className="text-muted">
          Node A has no vehicles in its own MEVA data, so anything it recognises came from the other nodes.
        </p>
        <table className="mt-1 border-collapse">
          <thead>
            <tr className="text-left text-muted">
              <th className="pr-4">Step</th>
              <th className="pr-4">{data.tests.coco}</th>
              <th>{data.tests.own}</th>
            </tr>
          </thead>
          <tbody>
            {data.a_vehicle.map((r) => (
              <tr key={r.step}>
                <td className="pr-4 text-foreground">{r.step}</td>
                <td className="pr-4 font-mono">{typeof r.coco === "number" ? r.coco.toFixed(2) : "-"}</td>
                <td className="font-mono">{typeof r.own === "number" ? r.own.toFixed(2) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
