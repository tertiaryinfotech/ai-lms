// Developer/Training Provider → API Summary (read only). Generated from the PHP dashboard's $_apiCategories
// (app/design/adminhtml/default/default/template/dashboard/index.phtml) on 2026-12-28. Descriptions only: no secret
// values, no example payloads. Edit this file when an endpoint changes in the PHP template.

export type ApiEndpoint = { method: string; path: string; authKey: string | null; title: string; description: string };
export type ApiCategory = { title: string; description: string; endpoints: ApiEndpoint[] };

export const API_CATEGORIES: ApiCategory[] = [
  {
    "title": "Reviews & Ratings",
    "description": "Programmatic review submission for trusted automations.",
    "endpoints": [
      {
        "method": "POST",
        "path": "/kael_review_api.php",
        "authKey": "kael",
        "title": "Reviews API (Kael)",
        "description": "Programmatically submit an auto-approved product review with optional original timestamp."
      }
    ]
  },
  {
    "title": "Course & Trainer Bot APIs",
    "description": "Read-mostly endpoints powering the WhatsApp customer-reply and trainer-reminder bots. Shared X-API-Key across this group; Reminders/Trainers also accept a separate rotation-independent key.",
    "endpoints": [
      {
        "method": "GET",
        "path": "/courses/api_schedule",
        "authKey": "wsq",
        "title": "WSQ Schedule API",
        "description": "Every WSQ course (TGS- SKU prefix) in the SG store with its scheduled class dates. Add ?sku=<code> to switch into per-course mode — bulk-mode shape is unaffected, existing consumers are unaffected. Per-course classes come from the published \"Course Date\" option values (the same source the product page renders — so TGS- courses list their full schedule), enriched with class_id / trainer / vacancy / venue / time where a formed course_runs class matches on start date. Enabled courses only: bulk mode lists enabled courses, and per-course mode returns 404 error=course_unavailable for a disabled course (error=not_found only when the SKU genuinely does not exist)."
      },
      {
        "method": "POST",
        "path": "/courses/api_availability",
        "authKey": "wsq",
        "title": "Course Availability Sync (LMS → storefront)",
        "description": "The LMS pushes the SSG availability status of each TGS- course (active, renewal_processing, expired, no_public_run, rejected, no_support, unknown). The status is stored for information only. This endpoint has no write to the catalogue: it cannot edit, hide or disable a course (hard rule 2026-11-20). When a course status changes, the approver (config courses/availability/approver_email, default angch@tertiaryinfotech.com) gets one email listing the changes; any change to a course is then made by a person."
      },
      {
        "method": "POST",
        "path": "/courses/api_tms_order_enrolled",
        "authKey": "tmsfeed",
        "title": "Order Enrolled (LMS → storefront)",
        "description": "ai-lms-tms calls this once the learner of a funded (TGS-) order item is enrolled on TPGateway and on the class of the LMS Admin Calendar. Each reported item is recorded; when every live TGS- item of the order is reported, the order status becomes \"Enrolled\" (the order state is unchanged) with a note in the order history, and the learner is not emailed. Not reported yet: the order keeps Pending / Processing. A complete, cancelled, closed or held order is never changed. dryRun defaults to true."
      },
      {
        "method": "GET",
        "path": "/courses/api_search",
        "authKey": "wsq",
        "title": "Course Search API",
        "description": "Keyword search across SG storefront courses (any course-code prefix). Used to answer \"do you have a Python course?\" style questions."
      },
      {
        "method": "GET",
        "path": "/courses/api_courses",
        "authKey": "wsq",
        "title": "Course Detail API",
        "description": "Full details for one course by course code — overview, suitability, prerequisites, fee, funding badges, mode, registration link, brochure_url (same source as the course page's brochure button), trainers (names shown on the course page) and trainer_profile (the course page's Trainers tab as plain text, for the MY HRD Corp grant application). Reads the site's own store, so it works on every partner site: on Malaysia the fee is in MYR with an HRD Corp claimable / excludes 8% SST note. Falls back to the long description when structured fields are missing rather than returning a hard null. Enabled courses only: a genuinely-missing course code returns 404 error=not_found; a disabled/deactivated course returns 404 error=course_unavailable (distinct code so the bot excludes it from recommendations without parsing the message) — it never recommends or prices a course that is no longer offered."
      },
      {
        "method": "GET",
        "path": "/courses/api_wsq",
        "authKey": "wsq",
        "title": "WSQ Catalog Feed API",
        "description": "Bulk catalog feed of EVERY enabled, visible SG course with a TGS- (WSQ) course code — fee, duration, level, mode, funding badges, categories, image and registration link. Companion to /courses/api_nonwsq; the two tracks are deliberately never mixed in one response."
      },
      {
        "method": "GET",
        "path": "/courses/api_nonwsq",
        "authKey": "wsq",
        "title": "Non-WSQ Catalog Feed API",
        "description": "Identical shape and options to /courses/api_wsq, but carries only C-prefixed (non-WSQ) SG courses. Fills the gap where non-WSQ courses previously had no bulk feed — api_schedule is TGS-only and api_courses requires a sku."
      },
      {
        "method": "GET",
        "path": "/courses/api_faq",
        "authKey": "wsq",
        "title": "FAQ / Funding / Policy API",
        "description": "Static knowledge base of SG funding schemes and policy topics. Returns ALL topics in one response — the bot does keyword matching locally against each topic's keywords array."
      },
      {
        "method": "GET",
        "path": "/courses/api_contact",
        "authKey": "wsq",
        "title": "Contact & Office Hours API",
        "description": "SG office contact + office hours, used to escalate gracefully when the bot can't answer."
      },
      {
        "method": "GET",
        "path": "/courses/api_reminders",
        "authKey": "trainer",
        "title": "Trainer Reminders API",
        "description": "Every confirmed class starting on a target date, with the assigned trainer's name/email/phone and a pre-formatted WhatsApp message ready to send verbatim."
      },
      {
        "method": "GET / POST",
        "path": "/courses/api_trainer_whatsapp",
        "authKey": "trainer",
        "title": "Trainer Invitation WhatsApp Feed",
        "description": "The WhatsApp messages of the non-WSQ Trainer Assignment flow: an invitation (sent with the invitation email) and the reminder 3 days later if unanswered. MMS only queues them; the WhatsApp agent reads the queue, sends each message, and reports the result back."
      },
      {
        "method": "GET",
        "path": "/courses/api_trainers",
        "authKey": "trainer",
        "title": "Trainers API",
        "description": "Trainer roster lookup — list all, one by id (with upcoming classes), or trainers eligible for a specific course."
      },
      {
        "method": "GET",
        "path": "/courses/api_trainer_classes",
        "authKey": "trainer",
        "title": "Trainer Class Assignments API",
        "description": "Who is assigned to which class, using the same rule as the trainer's My Assigned Classes panel. Lets the trainer-support agent (Kael) find the class_id for a course + date and verify a trainer before/after POST /agent/api_classes op=assign_trainer."
      },
      {
        "method": "GET / POST",
        "path": "/courses/api_courseware",
        "authKey": "wsq",
        "title": "Courseware URL API",
        "description": "Read/write Google Drive links for a course's courseware (slides, lesson plan, learner guide, labs, brochure). POST is used by the courseware repos' /lms-push command after a build."
      }
    ]
  },
  {
    "title": "Sync & Operations",
    "description": "Cross-site sync (franchise partner course/class data) and infra ops. Different auth key per endpoint — check each card.",
    "endpoints": [
      {
        "method": "GET",
        "path": "/courses/api_completed_classes",
        "authKey": "sync",
        "title": "Completed Classes Export",
        "description": "Served by every franchise instance from its OWN DB; SG Franchise Admin pulls this weekly from MY/GH partner domains for the Completed Classes report."
      },
      {
        "method": "GET",
        "path": "/courses/api_franchise_stats",
        "authKey": "sync",
        "title": "Franchise Stats Export",
        "description": "Served by every franchise instance from its OWN DB; the SG Franchise Admin control center pulls it daily (02:30 UTC) from the MY/GH partner domains. Two datasets: classes (run ID, course, dates, trainer, status, enrolled / attended learners, certificates issued) and orders (registration lines: order no, date, status, course, class date, learners, amount, currency). No learner identity or numeric entity IDs are exported."
      },
      {
        "method": "POST",
        "path": "/courses/api_ai_generate",
        "authKey": "airelay",
        "title": "OpenAI Generation Relay",
        "description": "SG-only. MY and GH generate blog posts and flyer copy through SG's one OpenAI OAuth login, so that login is never copied onto a partner server. Returns 503 on any site without mmd_ai/relay/api_keys."
      },
      {
        "method": "GET",
        "path": "/courses/api_sync_export",
        "authKey": "sync",
        "title": "Course Sync Export",
        "description": "SG-side export of C-prefix courses (SKU LIKE 'C%') for country-partner import. TGS- (WSQ) courses are excluded — never synced to country instances. No numeric IDs are ever exported (entity_id/attribute_id/option_id/category_id) so the importer can safely upsert into a different DB."
      },
      {
        "method": "GET",
        "path": "/courses/api_sync_export/categories",
        "authKey": "sync",
        "title": "Category Sync Export",
        "description": "SG-side export of the course category tree for the partner Category Sync. Exports every category whose subtree carries a C-prefix course (plus structural ancestors), parents-first, addressed by url_key path — WSQ-only branches never leave SG, and no numeric IDs are exported."
      },
      {
        "method": "POST",
        "path": "/courses/api_sync_trigger",
        "authKey": "sync",
        "title": "Franchisee Sync Trigger",
        "description": "Served by franchisee (country) instances only — lets the SG Franchise Management page kick off a sync ON a partner without a partner admin logging in. The partner then runs its own pull-from-SG import, so data flows strictly SG → partner; nothing here can write back to SG."
      },
      {
        "method": "GET",
        "path": "/reindex/api/run",
        "authKey": "reindex",
        "title": "Reindex API",
        "description": "Token-secured trigger for a full reindex (and optional cache flush) without shell access. Reuses the same cron worker the scheduled job uses, so results are logged to the normal Reindex Scheduler page. A lighter GET /reindex/api/flush action exists for a cache-only refresh (faster than a full reindex)."
      }
    ]
  },
  {
    "title": "Agent Write APIs (OpenClaw)",
    "description": "Preview -> confirm -> commit WRITE endpoints for the OpenClaw chat agent (MMD_AgentApi). Every call carries an actor + dry_run; commit re-sends with the change_token from the preview (server rejects a stale/altered change with 409). Shared X-API-Key. actor.role defaults to \"user\". Full guide with worked examples + edge cases: docs/agent-api-guide.md.",
    "endpoints": [
      {
        "method": "POST",
        "path": "/agent/api_classes",
        "authKey": "wsq",
        "title": "Edit Course Schedule (per course)",
        "description": "Add / change / remove ONE course's schedule and assign trainers. Dates added here are admin-managed and survive template roll-outs. TWO FAMILIES, split by course code: C-prefix courses keep class records -> add_class, update_class, remove_class, assign_trainer. TGS- (WSQ) and M- (partner) courses keep none -> add_date, update_date, remove_date, which edit the learner-facing Course Date list only."
      },
      {
        "method": "POST",
        "path": "/agent/api_course",
        "authKey": "wsq",
        "title": "Update Course Info",
        "description": "op: update. Change whitelisted product fields on one course."
      },
      {
        "method": "POST",
        "path": "/agent/api_content",
        "authKey": "wsq",
        "title": "Marketing / Content",
        "description": "ops: update_copy (description/short/meta), set_badges (funding chips). set_cms_section is 501 not_implemented."
      },
      {
        "method": "POST",
        "path": "/agent/api_ops",
        "authKey": "wsq",
        "title": "Website / MMS Operations",
        "description": "ops: reindex, flush_cache, enable, disable, regenerate_image. run_class_formation is 501 not_implemented (cron-driven)."
      },
      {
        "method": "POST",
        "path": "/agent/api_template",
        "authKey": "wsq",
        "title": "Bulk Schedule (template): generate_and_apply / assign_course",
        "description": "ops: generate_and_apply (generate a schedule from a template slot code over a date range and apply to EVERY course on that template; append-only, admin-added dates never removed) and assign_course (add ONE course to a template + apply its current schedule)."
      },
      {
        "method": "POST",
        "path": "/agent/api_claims",
        "authKey": "wsq",
        "title": "HRD Corp Claim Documents (Malaysia only): t3 / jd14 / zoom_report",
        "description": "Editable Word files for one Malaysia class, behind expiring download links: T3 attendance list per training day per employer, JD14 joint declaration per employer, Zoom attendance report per employer per day. Writes nothing to the database. Any other site -> 404 not_available."
      }
    ]
  },
  {
    "title": "Planned",
    "description": "Not yet built — described here so future work doesn't need to re-derive scope from scratch.",
    "endpoints": [
      {
        "method": "PLANNED",
        "path": "(not built)",
        "authKey": null,
        "title": "Products API",
        "description": "Programmatic create / update / archive of course products — course code, custom options (course runs), pricing. Use case: bulk-import a vendor's syllabus into the catalog."
      },
      {
        "method": "PLANNED",
        "path": "(not built)",
        "authKey": null,
        "title": "Schedules API (write)",
        "description": "Add / move / cancel class runs via API. Note: READ access to schedule data already exists — see \"WSQ Schedule API\" above. This entry is specifically the missing WRITE half (mutating course_runs / custom options) — use case: a trainer's calendar pushes date changes without an admin opening each course."
      },
      {
        "method": "PLANNED",
        "path": "(not built)",
        "authKey": null,
        "title": "Learners API",
        "description": "Create / look up learner accounts, attach to a class run, retrieve completion / certificate status. Use case: corporate booking pipelines, partner LMS integrations."
      },
      {
        "method": "PLANNED",
        "path": "(not built)",
        "authKey": null,
        "title": "Orders API",
        "description": "Place a registration on behalf of a learner (skipping web checkout), generate invoices, mark paid. Use case: bank-transfer reconciliation, training-grant claims."
      }
    ]
  },
  {
    "title": "Newsletter Subscribers",
    "description": "Adds people to this site's Hostinger Reach newsletter list. Used by n8n (enquiry emails) and the LMS (WSQ learners), so neither holds the Hostinger token.",
    "endpoints": [
      {
        "method": "POST",
        "path": "/courses/api_subscriber",
        "authKey": "subscriber",
        "title": "Add Subscriber API",
        "description": "Adds one contact to this site's Reach list with the site tag and a source tag (src-<source>). Reach never overwrites an existing contact, so anyone who unsubscribed stays unsubscribed."
      }
    ]
  }
];

export const API_ENDPOINT_TOTAL = 33;
