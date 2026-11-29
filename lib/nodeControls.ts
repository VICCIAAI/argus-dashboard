// Node controls: the shapes the node's /api/node/* routes speak, and the
// input checks shared by the form (client) and the proxy (server). The
// proxy repeats the checks because the browser is not trusted; keep this
// file free of server-only imports so both can use it.

export interface StreamingState {
  enabled: boolean;
  /** Epoch seconds the current state began. */
  since: number;
  camera: string | null;
}

export type WifiPhase = "idle" | "switching" | "connected-new" | "fell-back" | "error";

export interface WifiState {
  current_ssid: string | null;
  ip: string | null;
  state: WifiPhase;
  last_result: Record<string, unknown> | null;
}

export interface WifiAccepted {
  accepted: boolean;
  job: string;
  fallback_ssid: string;
  timeout_s: number;
}

export interface WifiRequest {
  ssid: string;
  /** Empty for an open network. */
  password: string;
}

export const SSID_MAX = 32;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 63;

const LINE_BREAK = /[\r\n]/;

/** The first problem with an SSID, or null when it is acceptable. */
export function ssidProblem(ssid: unknown): string | null {
  if (typeof ssid !== "string" || ssid.length === 0) return "Enter the network name (SSID).";
  if (ssid.length > SSID_MAX) return `The network name can be at most ${SSID_MAX} characters.`;
  if (LINE_BREAK.test(ssid)) return "The network name cannot contain line breaks.";
  return null;
}

/** The first problem with a password; empty is fine only for an open network. */
export function passwordProblem(password: unknown, open: boolean): string | null {
  if (typeof password !== "string") return "Enter the password.";
  if (LINE_BREAK.test(password)) return "The password cannot contain line breaks.";
  if (open) return password === "" ? null : "An open network has no password.";
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    return `The password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`;
  }
  return null;
}

/**
 * A request body from the wire, validated and rebuilt with only the known
 * fields. An empty password is how a body says "open network".
 */
export function parseWifiRequest(
  body: unknown,
): { ok: true; value: WifiRequest } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Invalid request" };
  const { ssid, password } = body as Record<string, unknown>;
  const problem =
    ssidProblem(ssid) ?? passwordProblem(password, password === "");
  if (problem) return { ok: false, error: problem };
  return { ok: true, value: { ssid: ssid as string, password: password as string } };
}

/** A streaming body from the wire: exactly `{ enabled: boolean }`. */
export function parseStreamingRequest(
  body: unknown,
): { ok: true; value: { enabled: boolean } } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Invalid request" };
  const { enabled } = body as Record<string, unknown>;
  if (typeof enabled !== "boolean") return { ok: false, error: "enabled must be true or false" };
  return { ok: true, value: { enabled } };
}
