import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { hasAnySession } from "@/lib/session";
import { readLive, runnerAuthorized } from "@/lib/fl/liveRound";
import { readRounds, updateRounds } from "@/lib/fl/rounds";
import { cleanSync, mergeSync, nextRound } from "@/lib/fl/roundMath";

// Round history. GET (signed in): every finished round, oldest first, and the
// number the next Start would run. POST (runner token): one record from
// fl_own/round_sync.py with the details only the PC and nodes hold.

export const dynamic = "force-dynamic";

export async function GET() {
  const jar = await cookies();
  if (!hasAnySession(jar)) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  try {
    const [rounds, live] = await Promise.all([readRounds(), readLive()]);
    const liveRound = (live.results as { round?: unknown } | undefined)?.round;
    return NextResponse.json({ rounds, nextRound: nextRound(rounds, liveRound) });
  } catch (err) {
    console.error("rounds read failed", err);
    return NextResponse.json({ error: "Round history could not be read" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!runnerAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const text = await req.text();
  if (text.length > 200_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const rec = cleanSync(body);
  if (typeof rec === "string") return NextResponse.json({ error: rec }, { status: 400 });
  try {
    const rounds = await updateRounds((r) => mergeSync(r, rec, Date.now()));
    return NextResponse.json({ ok: true, round: rec.round, rounds: rounds.length });
  } catch (err) {
    console.error("rounds save failed", err);
    return NextResponse.json({ error: "Round history file could not be read or written" }, { status: 500 });
  }
}
