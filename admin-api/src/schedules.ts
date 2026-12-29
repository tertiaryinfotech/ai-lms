// Manage Class Schedule → All Schedules and Schedule Distribution (read-only). Port of the PHP reports
// `MMD_Adminhtml_Block_Customoptions_Distribution` and the Options grid (custom_options_group / _relation). Nothing here
// writes: the moves it suggests are applied by staff through the template switch, which is not built yet.

import { q } from "./db.js";
import { phpUnserialize } from "./phpSerialize.js";

/**
 * The reads the schedule pages need. mysqlScheduleSource (below) is the default; src/pg/schedulesPg.ts is the PostgreSQL
 * source. The rules (type, series, balance, demand) are written once and run on either source.
 */
export type TemplateRecord = { group_id: number; title: string; is_active: number; hash_options: string | null };
export type StatusRelRecord = { group_id: number; product_id: number; value: number };
export type LinkRecord = { group_id: number; product_id: number; sku: string };
export type DemandRecord = { product_id: number; qty: number };
export type NameRecord = { entity_id: number; value: string };
export interface ScheduleSource {
  templateRows(): Promise<TemplateRecord[]>;
  statusAttrId(): Promise<number>;
  /** Each (template, product, status) once, for the status counts of the All Schedules page. */
  statusRelations(statusAttr: number, groupIds: number[]): Promise<StatusRelRecord[]>;
  /** Active (status 1) product links of the templates. */
  activeLinks(statusAttr: number, groupIds: number[]): Promise<LinkRecord[]>;
  /** 12-month registrations per product (not cancelled, parent items only). */
  demand(productIds: number[]): Promise<DemandRecord[]>;
  nameAttrId(): Promise<number | null>;
  names(nameAttr: number, productIds: number[]): Promise<NameRecord[]>;
}

export const mysqlScheduleSource: ScheduleSource = {
  async templateRows() {
    return q<TemplateRecord>("SELECT group_id, title, is_active, hash_options FROM custom_options_group ORDER BY group_id");
  },
  async statusAttrId() {
    const [row] = await q<{ attribute_id: number }>(
      `SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
        WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'status' LIMIT 1`);
    return row?.attribute_id ?? 0;
  },
  async statusRelations(status, groupIds) {
    return q<StatusRelRecord>(
      `SELECT DISTINCT r.group_id, r.product_id, st.value FROM custom_options_relation r
         JOIN catalog_product_entity_int st ON st.entity_id = r.product_id AND st.store_id = 0 AND st.attribute_id = ?
        WHERE r.group_id IN (?)`, [status, groupIds]);
  },
  async activeLinks(status, groupIds) {
    return q<LinkRecord>(
      `SELECT DISTINCT r.group_id, r.product_id, TRIM(e.sku) AS sku FROM custom_options_relation r
         JOIN catalog_product_entity_int st ON st.entity_id = r.product_id AND st.store_id = 0 AND st.value = 1 AND st.attribute_id = ?
         JOIN catalog_product_entity e ON e.entity_id = r.product_id
        WHERE r.group_id IN (?)`, [status, groupIds]);
  },
  async demand(productIds) {
    return q<DemandRecord>(
      `SELECT i.product_id, SUM(i.qty_ordered) AS qty FROM sales_flat_order_item i
         JOIN sales_flat_order o ON o.entity_id = i.order_id
        WHERE i.parent_item_id IS NULL AND o.state <> 'canceled'
          AND o.created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${DEMAND_MONTHS} MONTH)
          AND i.product_id IN (?)
        GROUP BY i.product_id`, [productIds]);
  },
  async nameAttrId() {
    const [nameAttr] = await q<{ attribute_id: number }>(
      `SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
        WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name' LIMIT 1`);
    return nameAttr ? Number(nameAttr.attribute_id) : null;
  },
  async names(nameAttr, productIds) {
    return q<NameRecord>(
      "SELECT entity_id, value FROM catalog_product_entity_varchar WHERE attribute_id = ? AND store_id = 0 AND entity_id IN (?)",
      [nameAttr, productIds]);
  },
};

export const RUN_WINDOW_DAYS = 90;
export const DEMAND_MONTHS = 12;
export const MAX_MOVES_PER_SERIES = 8;

export type ScheduleType = "wsq" | "nonwsq";
export const SCHEDULE_TYPES: Record<ScheduleType, string> = { wsq: "WSQ", nonwsq: "Non-WSQ" };
export const SERIES: Record<string, string> = { A: "A - 1 day", B: "B - 2 days", C: "C - 3 days", D: "D - 4 days", E: "E - 5 days" };

/** Slot keys the generator knows besides a1..a20 (Generator.php `$_slots`). */
const SLOT_KEYS = ["b1", "b3", "b5", "b7", "b9", "b11", "b13", "b15", "b17", "b19", "b21",
  "c1", "c2", "c3", "c4", "d1", "d2", "d3", "d4", "e1", "e2", "e3", "e4"];

export function isKnownCode(code: string): boolean {
  const m = /([A-Ea-e])\s*0*([0-9]+)/.exec(code);
  if (!m) return false;
  const key = m[1].toLowerCase() + Number(m[2]);
  if (key.startsWith("a")) return Number(m[2]) >= 1 && Number(m[2]) <= 20;
  return SLOT_KEYS.includes(key);
}

/** PHP's empty() for the values unserialize() gives back. */
function phpEmpty(v: unknown): boolean {
  return v === undefined || v === null || v === false || v === 0 || v === "" || v === "0";
}

function entries(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (v && typeof v === "object") return Object.values(v as Record<string, unknown>);
  return [];
}

export type ScheduleRow = {
  id: number;
  title: string;
  code: string;
  label: string;
  type: ScheduleType;
  letter: string;
  isActive: boolean;
  balanceable: boolean;
  runs: number;
  courses: Map<number, DistCourse>;
  demand: number;
};
export type DistCourse = { id: number; sku: string; name: string; demand: number };

/** Today in the site's timezone (PHP runs in Asia/Singapore). Returns UTC midnight of that calendar day. */
function siteToday(now = new Date()): number {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(now).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Future "Course Date" values inside the run window, read from the template's own serialized options. */
export function countUpcomingRuns(hash: string | null, now = new Date()): number {
  const opts = hash ? phpUnserialize(hash) : null;
  if (!opts || typeof opts !== "object") return 0;
  const from = siteToday(now);
  const to = from + RUN_WINDOW_DAYS * 86400000;
  let n = 0;
  for (const opt of entries(opts) as Record<string, unknown>[]) {
    if (!opt || phpEmpty(opt.title) || String(opt.title).trim().toLowerCase() !== "course date" || phpEmpty(opt.values)) continue;
    for (const v of entries(opt.values) as Record<string, unknown>[]) {
      if (!v || !phpEmpty(v.is_delete) || phpEmpty(v.reg_course)) continue;
      // createFromFormat('!m/d/y'): two-digit year 00-69 is 2000-2069, 70-99 is 1970-1999.
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(String(v.reg_course).trim());
      if (!m) continue;
      const yy = Number(m[3]);
      const ts = Date.UTC(yy < 70 ? 2000 + yy : 1900 + yy, Number(m[1]) - 1, Number(m[2]));
      if (ts >= from && ts < to) n++;
    }
  }
  return n;
}

function titleCode(title: string): { code: string; letter: string } | null {
  const m = /(?:^|[^A-Za-z])([A-E][0-9]{2})/.exec(title);
  if (!m) return null;
  return { code: m[1], letter: m[1][0] };
}

/** Every template with its type and series; `activeOnly` is for the distribution report's course lists. */
async function loadTemplates(type: string, src: ScheduleSource = mysqlScheduleSource): Promise<Map<number, ScheduleRow>> {
  const rows = await src.templateRows();
  const out = new Map<number, ScheduleRow>();
  for (const r of rows) {
    const schedType: ScheduleType = /wsq/i.test(r.title) ? "wsq" : "nonwsq";
    if (type && schedType !== type) continue;
    const tc = titleCode(r.title);
    if (!tc) continue; // letter "X": no A–E code in the title
    const isActive = Number(r.is_active) === 1;
    out.set(r.group_id, {
      id: r.group_id, title: r.title, code: tc.code,
      label: (schedType === "wsq" ? "WSQ-" : "") + tc.code,
      type: schedType, letter: tc.letter, isActive,
      balanceable: isActive && Number(tc.code.slice(1)) <= 20 && isKnownCode(tc.code),
      runs: countUpcomingRuns(r.hash_options),
      courses: new Map(), demand: 0,
    });
  }
  return out;
}

function statusAttrId(src: ScheduleSource): Promise<number> {
  return src.statusAttrId();
}

export type ScheduleListRow = {
  id: number; title: string; scheduleType: ScheduleType; scheduleTypeLabel: string; durationCode: string;
  isActive: boolean; activeProducts: number; disabledProducts: number; products: number;
};

/** All Schedules: every template with its type, series and course counts by status (store 0). */
export async function listSchedules(type = "", src: ScheduleSource = mysqlScheduleSource): Promise<ScheduleListRow[]> {
  const templates = await loadTemplates(type, src);
  const status = await statusAttrId(src);
  const counts = new Map<number, { active: number; disabled: number }>();
  if (templates.size) {
    const rel = await src.statusRelations(status, [...templates.keys()]);
    // The query is DISTINCT on (group, product, status), so each row is one product.
    for (const r of rel) {
      const c = counts.get(r.group_id) ?? { active: 0, disabled: 0 };
      if (Number(r.value) === 1) c.active++; else c.disabled++;
      counts.set(r.group_id, c);
    }
  }
  return [...templates.values()].map((t) => {
    const c = counts.get(t.id) ?? { active: 0, disabled: 0 };
    return {
      id: t.id, title: t.title, scheduleType: t.type, scheduleTypeLabel: SCHEDULE_TYPES[t.type],
      durationCode: t.letter, isActive: t.isActive,
      activeProducts: c.active, disabledProducts: c.disabled, products: c.active + c.disabled,
    };
  });
}

export type SeriesSummary = {
  letter: string; label: string; schedules: number; courses: number; demand: number; runs: number; ratio: number;
  templateIds: number[];
};
export type Move = {
  letter: string; course: DistCourse; from: string; fromCount: number; to: string; toCount: number;
};
export type Recommendation = { kind: "Load" | "Frequency" | "Capacity" | "Demand"; text: string };
export type DistributionTemplate = {
  id: number; title: string; code: string; label: string; type: ScheduleType; letter: string; isActive: boolean;
  balanceable: boolean; runs: number; demand: number; courses: DistCourse[];
};
export type DistributionReport = {
  series: SeriesSummary[]; templates: DistributionTemplate[]; moves: Move[]; recommendations: Recommendation[];
};

/** Active courses on each template (status 1, store 0), with their names and 12-month registrations. */
async function attachCourses(templates: Map<number, ScheduleRow>, src: ScheduleSource = mysqlScheduleSource): Promise<void> {
  if (!templates.size) return;
  const status = await statusAttrId(src);
  const groupIds = [...templates.keys()];
  const links = await src.activeLinks(status, groupIds);
  const productIds = [...new Set(links.map((l) => Number(l.product_id)))];
  const demand = new Map<number, number>();
  const names = new Map<number, string>();
  if (productIds.length) {
    const dem = await src.demand(productIds);
    for (const d of dem) demand.set(Number(d.product_id), Number(d.qty));
    const nameAttr = await src.nameAttrId();
    if (nameAttr !== null) {
      const rows = await src.names(nameAttr, productIds);
      for (const r of rows) names.set(Number(r.entity_id), r.value);
    }
  }
  for (const l of links) {
    const t = templates.get(Number(l.group_id));
    if (!t) continue;
    const pid = Number(l.product_id);
    const d = demand.get(pid) ?? 0;
    t.courses.set(pid, { id: pid, sku: l.sku, name: names.get(pid) ?? "", demand: d });
    t.demand += d;
  }
}

function bySeries(templates: ScheduleRow[]): Record<string, SeriesSummary> {
  const series: Record<string, SeriesSummary> = {};
  for (const letter of Object.keys(SERIES)) {
    series[letter] = { letter, label: SERIES[letter], schedules: 0, courses: 0, demand: 0, runs: 0, ratio: 0, templateIds: [] };
  }
  for (const t of templates) {
    const s = series[t.letter];
    s.templateIds.push(t.id);
    if (t.isActive) s.schedules++;
    s.courses += t.courses.size;
    s.demand += t.demand;
    s.runs += t.runs;
  }
  for (const s of Object.values(series)) s.ratio = s.schedules ? s.courses / s.schedules : 0;
  return series;
}

/**
 * Greedy rebalance inside each WSQ series: move one course at a time from the fullest balanceable template to the
 * emptiest until their course counts differ by at most 1. A course at or below the source's average demand is picked
 * (the one whose move evens the two templates' registrations best). Non-WSQ templates are never moved (they follow
 * their WSQ twin's code, CLAUDE.md hard rule).
 */
export function suggestMoves(templates: ScheduleRow[]): Move[] {
  const moves: Move[] = [];
  for (const letter of Object.keys(SERIES)) {
    // Work on copies: the recommendations read the templates as they are, before any move (PHP passes copies too).
    const pool = templates
      .filter((t) => t.letter === letter && t.type === "wsq" && t.balanceable)
      .map((t) => ({ ...t, courses: new Map(t.courses) }));
    if (pool.length < 2) continue;
    for (let n = 0; n < MAX_MOVES_PER_SERIES; n++) {
      pool.sort((a, b) => (b.courses.size - a.courses.size) || (b.demand - a.demand));
      const hi = pool[0];
      const lo = pool[pool.length - 1];
      if (hi.courses.size - lo.courses.size <= 1) break;
      const avgDemand = hi.demand / hi.courses.size;
      let best: { gap: number; course: DistCourse } | null = null;
      for (const c of hi.courses.values()) {
        if (c.demand > avgDemand) continue;
        const gap = Math.abs((hi.demand - c.demand) - (lo.demand + c.demand));
        if (best === null || gap < best.gap) best = { gap, course: c };
      }
      if (!best) break;
      const c = best.course;
      moves.push({ letter, course: c, from: hi.label, fromCount: hi.courses.size, to: lo.label, toCount: lo.courses.size });
      hi.courses.delete(c.id);
      hi.demand -= c.demand;
      lo.courses.set(c.id, c);
      lo.demand += c.demand;
    }
  }
  return moves;
}

function recommend(series: Record<string, SeriesSummary>, templates: ScheduleRow[]): Recommendation[] {
  const out: Recommendation[] = [];
  const ratios = Object.values(series).filter((s) => s.ratio > 0);
  if (ratios.length > 1) {
    const avg = ratios.reduce((x, s) => x + s.ratio, 0) / ratios.length;
    for (const s of ratios) {
      if (s.ratio > avg * 1.5) {
        out.push({ kind: "Load", text: `${s.label} carries ${s.ratio.toFixed(1)} active courses per schedule vs ${avg.toFixed(1)} on average across series. `
          + "Expect trainer/room clashes in its week slots — spread its courses evenly (moves below) before adding more courses to this series." });
      }
    }
  }
  for (const t of templates) {
    if (!t.isActive) continue;
    const n = t.courses.size;
    if (n > 0 && t.runs === 0) {
      out.push({ kind: "Frequency", text: `${t.title} has ${n} active course(s) but no Course Dates in the next ${RUN_WINDOW_DAYS} days — run Bulk Generate Schedules for it.` });
    }
    if (n === 0 && t.balanceable) {
      out.push({ kind: "Capacity", text: `${t.title} is active with no active courses — a free week slot to move courses into.` });
    }
  }
  const all = templates.flatMap((t) => [...t.courses.values()].map((c) => ({ ...c, template: t })));
  all.sort((a, b) => b.demand - a.demand);
  for (const c of all.slice(0, 15)) {
    if (c.demand >= 10 && c.template.runs > 0 && c.template.runs < 3) {
      out.push({ kind: "Frequency", text: `${c.sku} ${c.name} — ${c.demand} registrations in ${DEMAND_MONTHS} months but ${c.template.label} runs only ${c.template.runs} time(s) in the next ${RUN_WINDOW_DAYS} days. Consider more dates on its template.` });
    }
  }
  const idle = all.filter((c) => c.demand === 0).length;
  if (idle) {
    out.push({ kind: "Demand", text: `${idle} active course(s) had no registrations in the last ${DEMAND_MONTHS} months. Move these first when rebalancing `
      + "(no learners affected), and review whether they should stay enabled." });
  }
  return out;
}

export async function distributionReport(type = "", src: ScheduleSource = mysqlScheduleSource): Promise<DistributionReport> {
  const templates = await loadTemplates(type, src);
  await attachCourses(templates, src);
  const rows = [...templates.values()].sort((a, b) =>
    (a.code < b.code ? -1 : a.code > b.code ? 1 : 0) || (a.type < b.type ? 1 : a.type > b.type ? -1 : 0));
  const series = bySeries(rows);
  return {
    series: Object.values(series),
    templates: rows.map((t) => ({
      id: t.id, title: t.title, code: t.code, label: t.label, type: t.type, letter: t.letter, isActive: t.isActive,
      balanceable: t.balanceable, runs: t.runs, demand: t.demand,
      courses: [...t.courses.values()],
    })),
    moves: suggestMoves(rows),
    recommendations: recommend(series, rows),
  };
}
