// Calendar as an ICS feed (PHP RoleManager Model/ClassCalendar::ics, feedUrl, feedSig, feedAllowed).
// Rules kept from PHP:
//  - one event per class day, from 90 days back to 335 days ahead, the same classes the person sees on the page
//  - the link is signed: HMAC-SHA256 of 'class-calendar-feed:<user>:<mode>', 32 hex characters; calendar apps fetch
//    it without a login, so the signature is the only key
//  - the account must still hold the role the link was made for; a non-learner account must be active
//  - class facts only: course, class, dates, mode, status, trainer, venue, meeting link
// Changes from PHP:
//  - the secret is CALENDAR_FEED_SECRET (PHP uses the Magento crypt key); unset = the feed is off (503)
//  - times are converted from SITE_TIMEZONE (default Asia/Singapore) to UTC without a timezone library
//  - PUBLIC_API_URL prefixes the link (empty = relative path); PUBLIC_HOST is the host part of UID

import { createHmac, timingSafeEqual } from "node:crypto";
import { q } from "./db.js";
import { calendarFor, CalendarError, mysqlCalendarDialect, type CalendarDialect, type CalendarMode, type CalendarResult } from "./calendar.js";
import { siteToday } from "./classes.js";

export const ROLES_FOR_MODE: Record<CalendarMode, string[]> = {
  admin: ["admin", "training_provider"],
  trainer: ["trainer"],
  learner: ["learner"],
};
const WINDOW_BACK = 90;
const WINDOW_AHEAD = 335;
const CHUNK = 60; // days per calendarFor call (its limit is 62)
const SITE_NAMES: Record<CalendarMode, string> = { admin: "Admin Calendar", trainer: "Trainer Calendar", learner: "Learner Calendar" };

export function isCalendarMode(value: string): value is CalendarMode {
  return value === "admin" || value === "trainer" || value === "learner";
}

function secret(): string {
  const s = (process.env.CALENDAR_FEED_SECRET ?? "").trim();
  if (!s) throw new CalendarError(503, "The calendar feed is not set up on this server.");
  return s;
}

export function feedSignature(userId: number, mode: CalendarMode): string {
  return createHmac("sha256", secret()).update(`class-calendar-feed:${userId}:${mode}`).digest("hex").slice(0, 32);
}

export function feedPath(userId: number, mode: CalendarMode): string {
  return `/api/calendar/ics/u/${userId}/m/${mode}/k/${feedSignature(userId, mode)}`;
}

export function signatureMatches(userId: number, mode: CalendarMode, given: string): boolean {
  const expected = Buffer.from(feedSignature(userId, mode));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** The account must still hold one of the roles for this calendar; a non-learner account must be active. */
export async function feedAllowed(userId: number, mode: CalendarMode, query: CalendarDialect["query"] = (sql, params) => q(sql, params)): Promise<{ email: string } | null> {
  const [acc] = await query<{ email: string; is_active: number }>("SELECT email, is_active FROM admin_user WHERE user_id = ?", [userId]);
  if (!acc) return null;
  if (mode !== "learner" && Number(acc.is_active) !== 1) return null;
  const roles = ROLES_FOR_MODE[mode];
  const [hit] = await query<{ n: number }>(
    `SELECT 1 AS n FROM mmd_user_role_map WHERE user_id = ? AND role_code IN (${roles.map(() => "?").join(",")}) LIMIT 1`,
    [userId, ...roles],
  );
  return hit ? { email: acc.email } : null;
}

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Wall-clock time in a zone, as the same instant read as if it were UTC (ms). */
function wallAsUtc(epochMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(epochMs));
  const v = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second"));
}

/** A local date and time in the site zone, as a UTC ICS stamp. */
export function zonedStamp(date: string, time: string, tz: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi, 0);
  const offset1 = wallAsUtc(asUtc, tz) - asUtc;
  const offset2 = wallAsUtc(asUtc - offset1, tz) - (asUtc - offset1);
  const utc = new Date(asUtc - offset2);
  return utc.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
}

const escapeText = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** RFC 5545 folding: lines of at most 73 octets, never splitting a UTF-8 character. */
export function fold(line: string): string {
  const parts: string[] = [];
  let cur = "";
  let len = 0;
  let limit = 73;
  for (const ch of line) {
    const bytes = Buffer.byteLength(ch, "utf8");
    if (len + bytes > limit) {
      parts.push(cur);
      cur = "";
      len = 0;
      limit = 72; // continuation lines start with a space
    }
    cur += ch;
    len += bytes;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

/** Merge the chunked results into one window: each class once, each class day once. */
async function windowFor(mode: CalendarMode, userId: number, email: string, start: string, end: string, dialect: CalendarDialect): Promise<CalendarResult> {
  const classes = new Map<number, CalendarResult["classes"][number]>();
  const days = new Map<string, CalendarResult["days"][number]>();
  for (let cs = start; cs <= end; cs = addDays(cs, CHUNK + 1)) {
    const ce = addDays(cs, CHUNK) < end ? addDays(cs, CHUNK) : end;
    const part = await calendarFor({ mode, userId, email }, cs, ce, dialect);
    for (const c of part.classes) if (!classes.has(c.runId)) classes.set(c.runId, c);
    for (const d of part.days) days.set(`${d.runId}|${d.date}`, d);
  }
  return { start, end, classes: [...classes.values()], days: [...days.values()], holidays: [] };
}

export async function buildIcs(userId: number, mode: CalendarMode, email: string, now: Date = new Date(), dialect: CalendarDialect = mysqlCalendarDialect): Promise<string> {
  const today = siteToday(now);
  const start = addDays(today, -WINDOW_BACK);
  const end = addDays(today, WINDOW_AHEAD);
  const data = await windowFor(mode, userId, email, start, end, dialect);

  const tz = (process.env.SITE_TIMEZONE ?? "Asia/Singapore").trim() || "Asia/Singapore";
  const host = (process.env.PUBLIC_HOST ?? "localhost").trim() || "localhost";
  const site = (process.env.SITE_NAME ?? "Tertiary Infotech Academy").trim();
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const classById = new Map(data.classes.map((c) => [c.runId, c]));
  const statusMap: Record<string, string> = { Confirmed: "CONFIRMED", Pending: "TENTATIVE", Cancelled: "CANCELLED" };

  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tertiary Infotech Academy//Class Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(`${site} ${SITE_NAMES[mode]}`)}`, `X-WR-TIMEZONE:${tz}`,
  ];
  const sorted = [...data.days].sort((a, b) => (a.runId - b.runId) || a.date.localeCompare(b.date));
  for (const d of sorted) {
    const c = classById.get(d.runId);
    if (!c) continue;
    const day = d.date.replace(/-/g, "");
    lines.push("BEGIN:VEVENT", `UID:class-${d.runId}-${day}@${host}`, `DTSTAMP:${stamp}`);
    if (d.start) {
      const startStamp = zonedStamp(d.date, d.start, tz);
      const endStamp = d.end && d.end > d.start ? zonedStamp(d.date, d.end, tz) : zonedStamp(d.date, `${String(Math.min(23, Number(d.start.slice(0, 2)) + 1)).padStart(2, "0")}${d.start.slice(2)}`, tz);
      lines.push(`DTSTART:${startStamp}`, `DTEND:${endStamp}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${addDays(d.date, 1).replace(/-/g, "")}`);
    }
    const suffix = c.dayCount > 1 ? ` (Day ${d.dayNumber}/${c.dayCount})` : "";
    lines.push(`SUMMARY:${escapeText(`${c.classId} · ${c.title}${suffix}`)}`);
    if (c.venue) lines.push(`LOCATION:${escapeText(c.venue)}`);
    const desc = [`Course code: ${c.sku}`, `Class: ${c.classId}`, `Dates: ${c.dates}`, `Mode: ${c.mode}`, `Status: ${c.status}`];
    if (c.trainer) desc.push(`Trainer: ${c.trainer}`);
    if (c.meet) desc.push(`Meeting link: ${c.meet}`);
    lines.push(`DESCRIPTION:${escapeText(desc.join("\n"))}`);
    lines.push(`STATUS:${statusMap[c.status] ?? "CONFIRMED"}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
