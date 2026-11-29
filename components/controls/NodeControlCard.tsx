"use client";

import { useEffect, useState } from "react";
import type { NodeOption } from "@/lib/nodes";
import { createApi } from "@/lib/api";
import { formatEpoch } from "@/lib/format";
import { useNodeHealth, type NodeState } from "@/hooks/useNodeHealth";
import { readErrorText, useStreaming } from "@/hooks/useNodeControls";
import { NodeSignIn } from "@/components/NodeSignIn";
import { StatusDot } from "@/components/StatusDot";
import { WifiSection } from "./WifiSection";

const STATE_COPY: Record<NodeState, string> = {
  connecting: "Connecting…",
  online: "Online",
  offline: "Offline",
  signin: "Sign-in needed",
};

/**
 * One node's controls. Each card polls and fails on its own, like a
 * NodePanel, and tells the page its state so "all nodes" knows whom to act on.
 */
export function NodeControlCard({
  node,
  delay = 0,
  refreshKey,
  onState,
}: {
  node: NodeOption;
  delay?: number;
  /** Bumped by the page after an all-nodes action, to read again at once. */
  refreshKey: number;
  onState: (nodeId: string, state: NodeState | null) => void;
}) {
  const { state, recheck } = useNodeHealth(node.id);

  useEffect(() => {
    onState(node.id, state);
  }, [node.id, state, onState]);
  useEffect(() => () => onState(node.id, null), [node.id, onState]);

  return (
    <section
      aria-label={node.name}
      className={`card rise flex min-w-0 flex-col overflow-hidden ${
        state === "offline" ? "border-danger/35" : ""
      }`}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <StatusDot
            tone={state === "online" ? "live" : state === "offline" ? "down" : "idle"}
            pulse={state === "online"}
          />
          <h2 className="truncate text-base font-medium text-foreground">{node.name}</h2>
        </div>
        <span
          role="status"
          className={`text-xs ${state === "offline" ? "text-danger" : "text-muted"}`}
        >
          {STATE_COPY[state]}
        </span>
      </div>

      {state === "signin" ? (
        <NodeSignIn nodeId={node.id} nodeName={node.name} onSignedIn={recheck} />
      ) : state === "connecting" ? (
        <div className="px-4 pb-4">
          <div className="skeleton h-24 w-full" />
          <p className="sr-only">Connecting to {node.name}…</p>
        </div>
      ) : state === "offline" ? (
        <p className="border-t border-border px-4 py-4 text-sm text-muted">
          Not answering. Check that it is powered and on this network.
        </p>
      ) : (
        <>
          <StreamingControl nodeId={node.id} nodeName={node.name} refreshKey={refreshKey} />
          <WifiSection nodeId={node.id} nodeName={node.name} refreshKey={refreshKey} />
        </>
      )}
    </section>
  );
}

/** The camera-streaming switch, with its state and when it last changed. */
function StreamingControl({
  nodeId,
  nodeName,
  refreshKey,
}: {
  nodeId: string;
  nodeName: string;
  refreshKey: number;
}) {
  const streaming = useStreaming(nodeId, refreshKey);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = streaming.data;

  async function toggle() {
    if (!current) return;
    setPending(true);
    setError(null);
    try {
      await createApi(nodeId).setStreaming(!current.enabled);
    } catch (cause) {
      setError(readErrorText(cause));
    }
    // Whatever happened, show what the node says now.
    await streaming.reload();
    setPending(false);
  }

  if (streaming.unsupported) {
    return (
      <p className="border-t border-border px-4 py-4 text-sm text-muted">
        Streaming: not supported on this node (update node software).
      </p>
    );
  }

  return (
    <div className="border-t border-border px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-foreground">Camera streaming</h3>
          <p className="mt-0.5 text-xs text-muted" aria-live="polite">
            {current
              ? `${current.enabled ? "On" : "Off"} since ${formatEpoch(current.since)}`
              : streaming.settled
                ? "State unavailable"
                : "Reading…"}
            {current?.camera ? ` · ${current.camera}` : ""}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={current?.enabled ?? false}
          aria-label={`Streaming on ${nodeName}`}
          disabled={!current || pending}
          onClick={() => void toggle()}
          className={`relative inline-flex h-11 w-[5.5rem] shrink-0 items-center rounded-full border px-1 text-xs font-semibold transition-colors disabled:opacity-60 ${
            current?.enabled
              ? "border-transparent bg-success text-background"
              : "border-border bg-surface-raised text-muted"
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute h-8 w-8 rounded-full bg-background/90 transition-all ${
              current?.enabled ? "left-[calc(100%-2.25rem)]" : "left-1"
            }`}
          />
          <span
            className={`w-full ${current?.enabled ? "pr-9 text-left pl-3" : "pl-9 text-right pr-3"}`}
          >
            {pending ? "…" : current?.enabled ? "On" : "Off"}
          </span>
        </button>
      </div>
      {pending && <p className="mt-2 text-xs text-muted">Applying…</p>}
      {(error ?? (streaming.error && !current ? streaming.error : null)) && (
        <p
          role="alert"
          className="mt-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          {error ?? streaming.error}
        </p>
      )}
    </div>
  );
}
