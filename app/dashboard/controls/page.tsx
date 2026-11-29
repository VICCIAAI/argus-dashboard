"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useNodes } from "@/hooks/useNodes";
import type { NodeState } from "@/hooks/useNodeHealth";
import { readErrorText } from "@/hooks/useNodeControls";
import { createApi } from "@/lib/api";
import { DashboardNav } from "@/components/DashboardNav";
import { NodeControlCard } from "@/components/controls/NodeControlCard";
import { ConfirmDialog } from "@/components/controls/ConfirmDialog";

interface BulkResult {
  nodeId: string;
  name: string;
  ok: boolean;
  text: string;
}

const SKIPPED: Partial<Record<NodeState, string>> = {
  signin: "skipped, not signed in",
  offline: "skipped, offline",
  connecting: "skipped, still connecting",
};

// Streaming and Wi-Fi for every configured node, side by side. Like the
// overview this ignores the node picker.
export default function ControlsPage() {
  const { status } = useAuth();
  const router = useRouter();
  const { nodes, loaded } = useNodes();
  const [states, setStates] = useState<Record<string, NodeState>>({});
  const [refreshKey, setRefreshKey] = useState(0);
  const [running, setRunning] = useState<boolean | null>(null);
  const [results, setResults] = useState<BulkResult[] | null>(null);
  const [confirmingOff, setConfirmingOff] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  const onState = useCallback((nodeId: string, state: NodeState | null) => {
    setStates((prev) => {
      const next = { ...prev };
      if (state) next[nodeId] = state;
      else delete next[nodeId];
      return next;
    });
  }, []);

  /** Set every signed-in, answering node; the rest are reported as skipped. */
  async function setAll(enabled: boolean) {
    setConfirmingOff(false);
    setRunning(enabled);
    setResults(null);
    const outcomes = await Promise.all(
      nodes.map(async (node): Promise<BulkResult> => {
        const state = states[node.id] ?? "connecting";
        const skipped = SKIPPED[state];
        if (skipped) return { nodeId: node.id, name: node.name, ok: false, text: skipped };
        try {
          const done = await createApi(node.id).setStreaming(enabled);
          return {
            nodeId: node.id,
            name: node.name,
            ok: done.enabled === enabled,
            text: done.enabled ? "streaming on" : "streaming off",
          };
        } catch (cause) {
          return { nodeId: node.id, name: node.name, ok: false, text: readErrorText(cause) };
        }
      }),
    );
    setResults(outcomes);
    setRefreshKey((n) => n + 1);
    setRunning(null);
  }

  if (status !== "authenticated") {
    return (
      <div className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-8">
        <p className="sr-only">
          {status === "loading" ? "Checking session…" : "Redirecting…"}
        </p>
        <div className="skeleton mb-6 h-10 w-72" />
        <div className="skeleton h-64 w-full" />
      </div>
    );
  }

  const busy = running !== null;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1600px] flex-1 flex-col px-4 py-6 sm:px-8">
      <DashboardNav title="Node controls" />

      {nodes.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted">
            {loaded ? "Could not load the node list" : "Loading nodes…"}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4 lg:gap-6">
          <section aria-label="All nodes" className="card flex flex-col gap-3 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-medium text-foreground">All nodes</h2>
                <p className="text-xs text-muted">
                  Acts on every node this browser is signed in to.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void setAll(true)}
                  className="min-h-11 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {running === true ? "Turning on…" : "All nodes on"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmingOff(true)}
                  className="min-h-11 rounded-full border border-danger/60 px-5 py-2 text-sm font-semibold text-danger transition-colors hover:bg-danger/10 disabled:opacity-50"
                >
                  {running === false ? "Turning off…" : "All nodes off"}
                </button>
              </div>
            </div>

            {results && (
              <ul aria-label="Results" role="status" className="flex flex-col gap-1 text-sm">
                {results.map((result) => (
                  <li key={result.nodeId} className="flex flex-wrap gap-x-2">
                    <span className="text-foreground">{result.name}:</span>
                    <span className={result.ok ? "text-success" : "text-danger"}>
                      {result.text}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3 lg:gap-6">
            {nodes.map((node, i) => (
              <NodeControlCard
                key={node.id}
                node={node}
                delay={i * 60}
                refreshKey={refreshKey}
                onState={onState}
              />
            ))}
          </div>
        </div>
      )}

      {confirmingOff && (
        <ConfirmDialog
          title="Turn streaming off on all nodes?"
          confirmLabel="All nodes off"
          danger
          onConfirm={() => void setAll(false)}
          onCancel={() => setConfirmingOff(false)}
        >
          <p>
            Every signed-in node stops streaming its camera. Nodes that are offline or not signed
            in are skipped.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
