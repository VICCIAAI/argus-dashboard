"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DashboardNav } from "@/components/DashboardNav";
import { LearnMore } from "@/components/fl/LearnMore";
import { LiveRound } from "@/components/fl/LiveRound";
import { RoundHistory, useRounds } from "@/components/fl/RoundHistory";
import { useAuth } from "@/hooks/useAuth";

// Live only (Gio, 2026-11-29): the old anomaly-head pipeline panels (pre-flight,
// frozen test set, validation gate, model and run history) were removed.
// Tabs: Rounds (live round card + every finished round) and Learn More.
type Tab = "rounds" | "learn";

export default function FederatedPage() {
  const { status } = useAuth();
  const router = useRouter();
  const rounds = useRounds();
  const [tab, setTab] = useState<Tab>("rounds");

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  useEffect(() => {
    const fromHash = () => setTab(window.location.hash === "#learn" ? "learn" : "rounds");
    const first = setTimeout(fromHash, 0);
    window.addEventListener("hashchange", fromHash);
    return () => {
      clearTimeout(first);
      window.removeEventListener("hashchange", fromHash);
    };
  }, []);

  function choose(t: Tab) {
    setTab(t);
    window.history.replaceState(null, "", t === "learn" ? "#learn" : window.location.pathname);
  }

  if (status !== "authenticated") {
    return (
      <div className="flex min-h-screen flex-1 items-center justify-center">
        <p className="text-xs text-muted first-letter:uppercase">
          {status === "loading" ? "Checking session…" : "Redirecting…"}
        </p>
      </div>
    );
  }

  const tabClass = (t: Tab) =>
    `rounded-lg px-3 py-2 text-xs ${tab === t ? "bg-accent-dim text-foreground" : "border border-border text-muted"}`;
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6 sm:px-8 stagger">
      <DashboardNav title="Federated learning" />
      <div className="flex gap-2" role="tablist">
        <button role="tab" aria-selected={tab === "rounds"} className={tabClass("rounds")} onClick={() => choose("rounds")}>Rounds</button>
        <button role="tab" aria-selected={tab === "learn"} className={tabClass("learn")} onClick={() => choose("learn")}>Learn More</button>
      </div>
      {tab === "rounds" ? (
        <>
          <LiveRound history={rounds} />
          <RoundHistory state={rounds} />
        </>
      ) : (
        <LearnMore state={rounds} />
      )}
    </div>
  );
}
