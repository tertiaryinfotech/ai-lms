// API Summary: the auth keys the endpoints use, and whether each one is set on this site. The PHP panel also shows the
// last four characters of each key; this page shows only "Set" or "Not set" so no part of a secret leaves the database.
// The PHP environment-variable fallback (KAEL_REVIEW_API_KEY, REINDEX / reach keys) is not read here: the key is reported
// as "Not set" when only the environment holds it.

import { q, type QueryFn } from "./db.js";
import { API_CATEGORIES, API_ENDPOINT_TOTAL } from "./apiSummary.js";
import type { ApiCategory } from "./apiSummary.js";

export type ApiKeyInfo = {
  id: string; label: string; header: string; configPath: string; set: boolean;
};

const KEYS: { id: string; label: string; header: string; configPath: string }[] = [
  { id: "kael", label: "Reviews (Kael)", header: "X-Api-Key", configPath: "mmd_company/api/kael_review_key" },
  { id: "wsq", label: "Course/Trainer Bot", header: "X-API-Key", configPath: "courses/general/wsq_schedule_api_key" },
  { id: "trainer", label: "Trainer Reminders (alt)", header: "X-API-Key", configPath: "courses/general/trainer_reminders_api_key" },
  { id: "airelay", label: "OpenAI Relay (MY/GH)", header: "X-API-Key", configPath: "mmd_ai/relay/api_keys" },
  { id: "tmsfeed", label: "LMS Registration Feed", header: "X-API-Key", configPath: "mmd/tms_registration/feed_api_key" },
  { id: "sync", label: "Course/Class Sync", header: "X-API-Key", configPath: "mmd/course_sync/api_key" },
  { id: "reindex", label: "Reindex", header: "query parameter token", configPath: "mmd_reindex/api/token" },
  { id: "subscriber", label: "Newsletter Subscribers (Reach)", header: "X-API-Key", configPath: "mmd_marketing/reach/subscriber_api_key" },
];

export type ApiSummary = { endpointTotal: number; categories: ApiCategory[]; keys: ApiKeyInfo[] };

export async function apiSummary(query: QueryFn = q): Promise<ApiSummary> {
  const keys: ApiKeyInfo[] = [];
  for (const k of KEYS) {
    const [row] = await query<{ value: string | null }>(
      "SELECT value FROM core_config_data WHERE path = ? AND scope = 'default' AND scope_id = 0 LIMIT 1", [k.configPath]);
    keys.push({ id: k.id, label: k.label, header: k.header, configPath: k.configPath, set: Boolean(row?.value && String(row.value).trim() !== "") });
  }
  return { endpointTotal: API_ENDPOINT_TOTAL, categories: API_CATEGORIES, keys };
}
