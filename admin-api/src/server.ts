import express from "express";
import type { Request, Response, NextFunction } from "express";
import { chooseRole, describeSession, signInWithCode, signInWithPassword, sendSignInCode } from "./auth.js";
import { NAV } from "./nav.js";
import { endSession, getSession, type Session } from "./sessions.js";
import { trainerOwnsRun } from "./trainerScope.js";
import { isRoleCode } from "./roles.js";
import { BUCKETS, type Bucket } from "./classes.js";
import { CalendarError, type CalendarMode } from "./calendar.js";
import { ClassError } from "./classWrites.js";
import { LEAD_KINDS } from "./leads.js";
import { HIRING_TYPES } from "./hiring.js";
import { SCHEDULE_TYPES, type ScheduleType } from "./schedules.js";
import { TOP_KEYS } from "./topLists.js";
import type { TopKey } from "./topLists.js";
import { USER_VIEWS, UserError, type UserView } from "./users.js";
import { TOOL_GROUPS } from "./devTools.js";
import { isCalendarMode, feedPath, signatureMatches } from "./ics.js";
import { marketingLogTail } from "./cronJobs.js";
import { subscribeToMailerlite } from "./mailerlite.js";
import { fetchLmsTrainers } from "./trainerImport.js";
import { getAdvsafeCourse, updateAdvsafeCourse } from "./pg/coursesPg.js";
import { getContent, getPublicBlogPost, isContentKind, listContent, saveContent } from "./pg/advsafeContentPg.js";
import { listPublicAdvsafeCourses } from "./pg/coursesPg.js";
import { checkRegistration, createRegistration } from "./pg/advsafeRegistrationPg.js";
import {
  adminDashboard, apiSummary, addLearner, assignTrainer, attendanceView, auditScanners, buildIcs,
  calendarEmailsOf, calendarFor, certificateRoster, changeRegistrationStatus, classDetail, configuredJobs,
  createClass, createLearner, createStaff, currencyRates, currencySymbols, deleteStaff, distributionReport,
  feedAllowed, getBadges, getCourse, getDescription, getLesson, getQuiz, getSeo, importTrainers, latestSearches,
  latestSignups, listAffiliates, listAllReviews, listAttributes, listAuditIssues, listBlogPosts, listCacheTypes,
  listBillingHistory, issuedCertificates, updateOwnName, changeOwnPassword, listCartRules, listCatalogRules, listCategoryTree, listClasses, listCmsPages, listCoverCandidates, listCourses,
  listEmailTemplates, listFeaturedReviews, listFormTemplates, listFundingTags, listHiring, listIndexers,
  listInvoices, listLeads, listLearnerGroups, listOrderStatuses, listRefunds, listRegistrations, listReschedules,
  listSchedules, listSearchTerms, listSitemaps, listStores, listTransactions, listUrlRewrites, listUsers,
  marketingDashboard, proformaByOrderNo, proformaPdf, registerTrainer, registrationDetail, replaceCalendarEmails,
  saveQuiz, setBadges, setCourseStatus, signedInEmail, signedInName, staffDetail, statusLabels, toggleStaff,
  topList, updateClass, updateCourseOverview, updateDescription, updateLesson, updateSeo, updateStaff, cronStatus,
} from "./routeDb.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));

// Public read-only Advance Safe content for the storefront: enabled rows only, no login.
// Only the Advance Safe storefront may read it from a browser (CORS allow-list).
const PUBLIC_ORIGINS = ["https://advsafe-site.vercel.app", "https://advsafe-site-thevalley-basketball-network.vercel.app", "http://localhost:5180"];
// Preview deployments of the storefront get a per-deployment address.
const PUBLIC_PREVIEW = /^https:\/\/advsafe-site-[a-z0-9]+-thevalley-basketball-network\.vercel\.app$/;
app.use("/api/public/advsafe", (req, res, next) => {
  const origin = req.headers.origin;
  // Vary on every response: a copy cached for a request without an Origin must not be served to a browser that sends one.
  res.setHeader("Vary", "Origin");
  if (origin && (PUBLIC_ORIGINS.includes(origin) || PUBLIC_PREVIEW.test(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return void res.status(204).end();
  }
  next();
});

const setCookie = (res: Response, header: string) => res.append("Set-Cookie", header);

/** Staff session required. Refuses a forced password change and a role not yet chosen. */
async function requireStaff(req: Request, res: Response, next: NextFunction) {
  let session: Session | null;
  try {
    session = await getSession(req.headers.cookie);
  } catch (err) {
    return void next(err);
  }
  if (!session) return void res.status(401).json({ error: "Please sign in." });
  if (session.forcePasswordChange) return void res.status(403).json({ error: "Please change your password first." });
  if (session.activeRole === null) return void res.status(409).json({ error: "Choose a role first." });
  (req as Request & { session: Session }).session = session;
  next();
}

const sessionOf = (req: Request) => (req as Request & { session: Session }).session;

app.get("/api/health", (_req, res) => res.json({ ok: true }));

/** Express 4 does not pass a rejected promise to the error handler; this does. */
const asyncRoute = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };


app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const outcome = await signInWithPassword(req.body?.email, req.body?.password);
  if (!outcome.ok) return void res.status(401).json({ error: outcome.message });
  setCookie(res, outcome.cookie);
  res.json({ ok: true });
}));

app.post("/api/auth/code/send", asyncRoute(async (req, res) => {
  const outcome = await sendSignInCode(req.body?.email);
  res.status(outcome.ok ? 200 : 400).json({ message: outcome.message });
}));

app.post("/api/auth/code/verify", asyncRoute(async (req, res) => {
  const outcome = await signInWithCode(req.body?.email, req.body?.code);
  if (!outcome.ok) return void res.status(401).json({ error: outcome.message });
  setCookie(res, outcome.cookie);
  res.json({ ok: true });
}));

app.get("/api/auth/me", asyncRoute(async (req, res) => {
  const session = await getSession(req.headers.cookie);
  if (!session) return void res.status(401).json({ error: "Please sign in." });
  res.json(await describeSession(session));
}));

app.post("/api/auth/role", asyncRoute(async (req, res) => {
  const session = await getSession(req.headers.cookie);
  if (!session) return void res.status(401).json({ error: "Please sign in." });
  if (!isRoleCode(req.body?.role) || !(await chooseRole(session, req.headers.cookie, req.body.role))) {
    return void res.status(403).json({ error: "You do not hold that role." });
  }
  res.json({ ok: true, activeRole: req.body.role });
}));

app.post("/api/auth/logout", asyncRoute(async (req, res) => {
  setCookie(res, await endSession(req.headers.cookie));
  res.json({ ok: true });
}));

app.get("/api/nav", requireStaff, (req, res) => {
  const role = sessionOf(req).activeRole;
  if (!role || !isRoleCode(role)) return void res.status(409).json({ error: "Choose a role first." });
  res.json({ role, sections: NAV[role] });
});

/** Only the active role counts: the page is for the roles listed, whatever else the user also holds. */
function requireRoles(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const session = sessionOf(req);
    if (!session.activeRole || !roles.includes(session.activeRole)) {
      return void res.status(403).json({ error: "Your role cannot open this page." });
    }
    next();
  };
}

const actorOf = (req: Request) => ({ role: sessionOf(req).activeRole, id: sessionOf(req).userId });
const USERS_ROLES = ["admin", "training_provider"];

/** Run a Users action; known refusals come back with their status and message. */
async function userAction(res: Response, action: () => Promise<unknown>) {
  try {
    res.json({ ok: true, ...(await action() as object) });
  } catch (err) {
    if (err instanceof UserError) return void res.status(err.status).json({ error: err.message });
    throw err;
  }
}

app.get("/api/users/:view", requireStaff, requireRoles(...USERS_ROLES), asyncRoute(async (req, res) => {
  const view = String(req.params.view);
  if (!(USER_VIEWS as readonly string[]).includes(view)) return void res.status(404).json({ error: "Unknown view." });
  const result = await listUsers(view as UserView, {
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    page: Number(req.query.page) || 1,
  });
  res.json(result);
}));

app.get("/api/users/staff/:id", requireStaff, requireRoles(...USERS_ROLES), asyncRoute(async (req, res) => {
  const detail = await staffDetail(Number(req.params.id));
  if (!detail) return void res.status(404).json({ error: "User not found." });
  res.json(detail);
}));

app.post("/api/users/staff", requireStaff, requireRoles(...USERS_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => ({ id: await createStaff(actorOf(req).role, req.body ?? {}) }))));

app.patch("/api/users/staff/:id", requireStaff, requireRoles(...USERS_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => {
    await updateStaff(actorOf(req).role, actorOf(req).id, Number(req.params.id), req.body ?? {});
    return {};
  })));

app.post("/api/users/staff/:id/toggle", requireStaff, requireRoles(...USERS_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => ({ active: await toggleStaff(actorOf(req).role, actorOf(req).id, Number(req.params.id)) }))));

app.delete("/api/users/staff/:id", requireStaff, requireRoles(...USERS_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => {
    await deleteStaff(actorOf(req).role, actorOf(req).id, Number(req.params.id));
    return {};
  })));

// Trainer Calendar email addresses (PHP RolemanagementController::saveCalendarEmailsAction).
app.get("/api/users/staff/:id/calendar-emails", requireStaff, requireRoles(...USERS_ROLES), asyncRoute(async (req, res) => {
  res.json({ emails: await calendarEmailsOf(Number(req.params.id)) });
}));

app.post("/api/users/staff/:id/calendar-emails", requireStaff, requireRoles(...USERS_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => ({
    emails: await replaceCalendarEmails(Number(req.params.id), String(req.body?.emails ?? ""), String(req.body?.original ?? "")),
  }))));

// Learner accounts created by staff (PHP storefront customer + shadow admin + welcome email).
app.post("/api/users/learners", requireStaff, requireRoles(...USERS_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => ({ id: await createLearner(req.body ?? {}) }))));

// Trainer import from AI-LMS-TMS (PHP TrainerImportService::pull). Refuses unless the LMS URL and key are set.
app.post("/api/trainer-import", requireStaff, requireRoles(...USERS_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => {
    let trainers;
    try {
      trainers = await fetchLmsTrainers();
    } catch (err) {
      throw new UserError(502, err instanceof Error ? err.message : "The LMS could not be reached.");
    }
    return importTrainers(trainers);
  })));

// Trainer sign-up for a class: public, like the storefront form (PHP RolemanagementController registerAction).
app.post("/api/public/trainer-signup", asyncRoute((req, res) =>
  userAction(res, () => registerTrainer({ ...(req.body ?? {}), ip: req.ip }))));

// MailerLite subscribe for a form lead (PHP Mailerlite::subscribeLead). Nothing is sent without a key and group.
app.post("/api/marketing/mailerlite", requireStaff, requireRoles("admin", "marketing", "training_provider"), asyncRoute(async (req, res) => {
  const email = String(req.body?.email ?? "");
  if (!email.includes("@")) return void res.status(422).json({ error: "Enter a valid email address." });
  res.json({ status: await subscribeToMailerlite(email, String(req.body?.name ?? "")) });
}));

// Classes (PHP ClassesController): admin and training provider only.
const CLASSES_ROLES = ["admin", "training_provider"];

app.get("/api/classes/run/:id", requireStaff, requireRoles(...CLASSES_ROLES), asyncRoute(async (req, res) => {
  const runId = Number(req.params.id);
  if (!Number.isInteger(runId) || runId < 1) return void res.status(404).json({ error: "Class not found." });
  const detail = await classDetail(runId);
  if (!detail) return void res.status(404).json({ error: "Class not found." });
  res.json(detail);
}));

/** Run a class write; known refusals come back with their status and message. */
async function classAction(res: Response, action: () => Promise<unknown>) {
  try {
    res.json({ ok: true, ...(await action() as object) });
  } catch (err) {
    if (err instanceof ClassError) return void res.status(err.status).json({ error: err.message });
    throw err;
  }
}

app.post("/api/classes", requireStaff, requireRoles(...CLASSES_ROLES), asyncRoute((req, res) =>
  classAction(res, () => createClass(actorOf(req).id, req.body ?? {}))));

app.post("/api/classes/run/:id/trainer", requireStaff, requireRoles(...CLASSES_ROLES), asyncRoute((req, res) =>
  classAction(res, () => assignTrainer(Number(req.params.id), Number(req.body?.user_id) || 0))));

app.post("/api/classes/run/:id/learners", requireStaff, requireRoles(...CLASSES_ROLES), asyncRoute((req, res) =>
  classAction(res, () => addLearner(Number(req.params.id), req.body ?? {}))));

app.patch("/api/classes/run/:id", requireStaff, requireRoles(...CLASSES_ROLES), asyncRoute((req, res) =>
  classAction(res, () => updateClass(Number(req.params.id), req.body ?? {}))));

/** Which calendar the signed-in role sees (admin and training provider: admin view). */
const CALENDAR_MODE: Record<string, CalendarMode> = { admin: "admin", training_provider: "admin", trainer: "trainer", learner: "learner" };

app.get("/api/calendar", requireStaff, asyncRoute(async (req, res) => {
  const session = sessionOf(req);
  const mode = session.activeRole ? CALENDAR_MODE[session.activeRole] : undefined;
  if (!mode) return void res.status(403).json({ error: "Your role has no calendar." });
  try {
    const email = await signedInEmail(session.userId ?? 0);
    res.json(await calendarFor({ mode, userId: session.userId ?? 0, email }, String(req.query.start ?? ""), String(req.query.end ?? "")));
  } catch (err) {
    if (err instanceof CalendarError) return void res.status(err.status).json({ error: err.message });
    throw err;
  }
}));

// The signed-in calendar's ICS link (PHP ClassCalendar::feedUrl): for the active role only.
app.get("/api/calendar/feed-link", requireStaff, asyncRoute(async (req, res) => {
  const session = sessionOf(req);
  const mode = session.activeRole ? CALENDAR_MODE[session.activeRole] : undefined;
  if (!mode || !session.userId) return void res.status(403).json({ error: "Your role has no calendar." });
  try {
    res.json({ url: (process.env.PUBLIC_API_URL ?? "").replace(/\/+$/, "") + feedPath(session.userId, mode) });
  } catch (err) {
    if (err instanceof CalendarError) return void res.status(err.status).json({ error: err.message });
    throw err;
  }
}));

// The ICS feed itself: no login, the signature is the key (PHP classcal/calendar/ics).
app.get("/api/calendar/ics/u/:uid/m/:mode/k/:sig", asyncRoute(async (req, res) => {
  const uid = Number(req.params.uid);
  const mode = String(req.params.mode);
  const sig = String(req.params.sig);
  if (!Number.isInteger(uid) || uid <= 0 || !isCalendarMode(mode)) return void res.status(404).send("Not found");
  try {
    if (!signatureMatches(uid, mode, sig)) return void res.status(403).send("This calendar link is not valid.");
    const account = await feedAllowed(uid, mode);
    if (!account) return void res.status(403).send("This calendar link is no longer valid.");
    res.type("text/calendar; charset=utf-8").send(await buildIcs(uid, mode, account.email));
  } catch (err) {
    if (err instanceof CalendarError) return void res.status(err.status).send(err.message);
    throw err;
  }
}));

// Registrations: the order list, one order, and its status (PHP sales_order grid and order view). Admin and training provider.
const REG_ROLES = ["admin", "training_provider"];
app.get("/api/registrations", requireStaff, requireRoles(...REG_ROLES), asyncRoute(async (req, res) => {
  const [list, labels] = await Promise.all([
    listRegistrations({
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
      page: Number(req.query.page) || 1,
    }),
    statusLabels(),
  ]);
  res.json({ ...list, statuses: [...labels].map(([code, label]) => ({ code, label })) });
}));

app.get("/api/registrations/:id", requireStaff, requireRoles(...REG_ROLES), asyncRoute(async (req, res) => {
  const detail = await registrationDetail(Number(req.params.id));
  if (!detail) return void res.status(404).json({ error: "Registration not found." });
  res.json(detail);
}));

app.post("/api/registrations/:id/status", requireStaff, requireRoles(...REG_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => {
    await changeRegistrationStatus(Number(req.params.id), req.body?.status, await signedInName(sessionOf(req).userId ?? 0));
    return {};
  })));

app.get("/api/classes/:bucket", requireStaff, requireRoles(...CLASSES_ROLES), asyncRoute(async (req, res) => {
  const bucket = String(req.params.bucket);
  if (!(BUCKETS as readonly string[]).includes(bucket)) return void res.status(404).json({ error: "Unknown list." });
  res.json(await listClasses(bucket as Bucket, {
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

// Trainer's own classes only (the trainer sees just the runs assigned to them).
app.get("/api/my-classes/:bucket", requireStaff, requireRoles("trainer"), asyncRoute(async (req, res) => {
  const bucket = String(req.params.bucket);
  if (!(BUCKETS as readonly string[]).includes(bucket)) return void res.status(404).json({ error: "Unknown list." });
  res.json(await listClasses(bucket as Bucket, {
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
    trainerUserId: sessionOf(req).userId ?? 0,
  }));
}));

// Learner's own classes: the classes whose roster has the learner's email.
app.get("/api/learner-classes/:bucket", requireStaff, requireRoles("learner"), asyncRoute(async (req, res) => {
  const bucket = String(req.params.bucket);
  if (!(BUCKETS as readonly string[]).includes(bucket)) return void res.status(404).json({ error: "Unknown list." });
  const email = await signedInEmail(sessionOf(req).userId ?? 0);
  res.json(await listClasses(bucket as Bucket, {
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
    learnerEmail: email,
  }));
}));

// Learner Certificate History: the learner's classes that have an end date, with Issued / Pending and a download link when set.
app.get("/api/certificate-history", requireStaff, requireRoles("learner"), asyncRoute(async (req, res) => {
  const email = await signedInEmail(sessionOf(req).userId ?? 0);
  const issued = new Map((await issuedCertificates(email)).map((c) => [c.runId, c.token]));
  const base = (process.env.CERTIFICATE_DOWNLOAD_BASE ?? "").replace(/\/$/, "");
  const rows: Array<{ runId: number; classId: string; courseTitle: string; startDate: string; endDate: string; issued: boolean; downloadUrl: string | null }> = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const list = await listClasses("all", { page, learnerEmail: email });
    pages = list.pages;
    for (const r of list.rows) {
      if (!r.endDate) continue;
      const token = issued.get(r.runId);
      rows.push({
        runId: r.runId, classId: r.classId, courseTitle: r.courseTitle, startDate: r.startDate, endDate: r.endDate,
        issued: token !== undefined,
        downloadUrl: token && base ? `${base}/certificate/download/index?token=${encodeURIComponent(token)}` : null,
      });
    }
  }
  res.json({ rows });
}));

// Training Provider → Credentials: only whether each key this site needs is set. Values are never sent.
app.get("/api/credentials", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  const pg = process.env.DB_DIALECT === "pg";
  res.json({ items: [
    { label: "Email sending (Resend)", configured: Boolean(process.env.RESEND_API_KEY) },
    { label: "Database connection", configured: Boolean(pg ? process.env.PG_URL : process.env.DB_PASSWORD) },
  ] });
}));

// My Profile: the signed-in user changes their own name, or their own password (current password required).
app.put("/api/profile", requireStaff, asyncRoute(async (req, res) => {
  await updateOwnName(sessionOf(req).userId ?? 0, String(req.body?.firstname ?? ""), String(req.body?.lastname ?? ""));
  res.json({ ok: true });
}));
app.post("/api/profile/password", requireStaff, asyncRoute(async (req, res) => {
  await changeOwnPassword(sessionOf(req).userId ?? 0, String(req.body?.current ?? ""), String(req.body?.password ?? ""));
  res.json({ ok: true });
}));

// Learner Billing History: the learner's own orders (read only).
app.get("/api/billing-history", requireStaff, requireRoles("learner"), asyncRoute(async (req, res) => {
  res.json(await listBillingHistory(await signedInEmail(sessionOf(req).userId ?? 0)));
}));

// Learner Browse Courses: every enabled course (the storefront shows every enabled course), searchable, read only.
app.get("/api/browse-courses", requireStaff, requireRoles("learner"), asyncRoute(async (req, res) => {
  res.json(await listCourses({
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    status: "enabled",
    page: Number(req.query.page) || 1,
  }));
}));

const COURSES_ROLES = ["admin", "developer"];
app.get("/api/courses", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  res.json(await listCourses({
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

app.post("/api/courses/:id/status", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => {
    if (typeof req.body?.enabled !== "boolean") throw new UserError(400, "Say whether the course is enabled.");
    return setCourseStatus(Number(req.params.id), req.body.enabled);
  })));

app.get("/api/courses/:id", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  const course = await getCourse(Number(req.params.id));
  if (!course) return void res.status(404).json({ error: "Course not found." });
  res.json(course);
}));

// Advance Safe course editor (PostgreSQL only: the as_course table, sql/pg/advsafe-courses.sql).
app.get("/api/advsafe/courses/:id", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  const course = await getAdvsafeCourse(Number(req.params.id));
  if (!course) return void res.status(404).json({ error: "Course not found." });
  res.json(course);
}));

app.post("/api/advsafe/courses/:id", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => {
    const course = await updateAdvsafeCourse(Number(req.params.id), req.body ?? {});
    if (!course) throw new UserError(404, "Course not found.");
    return course;
  })));

// Public storefront read (see the CORS note above the content routes).
app.get("/api/public/advsafe/:kind", asyncRoute(async (req, res) => {
  const kind = String(req.params.kind);
  res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
  if (kind === "courses") return void res.json(await listPublicAdvsafeCourses());
  // Only published storefront content. Registrations hold personal data and are never public.
  if (!isContentKind(kind) || kind === "registrations") return void res.status(404).json({ error: "Unknown content type." });
  const rows = (await listContent(kind)).filter((r) => r.enabled !== false);
  // Blog list without article bodies: each body is fetched when its page opens.
  res.json(kind === "blog" ? rows.map(({ blocks: _blocks, ...summary }) => summary) : rows);
}));

app.get("/api/public/advsafe/blog/:slug", asyncRoute(async (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
  const post = await getPublicBlogPost(String(req.params.slug));
  if (!post) return void res.status(404).json({ error: "Not found." });
  res.json(post);
}));

// Course registration from the storefront (no login). Form errors are shown as they are; anything else is generic.
app.post("/api/public/advsafe/registrations", asyncRoute(async (req, res) => {
  let input: ReturnType<typeof checkRegistration>;
  try {
    input = checkRegistration(req.body ?? {});
  } catch (err) {
    return void res.status(400).json({ error: (err as Error).message });
  }
  try {
    const { id } = await createRegistration(input);
    res.status(201).json({ id });
  } catch (err) {
    if ((err as Error).message.startsWith("This class is no longer")) return void res.status(400).json({ error: (err as Error).message });
    console.error("registration save failed", (err as Error).message);
    res.status(500).json({ error: "Could not save the registration. Please try again or contact us." });
  }
}));

// Advance Safe content (PostgreSQL only: sql/pg/advsafe-content.sql). Kinds: categories, blog, pages, faqs.
app.get("/api/advsafe/content/:kind", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  const kind = String(req.params.kind);
  if (!isContentKind(kind)) return void res.status(404).json({ error: "Unknown content type." });
  res.json(await listContent(kind));
}));

app.get("/api/advsafe/content/:kind/:id", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  const kind = String(req.params.kind);
  if (!isContentKind(kind)) return void res.status(404).json({ error: "Unknown content type." });
  const row = await getContent(kind, Number(req.params.id));
  if (!row) return void res.status(404).json({ error: "Not found." });
  res.json(row);
}));

app.post("/api/advsafe/content/:kind/:id", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => {
    const kind = String(req.params.kind);
    if (!isContentKind(kind)) throw new UserError(404, "Unknown content type.");
    const row = await saveContent(kind, Number(req.params.id), req.body ?? {});
    if (!row) throw new UserError(404, "Not found.");
    return row;
  })));

app.post("/api/courses/:id/badges", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => setBadges(Number(req.params.id), Array.isArray(req.body?.badges) ? req.body.badges.map(String) : []))));

app.get("/api/courses/:id/quizzes/:quizId", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  const quiz = await getQuiz(Number(req.params.id), Number(req.params.quizId));
  if (!quiz) return void res.status(404).json({ error: "Quiz not found for this course." });
  res.json(quiz);
}));

/** Schedule type filter: "wsq", "nonwsq" or all. */
function scheduleTypeParam(req: { query: Record<string, unknown> }): ScheduleType | "" {
  const t = typeof req.query.type === "string" ? req.query.type : "";
  return Object.hasOwn(SCHEDULE_TYPES, t) ? (t as ScheduleType) : "";
}

app.get("/api/schedules", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  res.json({ rows: await listSchedules(scheduleTypeParam(req)) });
}));

app.get("/api/schedules/distribution", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  res.json(await distributionReport(scheduleTypeParam(req)));
}));

const ATTENDANCE_ROLES = ["admin", "developer", "training_provider"];
// A trainer sees a class's attendance and certificates only for their own classes (see trainerScope.ts).
const RUN_VIEW_ROLES = [...ATTENDANCE_ROLES, "trainer"];

/** For the trainer role: the class in the URL must be one this trainer is assigned to. Other roles pass. */
async function ownRunIfTrainer(req: Request, res: Response, next: NextFunction) {
  const session = sessionOf(req);
  if (session.activeRole !== "trainer") return next();
  try {
    if (await trainerOwnsRun(session.userId, Number(req.params.runId))) return next();
  } catch (err) {
    return next(err);
  }
  res.status(403).json({ error: "This class is not assigned to you." });
}

app.get("/api/attendance/:runId", requireStaff, requireRoles(...RUN_VIEW_ROLES), ownRunIfTrainer, asyncRoute(async (req, res) => {
  const view = await attendanceView(Number(req.params.runId));
  if (!view) return void res.status(404).json({ error: "Class not found." });
  res.json(view);
}));

app.get("/api/certificates/:runId", requireStaff, requireRoles(...RUN_VIEW_ROLES), ownRunIfTrainer, asyncRoute(async (req, res) => {
  const roster = await certificateRoster(Number(req.params.runId));
  if (!roster) return void res.status(404).json({ error: "Class not found." });
  res.json(roster);
}));

app.get("/api/invoices", requireStaff, requireRoles(...REG_ROLES), asyncRoute(async (req, res) => {
  res.json(await listInvoices({
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

app.get("/api/transactions", requireStaff, requireRoles(...REG_ROLES), asyncRoute(async (req, res) => {
  res.json(await listTransactions({
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

// System → Manage Stores and Order Statuses are Training Provider pages in the PHP sidebar (read only).
app.get("/api/system/stores", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listStores() });
}));

app.get("/api/system/order-statuses", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listOrderStatuses() });
}));

app.get("/api/system/email-templates", requireStaff, requireRoles("training_provider"), asyncRoute(async (req, res) => {
  res.json(await listEmailTemplates({
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

app.get("/api/system/currency-rates", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json(await currencyRates());
}));

// Marketing → Lead Generation (read only). Personal contact details: Marketing role only.
app.get("/api/leads/:kind", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  const kind = String(req.params.kind);
  if (!(LEAD_KINDS as readonly string[]).includes(kind)) return void res.status(404).json({ error: "Unknown lead list." });
  res.json(await listLeads(kind as (typeof LEAD_KINDS)[number], {
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

// Marketing → Course Reviews → Form Builder (read only).
app.get("/api/form-templates", requireStaff, requireRoles("marketing"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listFormTemplates() });
}));

// Marketing → Promotions → price rules (read only).
app.get("/api/promotions/catalog", requireStaff, requireRoles("marketing"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listCatalogRules() });
}));

app.get("/api/promotions/cart", requireStaff, requireRoles("marketing"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listCartRules() });
}));

// Admin lists (read only). Reschedule and withdrawal requests: Class Management (admin). All reviews: Marketing.
// CMS pages: Training Provider (the PHP Menu).
app.get("/api/requests/reschedule", requireStaff, requireRoles("admin"), asyncRoute(async (req, res) => {
  res.json(await listReschedules({ q: typeof req.query.q === "string" ? req.query.q : undefined, page: Number(req.query.page) || 1 }));
}));

app.get("/api/requests/refund", requireStaff, requireRoles("admin"), asyncRoute(async (req, res) => {
  res.json(await listRefunds({ q: typeof req.query.q === "string" ? req.query.q : undefined, page: Number(req.query.page) || 1 }));
}));

app.get("/api/reviews/all", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  res.json(await listAllReviews({ page: Number(req.query.page) || 1 }));
}));

// System → Cache Management (read only): the cache types and their saved setting.
app.get("/api/cache-types", requireStaff, requireRoles("training_provider"), asyncRoute(async (req, res) => {
  const rows = await listCacheTypes({ q: typeof req.query.q === "string" ? req.query.q : undefined });
  res.json({ page: 1, pages: 1, total: rows.length, rows });
}));

// Learners → Learner Group (read only).
app.get("/api/learner-groups", requireStaff, requireRoles("admin"), asyncRoute(async (req, res) => {
  res.json(await listLearnerGroups({ q: typeof req.query.q === "string" ? req.query.q : undefined }));
}));

app.get("/api/cms-pages", requireStaff, requireRoles("training_provider"), asyncRoute(async (req, res) => {
  res.json(await listCmsPages({ q: typeof req.query.q === "string" ? req.query.q : undefined, page: Number(req.query.page) || 1 }));
}));

// Developer → Funding Tags, Attributes, Manage Categories (read only). Manage Categories is also in the
// Training Provider menu, as in the PHP sidebar; the other two are developer-only there.
app.get("/api/funding-tags", requireStaff, requireRoles("developer"), asyncRoute(async (req, res) => {
  res.json(await listFundingTags({ q: typeof req.query.q === "string" ? req.query.q : undefined, page: Number(req.query.page) || 1 }));
}));
app.get("/api/attributes", requireStaff, requireRoles("developer"), asyncRoute(async (req, res) => {
  res.json(await listAttributes({ q: typeof req.query.q === "string" ? req.query.q : undefined, page: Number(req.query.page) || 1 }));
}));
app.get("/api/categories", requireStaff, requireRoles("developer", "training_provider"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listCategoryTree() });
}));

// Admin → Admin Dashboard (read only): class counts and learners in ongoing classes.
app.get("/api/dashboard/admin", requireStaff, requireRoles("admin", "training_provider"), asyncRoute(async (_req, res) => {
  res.json(await adminDashboard());
}));

// Marketing → Marketing Dashboard (read only): the local lead and blog figures. Newsletter tiles are not here.
app.get("/api/marketing/dashboard", requireStaff, requireRoles("marketing"), asyncRoute(async (_req, res) => {
  res.json(await marketingDashboard());
}));

// Marketing Dashboard: one ranked card (key = views | signups | searches; period = 1–24 months or "all"; n = 1–20).
app.get("/api/marketing/top", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  const key = typeof req.query.key === "string" ? req.query.key : "";
  if (!(TOP_KEYS as readonly string[]).includes(key)) {
    res.status(400).json({ error: "Unknown list." });
    return;
  }
  res.json(await topList({ key: key as TopKey, period: req.query.period, n: req.query.n, type: req.query.type }));
}));

// Marketing Dashboard: the latest sign-ups (type = all | funded | nonwsq; n = 1–20) and the latest search terms
// (filter = all | hit | zero; n = 1–20), both read only.
app.get("/api/marketing/latest-signups", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  res.json({ rows: await latestSignups({ type: req.query.type, n: req.query.n }) });
}));

app.get("/api/marketing/latest-searches", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  res.json({ rows: await latestSearches({ filter: req.query.filter, n: req.query.n }) });
}));

// Marketing → Blog & SMM → Blog Posts (read only).
app.get("/api/blog/posts", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  const status = typeof req.query.status === "string" && req.query.status !== "" ? Number(req.query.status) : undefined;
  res.json(await listBlogPosts({
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    status: Number.isInteger(status) ? status : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

// Training Provider → Configuration → API Summary (read only): endpoint docs and whether each auth key is set.
app.get("/api/api-summary", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json(await apiSummary());
}));

// Training Provider → System → Cron Jobs (read only): heartbeat and the latest runs from cron_schedule.
app.get("/api/cron-jobs", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json(await cronStatus());
}));

// System → Cron Jobs: the last lines of the marketing pipeline log (read only; the server path is not sent).
app.get("/api/cron-jobs/marketing-log", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json(marketingLogTail());
}));

// System → Cron Jobs: the configured jobs from the module config files, with their latest run (read only).
app.get("/api/cron-jobs/configured", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json(await configuredJobs());
}));

// System → Audit Issues (read only): findings from mmd_audit_issues, filtered by status and searched.
// System → Audit Issues: the three scheduled scanners and their last run (read only; "Run now" is not here).
app.get("/api/audit-issues/scanners", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json({ scanners: await auditScanners() });
}));

app.get("/api/audit-issues", requireStaff, requireRoles("training_provider"), asyncRoute(async (req, res) => {
  res.json(await listAuditIssues({
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

// Trainer → Ed Tools … Virtual Tools (read only): one tool group's external links, by its nav id. Nothing is fetched.
app.get("/api/tools/:id", requireStaff, requireRoles("trainer"), asyncRoute(async (req, res) => {
  const group = TOOL_GROUPS.find((g) => g.id === req.params.id);
  if (!group) { res.status(404).json({ error: "not_found" }); return; }
  res.json(group);
}));

// Configuration / Developer → Bulk AI Covers (read only): the candidate list only; no cover is rendered or uploaded.
app.get("/api/covers/bulk", requireStaff, requireRoles("developer", "training_provider"), asyncRoute(async (req, res) => {
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  res.json(await listCoverCandidates({
    q: str(req.query.q),
    skuPrefix: str(req.query.sku_prefix),
    wsqOnly: req.query.wsq_only === undefined ? true : req.query.wsq_only === "1",
    missingOnly: req.query.missing_only === "1",
    page: Number(req.query.page) || 1,
  }));
}));

// Marketing → Affiliate Marketing (read only): the PHP page allows marketing, admin and training provider.
app.get("/api/affiliates", requireStaff, requireRoles("marketing", "admin", "training_provider"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listAffiliates() });
}));

// Marketing → Hiring (read only). Applicants' personal details: Marketing role only.
app.get("/api/hiring/:type", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  const type = String(req.params.type);
  if (!(HIRING_TYPES as readonly string[]).includes(type)) return void res.status(404).json({ error: "Unknown hiring list." });
  res.json(await listHiring(type as (typeof HIRING_TYPES)[number], {
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

// Marketing → Promotions → Google Sitemap (read only).
app.get("/api/sitemaps", requireStaff, requireRoles("marketing"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listSitemaps() });
}));

// Marketing → Promotions → URL Rewrite (read only).
app.get("/api/url-rewrites", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  res.json(await listUrlRewrites({
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

// Marketing → Promotions → Search Terms (read only).
app.get("/api/search-terms", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  res.json(await listSearchTerms({
    q: typeof req.query.q === "string" ? req.query.q : undefined,
    page: Number(req.query.page) || 1,
  }));
}));

// Marketing → Course Reviews → Featured Reviews (read only).
app.get("/api/reviews/featured", requireStaff, requireRoles("marketing"), asyncRoute(async (req, res) => {
  res.json(await listFeaturedReviews({ page: Number(req.query.page) || 1 }));
}));

app.get("/api/system/currency-symbols", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json({ rows: await currencySymbols() });
}));

app.get("/api/system/indexers", requireStaff, requireRoles("training_provider"), asyncRoute(async (_req, res) => {
  res.json({ rows: await listIndexers() });
}));

app.get("/api/proforma", requireStaff, requireRoles(...REG_ROLES), asyncRoute(async (req, res) => {
  res.json({ orders: await proformaByOrderNo(typeof req.query.order_no === "string" ? req.query.order_no : "") });
}));

app.get("/api/proforma/:orderId/pdf", requireStaff, requireRoles(...REG_ROLES), asyncRoute(async (req, res) => {
  const pdf = await proformaPdf(Number(req.params.orderId));
  if (pdf.status === "missing") return void res.status(404).json({ error: "Order not found." });
  if (pdf.status === "not-self-sponsored") {
    return void res.status(403).json({ error: "A pro forma is only issued for self-sponsored registrations." });
  }
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${pdf.filename}"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(Buffer.from(pdf.bytes));
}));

app.post("/api/courses/:id/quizzes", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => saveQuiz(Number(req.params.id), null, req.body?.title, req.body?.questions))));

app.post("/api/courses/:id/quizzes/:quizId", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => saveQuiz(Number(req.params.id), Number(req.params.quizId), req.body?.title, req.body?.questions))));

app.get("/api/courses/:id/lesson", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  try {
    const lesson = await getLesson(Number(req.params.id));
    if (!lesson) return void res.status(404).json({ error: "Course not found." });
    res.json(lesson);
  } catch (err) {
    if (err instanceof UserError) return void res.status(err.status).json({ error: err.message });
    throw err;
  }
}));

app.post("/api/courses/:id/lesson", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => updateLesson(Number(req.params.id), req.body?.topics))));

app.get("/api/courses/:id/seo", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  const seo = await getSeo(Number(req.params.id));
  if (!seo) return void res.status(404).json({ error: "Course not found." });
  res.json(seo);
}));

app.post("/api/courses/:id/seo", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => updateSeo(Number(req.params.id), {
    metaTitle: String(req.body?.metaTitle ?? ""),
    metaDescription: String(req.body?.metaDescription ?? ""),
    metaKeyword: String(req.body?.metaKeyword ?? ""),
  }))));

app.get("/api/courses/:id/badges", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  const badges = await getBadges(Number(req.params.id));
  if (!badges) return void res.status(404).json({ error: "Course not found." });
  res.json({ badges });
}));

app.get("/api/courses/:id/description", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute(async (req, res) => {
  const description = await getDescription(Number(req.params.id));
  if (!description) return void res.status(404).json({ error: "Course not found." });
  res.json(description);
}));

app.post("/api/courses/:id/description", requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => updateDescription(Number(req.params.id), String(req.body?.body ?? "")))));

app.post("/api/courses/:id/overview",requireStaff, requireRoles(...COURSES_ROLES), asyncRoute((req, res) =>
  userAction(res, async () => {
    const body = req.body ?? {};
    const levelId = body.levelId === null || body.levelId === "" || body.levelId === undefined ? null : Number(body.levelId);
    return updateCourseOverview(Number(req.params.id), {
      name: String(body.name ?? ""),
      price: Number(body.price),
      duration: Number(body.duration),
      levelId,
    });
  })));

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong." });
});

export { app };
