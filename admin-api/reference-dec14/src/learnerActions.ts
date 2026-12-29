import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { changeLearnerPassword, findLearner, passwordHash, saveLearnerProfile, verifyPassword, type Learner } from "./learnerAccounts.js";
import {
  attempt, CHALLENGE, clearAttempts, clearCookie, consumeChallenge, currentLearner, discardChallenge,
  endSession, readToken, startChallenge, startSession,
} from "./learnerSession.js";
import { emailAddress, field, FormError, type Fields } from "./registrationPricing.js";
import { captureMail } from "./registrations.js";

const dashboard = "/learner/";
const forgot = "/customer/account/forgotpassword/";
const login = "/lmslogin/";
const invalidLogin = "Your email or password is incorrect.";
const invalidReset = "This password reset link is invalid or has expired.";
const dummy = "$2b$12$6epUxMOeV3x5zRgHrjVZaecF0AO79VyqFFk4VSSAJhBrwgUyW3Wgu";
export const learnerActionNames = ["learner-login", "learner-logout", "learner-forgot", "learner-reset", "learner-password", "learner-profile"];

function checkedRun(fields: Fields) {
  const value = fields.run;
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > 4294967295) return "";
  return value;
}

function password(fields: Fields, name: string) {
  const value = fields[name];
  return typeof value === "string" && Buffer.byteLength(value) <= 256 ? value : "";
}

function replacement(fields: Fields) {
  const next = password(fields, "new_password");
  if (next.length < 8 || Buffer.byteLength(next) > 72 || next.includes("\0")) {
    throw new FormError("Enter a password of at least 8 characters and at most 72 bytes.");
  }
  if (next !== password(fields, "confirm_password")) throw new FormError("The passwords do not match.");
  return next;
}

function completeLogin(req: Request, res: Response, account: Learner, run: string) {
  if (account.forcePassword) return forgot + "?required=1";
  res.append("Set-Cookie", startSession(account, req.headers.cookie));
  return run ? `${dashboard}classes/${run}/` : dashboard;
}

export async function learnerAction(req: Request, res: Response, fields: Fields) {
  const action = req.params.action;
  if (action === "learner-logout") {
    res.append("Set-Cookie", endSession(req.headers.cookie));
    const key = readToken(req.headers.cookie, CHALLENGE);
    if (key) discardChallenge(key);
    res.append("Set-Cookie", clearCookie(CHALLENGE));
    return login;
  }
  if (action === "learner-password") {
    const account = await currentLearner(req.headers.cookie);
    if (!account) throw new FormError("Sign in to change your password.");
    if (account.staff) throw new FormError("Change this password through your staff account.");
    if (!attempt("change-password", account.email, 5)) throw new FormError("Too many attempts. Try again in a few minutes.");
    if (!await verifyPassword(password(fields, "current_password"), account.password)) throw new FormError("Your current password is incorrect.");
    if (!await changeLearnerPassword(account, await passwordHash(replacement(fields)))) throw new FormError("Your account changed. Sign in again.");
    res.append("Set-Cookie", endSession(req.headers.cookie));
    return login + "?reset=1";
  }
  if (action === "learner-profile") {
    const account = await currentLearner(req.headers.cookie);
    if (!account?.operatorId || account.staff) throw new FormError("Sign in with your learner account to update this profile.");
    const phone = field(fields, "phone", 20);
    if (phone && !/^[+0-9 ()-]+$/.test(phone)) throw new FormError("Enter a valid phone number.");
    const dob = field(fields, "dob", 10);
    const date = dob ? new Date(dob + "T00:00:00Z") : null;
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== dob || date.getTime() > Date.now() || dob < "1900-01-01")) throw new FormError("Enter a valid date of birth.");
    const linkedin = field(fields, "linkedin", 255);
    if (linkedin && !/^https:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/[a-z0-9_/%.-]+$/i.test(linkedin)) {
      throw new FormError("Enter a valid HTTPS LinkedIn profile link.");
    }
    const employment = field(fields, "employment", 24);
    if (!["", "Employed", "Unemployed", "Looking for Job"].includes(employment)) throw new FormError("Choose a valid employment status.");
    const updated = await saveLearnerProfile(account, {
      firstname: field(fields, "firstname", 32, "first name"), lastname: field(fields, "lastname", 32, "last name"),
      gender: field(fields, "gender", 10), race: field(fields, "race", 50), nationality: field(fields, "nationality", 64),
      nric: field(fields, "nric", 20), phone, dob, linkedin, employment,
    });
    if (!updated) throw new FormError("Your account changed. Sign in again.");
    return "/learner/account/?saved=1";
  }
  if (action === "learner-reset") {
    const next = replacement(fields);
    const key = field(fields, "token", 64);
    const account = await consumeChallenge("reset", key);
    if (!account || account.staff || !await changeLearnerPassword(account, await passwordHash(next))) throw new FormError(invalidReset);
    res.append("Set-Cookie", endSession(req.headers.cookie));
    return login + "?reset=1";
  }

  const email = emailAddress(fields).toLowerCase();
  if (action === "learner-login") {
    if (!attempt("password-global", "local", 70) || !attempt("password", email, 5)) {
      throw new FormError("Too many attempts. Try again in a few minutes.");
    }
    const account = await findLearner(email);
    const supplied = password(fields, "password");
    if (!supplied || !await verifyPassword(supplied, account?.password || dummy) || !account) throw new FormError(invalidLogin);
    clearAttempts("password", email);
    return completeLogin(req, res, account, checkedRun(fields));
  }

  const send = attempt(action + "-global", "local", 30) && attempt(action, email, 3);
  const account = send ? await findLearner(email) : null;
  if (account && !account.staff) {
    const origin = req.get("x-local-origin") ?? "";
    if (!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin)) throw new FormError("Request a password reset from the local storefront.");
    const challenge = startChallenge("reset", account);
    await captureMail(`learner-reset-${randomUUID()}`, email, "Reset your learner password",
      `Set a new password using this local link:\n${origin}${forgot}?token=${challenge.key}\n\nThe link expires in 10 minutes.`);
  }
  return forgot + "?sent=1";
}
