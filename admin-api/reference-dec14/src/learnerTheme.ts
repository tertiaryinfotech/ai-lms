// The portal theme saved on the learner's dashboard account, like MMD_RoleManager_Helper_Data::
// getUserThemePref / saveUserThemePref (admin_user.extra['admin_theme']), so it follows the learner to every browser.

import { pool, q, STORE_ID } from "./db.js";
import type { Learner } from "./learnerAccounts.js";
import { phpUnserialize } from "./phpUnserialize.js";
import { phpSerialize } from "./registrations.js";

const prefs = ["system", "light", "dark"];

async function extra(userId: number) {
  const [row] = await q<{ extra: string | null }>("SELECT extra FROM admin_user WHERE user_id = ?", [userId]);
  try {
    const value = row?.extra ? phpUnserialize(row.extra) : {};
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
  } catch {
    return {};
  }
}

export async function accountTheme(account: Pick<Learner, "operatorId">) {
  if (!account.operatorId) return "";
  const pref = (await extra(account.operatorId)).admin_theme;
  return prefs.includes(pref) ? pref as string : "";
}

export async function saveAccountTheme(account: Pick<Learner, "operatorId">, pref: string) {
  if (!account.operatorId || !prefs.includes(pref)) return false;
  const value = { ...await extra(account.operatorId), admin_theme: pref };
  // `created` is ON UPDATE CURRENT_TIMESTAMP: keep it, as PHP does.
  await pool.execute("UPDATE admin_user SET extra = ?, created = created WHERE user_id = ?", [phpSerialize(value), account.operatorId]);
  return true;
}

/** header.phtml $siteDefaultTheme: Light on the partner sites (MY, GH), System on SG. */
export async function siteDefaultTheme() {
  const [store] = await q<{ code: string }>("SELECT code FROM core_store WHERE store_id = ?", [STORE_ID]);
  return ["malaysia", "ghana"].includes(store?.code ?? "") ? "light" : "system";
}
