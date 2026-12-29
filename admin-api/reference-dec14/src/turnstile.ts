// Port of MMD_MagentoCaptcha_Helper_Turnstile: Cloudflare Turnstile (invisible) on the Contact Us and
// review forms. Keys come from TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY like on the PHP site; locally
// they are Cloudflare's public test keys. Without keys the check is skipped (fail-open), as in PHP.

import { escapeHtml } from "./emailTemplate.js";

const siteKey = () => (process.env.TURNSTILE_SITE_KEY ?? "").trim();
const secretKey = () => (process.env.TURNSTILE_SECRET_KEY ?? "").trim();
export const TOKEN_FIELD = "cf-turnstile-response";

/** The hidden token field and invisible widget from contacts/form.phtml and review/form.phtml. */
export function turnstileHtml(callbacks: "" | "Review") {
  const key = siteKey();
  return `<input type="hidden" name="${TOKEN_FIELD}" id="cf-turnstile-response" value="" />
        ${key ? `<div class="cf-turnstile"
             data-sitekey="${escapeHtml(key)}"
             data-appearance="interaction-only"
             data-callback="onTurnstileSuccess${callbacks}"
             data-error-callback="onTurnstileError${callbacks}"
             data-expired-callback="onTurnstileExpired${callbacks}"></div>` : ""}`;
}

export async function verifyTurnstile(value: unknown, remoteIp = "") {
  if (!siteKey() || !secretKey()) return true;
  // The widget adds its own field of the same name; like PHP's $_POST, the last value wins.
  const token = Array.isArray(value) ? value.at(-1) : value;
  if (typeof token !== "string" || !token.trim()) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: secretKey(), response: token, remoteip: remoteIp }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await response.json() as { success?: boolean; "error-codes"?: string[] };
    if (!data.success) console.error("Turnstile rejected:", (data["error-codes"] ?? []).join(","));
    return Boolean(data.success);
  } catch (error) {
    console.error("Turnstile verify unreachable:", (error as Error).message);
    return false;
  }
}
