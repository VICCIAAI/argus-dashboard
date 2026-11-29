import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { NodeConfig } from "@/lib/nodes";
import { findNode } from "@/lib/nodeSessions";
import { nodeToken } from "@/lib/session";
import { selectedNode } from "@/lib/selectedNode";
import { answers } from "@/lib/discovery/scan";
import { parseStreamingRequest, parseWifiRequest } from "@/lib/nodeControls";

// Server-side proxy to the ARGUS nodes' API.
//
// The JWT lives in an HttpOnly cookie on *this* origin, so client-side
// fetches to the backend origin never carry it — against the real node
// (every route there sits behind `require_auth`) that's a 401, and the
// mock backend only hid the problem by not checking. Everything the
// browser needs goes through here instead: same-origin request in,
// cookie read server-side, `Authorization: Bearer` added on the way
// out. The token still never reaches client JS.
//
// `/api/argus/<suffix>` maps to `<backend>/api/<suffix>`, allowlisted
// below — this is a proxy to specific endpoints, not an open relay to
// anything on the node. <backend> is the node named by `?node=<id>`, or
// the one picked in the nav when there is none. Either way it is looked
// up by id in ARGUS_NODES (lib/nodes.ts), never a URL from the browser.
// Each node's token stays in that node's own cookie and is only ever sent
// to that node.

const GET_ALLOWED = [
  /^status$/,
  /^system\/thermal$/,
  /^system\/thermal\/history$/,
  /^system\/thermal\.csv$/,
  /^events$/,
  /^events\/\d+\/snapshot$/,
  /^events\/\d+\/clip$/,
  /^camera\/snapshot$/,
  /^camera\/stream$/,
  /^federated\/samples$/,
  /^federated\/suggestions$/,
  /^federated\/scores$/,
  /^events\/\d+$/,
  // Node controls (read side): the camera-streaming switch and the Wi-Fi
  // state. Exactly these two; nothing else under node/.
  /^node\/streaming$/,
  /^node\/wifi$/,
];

// Deliberately only labels and machine suggestions, and generating
// suggestions writes nothing but the node's suggestions file. Starting a
// round, bootstrapping synthetic rows and rolling back a model are operator
// decisions made outside the console, so /federated/round and
// /federated/samples/bootstrap must never be added.
const POST_ALLOWED = [
  /^events\/\d+\/label$/,
  /^federated\/suggestions\/generate$/,
  // Machine labels for events the model is very sure of. Marked machine on
  // the node, never counted as reviewed, never over a person's label.
  /^federated\/autolabel$/,
  // Node controls (write side). Both bodies are validated below and rebuilt
  // from the known fields, so nothing else rides along to the node.
  /^node\/streaming$/,
  /^node\/wifi$/,
];

// The MJPEG stream is an open-ended response; nothing here may be cached
// or buffered into a static payload.
export const dynamic = "force-dynamic";

async function bearer(node: NodeConfig): Promise<string | null> {
  return nodeToken(await cookies(), node.id);
}

/** The node this request is for; null when it names an unknown id. */
async function targetNode(request: NextRequest): Promise<NodeConfig | null> {
  const id = request.nextUrl.searchParams.get("node");
  return id === null ? selectedNode() : findNode(id);
}

function unknownNode() {
  return NextResponse.json({ error: "Unknown node" }, { status: 404 });
}

/** The caller's query string, minus the one parameter that is ours. */
function upstreamQuery(request: NextRequest): string {
  const params = new URLSearchParams(request.nextUrl.searchParams);
  params.delete("node");
  const query = params.toString();
  return query ? `?${query}` : "";
}

function unauthorized() {
  return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
}

function forbidden(suffix: string) {
  return NextResponse.json(
    { error: `Path not proxied: /api/${suffix}` },
    { status: 403 },
  );
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

function unreachable(name: string, baseUrl: string) {
  return NextResponse.json(
    { error: `Cannot reach ${name} at ${baseUrl}` },
    { status: 502 },
  );
}

/** Pass the upstream response straight through, body included. */
function passthrough(upstream: Response): NextResponse {
  const headers = new Headers();
  // The range headers are what let <video> seek a clip instead of
  // downloading it from the start every time.
  for (const name of [
    "content-type",
    "cache-control",
    "content-disposition",
    "content-length",
    "content-range",
    "accept-ranges",
  ]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Streams must not be buffered by an intermediary, or the first frame
  // only lands once the camera stops.
  headers.set("cache-control", headers.get("cache-control") ?? "no-store");

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers,
  });
}

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/argus/[...path]">,
) {
  const suffix = (await ctx.params).path.join("/");
  if (!GET_ALLOWED.some((pattern) => pattern.test(suffix))) {
    return forbidden(suffix);
  }

  const node = await targetNode(request);
  if (!node) return unknownNode();

  const token = await bearer(node);
  if (!token) {
    // Asking for a password only makes sense when the node is there: a node
    // that is switched off should read as offline, not as signed out.
    return (await answers(node.baseUrl))
      ? unauthorized()
      : unreachable(node.name, node.baseUrl);
  }

  const query = upstreamQuery(request);

  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    const range = request.headers.get("range");
    if (range) headers.Range = range;

    const upstream = await fetch(`${node.baseUrl}/api/${suffix}${query}`, {
      headers,
      // The browser closing the <img> should tear the camera stream down
      // rather than leave it running against the node.
      signal: request.signal,
      cache: "no-store",
    });
    return passthrough(upstream);
  } catch {
    return unreachable(node.name, node.baseUrl);
  }
}

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/argus/[...path]">,
) {
  const suffix = (await ctx.params).path.join("/");
  if (!POST_ALLOWED.some((pattern) => pattern.test(suffix))) {
    return forbidden(suffix);
  }

  const node = await targetNode(request);
  if (!node) return unknownNode();

  const token = await bearer(node);
  if (!token) return unauthorized();

  let body = await request.text();

  // The two node-control writes are checked here, never trusted from the
  // browser, and re-serialised from the validated fields. The Wi-Fi
  // password is only ever held in this body: not logged, not put in a URL.
  if (suffix === "node/streaming" || suffix === "node/wifi") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return badRequest("Body must be JSON");
    }
    const checked =
      suffix === "node/wifi" ? parseWifiRequest(parsed) : parseStreamingRequest(parsed);
    if (!checked.ok) return badRequest(checked.error);
    body = JSON.stringify(checked.value);
  }

  try {
    const upstream = await fetch(`${node.baseUrl}/api/${suffix}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body,
      signal: request.signal,
      cache: "no-store",
    });
    return passthrough(upstream);
  } catch {
    return unreachable(node.name, node.baseUrl);
  }
}
