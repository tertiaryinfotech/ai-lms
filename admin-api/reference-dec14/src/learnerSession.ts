import { createHash, randomBytes } from "node:crypto";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { findLearner, type Learner } from "./learnerAccounts.js";
import { localData } from "./storefrontState.js";

const db = new DatabaseSync(join(localData, "learner.sqlite"));
db.exec(`
  CREATE TABLE IF NOT EXISTS learner_session (token TEXT PRIMARY KEY, email TEXT NOT NULL, account TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS learner_challenge (token TEXT PRIMARY KEY, purpose TEXT NOT NULL, email TEXT NOT NULL,
    account TEXT NOT NULL, proof TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS learner_limit (key TEXT PRIMARY KEY, expires INTEGER NOT NULL, attempts INTEGER NOT NULL);
`);

export const SESSION = "react_learner";
export const CHALLENGE = "react_learner_challenge";
const sessionAge = 8 * 60 * 60;
const challengeAge = 10 * 60;
const now = () => Math.floor(Date.now() / 1000);
const token = () => randomBytes(32).toString("hex");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const fingerprint = (account: Learner) => digest(JSON.stringify([account.customerId, account.operatorId, account.password, account.forcePassword]));
const cookie = (name: string, value: string, age: number) => `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}`;
export const clearCookie = (name: string) => cookie(name, "", 0);

export function readToken(header: string | undefined, name: string) {
  const value = header?.split(/;\s*/).find((item) => item.startsWith(name + "="))?.slice(name.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}

export function attempt(scope: string, email: string, max: number) {
  db.prepare("DELETE FROM learner_limit WHERE expires <= ?").run(now());
  const entry = db.prepare(`
    INSERT INTO learner_limit (key, expires, attempts) VALUES (?, ?, 1)
    ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?
    RETURNING attempts`).get(digest(scope + ":" + email), now() + challengeAge, max);
  return Boolean(entry);
}

export function clearAttempts(scope: string, email: string) {
  db.prepare("DELETE FROM learner_limit WHERE key = ?").run(digest(scope + ":" + email));
}

export function endSession(header?: string) {
  const current = readToken(header, SESSION);
  if (current) db.prepare("DELETE FROM learner_session WHERE token = ?").run(digest(current));
  return clearCookie(SESSION);
}

export function startSession(account: Learner, header?: string) {
  endSession(header);
  const key = token();
  db.prepare("DELETE FROM learner_session WHERE expires <= ?").run(now());
  db.prepare("INSERT INTO learner_session VALUES (?, ?, ?, ?)").run(digest(key), account.email, fingerprint(account), now() + sessionAge);
  return cookie(SESSION, key, sessionAge);
}

export async function currentLearner(header?: string) {
  const key = readToken(header, SESSION);
  if (!key) return null;
  const row = db.prepare("SELECT email, account FROM learner_session WHERE token = ? AND expires > ?").get(digest(key), now());
  if (!row) return null;
  const account = await findLearner(String(row.email));
  return account && !account.forcePassword && fingerprint(account) === row.account ? account : null;
}

function issueChallenge(purpose: "otp" | "reset", email: string, account: string, proof: string) {
  const key = token();
  db.prepare("DELETE FROM learner_challenge WHERE expires <= ?").run(now());
  if (email) {
    db.prepare("INSERT INTO learner_challenge (token, purpose, email, account, proof, expires) VALUES (?, ?, ?, ?, ?, ?)")
      .run(digest(key), purpose, email, account, digest(key + proof), now() + challengeAge);
  }
  return { key, cookie: cookie(CHALLENGE, key, challengeAge) };
}

export function startChallenge(purpose: "otp" | "reset", account: Learner | null, proof = "") {
  return issueChallenge(purpose, account?.email ?? "", account ? fingerprint(account) : "", proof);
}

export function discardChallenge(key: string) {
  db.prepare("DELETE FROM learner_challenge WHERE token = ?").run(digest(key));
}

function takeChallenge(purpose: "otp" | "reset", key: string, proof: string) {
  if (!/^[a-f0-9]{64}$/.test(key)) return null;
  const identity = digest(key);
  const row = db.prepare(`UPDATE learner_challenge SET attempts = attempts + 1
    WHERE token = ? AND purpose = ? AND expires > ? AND attempts < 5 RETURNING email, account`).get(identity, purpose, now());
  if (!row) return null;
  const result = db.prepare("DELETE FROM learner_challenge WHERE token = ? AND proof = ?").run(identity, digest(key + proof));
  return result.changes === 1 ? row : null;
}

export async function consumeChallenge(purpose: "otp" | "reset", key: string, proof = "") {
  const row = takeChallenge(purpose, key, proof);
  if (!row) return null;
  const account = await findLearner(String(row.email));
  return account && fingerprint(account) === row.account ? account : null;
}
