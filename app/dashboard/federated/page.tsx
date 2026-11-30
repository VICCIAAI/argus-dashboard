"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardNav } from "@/components/DashboardNav";
import { LiveRound } from "@/components/fl/LiveRound";
import { useAuth } from "@/hooks/useAuth";

// Live only (Gio, 2026-11-29): the old anomaly-head pipeline panels (pre-flight,
// frozen test set, validation gate, model and run history) were removed.
export default function FederatedPage() {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div className="flex min-h-screen flex-1 items-center justify-center">
        <p className="text-xs text-muted first-letter:uppercase">
          {status === "loading" ? "Checking session…" : "Redirecting…"}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6 sm:px-8 stagger">
      <DashboardNav title="Federated learning" />
      <LiveRound />
    </div>
  );
}
