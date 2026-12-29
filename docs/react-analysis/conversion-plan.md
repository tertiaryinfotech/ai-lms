# Backend conversion plan: PHP `/adminlogin` → React + TypeScript (draft, 2026-12-28)

Scope (owner, 2026-12-28): backend only, to match the PHP admin feature for feature. Payments in scope
(SOW v1.1 section 2). Learner accounts created in the new Node API. Database: MySQL.
Feature list: `docs/react-analysis/feature-inventory.md`.

## 1. What already exists

| Source | What it has | Use it? |
|--------|-------------|---------|
| `C:\Users\amand\Documents\react-rewrite-backup-2026-12-14\api\src` (restored into `admin-api/src`) | 118 files, ~4,100 lines of admin code (`adminUsers`, `adminClasses`, `adminSales`, `adminCourseWorkspace`, `adminAttendance`, `adminLeads`, …). Also storefront and learner code. Typechecks. | Reuse SQL and logic where it matches the PHP. It was built as dispatchers (`/adminlogin/:action`, `/pages/adminlogin/*`), not one route per feature. Includes a card "test simulator" and must not be reused for payments. |
| Dec 17 admin-api/admin-app | Lost from disk (see memory `project-react-rewrite`). | Only the e2e scripts survive, in `C:\Users\amand\Documents\tia-admin-backups\e2e` (71 files). Use them as the acceptance checks. |
| `C:\Users\amand\Documents\react-rewrite-backup-2026-12-14\web` | Next.js storefront. | No. Storefront stays PHP (owner, 2026-12-28). |
| `C:\Users\amand\Documents\GitHub\AI-LMS-TMS` | The React WSQ LMS (Next.js). | Look-and-feel reference only, if wanted. |

## 2. Architecture (recommended)

- **`admin-api/`**: Express + TypeScript + mysql2, one route file per feature area, reading and writing the
  **same MySQL database as the PHP site** (no copy, so the two stay in step during the transition).
- **`admin-app/`**: Vite + React + TypeScript. Served under `/adminlogin/` (or a parallel path while the PHP admin
  is still live), with the same sidebar per role and the same dark theme (`backend-design` skill).
- Login: staff sign in with email (PHP `EmailLogin` rule). Role picker and role switch as in PHP
  (`mmd_user_role_map`, `admin_user`).
- Every write must do what the PHP write does, not just the SQL. Hard rules from `CLAUDE.md` that apply:
  - class changes fire `mmd_class_changed` in PHP; in Node the class must be marked `gcal_guests_hash = 'pending'`
    and `trainer_invite_due` / `class_mail_due` set, so the PHP workers do the Google, mail and invitation work.
    Node never calls Google directly.
  - no parallel registration / class / learner table; a registration is a `sales_flat_order_item`.
  - course visibility and registration rules: an enabled course stays visible and registrable; disable is the only
    way to close a course (`check-active-courses-visible.php`, `check-active-courses-registrable.php`).
  - the course-change guard (`.claude/hooks/course-change-guard.py`) applies to any code that disables or hides a
    course; Node code must not bypass it.
  - learner passwords: random, never shared; `admin_user` shadow account for each learner (MMD_AccountSync).
  - NRIC / phone / date of birth: new columns holding them must be added to the Data Sanitisation list.
  - order `created_at` on raw updates to `sales_flat_order_item`: keep `created_at = created_at`.
  - GST on SG is calculated on the original course price (not the discounted price).

## 3. Slices (in build order)

Each slice = read the PHP controller and template, write the Node route, write the React screen, test it side by
side with the PHP admin on localhost, then move on. Nothing ships to production without the pre-push checks in
`CLAUDE.md`.

| # | Slice | PHP source | Why this order |
|---|-------|-----------|----------------|
| 1 | Sign-in, role picker, role switch, sidebar per role | `Model/Observer.php`, `RoleselectController`, `RoleswitchController`, `page/menu.phtml` | Everything else depends on it |
| 2 | Users (staff, trainers, learners) and their role changes | `RolemanagementController` (432 lines), `TrainerController` (554), `QuickregController` | Small, self-contained, Dec 14 code exists |
| 3 | Classes: list, roster, status, create, edit | `ClassesController`, `Helper/Data::classStatus()` | Core of the LMS; needs the class hooks above |
| 4 | Admin Calendar | `CalendarController` | Reads class data from slice 3 |
| 5 | Registrations (orders) and order status | Magento `sales_order` admin + `MMD_CustomOptions` | Needs the order rules |
| 6 | Courses: list, edit, enable / disable, badges, images | `CoursesaveController` (3,852 lines, 19 actions), `CourseImage`, `CourseImage` cover generator | Biggest single screen; split by action |
| 7 | Class schedules and schedule distribution | `CustomOptions` `distribution` | Depends on courses |
| 8 | E-attendance and certificates | `Attendance`, `Certificate` | Depends on classes |
| 9 | Sales: invoices, pro forma, transactions, payments (Stripe, HitPay, PayNow, bank transfer) | `Proforma`, `sales_invoice`, `sales_transactions`, `FundedPayment`, `BankPayment` | Payments in scope; needs test keys (Dr Ang) |
| 10 | QuickBooks Online push | `QuickBooks/` | Needs the client's QBO connection |
| 11 | Training Provider system tools: cache, index, currency, email templates, stores, order statuses, GST, config | `system_*`, `tax_rule`, `process/list`, `system_config` | Mostly Magento admin pages |
| 12 | Marketing and leads: dashboard, blog, affiliate, enquiries, reviews, form builder, promotions, search terms, URL rewrites, sitemap, hiring | `Marketing`, `Blog`, `Affiliate`, `Leads` and related modules | Wide but shallow |
| 13 | Developer and Trainer tools (funding tags, attributes, bulk AI covers, my classes, e-classroom tools) | `CourseImage`, `Catalogmanagement`, `Trainer` | Last |
| 14 | Learner sidebar and Franchise sidebar | `menu.phtml` learner / franchise blocks | Depends on the open decisions in the inventory |

## 4. Testing and done criteria (per slice)

1. `npx tsc --noEmit` passes in `admin-api` and `admin-app`.
2. Route tests (vitest) against the dev database copy `tia_react_dev` (never production keys).
3. Browser check: the same action run on the PHP admin and on the React admin gives the same result in the database
   and on screen. The e2e scripts in `tia-admin-backups\e2e` are the starting point.
4. Any write that touches a class, a course or a learner: verify the PHP workers pick it up (the pending marks are set).
5. The React page follows the `backend-design` skill tokens.

## 5. Open items

- **Same database or a copy?** Plan assumes the same MySQL database (safest for the transition). Needs a yes from
  the owner before slice 1.
- **Reuse the 14 Dec dispatcher code or rebuild per feature?** Plan assumes rebuild per feature, copying SQL where
  it matches PHP. Owner to confirm.
- **Test keys for Stripe, HitPay, PayNow**: needed for slice 9 (sandbox only; never the live keys in the old DB).
- **QuickBooks**: the client's QBO connection is needed for slice 10 (SOW section 4).
- **Scope items in the inventory** (Franchise sidebar, learner pages, 18 tool groups, API summary) still open.
- **Hosting**: the client has not yet sent the hosting details (last WhatsApp, 23 Dec). Not needed for slices 1–8,
  needed before any deployment.
