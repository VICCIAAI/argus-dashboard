import { promises as fs } from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { dataDir } from "@/lib/fl/store";
import { hasAnySession } from "@/lib/session";

// Results of the 2026-11-29 base-class training experiment (MEVA vs COCO,
// local fine-tune <-> federated cycles). The file is compiled on Gio's PC
// (exp/meva/export_dashboard.py in the node repo) and copied into the
// console's data folder; this route only reads it.

export const dynamic = "force-dynamic";

const FILE = "experiment-meva.json";

export async function GET() {
  if (!hasAnySession(await cookies())) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const file = path.join(dataDir(), FILE);
  try {
    const text = await fs.readFile(file, "utf-8");
    return new NextResponse(text, { headers: { "Content-Type": "application/json" } });
  } catch (err) {
    const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
    return NextResponse.json(
      { error: missing ? `No experiment results yet (${FILE} not in the data folder).` : "Experiment results could not be read." },
      { status: missing ? 404 : 500 },
    );
  }
}
