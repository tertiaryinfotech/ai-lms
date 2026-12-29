// Learner → Certificate History (read only). The rows are the learner's classes that have an end date (the same
// rule as the PHP dashboard); a class shows Issued when a certificate for it was sent to the learner
// (mmd_course_run_certificate, status 'sent'). Download links use CERTIFICATE_DOWNLOAD_BASE (the storefront's
// /certificate/download/index?token=); without it the page shows status only.
import { q } from "./db.js";

export type IssuedCertificate = { runId: number; token: string };

export async function issuedCertificates(email: string): Promise<IssuedCertificate[]> {
  const address = email.trim().toLowerCase();
  if (!address) return [];
  const rows = await q<{ run_id: number; token: string }>(
    "SELECT run_id, token FROM mmd_course_run_certificate WHERE LOWER(learner_email) = ? AND status = 'sent'",
    [address],
  );
  return rows.map((r) => ({ runId: Number(r.run_id), token: r.token }));
}
