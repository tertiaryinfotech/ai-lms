// Port of MMD_Seotitle_Block_Html_Head::getTitle (render-time <title> composer).
import { q, STORE_ID } from "./db.js";

let brandCache: string | null = null;

async function brand() {
  if (brandCache === null) {
    const [row] = await q<any>(
      `SELECT value FROM core_config_data WHERE path = 'general/store_information/name'
         AND ((scope = 'default' AND scope_id = 0) OR (scope = 'stores' AND scope_id = ?) OR scope = 'websites')
       ORDER BY scope = 'stores' DESC, scope = 'websites' DESC LIMIT 1`,
      [STORE_ID],
    );
    brandCache = String(row?.value ?? "").trim();
  }
  return brandCache;
}

/** getFundingPrefixFor: IBF wins over CASL wins over any other TGS- course (SG only). */
function fundingPrefix(b: string, sku: string, badges: string[]) {
  if (/Malaysia/i.test(b)) return "HRD Corp Funded";
  if (/Singapore/i.test(b)) {
    if (badges.includes("IBF")) return "Funded up to 70% IBF";
    if (badges.includes("CASL")) return "Funded up to 70% CASL";
    if (/^TGS-/i.test(sku)) return "Funded up to 70% WSQ";
  }
  return "";
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Page <title>: optional course funding prefix, then "| <brand>" — both idempotent. */
export async function composeTitle(title: string, course?: { sku: string; badges: string[] }) {
  const b = await brand();
  let t = title.trim();
  if (course) {
    const prefix = fundingPrefix(b, course.sku, course.badges);
    if (prefix && !t.toLowerCase().startsWith(prefix.toLowerCase())) {
      t = prefix + " " + t.trimStart().replace(/^(?:funded\s+)?(?:up\s+to\s+70%\s+)?(?:WSQ|CASL|IBF(?:-STS)?)(?:\s+funded)?(?:\s*[-:]\s*|\s+)/i, "");
    }
  }
  if (!b || new RegExp(`${escRe(b)}\\s*$`, "iu").test(t)) return t;
  t = t.replace(/\s*[|–-]\s*Tertiary Courses(?:\s+[A-Za-z]+)?\s*$/iu, "").replace(/[\s  |–-]+$/u, "");
  return `${t} | ${b}`;
}
