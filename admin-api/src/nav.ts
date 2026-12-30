// Sidebar per role, copied from the PHP admin (app/design/adminhtml/default/default/template/page/menu.phtml).
// Each item has a status: "planned" until its slice is converted, then "live". The React sidebar only shows
// what this list returns for the active role, so an item cannot appear for a role that lacks it.

import type { RoleCode } from "./roles.js";

export type NavItem = { id: string; label: string; status: "planned" | "live" };
export type NavSection = { label: string; items: NavItem[] };

const planned = (id: string, label: string): NavItem => ({ id, label, status: "planned" });
const live = (id: string, label: string): NavItem => ({ id, label, status: "live" });

export const NAV: Record<RoleCode, NavSection[]> = {
  training_provider: [
    { label: "Menu", items: [
      live("tp-dashboard", "TP Dashboard"), live("cms", "CMS"), live("faqs", "FAQs"), live("schedules", "Course Schedules"), live("website-registrations", "Website Registrations"), live("categories", "Manage Categories"),
      live("admin-users", "Admin Users"), live("audit-issues", "Audit Issues"), live("cron-jobs", "Cron Jobs"),
    ] },
    { label: "System", items: [
      live("cache", "Cache Management"), live("index", "Index Management"),
      live("currency-rates", "Rates"), live("currency-symbols", "Symbols"), live("email-templates", "Email Templates"),
      live("stores", "Manage Stores"), live("order-statuses", "Order Statuses"), planned("gst", "GST"),
    ] },
    { label: "Configuration", items: [
      planned("config", "Open Configuration"), live("credentials", "Credentials"), live("api-summary", "API Summary"),
      live("bulk-ai-covers", "Bulk AI Covers"), planned("workflows", "Agentic Workflows"),
    ] },
  ],
  admin: [
    { label: "Menu", items: [
      live("dashboard", "Admin Dashboard"), live("admin-calendar", "Admin Calendar"),
      planned("workflows", "Agentic Workflows"),
    ] },
    { label: "Sales", items: [
      live("registrations", "Registrations"), live("invoices", "Invoices"),
      live("proforma", "Pro Forma Invoice"),
    ] },
    { label: "People", items: [
      live("manage-learners", "Manage Learners"), live("manage-trainers", "Manage Trainers"),
      live("admin-users", "Admin Users"),
    ] },
    { label: "Class Management", items: [
      live("classes", "All Classes"), live("class-create", "Create New Class"), live("class-ongoing", "Ongoing Classes"),
      live("class-upcoming", "Upcoming Classes"), live("class-completed", "Completed Classes"),
      live("e-attendance", "E-Attendance"), live("reschedule-requests", "Reschedule Requests"),
      live("withdrawal-refund", "Withdrawal & Refund Requests"),
    ] },
    { label: "Learners", items: [
      live("manage-learners", "View Learners"), live("learner-groups", "Learner Group"),
      live("manage-learners", "Create Learners"), live("classes", "Assign Learners"),
    ] },
    { label: "Trainer", items: [
      live("manage-trainers", "View Trainer"), live("manage-trainers", "Create Trainer"), live("classes", "Assign Trainer"),
    ] },
    { label: "Courses", items: [
      live("manage-courses", "Manage Courses"),
      live("schedules-all", "All Schedules"), live("schedule-distribution", "Schedule Distribution"),
    ] },
  ],
  marketing: [
    { label: "Menu", items: [
      live("marketing-dashboard", "Marketing Dashboard"), planned("email-marketing", "Email Marketing"),
      live("blog", "Blog & SMM"), live("affiliate", "Affiliate Marketing"),
    ] },
    { label: "Lead Generation", items: [
      live("leads-general", "General Enquiry"), live("leads-corporate", "Corporate Training"),
      live("leads-customised", "Customized Training"),
    ] },
    { label: "Course Reviews", items: [
      live("reviews-all", "All Reviews"), live("reviews-featured", "Featured Reviews"), live("form-builder", "Form Builder"),
    ] },
    { label: "Promotions", items: [
      live("promo-catalog", "Catalog Price Rules"), live("promo-cart", "Shopping Cart Price Rules"),
      live("search-terms", "Search Terms"), live("url-rewrite", "URL Rewrite"), live("sitemap", "Google Sitemap"),
    ] },
    { label: "Hiring", items: [
      live("hiring-full-time", "Full Time Trainers"), live("hiring-associate", "Associate Trainers"),
      live("hiring-interns", "Interns"),
    ] },
  ],
  trainer: [
    { label: "Menu", items: [
      live("my-classes", "My Classes"), live("trainer-calendar", "Trainer Calendar"),
      live("e-attendance", "E-Attendance"), planned("workflows", "Agentic Workflows"),
    ] },
    { label: "Tools", items: [
      live("ed-tools", "Ed Tools"), live("project-mgt", "Project Mgt Tools"), live("six-sigma", "Six Sigma Tools"),
      live("cyber-security", "Cyber Security Tools"), live("networking", "Networking Tools"),
      live("finance-tools", "Finance Tools"), live("hr-tools", "HR Tools"), live("data-analytics", "Data Analytics Tools"),
      live("ml-tools", "ML Tools"), live("statistical", "Statistical Tools"), live("doe", "DOE Tools"),
      live("spc", "SPC Tools"), live("sustainability", "Sustainability Tools"), live("blockchain", "Blockchain Tools"),
      live("quantum", "Quantum Tools"), live("genai", "GenAI Tools"), live("agentic-ai", "Agentic AI Tools"),
      live("virtual-tools", "Virtual Tools"),
    ] },
  ],
  learner: [
    { label: "Menu", items: [
      live("my-classes", "My Classes"), live("learner-calendar", "Learner Calendar"),
      live("browse-courses", "Browse Courses"), live("billing-history", "Billing History"),
      live("certificate-history", "Certificate History"),
    ] },
  ],
  developer: [
    { label: "Menu", items: [
      live("manage-courses", "Manage Courses"), live("categories", "Manage Categories"), live("attributes", "Attributes"),
      live("funding-tags", "Funding Tags"), live("bulk-ai-covers", "Bulk AI Covers"), planned("workflows", "Agentic Workflows"),
    ] },
  ],
};
