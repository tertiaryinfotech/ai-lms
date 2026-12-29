// Port of MMD_SearchFallback_ResultController + MMD_SearchFallback_Model_Matcher (SG store), including
// the search-term history it keeps in catalogsearch_query (popularity, results, picked redirect) and
// mmd_search_term_daily.

import { pool, q, STORE_ID } from "./db.js";

const STOP = new Set([
  "a", "an", "the", "and", "or", "for", "with", "using", "to", "in", "on", "of", "by", "at",
  "from", "how", "your", "our", "all", "new", "best", "top", "free", "online", "learn",
  "training", "course", "courses", "class", "classes", "workshop", "workshops", "series",
  "day", "days", "hour", "hours", "certified", "cert", "certification", "certifications",
  "certificate", "exam", "exams", "prep", "program", "programme", "masterclass", "bootcamp",
  "guide", "popular", "latest", "other", "others", "full", "complete", "practical", "nicf",
  "singapore", "malaysia", "ghana", "sg", "my", "gh",
  "wsq", "tgs", "ibf", "casl", "sts", "skillsfuture", "hrdc", "hrdf", "hrd", "corp",
  "funded", "funding",
]);
const SOFT: Record<string, string> = {
  basic: "L1", basics: "L1", beginner: "L1", beginners: "L1", introduction: "L1", intro: "L1",
  fundamental: "L1", fundamentals: "L1", essential: "L1", essentials: "L1", foundation: "L1", foundations: "L1",
  intermediate: "L2", advanced: "L2", advance: "L2", expert: "L2",
};
const SYNONYMS: [RegExp, string][] = [
  [/\b(generative|gen)[\s-]+ai\b/g, "genai"],
  [/\bartificial\s+intelligence\b/g, "ai"],
  [/\bchat[\s-]+gpt\b/g, "chatgpt"],
  [/\bhuman\s+resources?\b/g, "hr"],
  [/\bms\b/g, "microsoft"],
  [/\bpower\s+point\b/g, "powerpoint"],
  [/\bui\s+path\b/g, "uipath"],
  [/\buser\s+experience\b/g, "ux"],
  [/\bsearch\s+engine\s+optimi[sz]ation\b/g, "seo"],
  [/\binternet\s+of\s+things\b/g, "iot"],
  [/\brobotic\s+process\s+automation\b/g, "rpa"],
  [/isation\b/g, "ization"],
  [/\b([a-z]{3,})[\s.]?js\b/g, "$1"],
];
const VENDORS = ["microsoft", "adobe", "autodesk", "google", "aws", "amazon", "apple", "cisco", "comptia"];
const DEFAULT_FALLBACKS = ["wsq-funded-courses.html", "adult-training-courses.html"];

type Prod = { u: string; f: 0 | 1; c: string[]; s: string[] };
type Cat = { u: string; c: string[]; n: number };
type Index = {
  products: Prod[];
  cats: Cat[];
  catnames: Map<string, [string, number]>;
  df: Map<string, number>;
  vocab: Set<string>;
  alias: Map<string, string[]>;
  common: number;
  fallback: string;
};

function stem(t: string) {
  const n = t.length;
  if (n > 4 && t.endsWith("ies")) return t.slice(0, -3) + "y";
  if (n > 3 && t.endsWith("s") && !["ss", "us", "is", "as"].includes(t.slice(-2))) return t.slice(0, -1);
  return t;
}

function tokenize(input: string): [string[], string[]] {
  let text = input.toLowerCase().replace(/\.html$/, "");
  text = text.replace(/c\+\+/g, " cpp ").replace(/c#/g, " csharp ").replace(/\.net/g, " dotnet ");
  for (const [re, w] of SYNONYMS) text = text.replace(re, w);
  const core = new Set<string>();
  const level = new Set<string>();
  for (const t of text.split(/[^a-z0-9]+/)) {
    if (!t || STOP.has(t)) continue;
    if (SOFT[t]) {
      level.add(SOFT[t]);
      continue;
    }
    core.add(stem(t));
  }
  return [[...core], [...level]];
}

function isJunk(text: string) {
  if (text.length > 120 || !/[a-z]/i.test(text)) return true;
  if (/\w\.\w+\(|\(\s*select\b|\w\(.*\)|\d\s*\*\s*\d|\){3,}|\/etc\/|\.ini\b|\.php\b|file:|bxss|\.acx\b|'\s*[+.]|[+.]\s*'/i.test(text)) return true;
  return /[<>=;{}\\"`$|]|%[0-9a-f]{2}|https?:|www\.|\.\.\/|--|\/\*|\bunion\s+(all\s+)?select\b|\b(sleep|benchmark)\s*\(|\bwaitfor\s+delay\b|\bonerror\b|gethostbyname/i.test(text);
}

function levenshtein(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}
const letters = (s: string) => [...s].sort().join("");

function nearest(t: string, idx: Index) {
  const n = t.length;
  if (n < 5 || /^\d+$/.test(t)) return null;
  const max = n >= 6 ? 2 : 1;
  let best: string | null = null;
  let bestDist = max + 1;
  let tie = false;
  for (const w of [...idx.vocab, ...idx.alias.keys()]) {
    if (Math.abs(w.length - n) > max || w[0] !== t[0]) continue;
    const d = levenshtein(t, w);
    if (d === 2 && letters(w) !== letters(t)) continue;
    if (d < bestDist) {
      bestDist = d;
      best = w;
      tie = false;
    } else if (d === bestDist && w !== best) tie = true;
  }
  return best !== null && !tie ? best : null;
}

function correct(tokens: string[], idx: Index) {
  const out = new Set<string>();
  for (const t of tokens) {
    if (idx.vocab.has(t)) out.add(t);
    else if (idx.alias.has(t)) idx.alias.get(t)!.forEach((p) => out.add(p));
    else {
      const fixed = nearest(t, idx);
      if (fixed === null) out.add(t);
      else if (idx.alias.has(fixed)) idx.alias.get(fixed)!.forEach((p) => out.add(p));
      else out.add(fixed);
    }
  }
  return [...out];
}

function missedAreLoose(q: string[], courseTokens: string[], idx: Index) {
  const have = new Set(courseTokens);
  return q.every((t) => have.has(t) || !idx.vocab.has(t) || (idx.df.get(t) ?? 0) > idx.common);
}

/** Lexicographic compare of PHP rank arrays. */
const rankGt = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
};

function pick(q: string[], qSoft: string[], idx: Index): { url: string; tier: string } | null {
  const qSet = new Set(q);
  const qCount = q.length;
  const distinctive = new Set<string>();
  let looseCount = 0;
  for (const t of q) {
    if (!idx.vocab.has(t) || (idx.df.get(t) ?? 0) > idx.common) looseCount++;
    if (!idx.df.has(t) || idx.df.get(t)! <= idx.common) distinctive.add(t);
  }

  const best: Record<number, Record<string, [number, string]>> = { 0: {}, 1: {} };
  const fulls = { 0: 0, 1: 0 } as Record<number, number>;
  for (const p of idx.products) {
    let hit = 0;
    let hitD = 0;
    for (const t of p.c) {
      if (qSet.has(t)) {
        hit++;
        if (distinctive.has(t)) hitD++;
      }
    }
    if (!hit) continue;
    const pCount = p.c.length;
    const levelClash = qSoft.length > 0 && p.s.length > 0 && !p.s.some((s) => qSoft.includes(s));
    const score = hit / (qCount + pCount - hit) + (qSoft.length && !levelClash && p.s.length ? 0.05 : 0);
    let kind: string;
    if (hit === qCount) {
      fulls[p.f]++;
      if (qCount / pCount >= 0.6 && !levelClash) kind = "title";
      else if (distinctive.size) kind = "full";
      else continue;
    } else if (hitD >= 2 && hit / qCount >= 0.6 && qCount - hit <= looseCount && missedAreLoose(q, p.c, idx)) {
      kind = "partial";
    } else continue;
    if (!best[p.f][kind] || score > best[p.f][kind][0]) best[p.f][kind] = [score, p.u];
  }

  let catEqual: Cat | null = null;
  let catSub: Cat | null = null;
  let catSuper: Cat | null = null;
  let catAny: Cat | null = null;
  let catAnyRank: number[] | null = null;
  for (const c of idx.cats) {
    const cCount = c.c.length;
    let hit = 0;
    let hitD = 0;
    for (const t of c.c) {
      if (qSet.has(t)) {
        hit++;
        if (distinctive.has(t)) hitD++;
      }
    }
    if (!hit) continue;
    if (hit === cCount && hit === qCount) {
      if (!catEqual || c.n > catEqual.n) catEqual = c;
    } else if (hit === cCount) {
      if (!catSub || cCount > catSub.c.length || (cCount === catSub.c.length && c.n > catSub.n)) catSub = c;
    } else if (hit === qCount) {
      if (!catSuper || cCount < catSuper.c.length || (cCount === catSuper.c.length && c.n > catSuper.n)) catSuper = c;
    } else if (hitD >= 1 && c.c.every((t) => q.includes(t) || VENDORS.includes(t)) && !q.some((t) => VENDORS.includes(t))) {
      const rank = [hitD, hit, -cCount, c.n];
      if (!catAnyRank || rankGt(rank, catAnyRank)) {
        catAnyRank = rank;
        catAny = c;
      }
    }
  }

  const get = (f: 0 | 1, kind: string) => best[f][kind]?.[1] ?? null;
  const multi = qCount >= 2;
  const ladder: [string, string | null][] = [
    ["funded-title", multi ? get(1, "title") : null],
    ["category", catEqual?.u ?? null],
    ["funded-title", get(1, "title")],
    ["funded", fulls[1] === 1 ? get(1, "full") : null],
    ["course-title", multi || fulls[0] === 1 ? get(0, "title") : null],
    ["category-partial", catSub?.u ?? catSuper?.u ?? null],
    ["funded", get(1, "full")],
    ["funded-partial", get(1, "partial")],
    ["course-title", get(0, "title")],
    ["course", fulls[0] === 1 ? get(0, "full") : null],
    ["category-related", catAny?.u ?? null],
    ["course", get(0, "full")],
    ["course-partial", get(0, "partial")],
  ];
  for (const [tier, path] of ladder) if (path) return { url: "/" + path, tier };
  return null;
}

function categoryByName(text: string, idx: Index) {
  const word = text.replace(/\b(courses?|training|class(es)?)\b/gi, "").trim().toLowerCase();
  if (!/^[a-z0-9]{2,20}$/.test(word)) return null;
  let best: [string, number[]] | null = null;
  for (const [path, [name, n]] of idx.catnames) {
    if (!new RegExp(`\\b${word}\\b`).test(name)) continue;
    if (path === idx.fallback) return null;
    const rank = [name.startsWith(word) ? 1 : 0, n];
    if (!best || rankGt(rank, best[1])) best = [path, rank];
  }
  return best ? { url: "/" + best[0], tier: "category" } : null;
}

let cached: { at: number; idx: Index } | null = null;

async function getIndex(): Promise<Index> {
  if (cached && Date.now() - cached.at < 3600_000) return cached.idx;
  const attrId = async (type: number, code: string) =>
    (await q<any>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?", [type, code]))[0].attribute_id;
  const [pName, pStatus, pVis, cName, cActive] = await Promise.all([
    attrId(4, "name"), attrId(4, "status"), attrId(4, "visibility"), attrId(3, "name"), attrId(3, "is_active"),
  ]);
  const [{ website_id }] = await q<any>("SELECT website_id FROM core_store WHERE store_id = ?", [STORE_ID]);
  const s = STORE_ID;

  const prows = await q<any>(
    `SELECT e.sku, COALESCE(ns.value, n0.value) AS name, MIN(r.request_path) AS path
       FROM catalog_product_entity e
       JOIN catalog_product_website w ON w.product_id = e.entity_id AND w.website_id = ?
       JOIN core_url_rewrite r ON r.product_id = e.entity_id AND r.store_id = ? AND r.is_system = 1 AND r.category_id IS NULL
  LEFT JOIN catalog_product_entity_int s0 ON s0.entity_id = e.entity_id AND s0.attribute_id = ? AND s0.store_id = 0
  LEFT JOIN catalog_product_entity_int ss ON ss.entity_id = e.entity_id AND ss.attribute_id = ? AND ss.store_id = ?
  LEFT JOIN catalog_product_entity_int v0 ON v0.entity_id = e.entity_id AND v0.attribute_id = ? AND v0.store_id = 0
  LEFT JOIN catalog_product_entity_int vs ON vs.entity_id = e.entity_id AND vs.attribute_id = ? AND vs.store_id = ?
  LEFT JOIN catalog_product_entity_varchar n0 ON n0.entity_id = e.entity_id AND n0.attribute_id = ? AND n0.store_id = 0
  LEFT JOIN catalog_product_entity_varchar ns ON ns.entity_id = e.entity_id AND ns.attribute_id = ? AND ns.store_id = ?
      WHERE COALESCE(ss.value, s0.value) = 1 AND COALESCE(vs.value, v0.value) IN (2, 3, 4)
   GROUP BY e.entity_id`,
    [website_id, s, pStatus, pStatus, s, pVis, pVis, s, pName, pName, s],
  );
  const products: Prod[] = [];
  const df = new Map<string, number>();
  const vocab = new Set<string>();
  const alias = new Map<string, string[]>();
  for (const row of prows) {
    const [core, soft] = tokenize(String(row.name ?? ""));
    if (!core.length || !row.path) continue;
    products.push({ u: row.path, f: /^TGS-/i.test(row.sku) ? 1 : 0, c: core, s: soft });
    core.forEach((t, i) => {
      df.set(t, (df.get(t) ?? 0) + 1);
      vocab.add(t);
      const next = core[i + 1];
      if (next !== undefined && !/^\d+$/.test(t) && !/^\d+$/.test(next)) alias.set(t + next, [t, next]);
    });
  }

  const crows = await q<any>(
    `SELECT COALESCE(ns.value, n0.value) AS name, MIN(r.request_path) AS path,
            (SELECT COUNT(*) FROM catalog_category_product_index x WHERE x.category_id = e.entity_id AND x.store_id = ?) AS n
       FROM catalog_category_entity e
       JOIN core_url_rewrite r ON r.category_id = e.entity_id AND r.product_id IS NULL AND r.store_id = ? AND r.is_system = 1
  LEFT JOIN catalog_category_entity_int a0 ON a0.entity_id = e.entity_id AND a0.attribute_id = ? AND a0.store_id = 0
  LEFT JOIN catalog_category_entity_int a1 ON a1.entity_id = e.entity_id AND a1.attribute_id = ? AND a1.store_id = ?
  LEFT JOIN catalog_category_entity_varchar n0 ON n0.entity_id = e.entity_id AND n0.attribute_id = ? AND n0.store_id = 0
  LEFT JOIN catalog_category_entity_varchar ns ON ns.entity_id = e.entity_id AND ns.attribute_id = ? AND ns.store_id = ?
      WHERE e.level >= 2 AND COALESCE(a1.value, a0.value) = 1
   GROUP BY e.entity_id HAVING n > 0`,
    [s, s, cActive, cActive, s, cName, cName, s],
  );
  const cats: Cat[] = [];
  const catPaths = new Map<string, number>();
  const catnames = new Map<string, [string, number]>();
  for (const row of crows) {
    catPaths.set(row.path, Number(row.n));
    catnames.set(row.path, [String(row.name ?? "").toLowerCase(), Number(row.n)]);
    const [core] = tokenize(String(row.name ?? ""));
    if (!core.length) continue;
    cats.push({ u: row.path, c: core, n: Number(row.n) });
    core.forEach((t) => vocab.add(t));
  }
  for (const joined of [...alias.keys()]) if (vocab.has(joined)) alias.delete(joined);

  const [cfg] = await q<any>(
    "SELECT value FROM core_config_data WHERE path = 'mmd_searchfallback/auto_redirect/fallback_path' AND scope_id IN (0, ?) ORDER BY scope_id DESC LIMIT 1",
    [s],
  );
  const configured = String(cfg?.value ?? "").replace(/^[/ ]+|[/ ]+$/g, "");
  const fallback = [...(configured ? [configured] : []), ...DEFAULT_FALLBACKS].find((p) => catPaths.has(p)) ?? "";

  const idx = { products, cats, catnames, df, vocab, alias, common: Math.max(10, Math.floor(products.length * 0.04)), fallback };
  cached = { at: Date.now(), idx };
  return idx;
}

/** Matcher::match */
async function match(text: string) {
  const t = text.trim();
  if (!t || isJunk(t)) return null;
  const idx = await getIndex();
  let [qTokens, qSoft] = tokenize(t);
  qTokens = correct(qTokens, idx);
  let result: { url: string; tier: string } | null = null;
  if (qTokens.length) {
    result = pick(qTokens, qSoft, idx);
    if (!result) {
      const known = qTokens.filter((x) => idx.vocab.has(x));
      if (known.length && known.length < qTokens.length) {
        result = pick(known, qSoft, idx);
        if (result && !result.tier.startsWith("category") && !result.tier.includes("title")) result = null;
      }
    }
  } else {
    result = categoryByName(t, idx);
  }
  if (!result && idx.fallback) result = { url: "/" + idx.fallback, tier: "fallback" };
  return result;
}

/** Matcher::targetResolves (own-host paths only; other hosts are trusted). */
async function targetResolves(url: string, baseHost: string) {
  let u = url.trim();
  if (!u) return false;
  if (/^https?:\/\//i.test(u)) {
    const parsed = new URL(u);
    if (baseHost && parsed.hostname.toLowerCase() !== baseHost) return true;
    u = parsed.pathname;
  }
  let path = u.replace(/^\/+/, "").replace(/^index\.php\//, "");
  if (!path) return true;
  if (!/\.html$/i.test(path) && /^(contacts|customer|checkout|review|catalog|catalogsearch|psea-submission)\b/.test(path)) return true;
  const blog = /^blog\/([^/]+)$/.exec(path);
  if (blog) return (await q<any>("SELECT 1 FROM mmd_blog_post WHERE url_key = ? AND status = 1", [blog[1]])).length > 0;

  const seen = new Set<string>();
  let hop = 0;
  for (; hop < 6; hop++) {
    const [rw] = await q<any>(
      "SELECT target_path, product_id, category_id FROM core_url_rewrite WHERE store_id = ? AND request_path = ? LIMIT 1",
      [STORE_ID, path],
    );
    if (!rw) {
      if (hop === 0) break;
      return false;
    }
    const target = String(rw.target_path ?? "").replace(/^\/+/, "");
    if (!target || target.toLowerCase() === path.toLowerCase() || (!/\.html$/i.test(target) && target.includes("/"))) {
      return entityLive(rw);
    }
    if (/^https?:\/\//i.test(target) || seen.has(target)) return !seen.has(target);
    seen.add(path);
    path = target;
  }
  if (hop > 0) return false;
  for (const id of new Set([path, path.replace(/\.html$/i, "")])) {
    if (!id) continue;
    const rows = await q<any>(
      `SELECT 1 FROM cms_page p JOIN cms_page_store s ON s.page_id = p.page_id
        WHERE p.identifier = ? AND p.is_active = 1 AND s.store_id IN (0, ?) LIMIT 1`,
      [id, STORE_ID],
    );
    if (rows.length) return true;
  }
  return false;
}

async function entityLive(rw: { product_id: number | null; category_id: number | null }) {
  const [table, type, code, id] = rw.product_id
    ? ["catalog_product_entity_int", 4, "status", rw.product_id]
    : rw.category_id
      ? ["catalog_category_entity_int", 3, "is_active", rw.category_id]
      : [null, 0, "", 0];
  if (!table) return true;
  const [row] = await q<any>(
    `SELECT value FROM ${table} WHERE entity_id = ? AND store_id IN (0, ?)
        AND attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?)
      ORDER BY store_id DESC LIMIT 1`,
    [id, STORE_ID, type, code],
  );
  return Number(row?.value) === 1;
}

/** Make a stored redirect site-relative when it points at this site, so browsing stays local. */
function localUrl(url: string, baseHost: string) {
  try {
    const u = new URL(url, "http://local");
    if (u.hostname === "local" || u.hostname.toLowerCase() === baseHost) return u.pathname + u.search;
  } catch {
    /* keep as-is */
  }
  return url;
}

type QueryRow = { query_id: number; popularity: number; redirect: string | null; synonym_for: string | null };
export type SearchTerm = { text: string; row: QueryRow | null; popularity: number; redirect: string | null; synonymFor: string | null };

async function baseUrl(path: "web/secure/base_url" | "web/unsecure/base_url") {
  const [cfg] = await q<{ value: string }>(
    `SELECT c.value FROM core_config_data c JOIN core_store s ON s.store_id = ? WHERE c.path = ?
       AND ((c.scope = 'default' AND c.scope_id = 0) OR (c.scope = 'websites' AND c.scope_id = s.website_id) OR (c.scope = 'stores' AND c.scope_id = s.store_id))
     ORDER BY FIELD(c.scope, 'default', 'websites', 'stores') DESC LIMIT 1`, [STORE_ID, path],
  );
  return String(cfg?.value ?? "").replace(/\/*$/, "/");
}

/** Mage_CatalogSearch_Model_Query::loadByQuery for this store. */
export async function loadTerm(text: string): Promise<SearchTerm> {
  const [row] = await q<QueryRow>(
    "SELECT query_id, popularity, redirect, synonym_for FROM catalogsearch_query WHERE query_text = ? AND store_id = ? LIMIT 1", [text, STORE_ID],
  );
  return { text, row: row ?? null, popularity: Number(row?.popularity ?? 0), redirect: row?.redirect ?? null, synonymFor: row?.synonym_for || null };
}

/** $query->save() of the search controller, then _logDailyHit. */
export async function saveTerm(term: SearchTerm, values: { numResults?: number; isProcessed?: number }) {
  const data = {
    popularity: term.popularity, redirect: term.redirect, synonym_for: term.synonymFor, is_active: 1,
    ...(values.numResults === undefined ? {} : { num_results: values.numResults }),
    ...(values.isProcessed === undefined ? {} : { is_processed: values.isProcessed }),
  };
  let id = term.row?.query_id;
  if (id) await pool.query("UPDATE catalogsearch_query SET ?, updated_at = NOW() WHERE query_id = ?", [data, id]);
  else id = (await pool.query<import("mysql2").ResultSetHeader>("INSERT INTO catalogsearch_query SET ?, query_text = ?, store_id = ?", [data, term.text, STORE_ID]))[0].insertId;
  await logDailyHit(id);
}

let dailyTable: boolean | undefined;
async function logDailyHit(id: number) {
  // mmd_search_term_daily (migration 1931) is missing from older local snapshots.
  dailyTable ??= (await q("SHOW TABLES LIKE 'mmd_search_term_daily'")).length > 0;
  if (!dailyTable) return;
  const [today] = await q<{ d: string }>("SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%Y-%m-%d') d");
  await pool.execute("INSERT INTO mmd_search_term_daily (query_id, day, hits) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE hits = hits + 1", [id, today.d]);
}

/** ResultController::_recordCourseCodeSearch: the course page becomes the term's redirect. */
export async function recordCourseCodeSearch(text: string, path: string) {
  const term = await loadTerm(text);
  term.popularity = term.row ? term.popularity + 1 : 1;
  term.redirect = (await baseUrl("web/unsecure/base_url")) + path.replace(/^\//, "");
  await saveTerm(term, { numResults: 1, isProcessed: 1 });
}

/**
 * ResultController::indexAction after the course-code branch: count the search, drop a stale redirect and
 * auto-match one. Returns the redirect target (the term is saved), or null with the term still to be saved
 * with its result count once the results page is built.
 */
export async function searchRedirect(text: string, term: SearchTerm) {
  const base = await baseUrl("web/secure/base_url");
  let baseHost = "";
  try {
    baseHost = new URL(base).hostname.toLowerCase();
  } catch {
    /* no base url */
  }
  term.popularity = term.row ? term.popularity + 1 : 1;
  let current = String(term.redirect ?? "").trim();
  if (current && !(await targetResolves(current, baseHost))) {
    term.redirect = null;
    current = "";
  }

  // _autoRedirect: keep a stored redirect unless it is only the generic fallback.
  const [enabledRow] = await q<any>(
    "SELECT value FROM core_config_data WHERE path = 'mmd_searchfallback/auto_redirect/enabled' AND scope_id IN (0, ?) ORDER BY scope_id DESC LIMIT 1",
    [STORE_ID],
  );
  const enabled = enabledRow ? Number(enabledRow.value) === 1 : true; // config.xml default = 1
  let processed: number | undefined;
  if (enabled) {
    const idx = await getIndex();
    const fallbackUrl = idx.fallback ? "/" + idx.fallback : "";
    const cur = localUrl(current, baseHost);
    if (!current || cur === fallbackUrl) {
      const m = await match(text);
      if (m && m.url !== cur) {
        term.redirect = base + m.url.replace(/^\//, "");
        current = term.redirect;
        processed = 1;
      }
    }
  }
  if (!current) return null;
  await saveTerm(term, processed ? { numResults: 1, isProcessed: 1 } : {});
  return localUrl(current, baseHost);
}

/** ResultController::_applyTokenSynonyms: "genai" and "generative ai" also search the other spelling. */
export function expandSynonyms(text: string) {
  const genai = /\bgenai\b/i.test(text);
  const gen = /\bgenerative\s+ai\b/i.test(text);
  if (genai === gen) return text;
  return text.replace(genai ? /\bgenai\b/i : /\bgenerative\s+ai\b/i, "generative ai genai");
}
