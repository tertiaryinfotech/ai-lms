import { q } from "./db.js";

/** Port of MMD_LessonQuiz_Helper_Data::lessonTopics and the helpers lesson-view.phtml uses. */
export type LessonLink = { type: string; title: string; url: string; qid: number };
export type LessonTopic = { title: string; subsecs: { title: string; links: LessonLink[] }[] };

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : entities[e.toLowerCase()] ?? m);
const plain = (s: string) => decode(String(s ?? "")).replace(/^[ :\t\n\r\0\x0B]+|[ :\t\n\r\0\x0B]+$/g, "");
const strip = (s: string) => s.replace(/<[^>]*>/g, "");
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

function link(l: Record<string, unknown>): LessonLink {
  return { type: l.type === undefined ? "web" : str(l.type).toLowerCase(), title: str(l.title), url: str(l.url), qid: Number(l.qid) || 0 };
}

function topic(t: Record<string, unknown>): LessonTopic {
  const raw = Array.isArray(t.subsecs) ? t.subsecs : typeof t.subsec === "string" && t.subsec !== "" ? [t.subsec] : [];
  const subsecs: LessonTopic["subsecs"] = [];
  for (const s of raw) {
    if (s && typeof s === "object" && !Array.isArray(s)) {
      const sub = s as Record<string, unknown>;
      const links = Array.isArray(sub.links) ? sub.links.filter((l) => l && typeof l === "object").map((l) => link(l as Record<string, unknown>)) : [];
      subsecs.push({ title: str(sub.title), links });
    } else if (str(s) !== "") subsecs.push({ title: str(s), links: [] });
  }
  if (Array.isArray(t.links) && t.links.length) {
    if (!subsecs.length) subsecs.push({ title: "", links: [] });
    for (const l of t.links) if (l && typeof l === "object") subsecs[0].links.push(link(l as Record<string, unknown>));
  }
  return { title: str(t.title), subsecs };
}

export function lessonTopics(html: string | null): LessonTopic[] {
  const text = String(html ?? "");
  if (!text) return [];
  const marker = text.match(/<!--\s*LSN_DATA:\s*(\[[\s\S]*?\])\s*-->/);
  if (marker) {
    try {
      const decoded = JSON.parse(marker[1]);
      if (Array.isArray(decoded)) {
        const topics = decoded.filter((t) => t && typeof t === "object" && !Array.isArray(t)).map(topic);
        if (topics.length) return topics;
      }
    } catch { /* malformed marker: fall through, as json_decode returning null does */ }
  }
  if (/<strong>\s*(?:LU|Lesson|Topic|Module)\s*\d+/i.test(text)) {
    const parts = text.split(/<strong>\s*((?:LU|Lesson|Topic|Module)\s*\d+[^<]*?)\s*<\/strong>/i);
    const topics: LessonTopic[] = [];
    for (let i = 1; i < parts.length; i += 2) {
      const title = plain(parts[i]);
      if (!title) continue;
      const body = parts[i + 1] ?? "";
      const em = [...body.matchAll(/<em>([\s\S]*?)<\/em>/gi)].map((m) => m[1]);
      const lines = em.length ? em : body.split(/<\/?(?:p|li|br|div)[^>]*>/i);
      topics.push({ title, subsecs: lines.map((l) => plain(strip(l))).filter(Boolean).map((t) => ({ title: t, links: [] })) });
    }
    if (topics.length) return topics;
  }
  if (/<h3[^>]*>/i.test(text)) {
    const parts = text.split(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const topics: LessonTopic[] = [];
    for (let i = 1; i < parts.length; i += 2) {
      const title = plain(strip(parts[i]));
      if (!title) continue;
      const items = [...(parts[i + 1] ?? "").matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => plain(strip(m[1]))).filter(Boolean);
      topics.push({ title, subsecs: items.map((t) => ({ title: t, links: [] })) });
    }
    return topics;
  }
  return [];
}

/** YouTube video id of a watch / youtu.be / embed / shorts / live link, or "". */
export function youtubeId(raw: string) {
  let value = raw.trim();
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) value = "https://" + value;
  let url: URL;
  try { url = new URL(value); } catch { return ""; }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id = "";
  if (host === "youtu.be") id = url.pathname.split("/")[1] ?? "";
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
    else id = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/)?.[1] ?? "";
  }
  return /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : "";
}

/** Start offset in seconds from ?t=90, ?t=1m30s or ?start=90. */
export function youtubeStart(raw: string) {
  let params: URLSearchParams;
  try { params = new URL(raw.trim()).searchParams; } catch { return 0; }
  const value = params.get("start") ?? params.get("t") ?? "";
  if (/^\d+$/.test(value)) return Number(value);
  const m = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m && value ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

/** Question count per quiz id (mmd_lesson_quiz.questions), like questionCounts(). */
export async function questionCounts(topics: LessonTopic[]) {
  const ids = [...new Set(topics.flatMap((t) => t.subsecs.flatMap((s) => s.links.filter((l) => l.type === "qz" && l.qid > 0).map((l) => l.qid))))];
  const counts = new Map<number, number>();
  if (!ids.length) return counts;
  try {
    const rows = await q<{ id: number; questions: string | null }>(
      "SELECT quiz_id id, questions FROM mmd_lesson_quiz WHERE quiz_id IN (?)", [ids]);
    for (const row of rows) {
      try {
        const list = JSON.parse(row.questions ?? "[]");
        counts.set(row.id, Array.isArray(list) ? list.length : 0);
      } catch { counts.set(row.id, 0); }
    }
  } catch { /* table missing on an older copy */ }
  return counts;
}
