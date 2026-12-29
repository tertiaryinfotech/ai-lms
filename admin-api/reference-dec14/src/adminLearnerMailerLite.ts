import { q } from "./db.js";
import { failure, positiveId } from "./adminClassData.js";
import { loopbackBase } from "./adminTrainerSync.js";

const groups: Record<string, string> = { SG: "97171109342873057", MY: "97171116217337309", GH: "194137224356300145" };
export type Learner = { email: string; name: string; store: string };
export type MailerLiteStatus = { email: string; status: string; submitted_day: string };

export async function learnerMailerLiteStatuses(emails: string[]) {
  if (!emails.length) return new Map<string, MailerLiteStatus>();
  const rows = await q<MailerLiteStatus>(`SELECT email, status, DATE_FORMAT(submitted_at, '%Y-%m-%d') submitted_day
    FROM mmd_learner_mailerlite WHERE email IN (?)`, [emails]);
  return new Map(rows.map((row) => [row.email.toLowerCase(), row]));
}

export async function submitLearners(raw: unknown, lookup: (ids: number[]) => Promise<Learner[]>) {
  const counts = { added: 0, skipped: 0, failed: 0 };
  if (!Array.isArray(raw) || !raw.length) return { ...failure("Select at least one learner."), ...counts };
  if (raw.length > 100) return { ...failure("Select at most 100 learners per submit."), ...counts };
  const ids = [...new Set(raw.map(positiveId).filter(Boolean))];
  if (!ids.length) return { ...failure("Select at least one learner."), ...counts };
  const base = loopbackBase(process.env.MAILERLITE_LOCAL_URL || "http://127.0.0.1:8096/api");
  if (!base) return { ...failure("Configure a loopback MailerLite fixture URL."), ...counts };
  const key = process.env.MAILERLITE_LOCAL_KEY;
  const headers = { Accept: "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) };
  const learners = await lookup(ids);
  const existing = await learnerMailerLiteStatuses(learners.map((learner) => learner.email));
  counts.failed = ids.length - learners.length;
  const details: string[] = [];
  for (const [index, learner] of learners.entries()) {
    const email = learner.email.toLowerCase().trim();
    const known = existing.get(email)?.status;
    if (known && known !== "excluded") { counts.skipped++; continue; }
    const group = groups[learner.store] ?? "";
    let status = group ? "submitted" : "excluded";
    try {
      if (group) {
        const res = await fetch(base + "/subscribers/" + encodeURIComponent(email), {
          headers, redirect: "error", signal: AbortSignal.timeout(5000),
        });
        if (res.status !== 404) {
          if (!res.ok) throw new Error(`Subscriber lookup failed (HTTP ${res.status}).`);
          const result = await res.json() as { data?: { status?: string } };
          if (typeof result.data?.status !== "string") throw new Error("Subscriber lookup returned an invalid result.");
          if (result.data.status === "unsubscribed") status = "unsubscribed";
          if (["bounced", "junk"].includes(result.data.status)) status = "blocked";
        }
        if (status === "submitted") {
          const add = await fetch(base + "/subscribers", {
            method: "POST", headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ email, groups: [group], fields: { name: learner.name } }),
            redirect: "error", signal: AbortSignal.timeout(5000),
          });
          if (!add.ok) throw new Error(`Subscription failed (HTTP ${add.status}).`);
        }
      }
      await q(`INSERT INTO mmd_learner_mailerlite (email, group_id, store_code, status, submitted_at)
        VALUES (?, ?, ?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE group_id = VALUES(group_id),
          store_code = VALUES(store_code), status = VALUES(status), submitted_at = VALUES(submitted_at)`,
      [email, group, learner.store, status]);
      if (status === "submitted") counts.added++;
      else { counts.skipped++; details.push(`${email}: ${status}`); }
    } catch (error) {
      counts.failed++;
      const message = error instanceof Error && /^(Subscriber lookup|Subscription failed)/.test(error.message)
        ? error.message : "Local MailerLite fixture unavailable.";
      details.push(`${email}: ${message}`);
      if (message === "Local MailerLite fixture unavailable.") {
        counts.failed += learners.length - index - 1;
        break;
      }
    }
  }
  const message = `Added ${counts.added} · Skipped ${counts.skipped} · Failed ${counts.failed}`;
  return { success: counts.failed === 0, message, ...counts, details: details.slice(0, 10) };
}

