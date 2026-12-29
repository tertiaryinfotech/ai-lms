// MailerLite subscribe for a form lead (PHP MMD_Marketing_Helper_Mailerlite::subscribeLead / addSubscriber).
// Rules kept from PHP:
//  - no key or no group configured -> 'skipped' (nothing is sent)
//  - an address that is unsubscribed -> 'unsubscribed' (not re-added: POST /subscribers would resurrect it)
//  - an address that is bounced or junk -> 'blocked' (not re-added)
//  - otherwise POST /subscribers into the configured group -> 'sent'; any error -> 'failed' (never thrown to the caller)
// Locally MAILERLITE_API_KEY and MAILERLITE_GROUP_ID are unset, so nothing leaves the machine.

const DEFAULT_BASE = "https://connect.mailerlite.com/api";

export type MailerliteStatus = "sent" | "skipped" | "unsubscribed" | "blocked" | "failed";

function config() {
  return {
    base: (process.env.MAILERLITE_API_BASE ?? DEFAULT_BASE).replace(/\/+$/, ""),
    key: (process.env.MAILERLITE_API_KEY ?? "").trim(),
    group: (process.env.MAILERLITE_GROUP_ID ?? "").trim(),
  };
}

async function call(method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
  const { base, key } = config();
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

export async function subscribeToMailerlite(rawEmail: string, name: string): Promise<MailerliteStatus> {
  const { key, group } = config();
  const email = rawEmail.trim().toLowerCase();
  if (!key || !group || !email) return "skipped";
  try {
    const existing = await call("GET", `/subscribers/${encodeURIComponent(email)}`);
    const status = existing.status === 200 ? String(existing.data?.data?.status ?? "") : "";
    if (status === "unsubscribed") return "unsubscribed";
    if (status === "bounced" || status === "junk") return "blocked";

    const added = await call("POST", "/subscribers", {
      email,
      groups: [group],
      ...(name ? { fields: { name } } : {}),
    });
    return added.status >= 200 && added.status < 300 ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
