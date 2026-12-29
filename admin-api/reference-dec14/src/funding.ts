// SG funding content, ported from the PHP site:
//  - wsqFundingCard   <- MMD_CourseImage_Helper_Data::getWsqFundingNarrativeHtml()
//  - courseInfoHtml   <- catalog/product/view/prerequisite.phtml + course_info_funding.phtml
// Both are driven by the course's funding badge tags, exactly like the PHP versions.

const EXT = ' target="_blank" rel="noopener"';
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const btn = (bg: string) =>
  `style="display: inline-block; padding: 8px 18px; background: ${bg}; color: #ffffff; font-weight: 600; border-radius: 6px; text-decoration: none;"`;

const NO_FUNDING_SKUS = ["TGS-2020504243"];

export function wsqFundingCard(sku: string, badges: string[]) {
  if (!sku || !sku.toUpperCase().startsWith("TGS-")) return "";
  if (!badges.includes("WSQ") && !badges.includes("CASL")) return "";
  const has = (b: string) => badges.includes(b);
  const code = encodeURIComponent(sku);
  let html = "";
  if (has("SFEC")) {
    html +=
      "<h3>SkillsFuture Enterprise Credit (SFEC)</h3>" +
      "<p>Eligible companies can use their $10,000 SFEC to cover up to 90% of out-of-pocket course fees for classes ending on or before 30 Nov 2026. A redesigned SFEC starts on 1 Dec 2026.</p>" +
      `<p><a class="wsq-portal-btn" href="https://skillsfuture.gobusiness.gov.sg/course-directory/courses/${code}" target="_blank" ${btn("#0891b2")}>View on SkillsFuture for Business</a></p>`;
  }
  html +=
    "<h3>SkillsFuture Credit (SFC)</h3>" +
    "<p>Eligible Singapore Citizens can use their SFC to offset course fee payable after funding but the $4,000 Additional SFC (Mid-Career Support) cannot be used.</p>" +
    `<p><a class="wsq-portal-btn" href="https://courses.myskillsfuture.gov.sg/courses/${code}" title="SkillsFuture Credit" target="_blank" ${btn("#2563eb")}>Direct Application on SkillsFuture Portal</a></p>`;
  if (has("UTAP")) {
    html +=
      "<h3>UTAP</h3>" +
      "<p>Eligible NTUC members can apply for 50% of the unfunded fee from UTAP, capped up to $250/year and for members aged 40 and above, capped up to $500/year.</p>" +
      `<p><a class="wsq-portal-btn" href="https://utap.ntuc.org.sg/onlineClaim" target="_blank" ${btn("#9333ea")}>Submit UTAP Claim</a></p>`;
  }
  if (has("PSEA")) {
    html +=
      "<h3>PSEA</h3>" +
      "<p>Eligible Singapore Citizens can use their PSEA funds to offset course fee payable after funding.</p>" +
      `<p><a class="wsq-portal-btn" href="https://courses.myskillsfuture.gov.sg/courses/${code}" title="Check PSEA Eligibility (course code: ${esc(sku)})" target="_blank" ${btn("#16a34a")}>Check PSEA Eligibility</a></p>` +
      "<ul><li>Scroll down to &ldquo;Keyword Tags&rdquo; to verify for PSEA eligibility.</li>" +
      "<li>If there is &ldquo;PSEA&rdquo; under keyword tags, the course is eligible for PSEA.</li></ul>" +
      "<p>Once you are eligible for PSEA, please download and fill up the PSEA Withdrawal Form, then submit the completed form to us:</p>" +
      `<p><a class="wsq-portal-btn" href="https://www.moe.gov.sg/api/media/94b3eeb8-ceed-47e3-9f58-921b33970c9a/psea-ad-hoc-withdrawal-form.pdf" target="_blank" style="display: inline-block; padding: 6px 16px; background: #ffffff; color: #16a34a; font-weight: 600; border-radius: 6px; text-decoration: none; border: 2px solid #16a34a; margin-right: 8px;">PSEA Withdrawal Form</a>` +
      `<a class="wsq-portal-btn" href="/psea-submission/?course=${code}" ${btn("#16a34a")}>Submit PSEA Form</a></p>`;
  }
  return html;
}

const RETIRED_SG =
  /promotion code|progressive wage model|\(pwm\)|funding elig|skills ?future (credit )?claim|level-?up|utap|^\s*note:?\s*$|appeal|psea|\bsfec\b|enterprise credit|free ai|training grant|sponsored individuals|hrdf|course fee funding|funding validity/i;

/** Course Info tab: the stored prerequisite blob minus retired sections, plus the standard funding sections. */
export function courseInfoHtml(prerequisite: string, sku: string, badges: string[]) {
  let out = "";
  if (prerequisite) {
    const parts = prerequisite.split(/(<h2\b[^>]*>[\s\S]*?<\/h2>)/i);
    out = parts[0];
    for (let i = 1; i < parts.length; i += 2) {
      const section = parts[i] + (parts[i + 1] ?? "");
      const title = parts[i].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
      const balanced = (section.match(/<div\b/gi) ?? []).length === (section.match(/<\/div>/gi) ?? []).length;
      if (!(RETIRED_SG.test(title) && balanced)) out += section;
    }
  }
  if (sku.toUpperCase().startsWith("TGS-") && !NO_FUNDING_SKUS.includes(sku)) out += fundingSections(sku, badges);
  return out;
}

function fundingSections(sku: string, badges: string[]) {
  const has = (b: string) => badges.includes(b);
  const msf = `https://courses.myskillsfuture.gov.sg/courses/${encodeURIComponent(sku)}`;
  let h = `<h2>Funding Eligibility Criteria</h2>
<h3>Self-sponsored learners (individuals)</h3>
<ul>
<li>Singapore Citizens and Singapore Permanent Residents aged 21 and above.</li>
<li>Up to <strong>50%</strong> course fee funding. Singapore Citizens aged 40 and above receive up to <strong>70%</strong> under the Mid-career Enhanced Subsidy (MCES).</li>
${has("SkillsFuture Credit") ? "<li>Singapore Citizens aged 25 and above can pay the remaining fee with SkillsFuture Credit.</li>" : ""}
</ul>
<h3>Company-sponsored learners</h3>
<ul>
<li>Singapore Citizens and Singapore Permanent Residents who are <strong>direct employees</strong> of the sponsoring company.</li>
<li>Up to <strong>50%</strong> course fee funding, or up to <strong>70%</strong> for employees of SMEs (Enhanced Training Support for SMEs) and for Singapore Citizens aged 40 and above. An SME has no more than 200 employees or an annual turnover of no more than $100 million.</li>
${has("Absentee Payroll") ? "<li>Employers can also claim Absentee Payroll funding for employees who attend during working hours.</li>" : ""}
${has("SFEC") ? "<li>Eligible companies can offset their out-of-pocket fees with SkillsFuture Enterprise Credit (SFEC).</li>" : ""}
</ul>
<h3>Conditions for all funded learners</h3>
<ul>
<li>Attendance is taken digitally with Singpass for every session, including the assessment.</li>
<li>You must complete the course and pass all assessments (assessed as Competent).</li>
<li>If these conditions are not met, the funding is clawed back and the learner or employer pays the full course fee.</li>
<li>9% GST is charged on the full course fee before funding.</li>
<li>Promo and discount codes cannot be used on funded courses.</li>
<li>Any balance after funding can be paid in cash${has("SkillsFuture Credit") ? ", with SkillsFuture Credit" : ""}${has("PSEA") ? ", with PSEA (Singapore Citizens with a PSEA)" : ""}${has("UTAP") ? ", or partly reimbursed by UTAP for NTUC members" : ""}.</li>
</ul>`;
  if (has("SkillsFuture Credit")) {
    h += `<h2>How to Apply SkillsFuture Credit Claim for Individuals</h2>
<p>Singapore Citizens aged 25 and above can use their SkillsFuture Credit (base tier) to pay the course fee after funding. The $4,000 mid-career top-up cannot be used for this course.</p>
<ol>
<li>Register for this course as <strong>self-sponsored</strong> and tell us you will use SkillsFuture Credit. Do not pay the amount you plan to claim.</li>
<li>We email you an invoice showing the course fee after funding.</li>
<li>From 60 days before the course starts, and no later than the course start date, log in to <a href="https://www.myskillsfuture.gov.sg/content/portal/en/career-resources/career-resources/how-to-guides/claim-sfc.html"${EXT}>MySkillsFuture</a> with Singpass and click <strong>Claim credits</strong>.</li>
<li>Click <strong>Submit a Claim</strong> and search for this course by its course code, <a href="${esc(msf)}"${EXT}>${esc(sku)}</a>.</li>
<li>Select your class start date, enter the course fee payable after funding and the amount of credit to claim, then upload the invoice (PDF, JPG or PNG, under 4MB).</li>
<li>Review, accept the terms and click <strong>Agree and Submit</strong>. The credit is paid directly to us; processing can take up to 14 working days.</li>
</ol>
<p><strong>Changing or withdrawing:</strong> cancel the claim on MySkillsFuture at least one day before the course starts. If your class date changes, cancel the claim and submit a new one with the new date.</p>`;
  }
  if (has("SFEC")) {
    h += `<h2>How to Apply SkillsFuture Enterprise Credit (SFEC)</h2>
<p>SFEC helps companies pay for employee training. The current SFEC ends on <strong>30 November 2026</strong>, and a redesigned SFEC starts on 1 December 2026.</p>
<h3>Current SFEC: classes ending on or before 30 November 2026</h3>
<ul>
<li>Eligible companies received a one-off <strong>$10,000</strong> credit, notified by letter to their Corppass administrator. Eligibility generally required at least 3 Singapore Citizen or PR employees and Skills Development Levy contributions.</li>
<li>SFEC covers up to 90% of the company's out-of-pocket course fee after other subsidies.</li>
</ul>
<ol>
<li>Check your company's SFEC eligibility and balance on <a href="https://www.enterprisesg.gov.sg/financial-support/skillsfuture-enterprise-credit"${EXT}>EnterpriseSG</a>.</li>
<li>Register your Singapore Citizen or PR employee for a class that <strong>ends by 30 November 2026</strong>, as <strong>company-sponsored</strong>, and pay the course fee after funding.</li>
<li>Your employee attends and completes the course. We submit the attendance and assessment results to SWDA.</li>
<li>No separate claim is needed. SFEC is calculated automatically once the course fee grant is approved and is paid quarterly to your company's IRAS GIRO or PayNow Corporate account.</li>
</ol>
<p>Any unused balance of the current SFEC expires on 30 November 2026.</p>
<h3>Redesigned SFEC from 1 December 2026</h3>
<p>Companies with at least 3 resident employees receive a fresh $10,000 in an online SFEC wallet that offsets out-of-pocket fees <strong>upfront at enrolment</strong>, instead of reimbursing them afterwards. SWDA has not yet published the support rates and claim steps; see <a href="https://www.ourworkforce.gov.sg/programmes-directory/programme/skillsfuture-enterprise-credit-enhanced"${EXT}>OurWorkforce</a> or our <a href="/sfec.html">SFEC guide</a>.</p>`;
  }
  if (has("UTAP")) {
    h += `<h2>How to Apply UTAP (NTUC Members)</h2>
<p>NTUC members can claim <strong>50% of the unfunded course fee</strong> under the Union Training Assistance Programme (UTAP), capped at <strong>$250 a year</strong> (aged below 40) or <strong>$500 a year</strong> (aged 40 and above). The cap is shared with UTAP claims for AI tool subscriptions.</p>
<p><strong>Eligibility:</strong> you must be an NTUC member paying full membership fees, with your membership paid up before and during the course and when you claim. The course must not be fully paid for by your employer or another source.</p>
<ol>
<li>Make sure your NTUC membership is paid up before the course starts.</li>
<li>Register for this course with us and pay the course fee after funding${has("SkillsFuture Credit") ? " and SkillsFuture Credit" : ""}.</li>
<li>Attend at least 75% of the course and sit all assessments.</li>
<li>Within <strong>6 months</strong> after the course ends, go to the <a href="https://www.ntuc.org.sg/uportal/programmes/union-training-assistance-programme"${EXT}>NTUC U Portal</a>, open UTAP under E-services, log in with Singpass and choose <strong>Course Fee Claim</strong>.</li>
<li>Enter the nett course fee you paid (after all subsidies and SkillsFuture Credit, including GST), and upload your invoice or receipt and your certificate or result slip (PDF, JPG or PNG, up to 5MB each).</li>
<li>NTUC usually pays the claim within 4 weeks of submission.</li>
</ol>
<p>Read more in our <a href="/utap.html">UTAP guide</a>.</p>`;
  }
  if (has("PSEA")) {
    h += `<h2>How to Apply PSEA</h2>
<p>Singapore Citizens with a Post-Secondary Education Account (PSEA), which stays open until around the year you turn 31, can use it to pay the course fee after funding for PSEA-approved courses. You can also use a sibling's PSEA after your own has been used up.</p>
<ol>
<li>Check that this course shows the <strong>PSEA</strong> tag on its <a href="${esc(msf)}"${EXT}>MySkillsFuture page</a>.</li>
<li>Check your PSEA balance on MOE's Student Finance System with Singpass.</li>
<li>Download and complete the <a href="https://www.moe.gov.sg/api/media/94b3eeb8-ceed-47e3-9f58-921b33970c9a/psea-ad-hoc-withdrawal-form.pdf"${EXT}>PSEA withdrawal form</a>, then <a href="/psea-submission/?course=${encodeURIComponent(sku)}">submit it to us</a>.</li>
<li>We submit the withdrawal request to MOE. You (and your sibling, if you are using their account) authorise it in the Student Finance System. Nothing is withdrawn without this authorisation.</li>
<li>MOE pays us directly. If you have already paid, we refund the amount covered by PSEA.</li>
</ol>
<p>More details: <a href="https://www.moe.gov.sg/financial-matters/psea/overview"${EXT}>MOE PSEA overview</a>.</p>`;
  }
  if (has("Free AI Subscription")) {
    h += `<h2>How to Claim the Free AI Tools Subscription</h2>
<p>Singapore Citizens aged 18 and above who complete this course can redeem a <strong>free 6-month subscription</strong> to ChatGPT Plus, Google AI Pro, Manus AI, Microsoft 365 Personal or Singtel AI Pass (six AI tools). The course must end on or after 16 September 2026, and each person can redeem one subscription only, however many eligible courses they take.</p>
<ol>
<li>Optionally, take the AI Ready Quiz on MySkillsFuture to check your AI readiness level.</li>
<li>Enrol in this course, which carries the <strong>Free AI subscription</strong> label on MySkillsFuture.</li>
<li>Attend and successfully complete all course requirements.</li>
<li>Watch for the redemption email from SWDA with the subscription request form (check your spam folder).</li>
<li>Choose your AI tool and submit the form within <strong>60 days</strong> of receiving the email. You cannot change your choice afterwards.</li>
<li>Follow the activation instructions in the confirmation email.</li>
</ol>
<p>Full details: <a href="https://www.myskillsfuture.gov.sg/content/portal/en/career-resources/career-resources/education-career-personal-development/redeem-ai-subscription.html"${EXT}>MySkillsFuture</a> and our <a href="/blog/how-to-claim-free-ai-subscription-singapore-eligibility-steps-courses">claim guide</a>.</p>`;
  }
  h += `<h2>Appeal Process</h2>
<p>If you disagree with an assessment decision, you have the right to appeal.</p>
<ol>
<li>When the assessor gives you feedback, say whether you agree with the outcome. If you agree, you and the assessor sign the Assessment Summary Record; if you disagree, do not sign it.</li>
<li>Discuss the decision with the assessor or the assessment manager first.</li>
<li>If you are still not satisfied, tell the assessor you intend to appeal. The assessor records this in the feedback section of the Assessment Summary Record and informs the assessment manager.</li>
<li>Lodge your appeal within <strong>7 days</strong>, giving your reasons, using the <a href="https://docs.google.com/forms/u/1/d/e/1FAIpQLSf8CcVv_ITUOWE75kV6H7dCaJ5-skqcdfpqSV-Bmn8Pjdx4pg/viewform?usp=send_form"${EXT}>Candidate Appeal Form</a>. The assessor can help you write and lodge it.</li>
<li>An Assessment Appeal Panel reviews the information from you and the assessor and makes a decision. A record of the appeal and its outcome is kept.</li>
<li>You will be told the outcome within <strong>2 weeks</strong> of lodging the appeal. The panel's decision is final.</li>
</ol>`;
  return h;
}
