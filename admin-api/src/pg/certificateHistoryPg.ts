// PostgreSQL port of src/certificateHistory.ts (learner Certificate History). Same rule; only the driver differs.
import { pq } from "../pgdb.js";
import type { IssuedCertificate } from "../certificateHistory.js";

export async function issuedCertificatesPg(email: string): Promise<IssuedCertificate[]> {
  const address = email.trim().toLowerCase();
  if (!address) return [];
  const rows = await pq<{ run_id: number; token: string }>(
    "SELECT run_id, token FROM mmd_course_run_certificate WHERE LOWER(learner_email) = ? AND status = 'sent'",
    [address],
  );
  return rows.map((r) => ({ runId: Number(r.run_id), token: r.token }));
}
