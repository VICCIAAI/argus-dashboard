"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ApiError, createApi } from "@/lib/api";
import { readErrorText, useWifi } from "@/hooks/useNodeControls";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  SSID_MAX,
  passwordProblem,
  ssidProblem,
  type WifiAccepted,
  type WifiState,
} from "@/lib/nodeControls";
import { ConfirmDialog } from "./ConfirmDialog";
import { EyeIcon, EyeOffIcon } from "@/components/icons";

const INPUT =
  "mt-1 min-h-11 w-full rounded-xl border border-border bg-surface-raised px-3 py-2 text-sm text-foreground outline-none focus:border-accent disabled:opacity-50";
const LABEL = "block text-xs text-muted";

// A node that has not shown "switching" yet may still be reporting the last
// switch; after this long its answer is taken as the one for this job.
const STALE_GRACE_MS = 8_000;
// Past the node's own timeout plus this, with no verdict, the node is
// treated as having left this console's network.
const LOST_GRACE_S = 30;

interface Tracking {
  job: string;
  fallbackSsid: string;
  timeoutS: number;
  startedAt: number;
  seenSwitching: boolean;
}

/** The node's own words for why a switch failed, if it gave any. */
function reasonOf(result: WifiState["last_result"]): string | null {
  if (!result) return null;
  for (const key of ["reason", "error", "message", "detail"]) {
    const value = result[key];
    if (typeof value === "string" && value) return value;
  }
  return null;
}

/**
 * Shows and changes one node's Wi-Fi. The password lives only in this form's
 * state until it is sent: never logged, stored, put in a URL or echoed, and
 * the field is emptied the moment the request leaves.
 */
export function WifiSection({
  nodeId,
  nodeName,
  refreshKey,
}: {
  nodeId: string;
  nodeName: string;
  refreshKey: number;
}) {
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const wifi = useWifi(nodeId, tracking !== null, refreshKey);

  const [ssid, setSsid] = useState("");
  const [password, setPassword] = useState("");
  const [open, setOpen] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!tracking) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [tracking]);

  // Remember that the node has been seen switching (adjusting state while
  // rendering, as NodeGate does, rather than in an effect).
  if (tracking && !tracking.seenSwitching && wifi.data?.state === "switching") {
    setTracking({ ...tracking, seenSwitching: true });
  }

  if (wifi.unsupported) {
    return (
      <p className="border-t border-border px-4 py-3 text-sm text-muted">
        Wi-Fi: not supported on this node (update node software).
      </p>
    );
  }

  const data = wifi.data;
  const phase = data?.state ?? "idle";
  const elapsedS = tracking ? Math.max(0, Math.floor((now - tracking.startedAt) / 1000)) : 0;
  const fresh =
    tracking !== null &&
    (tracking.seenSwitching ||
      data?.last_result?.job === tracking.job ||
      now - tracking.startedAt > STALE_GRACE_MS);
  const verdict =
    tracking && fresh && (phase === "connected-new" || phase === "fell-back" || phase === "error")
      ? phase
      : null;
  const switching = tracking !== null && verdict === null;
  const lost =
    switching &&
    tracking !== null &&
    wifi.error !== null &&
    elapsedS > tracking.timeoutS + LOST_GRACE_S;
  const reason = reasonOf(data?.last_result ?? null);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = ssidProblem(ssid) ?? passwordProblem(open ? "" : password, open);
    setFormError(problem);
    if (!problem) setConfirming(true);
  }

  async function send() {
    setConfirming(false);
    setSubmitting(true);
    setFormError(null);
    const request = { ssid, password: open ? "" : password };
    // Gone from the form before the request even leaves.
    setPassword("");
    setReveal(false);
    try {
      const accepted: WifiAccepted = await createApi(nodeId).changeWifi(request);
      const startedAt = Date.now();
      setNow(startedAt);
      setTracking({
        job: accepted.job,
        fallbackSsid: accepted.fallback_ssid,
        timeoutS: accepted.timeout_s,
        startedAt,
        seenSwitching: false,
      });
      void wifi.reload();
    } catch (cause) {
      setFormError(
        cause instanceof ApiError && cause.status === 401
          ? "The node did not accept this console's sign-in. Sign in to the node again."
          : readErrorText(cause),
      );
    }
    setSubmitting(false);
  }

  function chooseOpen(next: boolean) {
    setOpen(next);
    if (next) setPassword("");
    setFormError(null);
  }

  const fallbackName = data?.current_ssid ?? "its current network";
  const busy = switching || submitting;

  return (
    <div className="border-t border-border">
      <div className="px-4 pt-3">
        <h3 className="text-sm font-medium text-foreground">Wi-Fi</h3>
        <dl className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border">
          <Fact label="Network" value={data?.current_ssid ?? "–"} />
          <Fact label="IP address" value={data?.ip ?? "–"} />
        </dl>
        <p className="mt-2 text-xs text-muted" aria-live="polite">
          {wifi.error && data === null
            ? `Wi-Fi state unavailable: ${wifi.error}`
            : `Switch state: ${phase}`}
        </p>
      </div>

      {tracking && (
        <div
          role="status"
          aria-live="polite"
          className="mx-4 mt-3 rounded-xl border border-border bg-surface-raised px-3 py-2.5 text-sm"
        >
          {lost ? (
            <p className="text-danger">
              {nodeName} has not answered for {elapsedS} s. If it joined a network this console
              cannot reach, it will not come back here; reconnect to it on that network.
            </p>
          ) : switching ? (
            <>
              <p className="text-foreground">
                {nodeName} is trying the new network… {elapsedS} of {tracking.timeoutS} s
              </p>
              <p className="mt-1 text-xs text-muted">
                {wifi.error ? "Not answering right now; it may be changing network. " : ""}
                It returns to {tracking.fallbackSsid} by itself if this fails.
              </p>
            </>
          ) : verdict === "connected-new" ? (
            <p className="text-success">
              Connected to {data?.current_ssid ?? "the new network"}
              {data?.ip ? ` (${data.ip})` : ""}.
            </p>
          ) : (
            <p className="text-danger">
              {verdict === "fell-back"
                ? `Could not join the new network; back on ${tracking.fallbackSsid}.`
                : "The Wi-Fi change failed."}
              {reason && ` Reason: ${reason}.`}
            </p>
          )}
          {(verdict !== null || lost) && (
            <button
              type="button"
              onClick={() => setTracking(null)}
              className="mt-2 min-h-11 rounded-full border border-border px-4 py-2 text-xs text-foreground transition-colors hover:border-accent"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4" noValidate>
        <p className="text-xs text-muted">Change Wi-Fi</p>
        <div>
          <label htmlFor={`${nodeId}-ssid`} className={LABEL}>
            Network name (SSID)
          </label>
          <input
            id={`${nodeId}-ssid`}
            type="text"
            value={ssid}
            maxLength={SSID_MAX}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy}
            onChange={(e) => setSsid(e.target.value)}
            className={INPUT}
          />
        </div>

        <div>
          <label htmlFor={`${nodeId}-wifi-password`} className={LABEL}>
            Password ({PASSWORD_MIN} to {PASSWORD_MAX} characters)
          </label>
          <div className="relative">
            <input
              id={`${nodeId}-wifi-password`}
              type={reveal && !open ? "text" : "password"}
              value={password}
              maxLength={PASSWORD_MAX}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              disabled={busy || open}
              onChange={(e) => setPassword(e.target.value)}
              className={`${INPUT} pr-12`}
            />
            <button
              type="button"
              onClick={() => setReveal((value) => !value)}
              disabled={busy || open}
              aria-label={reveal ? "Hide password" : "Show password"}
              aria-pressed={reveal}
              className="absolute right-0 top-1 flex h-11 w-11 items-center justify-center rounded-xl text-muted transition-colors hover:text-foreground disabled:opacity-50"
            >
              {reveal ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </div>

        <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
          <input
            type="checkbox"
            checked={open}
            disabled={busy}
            onChange={(e) => chooseOpen(e.target.checked)}
            className="h-5 w-5 accent-[var(--accent)]"
          />
          Open network (no password)
        </label>

        {formError && (
          <p
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="min-h-11 w-full rounded-full bg-accent py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {submitting ? "Sending…" : "Change Wi-Fi"}
        </button>
      </form>

      {confirming && (
        <ConfirmDialog
          title={`Change ${nodeName} to "${ssid}"?`}
          confirmLabel="Change Wi-Fi"
          onConfirm={() => void send()}
          onCancel={() => setConfirming(false)}
        >
          <p>
            {nodeName} will try the new network for up to 90 seconds. If that fails it returns
            to {fallbackName} by itself.
          </p>
          <p>
            If it succeeds on a network this console cannot reach, {nodeName} will drop off
            this console and you will have to reach it on that network.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 bg-surface px-3 py-2.5">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="truncate font-mono text-sm text-foreground">{value}</dd>
    </div>
  );
}
