"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createApi } from "@/lib/api";
import type { StreamingState, WifiState } from "@/lib/nodeControls";

/** Streaming state is polled at this pace, like the node's health. */
export const CONTROLS_POLL_MS = 5_000;
/** The Wi-Fi state is polled faster while a switch is under way. */
const WIFI_FAST_POLL_MS = 2_000;

type Api = ReturnType<typeof createApi>;

export interface Polled<T> {
  data: T | null;
  /** The node answered 404: its software predates this route. */
  unsupported: boolean;
  /** The last read failed for another reason; data is the last good one. */
  error: string | null;
  /** True once a read has finished, whatever its outcome. */
  settled: boolean;
  reload: () => Promise<void>;
}

/** Read one node route now and then, keeping the last good answer. */
function usePolled<T>(
  nodeId: string,
  read: (api: Api) => Promise<T>,
  intervalMs: number,
  /** Bumped by the caller to read again right away. */
  refreshKey: number,
): Polled<T> {
  const [data, setData] = useState<T | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const value = await read(createApi(nodeId));
      if (!alive.current) return;
      setData(value);
      setUnsupported(false);
      setError(null);
    } catch (cause) {
      if (!alive.current) return;
      if (cause instanceof ApiError && cause.status === 404) {
        setUnsupported(true);
        setError(null);
      } else {
        setError(readErrorText(cause));
      }
    }
    if (alive.current) setSettled(true);
  }, [nodeId, read]);

  useEffect(() => {
    alive.current = true;
    // First read on the next tick, then every interval.
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), intervalMs);
    return () => {
      alive.current = false;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, intervalMs, refreshKey]);

  return { data, unsupported, error, settled, reload: load };
}

const readStreaming = (api: Api) => api.getStreaming();
const readWifi = (api: Api) => api.getWifi();

export function useStreaming(nodeId: string, refreshKey: number): Polled<StreamingState> {
  return usePolled(nodeId, readStreaming, CONTROLS_POLL_MS, refreshKey);
}

export function useWifi(nodeId: string, fast: boolean, refreshKey: number): Polled<WifiState> {
  return usePolled(nodeId, readWifi, fast ? WIFI_FAST_POLL_MS : CONTROLS_POLL_MS, refreshKey);
}

/** Plain words for a failed call to a node, without any response body. */
export function readErrorText(cause: unknown): string {
  if (!(cause instanceof ApiError)) return "Something went wrong";
  switch (cause.status) {
    case 0:
      return "Cannot reach the node";
    case 400:
      return "The node rejected that input";
    case 401:
      return "Not signed in to this node";
    case 403:
      return "Not allowed";
    case 404:
      return "Not supported on this node (update node software)";
    case 502:
      return "Node not answering";
    default:
      return `Node returned an error (${cause.status})`;
  }
}
