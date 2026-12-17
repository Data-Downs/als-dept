/**
 * Family store — reads family records from D1 (Cloudflare) or the filesystem
 * (local dev), the same way the persona store does.
 */
import type { Family } from "@als/schemas";

function getD1(): D1Database | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getCloudflareContext } = require("@opennextjs/cloudflare");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (getCloudflareContext().env as any).SERVICE_STORE_DB ?? null;
  } catch {
    return null;
  }
}

async function familiesDir(): Promise<string> {
  const path = await import("path");
  return path.join(process.cwd(), "..", "..", "data", "simulated", "families");
}

export async function getAllFamilies(): Promise<Family[]> {
  const db = getD1();
  if (db) {
    const rows = await db
      .prepare("SELECT data FROM families ORDER BY id")
      .all<{ data: string }>();
    return rows.results.map((row) => JSON.parse(row.data));
  }
  const fs = await import("fs/promises");
  const path = await import("path");
  const dir = await familiesDir();
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  return Promise.all(
    files.map(async (file) =>
      JSON.parse(await fs.readFile(path.join(dir, file), "utf-8")),
    ),
  );
}

export async function getFamily(familyId: string): Promise<Family | null> {
  const db = getD1();
  if (db) {
    const row = await db
      .prepare("SELECT data FROM families WHERE id = ?")
      .bind(familyId)
      .first<{ data: string }>();
    return row ? JSON.parse(row.data) : null;
  }
  const fs = await import("fs/promises");
  const path = await import("path");
  try {
    const file = path.join(await familiesDir(), `${familyId}.json`);
    return JSON.parse(await fs.readFile(file, "utf-8"));
  } catch {
    return null;
  }
}

export async function saveFamily(family: Family): Promise<void> {
  const db = getD1();
  if (db) {
    await db
      .prepare(
        "INSERT OR REPLACE INTO families (id, data, updated_at) VALUES (?, ?, datetime('now'))",
      )
      .bind(family.id, JSON.stringify(family))
      .run();
    return;
  }
  const fs = await import("fs/promises");
  const path = await import("path");
  const file = path.join(await familiesDir(), `${family.id}.json`);
  await fs.writeFile(file, JSON.stringify(family, null, 2) + "\n", "utf-8");
}
