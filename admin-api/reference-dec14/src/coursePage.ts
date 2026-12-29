// Port of app/design/frontend/ultimo/default/template/catalog/product/view.phtml (SG store) and the
// tab templates it pulls in (view/description.phtml, view/trainers.phtml, view/rightData.phtml).
// Each block below names the PHP section it mirrors; keep them in step when the PHP changes.

import { q } from "./db.js";
import { cmsBlock } from "./cms.js";
import { wsqFundingCard } from "./funding.js";
import { heroUrl } from "./blog.js";

const WS = "(?:\\s|&nbsp;|\\u00A0|\\u2007|\\u202F)";
const NO_FUNDING_SKUS = ["TGS-2020504243"];

const stripTags = (s: string) => s.replace(/<[^>]*>/g, "");
const decode = (s: string) =>
  s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&ndash;/g, "–").replace(/&mdash;/g, "—");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** view.phtml $_extractSection: [section body, description without the section]. */
function extractSection(title: string, desc: string): [string, string] {
  const inlineOpen = `(?:<(?:span|strong|em|b|i|u|font)\\b[^>]*>${WS}*)*`;
  const inlineClose = `(?:</(?:span|strong|em|b|i|u|font)>${WS}*)*`;
  const src =
    `<h[1-6][^>]*>${WS}*(?:<br\\s*/?>${WS}*)*${inlineOpen}${title}${WS}*:?${WS}*${inlineClose}</h[1-6]>` +
    `([\\s\\S]*?)(?=(?:<[a-z][a-z0-9]*\\b[^>]*>${WS}*)*<h[1-6]|$)`;
  const m = new RegExp(src, "iu").exec(desc);
  if (!m) return ["", desc];
  return [m[1].trim(), desc.replace(new RegExp(src, "giu"), "")];
}

/** view.phtml: post-process the funding narrative and wrap each heading section into a .wsq-sub card. */
function processNarrative(inner: string, showOptionsOnly: boolean, badges: string[], sku: string) {
  let h = inner
    .replace(new RegExp(`<h[1-6][^>]*>${WS}*WSQ${WS}+Funding${WS}*</h[1-6]>`, "giu"), "")
    .replace(/<table\b[\s\S]*?<\/table>/giu, "")
    .replace(new RegExp(`<p[^>]*>${WS}*WSQ${WS}+funding${WS}+is${WS}+only[\\s\\S]*?</p>`, "giu"), "")
    .replace(new RegExp(`<p[^>]*>(?:${WS}|<[^>]+>)*Baseline\\s*:[\\s\\S]*?</p>`, "giu"), "")
    .replace(new RegExp(`<p[^>]*>(?:${WS}|<[^>]+>)*MCES\\b[\\s\\S]*?</p>`, "giu"), "")
    .replace(new RegExp(`<p[^>]*>(?:${WS}|<[^>]+>)*Upon\\s+registration[^<]*advise[^<]*WSQ[\\s\\S]*?</p>`, "giu"), "")
    .replace(new RegExp(`<p[^>]*>(?:${WS}|<[^>]+>)*You\\s+can\\s+pay\\s+the\\s+nett\\s+fee[\\s\\S]*?</p>`, "giu"), "")
    .replace(new RegExp(`<p[^>]*>${WS}*</p>`, "giu"), "")
    .replace(/<hr\b[^>]*\/?>/giu, "");
  if (showOptionsOnly) h = h.replace(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/giu, "");
  // One canonical PSEA section: drop any authored one, the fallback below re-adds it.
  h = h.replace(new RegExp(`<h[1-6][^>]*>${WS}*PSEA\\b[\\s\\S]*?</h[1-6]>[\\s\\S]*?(?=<h[1-6]|$)`, "giu"), "");

  const btn = (bg: string) =>
    `style="display: inline-block; padding: 8px 18px; background: ${bg}; color: #ffffff; font-weight: 600; border-radius: 6px; text-decoration: none;"`;
  const fallbacks: [string, string, string][] = [
    [
      "UTAP",
      "<h3>UTAP</h3><p>Eligible NTUC members can apply for 50% of the unfunded fee from UTAP, capped up to $250/year and for members aged 40 and above, capped up to $500/year.</p>" +
        `<p><a class="wsq-portal-btn wsq-portal-btn--utap" href="https://utap.ntuc.org.sg/onlineClaim" target="_blank" ${btn("#9333ea")}>Submit UTAP Claim</a></p>`,
      "PSEA",
    ],
    [
      "PSEA",
      "<h3>PSEA</h3><p>Eligible Singapore Citizens can use their PSEA funds to offset course fee payable after funding.</p>" +
        `<p><a class="wsq-portal-btn wsq-portal-btn--psea" href="https://courses.myskillsfuture.gov.sg/courses/${encodeURIComponent(sku)}" title="Check PSEA Eligibility (course code: ${esc(sku)})" target="_blank" ${btn("#16a34a")}>Check PSEA Eligibility</a></p>` +
        "<ul><li>Scroll down to &ldquo;Keyword Tags&rdquo; to verify for PSEA eligibility.</li><li>If there is &ldquo;PSEA&rdquo; under keyword tags, the course is eligible for PSEA.</li></ul>" +
        "<p>Once you are eligible for PSEA, please download and fill up the PSEA Withdrawal Form, then submit the completed form to us:</p>" +
        `<p><a class="wsq-portal-btn wsq-portal-btn--psea-outline" href="https://www.moe.gov.sg/api/media/94b3eeb8-ceed-47e3-9f58-921b33970c9a/psea-ad-hoc-withdrawal-form.pdf" target="_blank" style="display: inline-block; padding: 6px 16px; background: #ffffff; color: #16a34a; font-weight: 600; border-radius: 6px; text-decoration: none; border: 2px solid #16a34a; margin-right: 8px;">PSEA Withdrawal Form</a>` +
        `<a class="wsq-portal-btn wsq-portal-btn--psea" href="/psea-submission/?course=${encodeURIComponent(sku)}" ${btn("#16a34a")}>Submit PSEA Form</a></p>`,
      "",
    ],
  ];
  for (const [badge, html, before] of fallbacks) {
    if (!badges.includes(badge)) continue;
    const low = h.toLowerCase();
    if (low.includes(`>${badge.toLowerCase()}<`) || low.includes(`>${badge.toLowerCase()} `)) continue;
    const anchor = before ? new RegExp(`<h[1-6][^>]*>${WS}*${before}\\b`, "iu").exec(h) : null;
    h = anchor ? h.slice(0, anchor.index) + html + h.slice(anchor.index) : h + html;
  }

  h = h.replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>([\s\S]*?)(?=<h[1-6]|$)/giu, (_m, title: string, body: string) => {
    const t = stripTags(title).trim();
    if (!t) return body.trim();
    const slug =
      /\(([A-Z]{2,6})\)/u.exec(t)?.[1].toLowerCase() ??
      /^([A-Z]{2,6})\b/u.exec(t)?.[1].toLowerCase() ??
      t.toLowerCase().replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "");
    if (!slug) return body.trim();
    return `<div class="wsq-sub wsq-sub--${slug}"><div class="wsq-sub__title">${esc(t)}</div><div class="wsq-sub__body">${body.trim()}</div></div>`;
  });
  return h.trim();
}

/** view.phtml section (4): "TSC Title" / "TSC Code" pulled from the Skills Framework body. */
function parseSkillsFramework(raw: string) {
  if (!raw) return { title: "", code: "" };
  const hay = decode(stripTags(raw)).replace(/[\u00A0\u2007\u202F]/gu, " ").replace(/\s+/gu, " ").trim();
  let code = "";
  let codeFull = "";
  let m = /([A-Z]{2,}(?:-[A-Z][A-Z0-9]*)+(?:[-.][0-9][0-9.\-]*)?)\s+(T(?:SC)?)\b/u.exec(hay);
  if (m) {
    code = m[1].trim();
    codeFull = m[0];
  } else if ((m = /([A-Z]{2,}(?:-[A-Z][A-Z0-9]*)+(?:[-.][0-9][0-9.\-]*))/u.exec(hay))) {
    code = m[1].trim();
    codeFull = m[0];
  }
  let t = hay;
  if (codeFull) t = t.replace(new RegExp(`\\s*${codeFull.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`, "u"), " ");
  t = t.replace(/^.*?follows\s+the\s+guideline\s+of\s+/iu, "").replace(/\s+under\s+.*?Skills\s+Framework\s*\.?\s*$/iu, "");
  return { title: t.replace(/^[\s:\u2013\u2014-]+/u, "").trim(), code };
}

/** MMD_CourseImage_Helper_Data::getAtcPartners (Edit Course -> ATC checkboxes). */
const ATC: Record<string, { label: string; html: string }> = {
  microsoft_lp: { label: "Microsoft Learning Partner", html: "<p>We are an <strong>Authorised Microsoft Learning Partner (Org ID: 5238476)</strong>. To get the official Microsoft certification, please register your certification exam at a Pearson VUE test center.</p>" },
  comptia_adp: { label: "CompTIA Authorised Delivery Partner", html: "<p>We are an <strong>Authorised CompTIA Delivery Partner</strong>. To get the official CompTIA certification, please register your certification exam at a Pearson VUE test center.</p>" },
  linux_foundation_atp: { label: "Linux Foundation Authorised Training Partner", html: "<p>We are a <strong>Linux Foundation Authorised Training Partner</strong>. To get the official Linux Foundation certification, please register your certification exam on the Linux Foundation training portal.</p>" },
  autodesk_atc: { label: "Autodesk Authorised Training Center", html: "<p>We are an <strong>Autodesk Authorised Training Center (ATC)</strong>. To get the official Autodesk certification, please register your certification exam at a Pearson VUE test center.</p>" },
  pearson_vue_atp: { label: "Pearson VUE Authorised Training Partner", html: "<p>We are a <strong>Pearson VUE Authorised Training Partner</strong>. Our courses prepare you for certification exams delivered through the Pearson VUE network.</p>" },
  pearson_vue_test_center: { label: "Pearson VUE Authorised Test Center", html: "<p>We are a <strong>Pearson VUE Authorised Test Center</strong>. You can register and sit your proctored certification exam right at our training center.</p>" },
  kryterion_atc: { label: "Kryterion Authorized Testing Center", html: "<p>We are a <strong>Kryterion Authorized Testing Center</strong>. You can register and sit your proctored Kryterion certification exam at our training center.</p>" },
  psi_atc: { label: "PSI Authorized Testing Center", html: "<p>We are a <strong>PSI Authorized Testing Center</strong>. You can register and sit your proctored PSI certification exam at our training center.</p>" },
  claude_partner_network: { label: "Claude Partner Network", html: "<p>We are a member of the <strong>Claude Partner Network</strong>. Our Claude certification exam prep courses prepare you for the official Claude certification exams from Anthropic.</p>" },
};

/** MMD_LessonQuiz_Helper_Data::publicOutline: no Lesson JSON, no asset lines (links/videos/quizzes). */
export function publicOutline(html: string) {
  return html
    .replace(/<!--\s*LSN_DATA:[\s\S]*?-->\s*/g, "")
    .replace(/\s*<li>(?:(?!<\/li>)[\s\S])*?<em>\[(?:Web|Document|YouTube|Activity|Quiz)\]<\/em>\s*<\/li>/gi, "")
    .replace(/<ul>\s*<\/ul>\s*/gi, "");
}

/** description.phtml's inline script, done server-side: <p><strong>Topic</strong></p> -> <h3 class="course-topic-h3">. */
export function promoteTopics(html: string) {
  return html
    .replace(/<p\b[^>]*>\s*<strong>([\s\S]*?)<\/strong>\s*<\/p>/gi, (m, inner: string) =>
      stripTags(inner).trim() ? `<h3 class="course-topic-h3">${inner}</h3>` : m,
    )
    .replace(/<h3(?![^>]*course-topic-h3)([^>]*)>/gi, (_m, attrs: string) =>
      /class="/i.test(attrs) ? `<h3${attrs.replace(/class="/i, 'class="course-topic-h3 ')}>` : `<h3 class="course-topic-h3"${attrs}>`,
    );
}

type Card = { kind: string; title: string; html: string };

export type CoursePageInput = {
  id: number;
  sku: string;
  name: string;
  price: number | null;
  shortDescription: string; // directives already processed
  badges: string[];
  attrs: Record<string, any>;
  optionTitles: string[];
};

/** Everything view.phtml decides for the SG store, as data for the React page. */
export async function buildCoursePage(c: CoursePageInput) {
  const sku = c.sku;
  const section = (code: string) => cmsBlock(`course_${sku}_${code}`);
  const isNoFunding = NO_FUNDING_SKUS.includes(sku);
  const isSgWsq = /^TGS-/i.test(sku);
  const isNonWsqSg = /^C/i.test(sku);
  const showOptionsOnly = isNonWsqSg || isNoFunding;
  const isCaslName = /^CASL/i.test(c.name.trim());
  let desc = c.shortDescription;

  // (0) Prerequisite card: C<digit> and TGS- courses, per-course block only.
  const prerequisite = /^(C\d|TGS-)/i.test(sku) ? await section("prerequisite") : "";

  // (1) Funding narrative.
  let inner = isSgWsq ? wsqFundingCard(sku, c.badges) : await section("funding_and_grant");
  let hasWsq = inner !== "";
  if (desc) {
    const wrapper = /<div\b[^>]*border-radius\s*:[^>]*>([\s\S]*?)<\/div>/giu;
    const heading = new RegExp(
      `<h[1-6][^>]*>${WS}*(?:WSQ${WS}+Funding|Funding${WS}+and${WS}+Grant${WS}+Applications?)${WS}*</h[1-6]>([\\s\\S]*?)(?=<h[12]\\b|$)`,
      "giu",
    );
    const wrappers = [...desc.matchAll(wrapper)];
    if (wrappers.length) {
      if (!hasWsq && !isSgWsq) {
        hasWsq = true;
        inner = wrappers.map((w) => w[1]).join("").trim();
      }
      desc = desc.replace(wrapper, "");
    } else {
      const hm = new RegExp(heading.source, "iu").exec(desc);
      if (hm) {
        if (!hasWsq && !isSgWsq) {
          hasWsq = true;
          inner = hm[1];
        }
        desc = desc.replace(heading, "");
      }
    }
  }
  let narrative = hasWsq ? processNarrative(inner, showOptionsOnly, c.badges, sku) : "";
  if (isNoFunding) {
    hasWsq = true;
    narrative = "<p>No funding is available for this course.</p>";
  }

  // (2) Learning Outcomes (SG WSQ only).
  let lo: string;
  [lo, desc] = extractSection(`Learning${WS}+Outcomes`, desc);
  let learningOutcomes = (await section("learning_outcomes")) || lo;
  if (!isSgWsq) learningOutcomes = "";

  // (3) Course Brochure: SG courses use the published courseware brochure link only.
  let br: string;
  [br, desc] = extractSection(`Course${WS}+Brochure`, desc);
  let brochureHtml = (await section("brochure")) || br;
  let brochureUrl = "";
  if (isSgWsq || isNonWsqSg) {
    const [row] = await q<any>("SELECT brochure_link FROM course_courseware WHERE product_id = ? LIMIT 1", [c.id]);
    const link = String(row?.brochure_link ?? "").trim();
    brochureUrl = /^https:\/\//i.test(link) ? link : "";
    if (!brochureUrl) brochureHtml = "";
  }

  // (4) Skills Framework / (4a) CASL Skills.
  let sf: string;
  [sf, desc] = extractSection(`Skills${WS}+Framework`, desc);
  const skills = parseSkillsFramework((await section("skills_framework")) || sf);
  const caslSkills = isCaslName ? await section("casl_skills") : "";

  // (5) Certification: per-course block, else the SKU-keyed fallback.
  [, desc] = extractSection("(?:Certifications?|Certificate)", desc);
  let certification = await section("certification");
  if (!certification) {
    const isWsqCert = !isCaslName && isSgWsq;
    certification =
      '<ul class="cert-bullets"><li><strong>Certificate of Achievement from Tertiary Infotech Academy Pte Ltd</strong> - Upon meeting at least 75% attendance and passing the assessment(s), participants will receive a Certificate of Achievement from Tertiary Infotech Academy Pte Ltd.</li>' +
      (isWsqCert
        ? "<li><strong>OpenCerts from SkillsFuture Singapore</strong> - After passing the assessment(s) and achieving at least 75% attendance, participants will receive a OpenCert (aka Statement of Achievement) from SkillsFuture Singapore, certifying that they have achieved the Competency Standard(s) in the above Skills Framework.</li>"
        : "") +
      "</ul>";
  }

  // (4b) About IBF Certification, (4c) Complimentary Exam Voucher.
  let ibf: string;
  [ibf, desc] = extractSection(`About${WS}+IBF${WS}+Certifications?`, desc);
  const aboutIbf = (await section("about_ibf_certification")) || ibf;
  const examVoucher = await section("exam_voucher");

  if (isNoFunding) desc = desc.replace(/(<p\b[^>]*>\s*)WSQ\s+/iu, "$1").replace(/^\s*WSQ\s+/iu, "");

  // Free Practice Exams: course under the certification-exam-prep tree, or a vendor blurb was removed.
  let practice = await inCertPrepTree(c.id);
  const before = desc;
  desc = desc
    .replace(/<h[1-6][^>]*>\s*(?:<span[^>]*>\s*)?We\s+are\s+Authori[sz]ed\s+CompTIA\s+Delivery\s+Partner\.?\s*(?:<\/span>\s*)?<\/h[1-6]>(?:\s*<p[^>]*>(?:\s|&nbsp;|<span[^>]*>|<\/span>|<br\s*\/?>)*<\/p>)*/gi, "")
    .replace(/<h[1-6][^>]*>\s*Microsoft\s+Learning\s+Partner\s*<\/h[1-6]>\s*<p[^>]*>[\s\S]*?<\/p>/gi, "")
    .replace(/<p[^>]*>(?:(?!<\/p>)[\s\S])*?Authori[sz]ed(?:(?!<\/p>)[\s\S])*?Microsoft\s+Learning\s+Partner(?:(?!<\/p>)[\s\S])*?<\/p>/gi, "")
    .replace(/<p[^>]*>\s*<strong>\s*We\s+are\s+Pearson\s+Vue\s+Authori[sz]ed\s+Training\s+Partner\.?\s*<\/strong>\s*<\/p>/gi, "")
    .replace(/<h[1-6][^>]*>\s*Certification\s+Exam\s+at\s+Pearson\s+Vue\s*<\/h[1-6]>(?:\s*<p\b[^>]*>[\s\S]*?<\/p>)*/gi, "")
    .replace(/<h[1-6][^>]*>\s*Register\s+for\s+Google\s+Cloud\s+Certification\s*<\/h[1-6]>(?:\s*<p\b[^>]*>[\s\S]*?<\/p>)*/gi, "");
  if (!/Exam Voucher/i.test(c.name)) {
    desc = desc.replace(/<h[1-6][^>]*>[^<]*Exam\s+Voucher[^<]*<\/h[1-6]>(?:\s*<p\b[^>]*>[\s\S]*?<\/p>)*/gi, "");
  }
  practice = practice || desc !== before;
  const whyTake = await section("why_take");
  if (whyTake.includes("why-tile--practice")) practice = false;
  const practiceExams = practice
    ? (await section("practice_exams")) ||
      '<p>Get exam-ready on our <strong>Practice Exam Portal</strong> &mdash; train in realistic <strong>Practice Mode</strong> and timed <strong>Exam Mode</strong>, then retake them as many times as you like before the real exam.</p>' +
        '<p><a class="practice-exam-cta" href="https://exams.tertiaryinfotech.com/" target="_blank" rel="noopener">Start Practising &rarr;</a></p>'
    : "";

  // (5c) Autodesk ATC remark stripped; (5d) ATC cards from atc_partners; certification-exam venue card.
  desc = desc
    .replace(/<h[1-6][^>]*>\s*Autodesk\s+ATC\s*<\/h[1-6]>(?:\s*<p\b[^>]*>[\s\S]*?<\/p>)*/gi, "")
    .replace(/<p[^>]*>(?:(?!<\/p>)[\s\S])*?We\s+are(?:(?!<\/p>)[\s\S])*?Autodesk\s+Authori[sz]ed\s+Training\s+Cent(?:er|re)(?:(?!<\/p>)[\s\S])*?<\/p>/gi, "")
    .replace(/<p[^>]*>(?:(?!<\/p>)[\s\S])*?<img[^>]*autodesk-atc[^>]*>(?:(?!<\/p>)[\s\S])*?<\/p>/gi, "");
  const atcKeys = String(c.attrs.atc_partners ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const atcCards: Card[] = Object.keys(ATC)
    .filter((k) => atcKeys.includes(k))
    .map((k) => ({ kind: "atc", title: ATC[k].label, html: ATC[k].html }));
  const certExam = await section("certification_exam");

  // (6) Funding and Grant card (non-WSQ products whose narrative did not consume the block).
  let fg: string;
  [fg, desc] = extractSection(`Funding${WS}+(?:and|&amp;|&)${WS}+Grant`, desc);
  const fundingAndGrant = hasWsq || isSgWsq ? "" : (await section("funding_and_grant")) || fg;

  // (6b) Funding Validity.
  let fundingValidity = await section("funding_validity");
  if (!fundingValidity && isSgWsq && c.attrs.news_from_date && c.attrs.news_to_date) {
    // PHP date('j M Y'); mysql2 returns DATETIME columns as Date objects (local time).
    const d = (v: Date | string) =>
      (v instanceof Date ? v : new Date(String(v).replace(" ", "T"))).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    fundingValidity = `<p>Funding for this course is valid from <strong>${d(c.attrs.news_from_date)}</strong> to <strong>${d(c.attrs.news_to_date)}</strong>. Register and complete the course within this period to qualify for funding support.</p>`;
  }

  // Left column, in view.phtml order.
  const left: Card[] = [];
  if (caslSkills && !isNoFunding) left.push({ kind: "skills", title: "CASL Skills", html: caslSkills });
  if (fundingValidity) left.push({ kind: "funding-validity", title: "Funding Validity", html: fundingValidity });
  if (learningOutcomes) left.push({ kind: "learning", title: "Learning Outcomes", html: learningOutcomes });
  if (prerequisite) left.push({ kind: "prerequisite", title: "Prerequisite", html: prerequisite });
  if (certification) left.push({ kind: "certification", title: "Certification", html: certification });
  left.push(...atcCards);
  if (certExam) left.push({ kind: "cert-exam", title: "Certification Exam", html: certExam });
  if (aboutIbf) left.push({ kind: "ibf", title: "About IBF Certification", html: aboutIbf });
  if (examVoucher) left.push({ kind: "voucher", title: "Complimentary Exam Voucher", html: examVoucher });
  const additionalInfo = await cmsBlock("grant");
  if (additionalInfo) left.push({ kind: "extra", title: "Additional Information", html: additionalInfo });

  // Fee tiles (SG GST 9%, baseline 50%, MCES 70%) unless "Funding Options" only.
  const price = c.price ?? 0;
  const gst = price * 0.09;
  const fee = hasWsq && !showOptionsOnly
    ? {
        full: price,
        gst,
        baseline: price * 0.5 + gst,
        mces: !isSgWsq || c.badges.includes("MCES") ? price * 0.3 + gst : null,
      }
    : null;

  return {
    displayName: isNoFunding ? c.name.replace(/^WSQ\s*-\s*/i, "") : c.name,
    popular: Number(c.attrs.course_popular) === 1,
    seriesBadge: String(c.attrs.course_series_badge ?? "").trim(),
    about: desc.trim(),
    practiceExams,
    whyTake: /^C\d/i.test(sku) ? { custom: whyTake } : null,
    aiSubscription: c.badges.includes("Free AI Subscription"),
    funding: hasWsq
      ? { title: showOptionsOnly ? "Funding Options" : isCaslName ? "CASL Funding" : "WSQ Funding", fee, narrative }
      : null,
    fundingAndGrant,
    skills: !caslSkills && (skills.title || skills.code) && !isNoFunding ? skills : null,
    brochure: brochureUrl || brochureHtml ? { url: brochureUrl, html: brochureHtml } : null,
    left,
    venue: await cmsBlock(sku === "TGS-2025053916" ? "sg_venue_address_hydroponics" : "sg_venue_address"),
    fundingPill: !isNoFunding && c.optionTitles.some((t) => /Funding Eligibility/i.test(t)),
    side: [
      String(c.attrs.additional_note ?? "").trim() && {
        kind: "note",
        title: "Additional Note",
        html: esc(String(c.attrs.additional_note).trim()).replace(/\r?\n/g, "<br>\n"),
      },
      { kind: "support", title: "Post-Course Support", html: await cmsBlock("post_course_support") },
      { kind: "policy", title: "Cancellation & Reschedule Policy", html: await cmsBlock("course_cancellation_policy") },
    ].filter((x): x is Card => !!x && !!x.html),
  };
}

/** Is the course in the certification-exam-prep category tree (url_key, same on every site)? */
async function inCertPrepTree(productId: number) {
  const [root] = await q<any>(
    `SELECT v.entity_id, e.path FROM catalog_category_entity_varchar v JOIN catalog_category_entity e ON e.entity_id = v.entity_id
      WHERE v.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 3 AND attribute_code = 'url_key')
        AND v.value = 'certification-exam-prep-courses' LIMIT 1`,
  );
  if (!root) return false;
  const [hit] = await q<any>(
    `SELECT 1 FROM catalog_category_product cp JOIN catalog_category_entity e ON e.entity_id = cp.category_id
      WHERE cp.product_id = ? AND (e.entity_id = ? OR e.path LIKE ?) LIMIT 1`,
    [productId, root.entity_id, `${root.path}/%`],
  );
  return !!hit;
}

/** view/trainers.phtml: account-managed trainer list when configured, else the trainerprofile blob. */
export async function trainers(productId: number, blob: string) {
  const legacy: { name: string; blob: string; own: boolean; email: string }[] = [];
  if (blob.trim()) {
    const parts = blob.split(/(<strong[^>]*>[\s\S]*?<\/strong>)/i);
    for (let i = 1; i < parts.length; i += 2) {
      let name = decode(stripTags(parts[i])).replace(/^\s*ACTA\s+/i, "").replace(/[\s:\u2013\u2014\-\u00A0]+$/u, "").trim();
      if (!name || name.length > 60) continue;
      if (/(course|training|framework|profile|assessment|topic|http|@|learning outcome)/i.test(name)) continue;
      legacy.push({ name, blob: parts[i + 1] ?? "", own: /^<strong[^>]*\bdata-course-bio\b/i.test(parts[i]), email: "" });
    }
    if (!legacy.length && stripTags(blob).trim()) {
      const plain = decode(stripTags(blob)).trim();
      let name =
        /^\s*(\p{Lu}[\p{L}.\u2019'\-]+(?:\s+\p{Lu}[\p{L}.\u2019'\-]+){0,2})\s+(?:is|are|has|have|graduated|holds|brings|obtained|works|worked|started|founded|founder|received|earned|completed)\b/u.exec(plain)?.[1] ??
        (/title="([^"]*?)\s*Trainer"/i.exec(blob)?.[1] ? `${/title="([^"]*?)\s*Trainer"/i.exec(blob)![1].trim()} Trainer` : "");
      if (!name || name.length > 60) name = "Course Trainer";
      legacy.push({ name, blob, own: false, email: "" });
    }
  }

  let list = legacy;
  const accounts = await q<any>(
    `SELECT TRIM(CONCAT(COALESCE(u.firstname,''),' ',COALESCE(u.lastname,''))) AS name, u.email, pt.show_on_storefront
       FROM mmd_product_trainer pt JOIN admin_user u ON u.user_id = pt.user_id
      WHERE pt.product_id = ? ORDER BY pt.sort_order ASC, name ASC`,
    [productId],
  );
  if (accounts.some((a) => a.show_on_storefront !== null)) {
    const norm = (n: string) => n.trim().replace(/^(?:dr\.?|mr\.?|ms\.?|mrs\.?)\s+/iu, "").replace(/\s+/gu, " ").toLowerCase();
    list = [];
    for (const a of accounts) {
      if (Number(a.show_on_storefront) !== 1) continue;
      const an = norm(a.name || a.email);
      const hit = legacy.find((l) => {
        const ln = norm(l.name);
        return an === ln || an.startsWith(ln + " ") || ln.startsWith(an + " ");
      });
      list.push({ ...(hit ?? { name: a.name || a.email, blob: "", own: false }), email: a.email });
    }
  }

  const seen = new Set<string>();
  const out: { name: string; initials: string; html: string }[] = [];
  for (const t of list) {
    const key = t.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    // Bio: the Trainer Profile page (courses_trainers) unless the blob is course-specific.
    let html = "";
    if (!t.own) {
      const [p] = await q<any>(
        `SELECT description FROM courses_trainers
          WHERE (LOWER(TRIM(title)) = LOWER(TRIM(?)) OR (? <> '' AND LOWER(TRIM(email)) = LOWER(TRIM(?)))) AND status = 1
            AND description IS NOT NULL AND TRIM(description) <> '' ORDER BY trainers_id ASC LIMIT 1`,
        [t.name, t.email, t.email],
      );
      if (p && stripTags(p.description).trim()) html = p.description;
    }
    if (!html) {
      const text = decode(stripTags(t.blob)).trim().replace(/^[\s:\u2013\u2014\-\u00A0]+/u, "");
      html = text
        ? `<p>${esc(text).replace(/https?:\/\/[^\s<]+?(?=[.,;:)]?(?:\s|$))/gu, '<a href="$&" target="_blank" rel="noopener">$&</a>').replace(/\r?\n/g, "<br>\n")}</p>`
        : "<p><em>Profile coming soon.</em></p>";
    }
    const parts = t.name.trim().split(/\s+/u);
    const initials = ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
    out.push({ name: t.name, initials, html });
    if (out.length >= 5) break;
  }
  return out;
}

/** Right column "Related Articles": up to 3 random published posts linked to the course. */
export async function relatedArticles(productId: number) {
  const rows = await q<any>(
    `SELECT p.title, p.url_key, p.hero_image_url FROM mmd_blog_post_product l
       JOIN mmd_blog_post p ON p.post_id = l.post_id AND p.status = 1
      WHERE l.product_id = ? ORDER BY RAND() LIMIT 3`,
    [productId],
  );
  return rows.map((r) => ({ title: decode(String(r.title)), url: `/blog/${r.url_key}`, hero: heroUrl(r.hero_image_url) }));
}
