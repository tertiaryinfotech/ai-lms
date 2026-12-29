import { randomBytes } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool, q } from "./db.js";
import { escapeHtml } from "./emailTemplate.js";
import { identity, sendMail } from "./mail.js";
import { classTemplate, dayLabel, failure, fill, getRun, success, transaction, type ClassRun } from "./adminClassData.js";

const banner = classTemplate("invite-banner");
const row = classTemplate("invite-row");
const invitationEmail = classTemplate("invite-email");
const enabledPath = "mmd/trainer_invitation/auto_enabled";
const windowPath = "mmd/trainer_invitation/window_days";
const flags = ["invitation_paused", "invitation_replies_blocked"] as const;

export async function invitationBanner() {
  const config = await q<{ path: string; value: string }>(
    "SELECT path, value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path IN (?, ?)", [enabledPath, windowPath],
  );
  const enabled = config.find((item) => item.path === enabledPath)?.value === "1";
  return fill(banner, {
    WINDOW: Number(config.find((item) => item.path === windowPath)?.value) || 30,
    ON_OFF: enabled ? "ON" : "OFF", CHECKED: enabled ? "checked" : "",
    COLOR: enabled ? "#22c55e" : "#64748b", BORDER: enabled ? "rgba(34,197,94,.3)" : "rgba(100,116,139,.25)",
    BACKGROUND: enabled ? "rgba(34,197,94,.08)" : "rgba(100,116,139,.06)",
  });
}

export async function saveInvitationSetting(action: string, input: unknown) {
  const window = action === "set-window";
  const value = window ? Math.min(365, Math.max(1, Math.trunc(Number(input)) || 1)) : Number(input === "1");
  await q(`INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, ?, ?)
    ON DUPLICATE KEY UPDATE value = VALUES(value)`, [window ? windowPath : enabledPath, String(value)]);
  return window ? { ...success(`Invitation window set to ${value} days.`), days: value }
    : { ...success(`Automated invitations ${value ? "enabled" : "disabled"}.`), value };
}

export async function saveInvitationFlag(id: number, flag: string, value: string) {
  const column = flags.find((option) => option === flag);
  if (!column) return failure("Invalid flag.");
  return transaction(async (conn) => {
    const run = await getRun(id, conn);
    if (!run) return failure("Class run not found.");
    if (run.managed) return failure("TMS owns invitations and trainer assignments for this class.");
    const next = Number(value === "1");
    await conn.query(`UPDATE course_runs SET ${column} = ? WHERE run_id = ?`, [next, id]);
    return { ...success("Updated."), value: next };
  });
}

interface Trainer extends RowDataPacket { product_id: number; user_id: number | null; option_id: number | null; name: string; email: string | null }

export async function invitationQueues(productIds: number[], conn?: PoolConnection) {
  const queues = new Map<number, Trainer[]>();
  if (!productIds.length) return queues;
  const db = conn ?? pool;
  const [accounts] = await db.query<Trainer[]>(`SELECT pt.product_id, pt.user_id, NULL option_id, u.email,
      COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.firstname, u.lastname)), ''), u.email) name
    FROM mmd_product_trainer pt JOIN admin_user u ON u.user_id = pt.user_id WHERE pt.product_id IN (?)
    ORDER BY pt.sort_order, name`, [productIds]);
  for (const trainer of accounts) {
    const list = queues.get(trainer.product_id) ?? [];
    list.push(trainer);
    queues.set(trainer.product_id, list);
  }
  const fallback = productIds.filter((id) => !queues.has(id));
  if (!fallback.length) return queues;
  const [legacy] = await db.query<Trainer[]>(`SELECT t.entity_id product_id, NULL user_id, o.option_id, v.value name,
      (SELECT MAX(ct.email) FROM courses_trainers ct WHERE ct.relation_id = o.option_id AND ct.status = 1 AND ct.email <> '') email
    FROM catalog_product_entity_text t JOIN eav_attribute a ON a.attribute_id = t.attribute_id
    JOIN eav_attribute_option o ON o.attribute_id = a.attribute_id AND FIND_IN_SET(o.option_id, t.value)
    JOIN eav_attribute_option_value v ON v.option_id = o.option_id AND v.store_id = 0
    WHERE t.entity_id IN (?) AND t.store_id = 0 AND a.entity_type_id = 4 AND a.attribute_code = 'trainers'
    ORDER BY o.sort_order, v.value`, [fallback]);
  for (const trainer of legacy) {
    const list = queues.get(trainer.product_id) ?? [];
    list.push(trainer);
    queues.set(trainer.product_id, list);
  }
  return queues;
}

export function invitationRow(run: Pick<ClassRun, "run_id" | "invitation_paused" | "invitation_replies_blocked">, trainers: Trainer[]) {
  return fill(row, {
    RUN: run.run_id,
    OPTIONS: trainers.map(({ name }) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join(""),
    PAUSE: Number(Boolean(run.invitation_paused)), PAUSE_LABEL: run.invitation_paused ? "Unpause Invite" : "Pause Invite",
    BLOCK: Number(Boolean(run.invitation_replies_blocked)), BLOCK_LABEL: run.invitation_replies_blocked ? "Unblock Reply" : "Block Reply",
  });
}

interface Invitation extends RowDataPacket {
  id: number; run_id: number; trainer_user_id: number | null; trainer_option_id: number | null;
  trainer_name: string; trainer_email: string; status: string; token: string;
}

function localMail() {
  return ["localhost", "127.0.0.1"].includes(process.env.SMTP_HOST || "127.0.0.1") && Number(process.env.SMTP_PORT || 1025) === 1025;
}

const invitations = "course_run_trainer_invitations";

export async function sendInvitation(id: number, trainerName: string) {
  if (!localMail()) return failure("Invitation email requires the local Mailpit catcher.");
  try {
    return await transaction(async (conn) => {
      const run = await getRun(id, conn);
      if (!run) return failure("Class run not found.");
      if (run.managed) return failure("TMS owns invitations and trainer assignments for this class.");
      if (run.invitation_paused) return failure("Invitations are paused for this class.");
      const [history] = await conn.query<Invitation[]>(`SELECT * FROM ${invitations} WHERE run_id = ? ORDER BY id DESC`, [id]);
      if (history.some((item) => item.status === "accepted")) return failure("This class already has an accepted trainer.");
      const queue = (await invitationQueues([run.product_id], conn)).get(run.product_id) ?? [];
      const nameKey = (name: string) => name.trim().toLowerCase();
      const previous = queue.findIndex((item) => nameKey(item.name) === nameKey(history[0]?.trainer_name ?? ""));
      const ordered = [...queue.slice(previous + 1), ...queue.slice(0, previous + 1)];
      const skipped = new Set(history.filter((item) => item.status !== "resent").map((item) => nameKey(item.trainer_name)));
      const trainer = trainerName
        ? queue.find((item) => item.email && nameKey(item.name) === nameKey(trainerName))
        : ordered.find((item) => item.email && !skipped.has(nameKey(item.name)));
      if (!trainer?.email) return failure(trainerName ? `Trainer "${trainerName}" not found or has no email.`
        : "No eligible trainer found. All trainers on this course have already been invited.");
      const token = randomBytes(32).toString("hex");
      const classId = run.class_id || run.course_sku;
      const url = `http://127.0.0.1:3000/trainer_invite/respond/?token=${token}`;
      const subject = `Tertiary Infotech LMS - Trainer Invitation for ${run.title} (${classId})`;
      const days = (Date.parse(run.end_day ?? "") - Date.parse(run.start_day ?? "")) / 86400000 + 1;
      const support = await identity("support");
      const confirmBy = new Date(Date.now() + 2 * 86400000).toLocaleDateString("en-GB", { timeZone: "Asia/Singapore" }).replaceAll("/", "-");
      const html = fill(invitationEmail, {
        TRAINER: escapeHtml(trainer.name), COURSE_TITLE: escapeHtml(run.title), SKU: escapeHtml(run.course_sku),
        CLASS: escapeHtml(classId), START: dayLabel(run.start_day), END: dayLabel(run.end_day ?? run.start_day),
        DURATION: days > 0 ? `<p style="margin:0;"><strong>Total Class Duration:</strong> ${days} day${days === 1 ? "" : "s"}</p>` : "",
        CONFIRM_BY: confirmBy + ", 23:59 PM", URL: url,
        SUPPORT: escapeHtml(support.address || "enquiry@tertiaryinfotech.com"),
      });
      await conn.query(`UPDATE ${invitations} SET status = 'resent' WHERE run_id = ? AND trainer_name = ? AND status = 'pending'`, [id, trainer.name]);
      await conn.query(`INSERT INTO ${invitations}
        (run_id, trainer_option_id, trainer_user_id, trainer_name, trainer_email, token, status, email_subject, email_body, sent_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, UTC_TIMESTAMP())`,
      [id, trainer.option_id, trainer.user_id, trainer.name, trainer.email, token, subject, html]);
      const from = support.address ? support : await identity("general");
      await sendMail({ id: "trainer-invite-" + token, from, to: [trainer.email], subject, html });
      return { ...success(`Invitation sent to ${trainer.name} (${trainer.email}).`), trainer_name: trainer.name };
    });
  } catch (error) {
    console.error("Local trainer invitation failed", (error as { code?: string }).code);
    return failure("Invitation could not be sent. Check the local mail catcher and try again.");
  }
}

export async function respondToInvitation(token: string, action: string) {
  if (!/^[0-9a-f]{64}$/.test(token) || !["accept", "decline"].includes(action)) return failure("Invalid or expired invitation link.");
  const [link] = await q<Invitation>(`SELECT run_id FROM ${invitations} WHERE token = ?`, [token]);
  if (!link) return failure("Invalid or expired invitation link.");
  const result = await transaction(async (conn) => {
    const run = await getRun(link.run_id, conn);
    if (!run || run.managed) return failure("Manage this assignment in TMS.");
    const [rows] = await conn.query<Invitation[]>(`SELECT * FROM ${invitations} WHERE run_id = ?`, [run.run_id]);
    const invite = rows.find((item) => item.token === token);
    if (!invite) return failure("Invalid or expired invitation link.");
    const status = action === "accept" ? "accepted" : "declined";
    if (invite.status === status) return success(`You have already ${status} this invitation.`);
    if (!["pending", "resent"].includes(invite.status)) return failure("This invitation is no longer active.");
    const blocked = action === "accept" && (run.invitation_replies_blocked || rows.some((item) => item.status === "accepted"));
    await conn.query(`UPDATE ${invitations} SET status = ?, responded_at = UTC_TIMESTAMP() WHERE id = ?`, [blocked ? "blocked" : status, invite.id]);
    if (blocked) return failure("Another trainer has already been assigned to this class.");
    if (action === "accept") await conn.query("UPDATE course_runs SET trainer_user_id = ?, trainer_option_id = ? WHERE run_id = ?",
      [invite.trainer_user_id, invite.trainer_option_id, run.run_id]);
    return { ...success(`Invitation ${status}.`), changed: true };
  });
  if (result.success && "changed" in result && action === "decline") await sendInvitation(link.run_id, "");
  return result;
}

