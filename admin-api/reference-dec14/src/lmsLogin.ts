// /lmslogin: port of MMD_RoleManager_IndexController (learner sign-in and Course Run ID registration) and
// its page rolemanager/learner-login.phtml. The page markup and script are the PHP site's rendered output
// (snippets/pages/lmslogin.html); the endpoints answer in the same JSON shape the script expects.
// The React portal serves learners only; trainer sign-in to a portal is part of Phase 4/5.

import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { lookup, resolveMx } from "node:dns/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Request, Response } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool, q } from "./db.js";
import { escapeHtml } from "./emailTemplate.js";
import { findLearner, verifyPassword, type Learner } from "./learnerAccounts.js";
import { enrolVerifiedLearner, openClass } from "./learnerEnrolment.js";
import {
  attempt, CHALLENGE, clearAttempts, clearCookie, consumeChallenge, discardChallenge, readToken, startChallenge, startSession,
} from "./learnerSession.js";
import { identity, sendMail, storefrontUrl } from "./mail.js";

const template = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "snippets/pages/lmslogin.html"), "utf8");
const dummy = "$2b$12$6epUxMOeV3x5zRgHrjVZaecF0AO79VyqFFk4VSSAJhBrwgUyW3Wgu";

/** The page. `run` keeps the React deep link (/learner/classes/<run>/) across sign-in. */
export function lmsLoginHtml(params: { error?: string; prevEmail?: string; linkClass?: string; linkEmail?: string; run?: string }) {
  const linkClass = /^C\d{6}$/.test(params.linkClass ?? "") ? params.linkClass! : "";
  return template
    .replaceAll("{{RUN_QS}}", params.run ? `?run=${params.run}` : "")
    .replaceAll("{{SITE_URL}}", escapeHtml(storefrontUrl))
    .replace("{{REG_EMAIL}}", escapeHtml(params.linkEmail ?? ""))
    .replace("{{CLASS_ATTRS}}", linkClass ? ` value="${linkClass}" readonly` : "")
    .replace("{{HINT}}", linkClass ? "Your Course Run ID is filled in from your class link." : "Your Course Run ID is provided by your course administrator.")
    .replace("{{ERROR}}", params.error ? `\n                <div class="error-msg">${escapeHtml(params.error)}</div>\n                ` : "")
    .replaceAll("{{PREV_EMAIL}}", escapeHtml(params.prevEmail ?? ""));
}

const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const destination = (account: Learner, run: string) =>
  account.forcePassword ? "/customer/account/forgotpassword/?required=1" : run ? `/learner/classes/${run}/` : "/learner/";
const runParam = (value: unknown) => (typeof value === "string" && /^[1-9]\d{0,9}$/.test(value) ? value : "");

/** sendAction: always "success" (no account probing); the code goes only to a known learner. */
export async function sendCode(req: Request, res: Response) {
  const email = text(req.body.email).trim().toLowerCase();
  if (!validEmail(email)) return { success: false, message: "Please enter a valid email address" };
  if (!attempt("lms-send", email, 3) || !attempt("lms-send-global", "local", 30)) return { success: false, message: "Too many attempts. Please try again later." };
  const account = await findLearner(email);
  const code = randomInt(1000000).toString().padStart(6, "0");
  const previous = readToken(req.headers.cookie, CHALLENGE);
  if (previous) discardChallenge(previous);
  const challenge = startChallenge("otp", account, code);
  res.append("Set-Cookie", challenge.cookie);
  if (account) {
    const name = account.firstname || "Learner";
    await sendMail({
      id: `lms-otp-${randomUUID()}`, from: await identity("general"), to: [email],
      subject: "Your Learner Login OTP - Tertiary Infotech Academy",
      html: `<p>Hi ${escapeHtml(name)},</p><p>Your one-time learner login code is: <strong style="font-size:18px;letter-spacing:2px;">${code}</strong></p>`
        + "<p>This code expires in 10 minutes.<br>If you did not request this, please ignore this email.</p><p>— Tertiary Infotech Academy</p>",
    }).catch((error) => console.error("OTP mail failed:", (error as Error).message));
  }
  return { success: true, message: "If an account exists with this email, an OTP has been sent." };
}

/** verifyAction. */
export async function verifyCode(req: Request, res: Response) {
  const email = text(req.body.email).trim().toLowerCase();
  const otp = text(req.body.otp).trim();
  if (!email || !/^\d{6}$/.test(otp)) return { success: false, message: "Invalid OTP" };
  const key = readToken(req.headers.cookie, CHALLENGE);
  if (!key) return { success: false, message: "No OTP found. Please request a new one." };
  const account = await consumeChallenge("otp", key, otp);
  if (!account || account.email.toLowerCase() !== email) return { success: false, message: "Invalid OTP. Please try again." };
  res.append("Set-Cookie", clearCookie(CHALLENGE));
  res.append("Set-Cookie", startSession(account, req.headers.cookie));
  return { success: true, redirect: destination(account, runParam(req.query.run)) };
}

/** loginAction (form post): returns where to go, or the error to show on the page. */
export async function passwordLogin(req: Request, res: Response) {
  const email = text(req.body.email).trim().toLowerCase();
  const password = text(req.body.password);
  if (!attempt("lms-password", email || "-", 5) || !attempt("lms-password-global", "local", 70)) {
    return { error: "Too many attempts. Please try again in a few minutes.", email };
  }
  if (!email.includes("@") || !password) return { error: "Please enter your email and password.", email };
  const account = await findLearner(email);
  if (!await verifyPassword(password.slice(0, 256), account?.password || dummy) || !account) {
    return { error: "Your email or password is incorrect.", email };
  }
  clearAttempts("lms-password", email);
  if (!account.forcePassword) res.append("Set-Cookie", startSession(account, req.headers.cookie));
  return { redirect: destination(account, runParam(req.query.run)) };
}

// MMD_Email_Model_Observer::_assertEmail, which runs when the registration saves a customer.
const typoDomains: Record<string, string> = {
  "gnail.com": "gmail.com", "gmial.com": "gmail.com", "gamil.com": "gmail.com", "gmali.com": "gmail.com", "gmaill.com": "gmail.com",
  "ggmail.com": "gmail.com", "gemail.com": "gmail.com", "gmail.co": "gmail.com", "gmail.cm": "gmail.com", "gmail.con": "gmail.com",
  "gmaii.com": "gmail.com", "yhoo.com": "yahoo.com", "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yaoo.com": "yahoo.com",
  "yahoo.co": "yahoo.com", "yahoo.cm": "yahoo.com", "hotnail.com": "hotmail.com", "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com",
  "hotmal.com": "hotmail.com", "hotmali.com": "hotmail.com", "outloook.com": "outlook.com", "outlok.com": "outlook.com",
  "outloo.com": "outlook.com", "liv.com": "live.com", "livr.com": "live.com", "iclod.com": "icloud.com", "icoud.com": "icloud.com",
  "icould.com": "icloud.com", "aoll.com": "aol.com", "aol.co": "aol.com",
};
async function deliverable(email: string) {
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  if (typoDomains[domain]) return `The email "${email}" looks like a typo. Did you mean "@${typoDomains[domain]}"? Please correct it and try again.`;
  // checkdnsrr(MX) || checkdnsrr(A). The A record goes through the system resolver (dns.lookup), which
  // also works where Node's own DNS client has no server to ask.
  const found = await resolveMx(domain).then((r) => r.length > 0).catch(() => false)
    || await lookup(domain, { family: 4 }).then(() => true).catch(() => false);
  return found ? "" : `The email "${email}" does not appear to be deliverable — the domain "${domain}" has no mail server. Please check for typos.`;
}

/** _emailHtml: the branded registration emails. */
function emailHtml(heading: string, name: string, body: string, cta: string | null) {
  const loginUrl = storefrontUrl + "lmslogin/";
  const e = escapeHtml;
  const button = cta === null ? "" : `<p style="margin:24px 0;"><a href="${e(loginUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;">${e(cta)}</a></p>`
    + `<p style="font-size:12px;color:#64748b;">Or copy this link: ${e(loginUrl)}</p>`;
  return '<div style="background:#f1f5f9;padding:24px 12px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;">'
    + '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">'
    + '<div style="background:#0f2350;color:#ffffff;padding:20px 28px;font-size:13px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Tertiary Infotech Academy</div>'
    + '<div style="padding:28px;color:#1e293b;font-size:15px;line-height:1.6;">'
    + `<h1 style="font-size:20px;margin:0 0 16px;color:#0f172a;">${e(heading)}</h1>`
    + `<p>Hi ${e(name)},</p>${body}${button}<p style="margin-top:24px;">— Tertiary Infotech Academy</p></div></div></div>`;
}

type Run = { id: number; product: number; classId: string; courseName: string; start: string | null };
const classDate = (run: Run) => run.start
  ? `, starting ${new Date(run.start + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` : "";

async function sendRegistrationMail(to: string, subject: string, html: string) {
  await sendMail({ id: `lms-register-${randomUUID()}`, from: await identity("general"), to: [to], subject, html })
    .catch((error) => console.error("Registration mail failed:", (error as Error).message));
}

async function registerTrainer(name: string, email: string, run: Run) {
  const [existing] = await q<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ? LIMIT 1", [email]);
  let status = `Existing account #${existing?.user_id} — roles NOT changed; add the trainer role in Users if appropriate.`;
  if (!existing) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // Reuse the storefront password hash, so the account sync never replaces it.
      const [[customer]] = await conn.query<RowDataPacket[]>(
        `SELECT v.value hash FROM customer_entity c JOIN eav_attribute a ON a.attribute_code = 'password_hash' AND a.entity_type_id = c.entity_type_id
           JOIN customer_entity_varchar v ON v.entity_id = c.entity_id AND v.attribute_id = a.attribute_id WHERE c.email = ? LIMIT 1`, [email],
      );
      const hash = customer?.hash || randomBytes(32).toString("hex"); // no usable password until approved
      const [first, ...rest] = name.split(" ");
      const [user] = await conn.execute<ResultSetHeader>(
        `INSERT INTO admin_user (firstname, lastname, email, username, password, is_active, created, modified, lognum, reload_acl_flag)
         VALUES (?, ?, ?, ?, ?, 0, UTC_TIMESTAMP(), UTC_TIMESTAMP(), 0, 0)`,
        [first.slice(0, 32), (rest.join(" ") || "-").slice(0, 32), email.slice(0, 128), email.slice(0, 40), hash],
      );
      await conn.execute("INSERT IGNORE INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, 'trainer', 1, UTC_TIMESTAMP())", [user.insertId]);
      // MMD_RoleManager_Helper_Data::applyRoleAcl: the user's 'U' row under the Trainer group (else Administrators).
      await conn.execute(
        `INSERT INTO admin_role (parent_id, tree_level, sort_order, role_type, user_id, role_name)
         SELECT role_id, 2, 0, 'U', ?, ? FROM admin_role WHERE role_type = 'G' AND role_name IN ('Trainer', 'Administrators')
          ORDER BY role_name = 'Trainer' DESC LIMIT 1`, [user.insertId, email.slice(0, 40)],
      );
      await conn.commit();
      status = `New INACTIVE trainer account #${user.insertId} — activate it in Users to approve.`;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }
  const e = escapeHtml;
  await sendRegistrationMail(email, "Your trainer registration - Tertiary Infotech Academy", emailHtml("Thank you for registering as a trainer", name,
    `<p>We have received your trainer registration for <strong>${e(run.courseName)}</strong> (Class <strong>${e(run.classId)}</strong>${classDate(run)}).</p>`
    + "<p>Your account is <strong>pending approval</strong> by our team. Once approved, <strong>please log in to download the latest course material</strong> for this class:"
    + ` sign in with <strong>${e(email)}</strong>, click <strong>Send OTP</strong> and enter the 6-digit code we email you, then open the class to download the material.</p>`,
    "Go to the login page"));
  const admin = (await identity("general")).address;
  if (admin) {
    await sendRegistrationMail(admin, `Trainer sign-up awaiting approval: ${name}`, emailHtml("Trainer sign-up awaiting approval", "Admin",
      `<p><strong>${e(name)}</strong> (${e(email)}) registered as a <strong>trainer</strong> with Course Run ID <strong>${e(run.classId)}</strong>`
      + ` — ${e(run.courseName)}${classDate(run)}.</p><p>${e(status)}</p>`, null));
  }
}

/** registerAction. The reply never says whether the email already had an account. */
export async function register(req: Request) {
  const name = text(req.body.name).replace(/\s+/gu, " ").trim();
  const email = text(req.body.email).trim().toLowerCase();
  const classCode = text(req.body.class_code).trim().toUpperCase();
  const role = req.body.role === "trainer" ? "trainer" : "learner";
  const ok = role === "trainer"
    ? "Thank you! Your trainer registration is pending approval. We have emailed you the details."
    : "You are registered! We have emailed you a welcome message — you can now sign in with your email and an OTP.";
  if (text(req.body.website).trim() !== "") return { success: true, message: ok };
  if (!attempt("lms-register", email || "-", 5) || !attempt("lms-register-global", "local", 30)) {
    return { success: false, message: "Too many attempts. Please try again in a few minutes." };
  }
  if (name.length < 2 || name.length > 80) return { success: false, message: "Please enter your name." };
  if (!validEmail(email)) return { success: false, message: "Please enter a valid email address." };
  const open = await openClass(classCode);
  if (!open) return { success: false, message: "That Course Run ID is not valid or the class has ended. Please check it with your course administrator." };
  const [details] = await q<{ name: string | null; start: string | null }>(
    `SELECT (SELECT value FROM catalog_product_entity_varchar v JOIN eav_attribute a ON a.attribute_id = v.attribute_id
              WHERE a.attribute_code = 'name' AND a.entity_type_id = 4 AND v.entity_id = r.product_id AND v.store_id = 0 LIMIT 1) name,
            DATE_FORMAT(r.course_start_date, '%Y-%m-%d') start FROM course_runs r WHERE r.run_id = ?`, [open.id],
  );
  const run: Run = { id: open.id, product: open.product, classId: classCode, courseName: details?.name ?? "", start: details?.start ?? null };
  try {
    const problem = await deliverable(email);
    if (problem) return { success: false, message: problem };
    if (role === "trainer") {
      await registerTrainer(name, email, run);
    } else {
      await enrolVerifiedLearner({ name, email, classCode, run: open.id });
      const e = escapeHtml;
      await sendRegistrationMail(email, "Welcome to Tertiary Infotech Academy", emailHtml("Welcome to Tertiary Infotech Academy", name,
        `<p>You are registered for <strong>${e(run.courseName)}</strong> (Class <strong>${e(run.classId)}</strong>${classDate(run)}).</p>`
        + "<p><strong>Please log in to the Learning Management System to download the latest course material</strong> before your class:</p>"
        + '<ol style="padding-left:20px;margin:0 0 16px;"><li>Open the login page using the button below.</li>'
        + `<li>Enter <strong>${e(email)}</strong> and click <strong>Send OTP</strong>.</li>`
        + "<li>Enter the 6-digit code we email you. No password needed.</li><li>Open your class and download the latest course material.</li></ol>",
        "Log in to download course material"));
    }
    clearAttempts("lms-register", email);
    return { success: true, message: ok };
  } catch (error) {
    console.error("LMS registration failed:", (error as Error).message);
    return { success: false, message: "Registration failed. Please try again or contact us." };
  }
}
