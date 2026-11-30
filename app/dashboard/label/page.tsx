import { redirect } from "next/navigation";

// Removed (Gio, 2026-11-29): hand labelling belonged to the old anomaly-head
// pipeline; labels are automatic now. Git history keeps the old page.
export default function Removed() {
  redirect("/dashboard");
}
