import { promises as fs } from "node:fs";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import { dataDir, serialized } from "@/lib/fl/store";

// Live federated round, started from the console (Gio, 2026-11-29).
// The Flower server runs on Gio's PC, so a small runner there (fl_own/live_runner.py)
// polls this console with a shared token: it picks up a start request, runs the
// real round (server on the PC, clients on the nodes) and posts progress back.

export type LivePhase =
  | "idle" | "requested" | "starting" | "waiting" | "training"
  | "aggregating" | "scoring" | "done" | "error";

export const ACTIVE: LivePhase[] = ["requested", "starting", "waiting", "training", "aggregating", "scoring"];
export const RUNNER_STALE_MS = 25_000;

export interface LiveState {
  phase: LivePhase;
  runId?: string;
  requestedAt?: number;
  requestedBy?: string;
  message?: string;
  error?: string | null;
  runnerSeen?: number;
  server?: Record<string, unknown>;
  nodes?: Record<string, Record<string, unknown>>;
  disk?: Record<string, Record<string, unknown>>;
  results?: unknown;
  updatedAt?: number;
}

const file = () => path.join(dataDir(), "live-round.json");

export async function readLive(): Promise<LiveState> {
  try {
    return JSON.parse(await fs.readFile(file(), "utf8")) as LiveState;
  } catch {
    return { phase: "idle" };
  }
}

export function updateLive(change: (s: LiveState) => LiveState): Promise<LiveState> {
  return serialized(async () => {
    const next = { ...change(await readLive()), updatedAt: Date.now() };
    await fs.mkdir(dataDir(), { recursive: true });
    const tmp = `${file()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(next), "utf8");
    await fs.rename(tmp, file());
    return next;
  });
}

/** The runner's shared secret (ARGUS_RUNNER_TOKEN, 32+ chars), compared in constant time. */
export function runnerAuthorized(header: string | null): boolean {
  const want = process.env.ARGUS_RUNNER_TOKEN?.trim() ?? "";
  const got = (header ?? "").replace(/^Bearer\s+/i, "").trim();
  if (want.length < 32 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export function runnerOnline(s: LiveState): boolean {
  return !!s.runnerSeen && Date.now() - s.runnerSeen < RUNNER_STALE_MS;
}
