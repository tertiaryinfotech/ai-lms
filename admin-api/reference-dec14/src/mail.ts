// Outbound mail (the Aschroder_SMTPPro role on the PHP site): one SMTP transport for every storefront
// email. Locally it points at a mail catcher (Mailpit on 127.0.0.1:1025), so nothing reaches real
// inboxes; using a real server is only a change to SMTP_* in api/.env. The SMTP credentials stored in
// core_config_data belong to production and are never read here.

import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { storeConfig } from "./registrationPricing.js";
import { localData } from "./storefrontState.js";

const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "127.0.0.1",
  port: Number(process.env.SMTP_PORT || 1025),
  secure: process.env.SMTP_SECURE === "ssl",
  requireTLS: process.env.SMTP_SECURE === "tls",
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
});

// Builds the raw message once, so the saved copy and the sent message are the same bytes.
const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });

/** Base URL of the React storefront, used for {{store url=""}} and links inside emails. */
export const storefrontUrl = (process.env.STOREFRONT_URL || "http://127.0.0.1:3000/").replace(/\/?$/, "/");

/** Magento sender identity (trans_email/ident_<code>/name|email). */
export async function identity(code: string) {
  const paths = [`trans_email/ident_${code}/name`, `trans_email/ident_${code}/email`];
  const config = await storeConfig(paths);
  return { name: config[paths[0]] ?? "", address: config[paths[1]] ?? "" };
}

/** Split a Magento comma/semicolon address list. */
export const addressList = (value: string | undefined) =>
  [...new Set((value ?? "").split(/[,;]+/).map((part) => part.trim()).filter(Boolean))];

type Message = {
  id: string; from: { name: string; address: string }; to: string[]; cc?: string[]; bcc?: string[];
  replyTo?: string | { name: string; address: string }; subject: string; html?: string; text?: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
};

const sentDir = join(localData, "mail");

/**
 * Send once per id. A copy of each message is kept under var/react-rewrite/mail/, and an id that was
 * already sent (a replayed checkout, a retried webhook) is skipped, like Magento's email_sent flag.
 */
export async function sendMail(message: Message) {
  await mkdir(sentDir, { recursive: true });
  const { message: raw } = await composer.sendMail({ ...message, disableFileAccess: true, disableUrlAccess: true });
  const file = join(sentDir, message.id + ".eml");
  try {
    await writeFile(file, raw, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return;
    throw error;
  }
  try {
    await transport.sendMail({ envelope: {
      from: message.from.address,
      to: [...message.to, ...(message.cc ?? []), ...(message.bcc ?? [])],
    }, raw });
  } catch (error) {
    await unlink(file); // let a retry send it
    throw error;
  }
}
