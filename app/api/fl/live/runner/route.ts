import { NextResponse } from "next/server";
import { runnerAuthorized, updateLive, type LiveState } from "@/lib/fl/liveRound";
import { mergeRunnerDone } from "@/lib/fl/roundMath";
import { updateRounds } from "@/lib/fl/rounds";

// The PC runner's side (token only, no browser session).
// GET: heartbeat; returns {start: true, runId} once when a start was requested.
// POST: progress patch from the runner (phase, server, nodes, disk, results, error).

export const dynamic = "force-dynamic";

const ALLOWED: (keyof LiveState)[] = ["phase", "message", "error", "server", "nodes", "disk", "results", "runId"];

export async function GET(req: Request) {
  if (!runnerAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  let start = false;
  let runId = "";
  await updateLive((s) => {
    if (s.phase === "requested") {
      start = true;
      runId = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
      return { ...s, phase: "starting", runId, runnerSeen: Date.now(), message: "PC runner starting the Flower server" };
    }
    return { ...s, runnerSeen: Date.now() };
  });
  return NextResponse.json({ start, runId });
}

export async function POST(req: Request) {
  if (!runnerAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const patch = (await req.json().catch(() => null)) as Partial<LiveState> | null;
  if (!patch || typeof patch !== "object") return NextResponse.json({ error: "Bad body" }, { status: 400 });
  const clean: Partial<LiveState> = {};
  for (const k of ALLOWED) if (k in patch) (clean as Record<string, unknown>)[k] = (patch as Record<string, unknown>)[k];
  if (JSON.stringify(clean).length > 200_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  const next = await updateLive((s) => ({ ...s, ...clean, runnerSeen: Date.now() }));
  if (next.phase === "done" && clean.results && typeof clean.results === "object") {
    // Keep every finished round for the history. A failure here must not fail the post.
    try {
      await updateRounds((r) =>
        mergeRunnerDone(r, clean.results as Record<string, unknown>, next.runId, next.nodes, Date.now()));
    } catch (err) {
      console.error("saving the finished round failed", err);
    }
  }
  return NextResponse.json({ ok: true, phase: next.phase });
}
