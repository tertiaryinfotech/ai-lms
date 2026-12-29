// Certificate roster for one class (read only): each learner's sessions present against the attendance threshold and
// the status of any certificate already issued. Port of MMD_Certificate_Helper_Data::getClassCertRoster and
// meetsAttendance for Singapore. Not ported yet: the Malaysia minutes rule and its confirmation, phone lookup from the
// billing address (the enrolment's phone is shown), and issuing or sending certificates.

import { mysqlAttendanceSource, orderRoster, runRow, sessionsFor, type AttendanceSource } from "./attendance.js";

export const THRESHOLD_PATH = "mmd/certificate/attendance_threshold_pct";
export const DEFAULT_THRESHOLD_PCT = 60;

/** The site's attendance threshold, clamped to 1–100 (default scope first, as the PHP config read does). */
export async function attendanceThresholdPct(src: AttendanceSource = mysqlAttendanceSource): Promise<number> {
  const raw = await src.thresholdValue(THRESHOLD_PATH);
  const v = raw === undefined || raw === null || raw === "" ? DEFAULT_THRESHOLD_PCT : Math.trunc(Number(raw));
  return Math.max(1, Math.min(100, Number.isFinite(v) ? v : DEFAULT_THRESHOLD_PCT));
}

export function meetsAttendance(present: number, total: number, thresholdPct: number): boolean {
  return present * 100 >= Math.max(1, total) * thresholdPct;
}

export type CertificateLearner = {
  email: string; name: string; phone: string; presentSessions: number; attendancePct: number;
  meetsAttendance: boolean; certStatus: string; certNo: string; sentAt: string;
};
export type CertificateRoster = {
  thresholdPct: number; totalSessions: number; learners: CertificateLearner[];
};

export async function certificateRoster(runId: number, src: AttendanceSource = mysqlAttendanceSource): Promise<CertificateRoster | null> {
  const run = await runRow(runId, src);
  if (!run) return null;
  const thresholdPct = await attendanceThresholdPct(src);
  const total = Math.max(1, (await sessionsFor(run, src)).sessions.length);

  const enrol = await src.enrolments(runId);
  const fromOrders = enrol.length === 0;
  const orderLearners = fromOrders ? await orderRoster(run, src) : [];

  const att = await src.attendanceCounts(runId);
  const attBy = new Map(att.map((a) => [String(a.e), a]));
  const certs = await src.certificateRows(runId);
  const certBy = new Map(certs.map((c) => [String(c.e), c]));

  const rows: CertificateLearner[] = [];
  const seen = new Set<string>();
  const add = (email: string, name: string, phone: string) => {
    if (email === "" || seen.has(email)) return;
    seen.add(email);
    const present = Number(attBy.get(email)?.p ?? 0);
    const c = certBy.get(email);
    rows.push({
      email, name: name || attBy.get(email)?.n || "", phone,
      presentSessions: present,
      attendancePct: Math.round((present * 100) / total),
      meetsAttendance: meetsAttendance(present, total, thresholdPct),
      certStatus: c?.status ?? "", certNo: c?.cert_no ?? "", sentAt: c?.sent_at ?? "",
    });
  };
  for (const l of enrol) add(String(l.learner_email).trim().toLowerCase(), String(l.learner_name).trim(), l.learner_phone ?? "");
  for (const l of orderLearners) add(l.email, l.name, "");
  for (const [email, a] of attBy) add(email, String(a.n ?? ""), ""); // attendance rows not on the roster (walk-ins)

  return { thresholdPct, totalSessions: total, learners: rows };
}
