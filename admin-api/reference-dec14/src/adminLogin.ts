// /adminlogin sign-in for staff (admin, training provider, franchise admin, developer, marketing, trainer):
// password, or a one-time code by email (the PHP staff login's default). Endpoints answer like MMD_OtpLogin.

import { randomInt, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { q } from "./db.js";
import { escapeHtml } from "./emailTemplate.js";
import { verifyPassword } from "./learnerAccounts.js";
import { identity, sendMail } from "./mail.js";
import { attempt } from "./learnerSession.js";
import {
  consumeAdminChallenge, discardAdminChallenge, endAdminSession, readAdminSession, startAdminChallenge, startAdminSession,
} from "./adminSession.js";
import { adminTemplates, staffAccount } from "./adminDashboard.js";

const dummy = "$2b$12$6epUxMOeV3x5zRgHrjVZaecF0AO79VyqFFk4VSSAJhBrwgUyW3Wgu";
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const staffEmail = async (email: string) => {
  const [row] = await q<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ? AND is_active = 1 LIMIT 1", [email]);
  return row ? staffAccount(row.user_id) : null;
};

/** The sign-in page: the PHP login markup with a form key (any value; the API checks the origin instead). */
export function loginPageHtml(error = "") {
  return adminTemplates.login.replace("{{FORM_KEY}}", "react")
    .replace(/<div id="messages">\s*<\/div>/, `<div id="messages">${error ? `<div class="error-msg">${escapeHtml(error)}</div>` : ""}</div>`);
}

export async function sendOtp(req: Request, res: Response) {
  const email = text(req.body.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { success: false, message: "Please enter a valid email address" };
  if (!attempt("admin-send", email, 3) || !attempt("admin-send-global", "local", 30)) return { success: false, message: "Too many attempts. Please try again later." };
  const staff = await staffEmail(email);
  if (staff) {
    const code = randomInt(1000000).toString().padStart(6, "0");
    discardAdminChallenge(req.headers.cookie);
    res.append("Set-Cookie", startAdminChallenge(staff.id, code));
    await sendMail({
      id: `admin-otp-${randomUUID()}`, from: await identity("general"), to: [email],
      subject: "Your Staff Login OTP - Tertiary Infotech Academy",
      html: `<p>Hi ${escapeHtml(staff.name || "there")},</p><p>Your one-time staff login code is: <strong style="font-size:18px;letter-spacing:2px;">${code}</strong></p>`
        + "<p>This code expires in 10 minutes.<br>If you did not request this, please ignore this email.</p>",
    }).catch((error) => console.error("Staff OTP mail failed:", (error as Error).message));
  }
  return { success: true, message: "If an account exists with this email, an OTP has been sent." };
}

export async function verifyOtp(req: Request, res: Response) {
  const otp = text(req.body.otp).replace(/\D/g, "");
  if (otp.length !== 6) return { success: false, message: "Invalid OTP" };
  const userId = consumeAdminChallenge(req.headers.cookie, otp);
  const staff = userId ? await staffAccount(userId) : null;
  if (!staff) return { success: false, message: "Invalid OTP. Please try again." };
  res.append("Set-Cookie", startAdminSession(staff.id));
  return { success: true, redirect: "/adminlogin/dashboard/" };
}

export async function passwordLogin(req: Request, res: Response) {
  const email = text(req.body["login[username]"] ?? req.body.email).toLowerCase();
  const password = String(req.body["login[password]"] ?? req.body.password ?? "");
  if (!attempt("admin-password", email || "-", 5) || !attempt("admin-password-global", "local", 70)) return { error: "Too many attempts. Please try again in a few minutes." };
  const [row] = await q<{ user_id: number; password: string }>("SELECT user_id, password FROM admin_user WHERE email = ? AND is_active = 1 LIMIT 1", [email]);
  const ok = Boolean(password) && await verifyPassword(password, row?.password || dummy);
  const staff = ok && row ? await staffAccount(row.user_id) : null;
  if (!staff) return { error: "Username or password is not correct." };
  res.append("Set-Cookie", startAdminSession(staff.id));
  return { redirect: "/adminlogin/dashboard/" };
}

export function logout(req: Request, res: Response) {
  res.append("Set-Cookie", endAdminSession(req.headers.cookie));
  return "/adminlogin/";
}

export { readAdminSession };
