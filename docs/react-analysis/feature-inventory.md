# PHP admin feature inventory (first pass, 2026-12-28)

Purpose: the list of backend (`/adminlogin`) features that the React + Node conversion must cover, per the
Project 2 SOW (v1.1, sections 2 and 6). Built from the admin sidebar in
`app/design/adminhtml/default/default/template/page/menu.phtml` and the 66 `Adminhtml` controllers under
`app/code/local/MMD/`.

Status column: **To analyse** = listed, not yet read in depth. **Scope?** = needs a decision (see the bottom).

Sidebar blocks in `menu.phtml` (role → line):

| Role | Block | Line |
|------|-------|------|
| Training Provider | `sidebar-nav-superadmin-custom` | 111 |
| Admin | `sidebar-nav-admin-custom` (plus the stock `sidebar-nav-admin`) | 72, 306 |
| Marketing | `sidebar-nav-marketing` | 433 |
| Trainer | `sidebar-nav-trainer` | 523 |
| Learner | `sidebar-nav-learner` | 882 |
| Developer | `sidebar-nav-developer` | 915 |
| Franchise | `sidebar-nav-franchise` | 958 |

## 1. Training Provider (line 111)

| Menu item | PHP route / controller | Status |
|-----------|------------------------|--------|
| TP Dashboard | `adminhtml/dashboard` | To analyse |
| CMS (pages, blocks) | `adminhtml/cms_page`, `adminhtml/cms_block` | To analyse |
| Manage Categories | `adminhtml/catalog_category`, `RoleManager/CategorysortController` | To analyse |
| Admin Users | `adminhtml/rolemanagement/index` (`RoleManager/RolemanagementController`) | To analyse |
| Audit Issues | `adminhtml/auditissues/index` (`Auditfix/AuditissuesController`) | To analyse |
| Cron Jobs | `adminhtml/cronjobs/index` (`Auditfix/CronjobsController`) | To analyse |
| System → Cache Management | `adminhtml/cache` | To analyse |
| System → Index Management | `adminhtml/process/list`, `Reindex/ReindexlogController` | To analyse |
| System → Manage Currency / Rates / Symbols | `adminhtml/system_currency`, `adminhtml/system_currencysymbol` | To analyse |
| System → Email Templates | `adminhtml/system_email_template` (`EmailTemplates/...`) | To analyse |
| System → Manage Stores | `adminhtml/system_store` | To analyse |
| System → Order Statuses | `adminhtml/sales_order_status` | To analyse |
| System → GST | `adminhtml/tax_rule` | To analyse |
| Configuration → Open Configuration | `adminhtml/system_config` (sections `courses`, `mmd`, and others) | To analyse |
| Configuration → Credentials | `RoleManager/...` | To analyse |
| Configuration → API Summary | `RoleManager/ApidocsController` | To analyse |
| Configuration → Bulk AI Covers | `CourseImage/CoursecoverController::bulk` | To analyse |
| Agentic Workflows | `adminhtml/workflowguides/index` (`WorkflowGuides/...`) | To analyse |

## 2. Admin (line 306)

| Menu item | PHP route / controller | Status |
|-----------|------------------------|--------|
| Admin Dashboard | `adminhtml/dashboard` | To analyse |
| Admin Calendar | `adminhtml/calendar/index` (`RoleManager/CalendarController`) | To analyse |
| Sales → Registrations | `adminhtml/sales_order` | To analyse |
| Sales → Invoices | `adminhtml/sales_invoice` | To analyse |
| Sales → Transactions | `adminhtml/sales_transactions` | To analyse |
| Sales → Pro Forma Invoice | `adminhtml/proforma/index` (`Proforma/ProformaController`) | To analyse |
| Agentic Workflows | `adminhtml/workflowguides/index` | To analyse |
| Manage Learners / Manage Trainers | `adminhtml/rolemanagement/index` (`role=learner`, `role=trainer`) | To analyse |
| Class Management → All Classes, Create New Class, Ongoing, Upcoming, Completed | `adminhtml/classes/index` (`RoleManager/ClassesController`) | To analyse |
| Class Management → E-Attendance | `adminhtml/attendance/index` (`Attendance/AttendanceController`) | To analyse |
| Class Management → Reschedule Requests | `adminhtml/reschedulelead` (`Reschedule/...`) | To analyse |
| Class Management → Withdrawal & Refund Requests | `adminhtml/refundlead` (`Refund/...`) | To analyse |
| Learners → View / Learner Group / Create / Assign Learners | `adminhtml/customer`, `adminhtml/customer_group`, `adminhtml/customer/new`, `RoleManager/QuickregController` | To analyse |
| Trainer → View / Create / Assign Trainer | `RoleManager/TrainerController`, `RoleManager/TrainerimportController` | To analyse |
| Manage Courses | `adminhtml/catalog_product`, `RoleManager/CoursesaveController`, `Courses/ProvidersController` | To analyse |
| Manage Class Schedule → All Schedules | `mmd/customoptions_options` | To analyse |
| Manage Class Schedule → Schedule Distribution | `mmd/customoptions_options/distribution` | To analyse |

## 3. Marketing (line 433)

| Menu item | PHP route / controller | Status |
|-----------|------------------------|--------|
| Marketing Dashboard | `adminhtml/marketingdashboard` (`Marketing/...`) | To analyse |
| Email Marketing | `RoleManager/MarketingnewsletterController`, `Email/MaildiagnoseController` | To analyse |
| Blog & SMM | `adminhtml/blog` (`Blog/BlogController`) | To analyse |
| Affiliate Marketing | `adminhtml/affiliate` (`Affiliate/AffiliateController`) | To analyse |
| Lead Generation → General Enquiry | `adminhtml/leads` (`Leads/LeadsController`) | To analyse |
| Lead Generation → Franchise Enquiry | `adminhtml/franchiselead` (`Franchise/...`) | **Scope?** (franchise) |
| Lead Generation → Corporate Training | `adminhtml/corporatelead` (`Corporate/...`) | To analyse |
| Lead Generation → Customized Training | `adminhtml/customisedlead` (`Customised/...`) | To analyse |
| Course Reviews → All / Featured | `adminhtml/catalog_product_review`, `adminhtml/featuredreviews` (`Reviews/...`) | To analyse |
| Form Builder | `adminhtml/formbuilder/index` (`FeedbackForm/...`) | To analyse |
| Promotions → Catalog / Shopping Cart Price Rules | `adminhtml/promo_catalog`, `adminhtml/promo_quote` | To analyse |
| Search Terms | `adminhtml/catalog_search` | To analyse |
| URL Rewrite | `adminhtml/urlrewrite/index` | To analyse |
| Google Sitemap | `adminhtml/sitemap` | To analyse |
| Hiring → Full Time Trainers / Associate Trainers / Interns | `adminhtml/hiringlead` (`Hiring/...`) | To analyse |

## 4. Trainer (line 523)

| Menu item | PHP route / controller | Status |
|-----------|------------------------|--------|
| My Classes | `RoleManager/ClassesController` (trainer view) | To analyse |
| Trainer Calendar | `RoleManager/CalendarController` | To analyse |
| E-Attendance | `Attendance/AttendanceController`, `Attendance/SelfmarkController` | To analyse |
| Agentic Workflows | `WorkflowGuides/...` | To analyse |
| Ed Tools … Virtual Tools (18 tool groups) | Sidebar launcher, mostly static tools and links | **Scope?** (see below) |

## 5. Learner (line 882)

| Menu item | PHP route / controller | Status |
|-----------|------------------------|--------|
| My Classes, Learner Calendar | Learner portal (`RoleManager`, `Attendance`) | **Scope?** |
| Browse Courses | Storefront course list | **Scope?** |
| Billing History, Certificate History | `Certificate/CertificateController`, sales | **Scope?** |

## 6. Developer (line 915)

| Menu item | PHP route / controller | Status |
|-----------|------------------------|--------|
| Manage Courses | `RoleManager/CoursesaveController`, `CourseImage/...` | To analyse |
| Manage Categories | `adminhtml/catalog_category` | To analyse |
| Attributes | `Catalogmanagement/AttributeController`, `adminhtml/catalog_product_attribute` | To analyse |
| Funding Tags | `Catalogmanagement/FieldController` / badge tags (`CourseImage`) | To analyse |
| Bulk AI Covers | `CourseImage/CoursecoverController::bulk` | To analyse |
| Agentic Workflows | `WorkflowGuides/...` | To analyse |

## 7. Franchise (line 958) — probably out of scope

Sync to Franchisees, Course Sync, Category Sync, Schedule Sync, Franchise Enquiries, Partner Settings, Fees &
Payments (`RoleManager/FranchisereportController`, `RoleManager/CoursesyncController`). SOW section 6 excludes
"Franchise Control Center and cross-site course sync".

## 8. Modules with admin pages but no sidebar entry (check before dropping)

`Affiliate`, `Appeal` (`AppealleadController`), `Certificate`, `CourseFeedback` (`FeedbackleadController`),
`Coursedev` (`CoursedevleadController`), `FeedbackForm` (`FeedbackresponsesController`), `GoogleLogin`,
`LessonQuiz` (`LessonquizController`), `OtpLogin`, `PracticeExam` (`PracticeexamController`), `QuickBooks`
(`QuickbooksController`), `Sctp` (`SctpleadController`), `Seoaudit` (`SeoauditController`), `Trainer`
(`TrainerleadController`), `Wpl` (`WplleadController`), `RoleManager/AiproviderController`,
`RoleManager/SeometadataController`, `RoleManager/CompanysettingController`, `RoleManager/CpgeneratorController`,
`RoleManager/RoleselectController`, `RoleManager/RoleswitchController`, `Email/MaildiagnoseController`.

## 9. Features the SOW asks for that this list must cover

Per SOW section 2: course-registration checkout with Stripe, HitPay, PayNow and bank transfer; pro forma
invoices; QuickBooks Online push (`QuickBooks/`); automatic class formation; class schedule templates;
reschedule with email OTP; Google Calendar sync and Meet links; role-based access (six roles); LMS login by
password or email OTP (`OtpLogin/`); e-attendance (AM/PM); certificates at 70% attendance (`Certificate/`);
18 tool groups; course feedback and reviews; blog and newsletter; catalogue and schedule APIs; AI provider
settings, OpenClaw AI agent, AI course covers.

## Decisions still open (for Dr Ang / owner)

1. **Franchise block (section 7):** confirm it is out of scope (SOW section 6 says so).
2. **Learner and Trainer sidebars:** are the learner's own pages (calendar, billing, certificates) part of the
   `/adminlogin` backend conversion, or part of the storefront that stays in PHP?
3. **Ed / Virtual tools (18 groups):** convert them, or keep as static links? (SOW section 2 names them.)
4. **Configuration → Credentials / API Summary / AI provider:** convert, or keep as PHP admin tools?
