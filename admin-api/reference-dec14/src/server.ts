import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { menu, category, course, resolve, search } from "./catalog.js";
import { cmsBlocks, cmsPage, siteConfig } from "./cms.js";
import { blogList, blogPost } from "./blog.js";
import { composeTitle } from "./titles.js";
import { currencyMiddleware } from "./currency.js";
import { footerHtml, headerHtml, sidebarBlockHtml, whatsappHtml } from "./chrome.js";
import { homeMainHtml, testimonialsInnerHtml } from "./home.js";
import { layoutHtml } from "./cmsPage.js";
import { categoryMainHtml } from "./categoryPage.js";
import { cmsMainHtml } from "./cmsPage.js";
import { courseMainHtml } from "./courseView.js";
import { blogListHtml, blogPostHtml } from "./blogPages.js";
import { contactMainHtml, notFoundMainHtml, searchMainHtml, sitemapMainHtml } from "./miscPages.js";
import { checkoutData, populatedCartHtml } from "./checkoutPages.js";
import { hitpayRoutes, storefrontActions } from "./storefrontActions.js";
import { pseaAvailable, pseaPageHtml, submitPsea } from "./psea.js";
import { likeCourse, likePost, logCourseView } from "./likes.js";
import { adminPage, adminTemplates, currentStaff, dashboardPanel, storeToday } from "./adminDashboard.js";
import { endAdminSession } from "./adminSession.js";
import { classBuckets, classesPageHtml, type ClassBucket } from "./adminClasses.js";
import { learnersForSubmission, userViews, usersPageHtml, type UserView } from "./adminUsers.js";
import { leadInboxHtml, leadInboxTypes, leadRoles } from "./adminLeads.js";
import { ratingsPageHtml, reviewsPageHtml, tagsPageHtml } from "./adminReviews.js";
import { customerGroupsPageHtml, customersOnlinePageHtml, customersPageHtml, invoicesPageHtml, orderStatusesPageHtml, transactionsPageHtml } from "./adminSales.js";
import { attributeSetsPageHtml, attributesPageHtml, cartRulesPageHtml, cmsBlocksPageHtml, cmsPagesPageHtml } from "./adminContent.js";
import { workflowGuidePageHtml, workflowRoleFor } from "./workflowGuides.js";
import { api2RolesPageHtml, cacheTypesPageHtml, convertProfilesPageHtml, emailLogPageHtml, emptyListPageHtml, indexProcessPageHtml, oauthConsumersPageHtml, reindexLogPageHtml, urlRewritesPageHtml } from "./adminSystem.js";
import { currencyRatesPageHtml, emailTemplatesPageHtml, sitemapPageHtml, storeSetupPageHtml, taxClassesPageHtml, taxRatesPageHtml, taxRulesPageHtml, variablesPageHtml } from "./adminSetup.js";
import { deleteUser, saveUser, toggleUser, userFormHtml } from "./adminUserWrites.js";
import { submitLearners } from "./adminLearnerMailerLite.js";
import { approveTrainer, pullTrainers, saveTrainerSync, setTrainerSync } from "./adminTrainerSync.js";
import { learnerDetailHtml, saveLearnerDetails } from "./adminLearnerDetails.js";
import { trainerDetailsHtml } from "./adminTrainerDetails.js";
import { dashboardWorkspacePanel, roleDashboard, workspacePage, workspaceSave } from "./adminWorkspace.js";
import { courseImageRoot, maxCourseImageBytes, uploadCourseImage } from "./adminCourseImages.js";
import { attendancePage, changeWalkIn, exportAttendance, saveAttendance } from "./adminAttendance.js";
import { createClass, createClassHtml } from "./adminClassCreate.js";
import { attendanceRoles, can, classRoles, failure, field, invitationRoles, positiveId } from "./adminClassData.js";
import { respondToInvitation, saveInvitationFlag, saveInvitationSetting, sendInvitation } from "./adminClassInvitations.js";
import { changeRoster, findRosterLearners, rosterPage } from "./adminClassRoster.js";
import { loginPageHtml, passwordLogin as adminPasswordLogin, sendOtp, verifyOtp } from "./adminLogin.js";
import { accountTheme, saveAccountTheme, siteDefaultTheme } from "./learnerTheme.js";
import { lmsLoginHtml, passwordLogin, register as lmsRegister, sendCode, verifyCode } from "./lmsLogin.js";
import { readCart } from "./storefrontState.js";
import { currentLearner } from "./learnerSession.js";
import { learnerProfile } from "./learnerAccounts.js";
import { learnerBilling, learnerCalendar, learnerClass, learnerDashboard } from "./learnerClasses.js";

const app = express();
app.use(cors({ origin: "http://localhost:3000" }));
app.use((req, res, next) => {
  if (req.headers.cookie) res.setHeader("Cache-Control", "no-store");
  void currencyMiddleware(req, res, next).catch(next);
});
app.use("/storefront-actions", storefrontActions);
app.use("/hitpay", hitpayRoutes);
const requestCart = (req: express.Request) => readCart(req.headers.cookie);

// Theme images and CMS media that are committed in this repo (served from disk, never from the live site).
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// Category banners: from the repo when present, else Cloudflare R2 (same rule as media/.htaccess).
app.use("/media/catalog/category", express.static(path.join(repo, "media/catalog/category")));
app.get("/media/catalog/category/*", (req, res) =>
  res.redirect(302, "https://pub-77c0dec029944b0386e40673ce81081f.r2.dev/catalog/category/" + req.path.slice("/media/catalog/category/".length)),
);
app.use("/media/wysiwyg", express.static(path.join(repo, "media/wysiwyg")));
app.use("/media/favicon", express.static(path.join(repo, "media/favicon")));
app.use("/media/email", express.static(path.join(repo, "media/email")));
app.use("/media/react-course-covers", express.static(courseImageRoot, { fallthrough: false }));
// The theme's own CSS / images / icon fonts (skin/) and Magento's js/ assets, exactly as the PHP site serves them.
app.use("/skin", express.static(path.join(repo, "skin")));
app.use("/js", express.static(path.join(repo, "js")));

const wrap =
  (fn: (req: express.Request) => Promise<unknown>) =>
  async (req: express.Request, res: express.Response) => {
    try {
      const data = await fn(req);
      if (data == null) res.status(404).json({ error: "not found" });
      else res.json(data);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "server error" });
    }
  };

app.get("/health", (_req, res) => res.json({ ok: true }));
app.get(
  "/chrome",
  wrap(async (req) => {
    const current = req.query.category ? Number(req.query.category) : null;
    const signedIn = Boolean(await currentLearner(req.headers.cookie));
    return {
      header: await headerHtml(current, req.query.home === "1", requestCart(req)?.items.reduce((total, line) => total + line.qty, 0), signedIn),
      footer: await footerHtml(),
      sidebar: await sidebarBlockHtml(current),
      whatsapp: whatsappHtml(),
    };
  }),
);
app.get("/learner/me", wrap(async (req) => {
  const account = await currentLearner(req.headers.cookie);
  if (!account) return null;
  const { firstname, lastname, email, staff } = account;
  return { firstname, lastname, email, canChangePassword: !staff };
}));
// header.phtml theme bootstrap data, and roleswitch/themeAction.
app.get("/learner/theme", wrap(async (req) => {
  const account = await currentLearner(req.headers.cookie);
  return { account: account ? await accountTheme(account) : "", siteDefault: await siteDefaultTheme() };
}));
app.post("/learner/theme", express.urlencoded({ extended: false, limit: "1kb" }), async (req, res) => {
  const account = req.get("x-local-storefront") === "next" ? await currentLearner(req.headers.cookie) : null;
  res.json({ success: Boolean(account && await saveAccountTheme(account, String(req.body?.theme ?? ""))) });
});
app.get("/learner/profile", wrap(async (req) => {
  const account = await currentLearner(req.headers.cookie);
  return account ? { ...await learnerProfile(account), canEditDetails: Boolean(account.operatorId && !account.staff) } : null;
}));
app.get("/learner/dashboard", wrap(async (req) => {
  const account = await currentLearner(req.headers.cookie);
  return account ? learnerDashboard(account.email) : null;
}));
app.get("/learner/billing", wrap(async (req) => {
  const account = await currentLearner(req.headers.cookie);
  return account ? learnerBilling(account.email) : null;
}));
app.get("/learner/calendar", wrap(async (req) => {
  const account = await currentLearner(req.headers.cookie);
  const { from, to } = req.query as Record<string, string>;
  const date = /^\d{4}-\d{2}-\d{2}$/;
  return account && date.test(String(from)) && date.test(String(to)) && from <= to ? learnerCalendar(account.email, from, to) : null;
}));
app.get("/learner/class/:id", wrap(async (req) => {
  const account = await currentLearner(req.headers.cookie);
  return account && /^[1-9]\d{0,9}$/.test(req.params.id) ? learnerClass(account.email, Number(req.params.id)) : null;
}));
app.get("/pages/home", wrap(async () => ({ html: await homeMainHtml() })));
app.get("/pages/search", wrap((req) => searchMainHtml(req.query as Record<string, string>)));
app.get("/pages/contact", wrap(async (req) => ({ html: await contactMainHtml(req.query.sent === "1") })));
app.get("/pages/testimonials", wrap(async () => ({ html: await layoutHtml("col1-layout", await testimonialsInnerHtml(), "") })));
app.get("/pages/cart", wrap(async (req) => ({
  html: await populatedCartHtml(requestCart(req), typeof req.query.added === "string" ? req.query.added : undefined),
})));
app.get("/pages/checkout", wrap((req) => checkoutData(requestCart(req))));
app.get("/pages/registration-success", wrap(async (req) => {
  const number = requestCart(req)?.receipt;
  return number ? { number } : null;
}));
app.get("/pages/psea", wrap(async (req) => (await pseaAvailable()
  ? { html: await pseaPageHtml(req.query as Record<string, string>) } : null)));
// The PSEA upload: multipart, from the Next route handler only (like /storefront-actions).
app.post("/psea", express.raw({ type: "multipart/form-data", limit: "9mb" }), async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.get("origin") || req.get("x-local-storefront") !== "next" || !Buffer.isBuffer(req.body) || !(await pseaAvailable())) {
    res.status(403).json({ error: "Submit forms through the local storefront." });
    return;
  }
  const form = await new Response(new Uint8Array(req.body), { headers: { "content-type": req.get("content-type")! } }).formData().catch(() => null);
  res.json({ redirect: form ? await submitPsea(form) : "/psea-submission/?msg=upload" });
});
// Like buttons (POST from the Next routes, which pass the visitor's IP and user agent).
app.post("/likes/:kind", express.urlencoded({ extended: false, limit: "1kb" }), async (req, res) => {
  const ip = String(req.get("x-local-ip") ?? ""), agent = String(req.get("x-local-user-agent") ?? "");
  const id = Number(req.body?.[req.params.kind === "blog" ? "post_id" : "product_id"]);
  const result = !Number.isSafeInteger(id) || id < 1 || req.get("x-local-storefront") !== "next" ? null
    : req.params.kind === "blog" ? await likePost(id, ip, agent) : req.params.kind === "course" ? await likeCourse(id, ip, agent) : null;
  if (result) res.json({ ok: true, ...result });
  else res.status(400).json({ ok: false, error: "Invalid like request" });
});
// /lmslogin (MMD_RoleManager_IndexController): the page, and its send / verify / register / login endpoints.
app.get("/pages/lmslogin", wrap(async (req) => ({ html: lmsLoginHtml(req.query as Record<string, string>) })));
app.post("/lmslogin/:action", express.urlencoded({ extended: false, limit: "8kb" }), async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.get("origin") || req.get("x-local-storefront") !== "next") return void res.status(403).json({ success: false, message: "Invalid request" });
  req.body ??= {};
  try {
    const handler = { send: sendCode, verify: verifyCode, login: passwordLogin, register: (r: express.Request) => lmsRegister(r) }[req.params.action];
    if (!handler) return void res.status(404).json({ success: false, message: "Invalid request" });
    res.json(await handler(req, res));
  } catch (error) {
    console.error("LMS login request failed:", (error as Error).message);
    res.json({ success: false, message: "Login failed. Please try again." });
  }
});
// /adminlogin: staff sign-in (MMD_OtpLogin markup) and the admin dashboard (sidebar, header, panel).
app.get("/pages/adminlogin/head", wrap(async () => ({ html: adminTemplates.loginHead })));
app.get("/pages/adminlogin", wrap(async (req) => ({ html: loginPageHtml(typeof req.query.error === "string" ? req.query.error : "") })));
app.get("/pages/adminlogin/dashboard", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  const workspace = await dashboardWorkspacePanel(staff, Object.fromEntries(Object.entries(req.query).filter((entry): entry is [string,string] => typeof entry[1] === "string")));
  if (workspace) return { html: adminPage(staff, workspace) };
  if (req.query.panel === "create_class" || req.query.panel === "assign_learner") {
    if (!can(staff, classRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
    const today = storeToday();
    const panel = req.query.panel === "create_class" ? await createClassHtml(today) : await rosterPage(today, {
      run: positiveId(req.query.run_id), classId: typeof req.query.class_id === "string" ? req.query.class_id : undefined,
      bucket: String(req.query.bucket ?? ""), q: String(req.query.q ?? ""), page: positiveId(req.query.page),
    });
    return { html: adminPage(staff, panel) };
  }
  return { html: adminPage(staff, await roleDashboard(staff) ?? await dashboardPanel()) };
}));
app.get("/pages/adminlogin/workspace", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  const params = Object.fromEntries(Object.entries(req.query).filter((entry): entry is [string,string] => typeof entry[1] === "string"));
  const page = await workspacePage(staff, params);
  return page === null ? null : { html: adminPage(staff, page) };
}));
app.get("/pages/adminlogin/theme", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  return { account: staff ? await accountTheme({ operatorId: staff.id }) : "", siteDefault: await siteDefaultTheme() };
}));
app.post("/adminlogin/course-image", express.raw({ type: ["image/png","image/jpeg"], limit: maxCourseImageBytes }), async (req,res,next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const staff=await currentStaff(req.headers.cookie);
    if(!staff || !can(staff,[...classRoles,"developer"]) || req.get("origin") || req.get("x-local-storefront")!=="next") {
      return void res.status(403).json(failure("Access denied."));
    }
    const result=Buffer.isBuffer(req.body)
      ? await uploadCourseImage(positiveId(req.query.id),positiveId(req.query.store),req.body,req.get("content-type")??"")
      : failure("Choose a valid PNG or JPEG image.");
    res.json(result);
  } catch(error) { next(error); }
});
app.post("/adminlogin/workspace-action/:action", express.urlencoded({ extended: true, limit: "256kb" }), async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const staff = await currentStaff(req.headers.cookie);
    if (!staff || req.get("origin") || req.get("x-local-storefront") !== "next") return void res.status(403).json(failure("Access denied."));
    const result = await workspaceSave(staff, req.params.action, (req.body ?? {}) as Record<string,unknown>);
    res.status(result.message === "Access denied." ? 403 : 200).json(result);
  } catch (error) { next(error); }
});
// Users: Manage Learners / Manage Trainers / Admin Users (rolemanagement/index, read-only).
app.get("/pages/adminlogin/users", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  const view = userViews.includes(req.query.role as any) ? (req.query.role as UserView) : "trainer";
  const params = { page: String(req.query.page ?? ""), q: String(req.query.q ?? ""), status: String(req.query.status ?? ""), msg: String(req.query.msg ?? "") };
  const trainerId = view === "trainer" ? positiveId(req.query.trainer_id) : 0;
  if (!can(staff, classRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  return { html: adminPage(staff, await usersPageHtml(view, params, staff.id) + (trainerId ? await trainerDetailsHtml(trainerId) : "")) };
}));
app.get("/pages/adminlogin/learner-detail", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  return { html: adminPage(staff, can(staff, classRoles)
    ? await learnerDetailHtml(positiveId(req.query.id), String(req.query.tab ?? ""), String(req.query.msg ?? ""))
    : '<p role="status">Access denied.</p>') };
}));
app.get("/pages/adminlogin/user", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  const id = /^\d{1,10}$/.test(String(req.query.id ?? "")) ? Number(req.query.id) : 0;
  return { html: adminPage(staff, can(staff, classRoles) ? await userFormHtml(id, String(req.query.msg ?? "")) : '<p role="status">Access denied.</p>') };
}));
// Users writes: save (create / update), toggle (enable / disable), delete. Staff session only; same-origin via Next.
app.post("/adminlogin/rolemanagement/:action", express.urlencoded({ extended: true, limit: "16kb" }), async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const staff = await currentStaff(req.headers.cookie);
    if (!staff || !can(staff, classRoles) || req.get("origin") || req.get("x-local-storefront") !== "next") {
      return void res.status(403).json(failure("Access denied."));
    }
    const body = req.body as Record<string, unknown>;
    const userId = Number(body.user_id) || 0;
    const action = req.params.action;
    if (action === "learner-save") {
      const id = positiveId(body.customer_id);
      const result = await saveLearnerDetails(id, body);
      return void res.json({ ...result, redirect: `/adminlogin/customer/edit/id/${id}/?${new URLSearchParams({ tab: "account", msg: result.message })}` });
    }
    if (action === "mailerlite") return void res.json(await submitLearners(body.customer_ids, learnersForSubmission));
    if (action === "trainer-config") return void res.json(await saveTrainerSync(body));
    if (action === "trainer-auto") return void res.json(await setTrainerSync(field(body, "value")));
    if (action === "trainer-pull") return void res.json(await pullTrainers(staff.email));
    if (action === "approve-trainer") {
      const result = await approveTrainer(positiveId(body.user_id));
      return void res.json({ ...result, redirect: "/adminlogin/rolemanagement/index/?" + new URLSearchParams({ role: "trainer", msg: result.message }) });
    }
    const result = action === "save" ? await saveUser({ id: staff.id }, body)
      : action === "toggle" ? await toggleUser({ id: staff.id }, userId)
      : action === "delete" ? await deleteUser({ id: staff.id }, userId)
      : { success: false, message: "Unknown action" };
    const back = action === "save" && !result.success
      ? body.view === "trainer" && userId
        ? `/adminlogin/rolemanagement/index/?${new URLSearchParams({ role: "trainer", trainer_id: String(userId), msg: result.message })}`
        : `/adminlogin/rolemanagement/user/?${new URLSearchParams({ ...(userId ? { id: String(userId) } : {}), msg: result.message })}`
      : `/adminlogin/rolemanagement/index/?${new URLSearchParams({ role: "admin", msg: result.message })}`;
    const listed = `/adminlogin/rolemanagement/index/?${new URLSearchParams({ role: body.view === "trainer" ? "trainer" : "admin", msg: result.message })}`;
    res.json({ success: result.success, message: result.message, redirect: result.success ? listed : back });
  } catch (error) { next(error); }
});
// Lead inboxes (Marketing menu): /adminlogin/<type>lead/. First slice: corporate.
app.get("/pages/adminlogin/leads", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, leadRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  const type = leadInboxTypes.find((t) => t === req.query.type) ?? "";
  const html = type ? await leadInboxHtml(type, { q: String(req.query.q ?? ""), status: String(req.query.status ?? ""), page: String(req.query.page ?? ""), limit: String(req.query.limit ?? ""), sub: String(req.query.sub ?? "") }) : null;
  return html === null ? null : { html: adminPage(staff, html) };
}));
// Catalog > Reviews & Ratings, Ratings and Funding Tags (read-only lists).
const catalogRoles = ["admin", "training_provider", "developer", "marketing"];
app.get("/pages/adminlogin/reviews", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, catalogRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  const view = req.query.view === "pending" || req.query.view === "featured" ? req.query.view : "all";
  return { html: adminPage(staff, await reviewsPageHtml(view, { q: String(req.query.q ?? ""), status: String(req.query.status ?? ""), page: String(req.query.page ?? "") })) };
}));
app.get("/pages/adminlogin/ratings", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, catalogRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  return { html: adminPage(staff, await ratingsPageHtml()) };
}));
app.get("/pages/adminlogin/tags", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, catalogRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  const view = req.query.view === "pending" ? "pending" : "all";
  return { html: adminPage(staff, await tagsPageHtml(view, { q: String(req.query.q ?? ""), status: String(req.query.status ?? ""), page: String(req.query.page ?? "") })) };
}));
// Sales and customer lists (read-only): invoices, transactions, order statuses, customer groups, customers online, customers.
app.get("/pages/adminlogin/sales", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, catalogRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  const search = { q: String(req.query.q ?? ""), page: String(req.query.page ?? "") };
  const view = String(req.query.view ?? "");
  const html = view === "invoices" ? await invoicesPageHtml(search)
    : view === "transactions" ? await transactionsPageHtml(search)
    : view === "order_statuses" ? await orderStatusesPageHtml()
    : view === "customer_groups" ? await customerGroupsPageHtml()
    : view === "customers_online" ? await customersOnlinePageHtml()
    : view === "customers" ? await customersPageHtml(search)
    : null;
  return html === null ? null : { html: adminPage(staff, html) };
}));
// System setup lists (read-only): tax, transactional emails, variables, sitemap, currency rates, stores.
const setupRoles = ["admin", "training_provider"];
app.get("/pages/adminlogin/setup", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, setupRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  const search = { page: String(req.query.page ?? "") };
  const view = String(req.query.view ?? "");
  const html = view === "tax_class_product" ? await taxClassesPageHtml("PRODUCT", search)
    : view === "tax_class_customer" ? await taxClassesPageHtml("CUSTOMER", search)
    : view === "tax_rate" ? await taxRatesPageHtml(search)
    : view === "tax_rule" ? await taxRulesPageHtml(search)
    : view === "email_templates" ? await emailTemplatesPageHtml(search)
    : view === "variables" ? await variablesPageHtml(search)
    : view === "sitemap" ? await sitemapPageHtml(search)
    : view === "currency_rates" ? await currencyRatesPageHtml()
    : view === "store_setup" ? await storeSetupPageHtml()
    : null;
  return html === null ? null : { html: adminPage(staff, html) };
}));
// Content and catalog-setup lists (read-only): CMS pages, CMS blocks, attribute sets, cart price rules.
app.get("/pages/adminlogin/content", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, catalogRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  const search = { q: String(req.query.q ?? ""), page: String(req.query.page ?? "") };
  const view = String(req.query.view ?? "");
  const html = view === "cms_pages" ? await cmsPagesPageHtml(search)
    : view === "cms_blocks" ? await cmsBlocksPageHtml(search)
    : view === "attribute_sets" ? await attributeSetsPageHtml(search)
    : view === "cart_rules" ? await cartRulesPageHtml(search)
    : view === "product_attributes" ? await attributesPageHtml(search)
    : null;
  return html === null ? null : { html: adminPage(staff, html) };
}));
// System and logs lists (read-only): index management, reindex logs, OAuth consumers, URL rewrites, email log.
app.get("/pages/adminlogin/system", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, setupRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  const search = { q: String(req.query.q ?? ""), page: String(req.query.page ?? "") };
  const view = String(req.query.view ?? "");
  const html = view === "index_management" ? await indexProcessPageHtml()
    : view === "reindex_log" ? await reindexLogPageHtml(search)
    : view === "oauth_consumers" ? await oauthConsumersPageHtml(search)
    : view === "url_rewrites" ? await urlRewritesPageHtml(search)
    : view === "email_log" ? await emailLogPageHtml(search)
    : view === "cache" ? await cacheTypesPageHtml()
    : view === "api2_roles" ? await api2RolesPageHtml(search)
    : view === "convert_profiles" ? await convertProfilesPageHtml(search)
    : view === "convert_profile_list" ? emptyListPageHtml("Import / Export Profiles", "/adminlogin/system_convert_profile/", ["ID", "Profile Name", "Created At", "Updated At", "Action"])
    : view === "api_users" ? emptyListPageHtml("Users", "/adminlogin/api_user/", ["ID", "User Name", "First Name", "Last Name", "Email", "Status", "Actions"])
    : view === "api_roles" ? emptyListPageHtml("Roles", "/adminlogin/api_role/", ["ID", "Role Name", "Actions"])
    : view === "oauth_authorized_tokens" ? emptyListPageHtml("Authorized Tokens", "/adminlogin/oauth_authorizedTokens/", ["ID", "Application Name", "User Type", "User ID", "Revoked", "Actions"])
    : view === "oauth_admin_tokens" ? emptyListPageHtml("My Applications", "/adminlogin/oauth_admin_token/", ["ID", "Application Name", "Revoked", "Actions"])
    : view === "orphaned_resources" ? emptyListPageHtml("Orphaned Role Resources", "/adminlogin/permissions_orphanedResource/", ["Orphaned Role Resource", "Actions"])
    : null;
  return html === null ? null : { html: adminPage(staff, html) };
}));
// Workflow Guides (static per-role content): /adminlogin/workflowguides/index/guide/<id>/ reads ?guide=<id>.
app.get("/pages/adminlogin/workflow", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!workflowRoleFor(staff.roles ?? [])) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  return { html: adminPage(staff, workflowGuidePageHtml(staff.roles ?? [], String(req.query.guide ?? ""))) };
}));
// Class Management grid (ClassesController::indexAction).
app.get("/pages/adminlogin/classes", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  if (!can(staff, classRoles)) return { html: adminPage(staff, '<p role="status">Access denied.</p>') };
  const bucket = classBuckets.includes(req.query.bucket as any) ? (req.query.bucket as ClassBucket) : "all";
  const today = await storeToday();
  const params = { page: String(req.query.page ?? ""), q: String(req.query.q ?? ""), state: String(req.query.state ?? "") };
  return { html: adminPage(staff, await classesPageHtml(bucket, params, today)) };
}));
app.get("/pages/adminlogin/attendance", wrap(async (req) => {
  const staff = await currentStaff(req.headers.cookie);
  if (!staff) return null;
  return { html: adminPage(staff, can(staff, attendanceRoles)
    ? await attendancePage(staff, positiveId(req.query.run_id), storeToday(), String(req.query.session ?? ""))
    : '<p role="status">Access denied.</p>') };
}));
app.get("/adminlogin/attendance/export", async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const staff = await currentStaff(req.headers.cookie);
    if (!staff || !can(staff, attendanceRoles)) return void res.sendStatus(403);
    const file = await exportAttendance(staff, positiveId(req.query.run_id), String(req.query.session ?? "all"));
    if (!file) return void res.sendStatus(404);
    res.attachment(file.name).send(file.bytes);
  } catch (error) { next(error); }
});
app.post("/adminlogin/class-actions/:action", express.urlencoded({ extended: false, limit: "256kb" }), async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const staff = await currentStaff(req.headers.cookie);
    const action = req.params.action;
    const roles = action.startsWith("attendance-") ? attendanceRoles
      : ["set-auto", "set-window"].includes(action) ? invitationRoles : classRoles;
    if (!staff || req.get("origin") || req.get("x-local-storefront") !== "next" || !can(staff, roles)) {
      return void res.status(403).json(failure("Access denied."));
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const run = positiveId(body.run_id);
    switch (action) {
      case "create": return void res.json(await createClass(body, staff.email));
      case "set-auto":
      case "set-window": return void res.json(await saveInvitationSetting(action, body.value));
      case "invite": return void res.json(await sendInvitation(run, field(body, "trainer_name")));
      case "flag": return void res.json(await saveInvitationFlag(run, field(body, "flag"), field(body, "value")));
      case "roster-search": return void res.json(await findRosterLearners(field(body, "q")));
      case "roster-add":
      case "roster-remove": return void res.json(await changeRoster(action, run, field(body, "learner_email"), field(body, "learner_name")));
      case "attendance-save": return void res.json(await saveAttendance(staff, run, field(body, "records"), field(body, "correction_reason"), storeToday()));
      case "attendance-add":
      case "attendance-remove": return void res.json(await changeWalkIn(staff, run, action, field(body, "learner_email"), field(body, "learner_name")));
      default: return void res.status(404).json(failure("Unknown action."));
    }
  } catch (error) { next(error); }
});
app.post("/trainer-invitation/respond", express.urlencoded({ extended: false, limit: "1kb" }), async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.get("origin") || req.get("x-local-storefront") !== "next") return void res.status(403).json(failure("Invalid request."));
  try {
    res.json(await respondToInvitation(field(req.body ?? {}, "token"), field(req.body ?? {}, "action")));
  } catch (error) { next(error); }
});
app.post("/adminlogin/:action", express.urlencoded({ extended: false, limit: "8kb" }), async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.get("origin") || req.get("x-local-storefront") !== "next") return void res.status(403).json({ success: false, message: "Invalid request" });
  req.body ??= {};
  if (req.params.action === "otp-send") return void res.json(await sendOtp(req, res));
  if (req.params.action === "otp-verify") return void res.json(await verifyOtp(req, res));
  if (req.params.action === "login") {
    const result = await adminPasswordLogin(req, res);
    if ("error" in result) return void res.json({ redirect: "/adminlogin/?error=" + encodeURIComponent(result.error ?? "") });
    return void res.json({ redirect: result.redirect });
  }
  if (req.params.action === "logout") {
    res.append("Set-Cookie", endAdminSession(req.headers.cookie));
    return void res.json({ redirect: "/adminlogin/" });
  }
  res.status(404).json({ success: false, message: "Invalid request" });
});
app.get("/pages/notfound", wrap(async () => ({ html: await notFoundMainHtml() })));
app.get("/pages/sitemap/:type", wrap(async (req) => ({ html: await sitemapMainHtml(req.params.type === "product" ? "product" : "category") })));
app.get(
  "/pages/blog",
  wrap(async (req) => ({ html: await blogListHtml({ tag: req.query.tag ? String(req.query.tag) : undefined, q: req.query.q ? String(req.query.q) : undefined, page: Number(req.query.p) || 1 }) })),
);
app.get(
  "/pages/blog/:urlKey",
  wrap(async (req) => {
    const html = await blogPostHtml(req.params.urlKey);
    return html == null ? null : { html };
  }),
);
app.get(
  "/pages/course/:id",
  wrap(async (req) => {
    const id = Number(req.params.id);
    const edit = requestCart(req)?.items.find((line) => line.key === req.query.edit && line.product === id);
    const html = await courseMainHtml(id, Math.max(1, Number(req.query.p) || 1), req.query.review === "submitted", edit);
    if (html != null && req.query.view === "1") await logCourseView(id);
    return html == null ? null : { html };
  }),
);
app.get(
  "/pages/cms/:identifier",
  wrap(async (req) => {
    const html = await cmsMainHtml(req.params.identifier);
    return html == null ? null : { html };
  }),
);
app.get(
  "/pages/category/:id",
  wrap(async (req) => {
    const html = await categoryMainHtml(Number(req.params.id), req.query as Record<string, string>);
    return html == null ? null : { html };
  }),
);
app.get("/title", wrap((req) => composeTitle(String(req.query.t ?? ""))));
app.get("/menu", wrap(() => menu()));
app.get("/config", wrap(() => siteConfig()));
app.get("/resolve", wrap((req) => resolve(String(req.query.path ?? ""))));
app.get(
  "/categories/:id",
  wrap((req) =>
    category(Number(req.params.id), {
      cat: req.query.cat ? Number(req.query.cat) : undefined,
      price: req.query.price ? String(req.query.price) : undefined,
    }),
  ),
);
app.get("/blog", wrap((req) => blogList({ q: req.query.q ? String(req.query.q) : undefined, tag: req.query.tag ? String(req.query.tag) : undefined, page: Number(req.query.p) || 1 })));
app.get("/blog/:urlKey", wrap((req) => blogPost(req.params.urlKey)));
app.get("/courses/:id", wrap((req) => course(Number(req.params.id))));
app.get("/search", wrap((req) => search(String(req.query.q ?? ""))));
app.get("/cms/blocks", wrap((req) => cmsBlocks(String(req.query.ids ?? "").split(",").filter(Boolean))));
app.get("/cms/pages/:identifier", wrap((req) => cmsPage(req.params.identifier)));

app.use((error: { code?: string; status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(error);
  const status = error.status && error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error("Local API request failed:", error.code ?? "unknown");
  res.status(status).json({ error: status === 413 ? "The form is too large." : "The local request could not be completed." });
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, "127.0.0.1", () => console.log(`api on http://localhost:${port}`));
