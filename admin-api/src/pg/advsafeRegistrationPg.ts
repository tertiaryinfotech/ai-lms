// Advance Safe course registrations from the storefront (PostgreSQL only: sql/pg/advsafe-registrations.sql).
// Payment is not taken online yet. A registration is saved first, then staff and the learner get an email.
import { pq } from "../pgdb.js";
import { sendHtmlMail } from "../mail.js";

export const REGISTRATION_INBOX = "training@advancesafe.com.sg";

type Trainee = { name: string; nric: string; dob: string; email: string; phone: string; citizen: string; race: string; qualification: string; gender: string };
export type RegistrationInput = {
  class_id: number;
  sponsorship: "company" | "self";
  company_name: string; company_uen: string; company_existing: boolean;
  contact_name: string; contact_email: string; contact_phone: string;
  trainees: Trainee[];
  terms: boolean;
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Cleans and checks the storefront form. Throws a plain message the page can show. */
export function checkRegistration(input: Record<string, unknown>): RegistrationInput {
  const classId = Number(input.class_id);
  if (!Number.isInteger(classId) || classId <= 0) throw new Error("Please choose a class.");
  const sponsorship = input.sponsorship === "company" ? "company" : input.sponsorship === "self" ? "self" : null;
  if (!sponsorship) throw new Error("Please choose Company Sponsored or Self Sponsored.");
  const contactName = text(input.contact_name, 200);
  const contactEmail = text(input.contact_email, 200);
  const contactPhone = text(input.contact_phone, 30);
  if (!contactName) throw new Error("Please enter the contact name.");
  if (!EMAIL.test(contactEmail)) throw new Error("Please enter a valid contact email.");
  if (!contactPhone) throw new Error("Please enter the contact phone number.");
  const companyName = text(input.company_name, 200);
  const companyUen = text(input.company_uen, 30);
  if (sponsorship === "company" && (!companyName || !companyUen)) throw new Error("Please enter the company name and UEN.");
  if (input.terms !== true) throw new Error("Please accept the Terms and Conditions.");
  const list = Array.isArray(input.trainees) ? input.trainees : [];
  if (list.length === 0) throw new Error("Please add at least one trainee.");
  if (list.length > 50) throw new Error("A registration can have up to 50 trainees.");
  const trainees: Trainee[] = list.map((t, i) => {
    const r = (t ?? {}) as Record<string, unknown>;
    const tr: Trainee = {
      name: text(r.name, 200), nric: text(r.nric, 30), dob: text(r.dob, 20), email: text(r.email, 200),
      phone: text(r.phone, 30), citizen: text(r.citizen, 60), race: text(r.race, 60),
      qualification: text(r.qualification, 120), gender: text(r.gender, 20),
    };
    if (!tr.name || !tr.nric || !tr.email || !tr.phone) throw new Error(`Trainee ${i + 1}: name, NRIC, email and phone are required.`);
    if (!EMAIL.test(tr.email)) throw new Error(`Trainee ${i + 1}: please enter a valid email.`);
    return tr;
  });
  return {
    class_id: classId, sponsorship, company_name: companyName, company_uen: companyUen,
    company_existing: input.company_existing !== false, contact_name: contactName, contact_email: contactEmail,
    contact_phone: contactPhone, trainees, terms: true,
  };
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

function summaryHtml(r: Record<string, unknown>, trainees: Trainee[]): string {
  const rows = trainees.map((t, i) => `<li>${i + 1}. ${esc(t.name)} (NRIC ${esc(t.nric)}, ${esc(t.email)}, ${esc(t.phone)})</li>`).join("");
  return `<p><strong>Course:</strong> ${esc(r.course_name)}<br><strong>Class dates:</strong> ${esc(r.class_dates)}<br>
<strong>Sponsorship:</strong> ${esc(r.sponsorship)}${r.company_name ? ` (${esc(r.company_name)}, UEN ${esc(r.company_uen)})` : ""}<br>
<strong>Contact:</strong> ${esc(r.contact_name)}, ${esc(r.contact_email)}, ${esc(r.contact_phone)}</p>
<p><strong>Trainees:</strong></p><ul>${rows}</ul>
<p>Reference: registration ${esc(r.id)}. Status: new.</p>`;
}

/** Saves the registration, then emails staff and the learner. Mail failures are logged, never fail the registration. */
export async function createRegistration(input: RegistrationInput): Promise<{ id: number }> {
  const [klass] = await pq<Record<string, unknown>>(
    `SELECT id, course_slug, course_name, dates FROM as_class WHERE id = ? AND enabled = TRUE`, [input.class_id]);
  if (!klass) throw new Error("This class is no longer available. Please choose another class.");
  const dates = Array.isArray(klass.dates) ? (klass.dates as string[]).join("; ") : String(klass.dates ?? "");
  const [row] = await pq<Record<string, unknown>>(
    `INSERT INTO as_registration (class_id, course_slug, course_name, class_dates, sponsorship, company_name, company_uen,
       company_existing, contact_name, contact_email, contact_phone, trainees)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb) RETURNING id`,
    [input.class_id, klass.course_slug, klass.course_name, dates, input.sponsorship, input.company_name, input.company_uen,
     input.company_existing, input.contact_name, input.contact_email, input.contact_phone, JSON.stringify(input.trainees)]);
  const id = Number(row.id);
  const saved = { id, course_name: klass.course_name, class_dates: dates, sponsorship: input.sponsorship, company_name: input.company_name, company_uen: input.company_uen, contact_name: input.contact_name, contact_email: input.contact_email, contact_phone: input.contact_phone };
  const subject = `New course registration ${id}: ${klass.course_name}`;
  try {
    await sendHtmlMail(REGISTRATION_INBOX, subject, summaryHtml(saved, input.trainees));
  } catch (err) {
    console.error("registration staff email failed", id, (err as Error).message);
  }
  try {
    await sendHtmlMail(input.contact_email, `We have received your registration: ${klass.course_name}`,
      `<p>Dear ${esc(input.contact_name)},</p><p>Thank you for registering for <strong>${esc(klass.course_name)}</strong> (${esc(dates)}).</p>
<p>Our team will contact you to confirm your registration and the payment details.</p><p>Advance Safe Consultants</p>`);
  } catch (err) {
    console.error("registration learner email failed", id, (err as Error).message);
  }
  return { id };
}
