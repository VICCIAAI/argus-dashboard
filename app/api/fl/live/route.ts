import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { configuredNodes } from "@/lib/nodes";
import { hasAnySession, nodeToken } from "@/lib/session";
import { ACTIVE, readLive, runnerOnline, updateLive } from "@/lib/fl/liveRound";

// Live round from the Federated page. GET: state for the page (signed in).
// POST {action: "start"}: admin only; one run at a time; refused when the PC
// runner is not online. The PC runner picks the request up (see ./runner).

export const dynamic = "force-dynamic";

/** Name of a node whose session token passes that node's admin-only route. */
async function adminNode(jar: Awaited<ReturnType<typeof cookies>>): Promise<string | null> {
  for (const node of configuredNodes()) {
    const token = nodeToken(jar, node.id);
    if (!token) continue;
    try {
      // /api/node/wifi always requires an admin token on the node (403 otherwise).
      const res = await fetch(`${node.baseUrl}/api/node/wifi`, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(5000),
      });
      if (res.status !== 401 && res.status !== 403) return node.name;
    } catch {
      /* unreachable node: try the next one */
    }
  }
  return null;
}

export async function GET() {
  const jar = await cookies();
  if (!hasAnySession(jar)) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const s = await readLive();
  return NextResponse.json({ ...s, runnerOnline: runnerOnline(s), now: Date.now() });
}

export async function POST(req: Request) {
  const jar = await cookies();
  if (!hasAnySession(jar)) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "start") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const admin = await adminNode(jar);
  if (!admin) {
    return NextResponse.json({
      error: "Your admin sign-in on the nodes has expired (nodes forget sign-ins when they restart). Open Controls, sign in to any node with the admin account, then press Start round 2 again.",
    }, { status: 403 });
  }
  const current = await readLive();
  if (ACTIVE.includes(current.phase)) return NextResponse.json({ error: "A round is already running." }, { status: 409 });
  if (!runnerOnline(current)) {
    return NextResponse.json({ error: "The round runner on the PC is not online, so the Flower server cannot start. Start it on the PC (Start-Runner.cmd) and try again." }, { status: 503 });
  }
  const next = await updateLive(() => ({
    phase: "requested", requestedAt: Date.now(), requestedBy: `admin via ${admin}`, error: null,
    message: "Waiting for the PC runner to start the Flower server", runnerSeen: current.runnerSeen, disk: current.disk,
  }));
  return NextResponse.json(next, { status: 202 });
}
