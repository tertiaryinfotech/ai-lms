import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

// Passwords for accounts created by this API are bcrypt. Legacy Magento hashes (the "hash:salt:version" form in
// admin_user.password) are NOT verified here yet: an account with a legacy hash cannot sign in by password until
// the Magento-hash check is ported (see docs/react-analysis/conversion-plan.md, open items).

const DUMMY_HASH = "$2b$12$6epUxMOeV3x5zRgHrjVZaecF0AO79VyqFFk4VSSAJhBrwgUyW3Wgu";

export function isBcryptHash(stored: string | null | undefined): stored is string {
  return typeof stored === "string" && /^\$2[aby]\$\d{2}\$/.test(stored);
}

/** Constant-ish time: always runs one bcrypt compare, even for unknown accounts. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!isBcryptHash(stored)) {
    await bcrypt.compare(password, DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(password, stored);
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

/** A random password nobody knows: every account creator sets one (CLAUDE.md rule). */
export function randomPassword(): string {
  return randomBytes(18).toString("base64url");
}
