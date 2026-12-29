import nodemailer from "nodemailer";

// Outgoing mail for staff sign-in codes. Locally the SMTP host is the Mailpit catcher (see .env).
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: process.env.SMTP_SECURE === "ssl",
  requireTLS: process.env.SMTP_SECURE === "tls",
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
});

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sendStaffCode(to: string, firstName: string, code: string): Promise<void> {
  const greeting = firstName ? `Hi ${escape(firstName)},` : "Hi,";
  await transport.sendMail({
    from: process.env.MAIL_FROM ?? "Tertiary Infotech Academy <noreply@localhost>",
    to,
    subject: "Your staff sign-in code",
    html: `<p>${greeting}</p><p>Your one-time sign-in code is <strong style="font-size:18px;letter-spacing:2px">${code}</strong>.</p>`
      + "<p>It expires in 10 minutes. If you did not ask for it, ignore this email.</p>",
  });
}

/** Send one HTML email through the same transport. Used for sign-up and welcome mail. */
export async function sendHtmlMail(to: string, subject: string, html: string): Promise<void> {
  await transport.sendMail({
    from: process.env.MAIL_FROM ?? "Tertiary Infotech Academy <noreply@localhost>",
    to,
    subject,
    html,
  });
}
