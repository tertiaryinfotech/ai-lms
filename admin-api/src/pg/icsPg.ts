// PostgreSQL side of the calendar feed (src/ics.ts): the access check and the feed, on the PostgreSQL dialect. The signature,
// the roles, the window and the ICS text are the MySQL module's.

import { pq } from "../pgdb.js";
import { pgCalendarDialect } from "./calendarPg.js";
import { buildIcs, feedAllowed } from "../ics.js";
import type { CalendarMode } from "../calendar.js";

export const feedAllowedPg = (userId: number, mode: CalendarMode) => feedAllowed(userId, mode, (sql, params) => pq(sql, params));

export const buildIcsPg = (userId: number, mode: CalendarMode, email: string, now: Date = new Date()) =>
  buildIcs(userId, mode, email, now, pgCalendarDialect);
