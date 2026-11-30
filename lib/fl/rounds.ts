import { promises as fs } from "node:fs";
import path from "node:path";
import { dataDir, serialized } from "@/lib/fl/store";
import type { RoundRecord } from "@/lib/fl/roundMath";

// Every finished federated round, kept on disk (data/federated/rounds.json).
// Written from the runner's 'done' post and from fl_own/round_sync.py. Server-only.

const file = () => path.join(dataDir(), "rounds.json");

export async function readRounds(): Promise<RoundRecord[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(file(), "utf8")) as { rounds?: RoundRecord[] };
    return Array.isArray(parsed.rounds) ? parsed.rounds : [];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err; // damaged file: fail loudly rather than overwrite the history with nothing
  }
}

export function updateRounds(change: (r: RoundRecord[]) => RoundRecord[]): Promise<RoundRecord[]> {
  return serialized(async () => {
    const next = change(await readRounds());
    await fs.mkdir(dataDir(), { recursive: true });
    const tmp = `${file()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ version: 1, rounds: next }), "utf8");
    await fs.rename(tmp, file());
    return next;
  });
}
