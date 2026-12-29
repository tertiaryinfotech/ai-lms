// System → Cache Management (read only): the cache types the modules declare, with the setting saved in
// core_cache_option (1 = enabled, 0 = disabled). A type with no saved row shows "Not set". Nothing here flushes,
// enables or disables a cache type.

import { readFileSync, readdirSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { q } from "./db.js";

const CODE_ROOT = resolve(fileURLToPath(new URL("../../app/code", import.meta.url)));
const SCOPES = ["core", "community", "local"] as const;

export type CacheTypeRow = { id: number; code: string; label: string; module: string; setting: "Enabled" | "Disabled" | "Not set" };

/** Every <types> entry across the module config.xml files: code -> { label, module }. */
export function declaredCacheTypes(codeRoot: string = CODE_ROOT): Map<string, { label: string; module: string }> {
  const found = new Map<string, { label: string; module: string }>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name === "config.xml" && path.includes(`${sep}etc${sep}`)) {
        const xml = readFileSync(path, "utf8");
        const block = xml.match(/<types>([\s\S]*?)<\/types>/);
        if (!block) continue;
        const re = /<([a-z_]+) translate="label,description" module="[^"]*">\s*<label>([^<]*)<\/label>/g;
        const module = path.split(sep).slice(-4, -2).join("/");
        let m: RegExpExecArray | null;
        while ((m = re.exec(block[1])) !== null) found.set(m[1], { label: m[2].trim(), module });
      }
    }
  };
  for (const scope of SCOPES) {
    const dir = join(codeRoot, scope);
    try { walk(dir); } catch { /* scope folder missing on this server */ }
  }
  return found;
}

/** The saved settings are read through `query`, so the PostgreSQL port passes its own runner (src/pg/cacheTypesPg.ts). */
export async function listCacheTypes(opts: { q?: string } = {}, query: (sql: string) => Promise<{ code: string; value: number }[]> = (sql) => q(sql)): Promise<CacheTypeRow[]> {
  const saved = await query("SELECT code, value FROM core_cache_option");
  const savedByCode = new Map(saved.map((r) => [r.code, Number(r.value)]));
  const term = (opts.q ?? "").trim().toLowerCase();
  return [...declaredCacheTypes().entries()]
    .map(([code, t]) => {
      const v = savedByCode.get(code);
      return { code, label: t.label, module: t.module, setting: (v === undefined ? "Not set" : v === 1 ? "Enabled" : "Disabled") as CacheTypeRow["setting"] };
    })
    .filter((r) => !term || r.code.includes(term) || r.label.toLowerCase().includes(term))
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((r, i) => ({ id: i + 1, ...r }));
}
