import nodemailer from "nodemailer";

// Outgoing mail for staff sign-in codes. Locally the SMTP host is the Mailpit catcher (see .env).
// MAIL_PROVIDER=resend sends through the Resend HTTP API instead (used on the hosted API, which has no SMTP).
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: process.env.SMTP_SECURE === "ssl",
  requireTLS: process.env.SMTP_SECURE === "tls",
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
});

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

type Message = { to: string; subject: string; html: string };

async function deliver({ to, subject, html }: Message): Promise<void> {
  const from = process.env.MAIL_FROM ?? "Tertiary Infotech Academy <noreply@localhost>";
  if (process.env.MAIL_PROVIDER === "resend") {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("RESEND_API_KEY is not set");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new Error(`Resend refused the email (HTTP ${response.status}): ${detail}`);
    }
    return;
  }
  await transport.sendMail({ from, to, subject, html });
}

export async function sendStaffCode(to: string, firstName: string, code: string): Promise<void> {
  const greeting = firstName ? `Hi ${escape(firstName)},` : "Hi,";
  await deliver({
    to,
    subject: "Your staff sign-in code",
    html: `<p>${greeting}</p><p>Your one-time sign-in code is <strong style="font-size:18px;letter-spacing:2px">${code}</strong>.</p>`
      + "<p>It expires in 10 minutes. If you did not ask for it, ignore this email.</p>",
  });
}

/** Send one HTML email through the same transport. Used for sign-up and welcome mail. */
export async function sendHtmlMail(to: string, subject: string, html: string): Promise<void> {
  await deliver({ to, subject, html });
}
