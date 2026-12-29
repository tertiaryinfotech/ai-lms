// Trainer sign-up for a class (PHP MMD_RoleManager_IndexController::registerAction + _registerTrainer).
// Rules kept from PHP:
//  - the Course Run ID must be C###### of a class that has not ended, else 422 with the PHP message
//  - a new email gets an INACTIVE admin account with the trainer role; an admin activates it on the Users page to approve
//  - an email that already has an account keeps its roles unchanged (the admin adds the trainer role by hand)
//  - the trainer gets the 'pending approval' email; the admin is emailed once a new account is created
// Changes from PHP:
//  - no storefront password is reused: the account gets a random password (the trainer signs in by emailed code)
//  - the admin notice goes to TRAINER_SIGNUP_ADMIN_EMAIL (unset locally) rather than the stored site config,
//    so a local build cannot email a real inbox
//  - honeypot and attempt limit are kept; the Turnstile check and the form key are not ported

import { pool, q } from "./db.js";
import { randomPassword, hashPassword } from "./passwords.js";
import { siteToday } from "./classes.js";
import { writeRoles, UserError } from "./users.js";
import { sendHtmlMail } from "./mail.js";
import { allowAttempt } from "./throttle.js";

const ATTEMPT_WINDOW = 15 * 60;
const MAX_ATTEMPTS = 5;

export type TrainerSignupInput = { name?: unknown; email?: unknown; classCode?: unknown; website?: unknown; ip?: string };
export type TrainerSignupResult = { status: "registered" | "ignored" };

const esc = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function openClass(classId: string) {
  const rows = await q<{ run_id: number; class_id: string; course_name: string; course_start_date: Date | string | null; course_start_time: string | null }>(
    `SELECT cr.run_id, cr.class_id, cr.course_start_date, cr.course_start_time,
            (SELECT v.value FROM catalog_product_entity_varchar v
               JOIN eav_attribute a ON a.attribute_id = v.attribute_id AND a.attribute_code = 'name' AND a.entity_type_id = 4
              WHERE v.entity_id = cr.product_id AND v.store_id = 0 LIMIT 1) AS course_name
       FROM course_runs cr
      WHERE cr.class_id = ? AND COALESCE(cr.course_end_date, cr.course_start_date) >= ?
      LIMIT 1`,
    [classId, siteToday()],
  );
  return rows[0] ?? null;
}

function classText(run: { class_id: string; course_name: string; course_start_date: Date | string | null }): string {
  const start = run.course_start_date;
  let day = "";
  if (start) {
    if (typeof start === "string" && /^\d{4}-\d{2}-\d{2}/.test(start)) day = start.slice(0, 10);
    else {
      const d = new Date(start);
      day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
  }
  return `${esc(run.course_name ?? "")} (Class <strong>${esc(run.class_id)}</strong>${day ? `, starts ${day}` : ""})`;
}

function emailHtml(heading: string, name: string, body: string, cta: string | null): string {
  return `<h2>${esc(heading)}</h2><p>Hi ${esc(name)},</p>${body}${cta ? `<p><em>${esc(cta)}</em></p>` : ""}`;
}

export type SignupRun = { run_id: number; class_id: string; course_name: string; course_start_date: Date | string | null; course_start_time: string | null };
export type SignupMail = (to: string, subject: string, html: string) => Promise<unknown>;

/** The database reads and the account write of a sign-up. MySQL is the default; src/pg/trainerSignupPg.ts is the PostgreSQL one. */
export interface SignupStore {
  openClass(classId: string): Promise<SignupRun | null>;
  account(email: string, name: string): Promise<{ created: boolean; existingId: number }>;
}

export const mysqlSignupStore: SignupStore = {
  openClass: (classId) => openClass(classId),
  async account(email, name) {
    const conn = await pool.getConnection();
    let created = false;
    let existingId = 0;
    try {
      await conn.beginTransaction();
      const [found] = await conn.query<any[]>("SELECT user_id FROM admin_user WHERE LOWER(email) = ? LIMIT 1", [email]);
      if (found.length) {
        existingId = Number(found[0].user_id);
      } else {
        const parts = name.split(" ");
        const first = parts[0].slice(0, 32);
        const last = (parts.length > 1 ? parts.slice(1).join(" ") : "-").slice(0, 32);
        const hash = await hashPassword(randomPassword());
        const [res] = await conn.query<any>(
          `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
           VALUES (?, ?, ?, ?, ?, NOW(), 0, 0, 0, 0)`,
          [first, last, email.slice(0, 128), email.slice(0, 40), hash]);
        const userId = Number(res.insertId);
        await writeRoles(conn, userId, ["trainer"]);
        created = true;
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return { created, existingId };
  },
};

export async function registerTrainer(input: TrainerSignupInput, store: SignupStore = mysqlSignupStore, mail: SignupMail = sendHtmlMail): Promise<TrainerSignupResult> {
  // Honeypot: a bot fills the hidden field. Pretend success and do nothing.
  if (String(input.website ?? "").trim() !== "") return { status: "ignored" };

  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  const email = String(input.email ?? "").trim().toLowerCase();
  const classCode = String(input.classCode ?? "").trim().toUpperCase();

  if (!(await allowAttempt(`trainer-signup:${input.ip ?? "local"}`, MAX_ATTEMPTS, ATTEMPT_WINDOW))) {
    throw new UserError(429, "Too many attempts. Please try again in a few minutes.");
  }
  if (name.length < 2 || name.length > 80) throw new UserError(422, "Please enter your name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 128) throw new UserError(422, "Please enter a valid email address.");
  const run = /^C\d{6}$/.test(classCode) ? await store.openClass(classCode) : null;
  if (!run) {
    throw new UserError(422, "That Course Run ID is not valid or the class has ended. Please check it with your course administrator.");
  }

  const { created, existingId } = await store.account(email, name);

  const classLine = classText(run);
  await mail(email, "Your trainer registration - Tertiary Infotech Academy", emailHtml(
    "Thank you for registering as a trainer", name,
    `<p>We have received your trainer registration for ${classLine}.</p>`
      + `<p>Your account is <strong>pending approval</strong> by our team. Once approved, sign in with <strong>${esc(email)}</strong>, `
      + "choose Send OTP and enter the 6-digit code we email you, then open the class to download the material.</p>",
    "Go to the login page",
  ));

  const adminEmail = (process.env.TRAINER_SIGNUP_ADMIN_EMAIL ?? "").trim();
  if (adminEmail) {
    const status = created
      ? "A new INACTIVE trainer account was created. Activate it on the Users page to approve."
      : `Existing account #${existingId}. Roles were NOT changed; add the trainer role on the Users page if appropriate.`;
    await mail(adminEmail, `Trainer sign-up awaiting approval: ${name}`, emailHtml(
      "Trainer sign-up awaiting approval", "Admin",
      `<p><strong>${esc(name)}</strong> (${esc(email)}) registered as a <strong>trainer</strong> for ${classLine}.</p><p>${esc(status)}</p>`,
      null,
    ));
  }
  return { status: "registered" };
}
