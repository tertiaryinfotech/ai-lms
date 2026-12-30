// Content of the client's inner pages, copied from advancesafe.com.sg (text, lists and photos, in page order).
export type CmsBlock = ["h2" | "h3" | "h4" | "h5" | "p" | "ul" | "img" | "iframe", string | string[]];
export type CmsPage = { title: string; banner: string; blocks: CmsBlock[] };

export const BLOG_POSTS: { slug: string; title: string; date: string; image: string; excerpt: string }[] = [
 {
  "slug": "post-scaffold-fire-safety-requirements-singapore",
  "title": "Scaffold Fire Safety Requirements Singapore: 2027 Dates",
  "date": "2026-12-22",
  "image": "/images/blog/2026_12_6.png",
  "excerpt": "Scaffold fire safety requirements in Singapore change on two dates under MOM and SCDF’s circular MOM/OSHD/2026-03. From 1 January 2027, a timber scaffold may stay up for three mont"
 },
 {
  "slug": "post-fire-table-top-exercise-singapore",
  "title": "Fire Table-Top Exercise Singapore: 2 a Year, What Counts",
  "date": "2026-12-19",
  "image": "/images/blog/2026_12_5.png",
  "excerpt": "A fire table-top exercise (TTE) is a sit-down walkthrough of an emergency scenario led by your fire safety manager (FSM). Premises that need an FSM must run at least two a year. It"
 },
 {
  "slug": "post-fire-evacuation-drill-singapore",
  "title": "Fire Evacuation Drill Singapore: How Many a Year You Need",
  "date": "2026-12-18",
  "image": "/images/blog/2026_12_4.png",
  "excerpt": "Premises that need a fire safety manager (FSM) must run at least two evacuation drills and two table-top exercises a year. Other premises that need an emergency response plan (ERP)"
 },
 {
  "slug": "post-fire-emergency-plan-vs-erp",
  "title": "Fire Emergency Plan vs ERP Singapore: Which You Need",
  "date": "2026-12-15",
  "image": "/images/blog/2026_12_3.png",
  "excerpt": "The Emergency Response Plan (ERP) now does the job of the old Fire Emergency Plan (FEP) and more. A building on SCDF's list prepares one ERP, not two plans. That matters if a landl"
 },
 {
  "slug": "post-fire-safety-manager-singapore",
  "title": "Fire Safety Manager Singapore: Who Needs One, Part-Time?",
  "date": "2026-12-12",
  "image": "/images/blog/2026_12_2.png",
  "excerpt": "Your building needs a certified fire safety manager (FSM) once it crosses SCDF's lines on size or headcount. The rules do not force you to hire one full-time. Owners and occupiers "
 },
 {
  "slug": "post-fire-warden-training-singapore",
  "title": "Fire Warden Training Singapore: Duties vs FSM Role",
  "date": "2026-12-09",
  "image": "/images/blog/2026_12_1.png",
  "excerpt": "A fire warden clears one floor, counts heads at the assembly area and reports to whoever runs the building's emergency plan. So fire warden training in Singapore works when it teac"
 },
 {
  "slug": "post-bizsafe-level-4-singapore-who-the-wshms-course-is-for",
  "title": "bizSAFE Level 4 Singapore: Who the WSHMS Course Is For",
  "date": "2026-11-23",
  "image": "/images/blog/2026_11_4.png",
  "excerpt": "bizSAFE Level 4 recognises a company whose WSHMS Champion has completed the WSQ Develop a WSHMS Implementation Plan course and whose risk management system has been independently a"
 },
 {
  "slug": "post-bizsafe-star-singapore-the-15-wshms-elements-audited",
  "title": "bizSAFE Star Singapore: The 15 WSHMS Elements Audited",
  "date": "2026-11-22",
  "image": "/images/blog/2026_11_3.png",
  "excerpt": "bizSAFE Star requires two documents, a Risk Management Implementation Audit Report and an accredited ISO 45001:2018 or SS 651:2019 certificate, and its validity follows that certif"
 },
 {
  "slug": "post-bizsafe-level-3-singapore-audit-cost-bca-grade-rules",
  "title": "bizSAFE Level 3 Singapore: Audit, Cost, BCA Grade Rules",
  "date": "2026-11-20",
  "image": "/images/blog/2026_11_2.png",
  "excerpt": "bizSAFE Level 3 is the first level that requires an independent audit, and it is the level BCA names in its Contractors Registration System at grades C1, C2 and across M&E grades L"
 },
 {
  "slug": "post-bizsafe-certification-singapore-all-5-levels-compared",
  "title": "bizSAFE Certification Singapore: All 5 Levels Compared",
  "date": "2026-11-19",
  "image": "/images/blog/2026_11_1.png",
  "excerpt": "bizSAFE runs five levels, and the WSH Council's own documents list sets out exactly what each one requires. Levels 1 and 2 last 6 months and cannot be renewed. Level 3 and above la"
 },
 {
  "slug": "post-bizsafe-star-requirements-the-iso-45001-condition",
  "title": "bizSAFE Star Requirements: The ISO 45001 Condition",
  "date": "2026-09-08",
  "image": "/images/blog/2026_09_6.png",
  "excerpt": "bizSAFE Star requirements in Singapore come down to two documents, and one of them controls everything. The WSH Council's supporting documents list, updated December 2025, asks for"
 },
 {
  "slug": "post-bizsafe-level-3-renewal-start-the-re-audit-6-months-out",
  "title": "bizSAFE Level 3 Renewal: Start the Re-Audit 6 Months Out",
  "date": "2026-09-08",
  "image": "/images/blog/2026_09_5.png",
  "excerpt": "bizSAFE Level 3 renewal in Singapore runs on a 3-year certificate, and the WSH Council asks for the renewal application two months before expiry. Working backwards from that deadli"
 },
 {
  "slug": "post-bizsafe-level-3-certification-singapore-the-2026-audit",
  "title": "bizSAFE Level 3 Certification Singapore: The 2026 Audit",
  "date": "2026-09-08",
  "image": "/images/blog/2026_09_1.png",
  "excerpt": "Companies chasing bizSAFE Level 3 certification in Singapore usually prepare against the wrong document. The WSH Council publishes the exact checklist auditors use, and revision V3"
 },
 {
  "slug": "post-bizsafe-level-3-audit-prep-documents-auditors-want-first",
  "title": "bizSAFE Level 3 Audit Prep: Documents Auditors Want First",
  "date": "2026-09-08",
  "image": "/images/blog/2026_09_2.png",
  "excerpt": "bizSAFE Level 3 audit preparation in Singapore means assembling the evidence a MOM-approved WSH Auditor reviews against the WSH (Risk Management) Regulations, in the order the WSH "
 },
 {
  "slug": "post-bizsafe-level-3-cost-singapore-audit-fee-vs-3-year-spend",
  "title": "bizSAFE Level 3 Cost Singapore: Audit Fee vs 3-Year Spend",
  "date": "2026-09-08",
  "image": "/images/blog/2026_09_3.png",
  "excerpt": "bizSAFE Level 3 cost in Singapore splits into three lines: the training fee for the prerequisite levels, the audit fee paid to an Auditing Organisation, and optional consultancy to"
 },
 {
  "slug": "post-bizsafe-auditor-vs-consultant-why-one-firm-cant-do-both",
  "title": "bizSAFE Auditor vs Consultant: Why One Firm Can't Do Both",
  "date": "2026-09-08",
  "image": "/images/blog/2026_09_4.png",
  "excerpt": "The bizSAFE auditor vs consultant question in Singapore has one answer written into accreditation rules: they are separate roles that one legal entity cannot hold for the same clie"
 },
 {
  "slug": "post-confined-space-risk-assessment-singapore-not-just-hiradc",
  "title": "Confined Space Risk Assessment Singapore: Not Just HIRADC",
  "date": "2026-08-30",
  "image": "/images/blog/2026_08_6.png",
  "excerpt": "A confined space risk assessment in Singapore is not a section of your HIRADC. Regulation 5 makes it a precondition of entry, and most site registers fail that test quietly. MOM re"
 },
 {
  "slug": "post-confined-space-entry-permit-singapore-the-4-legal-items",
  "title": "Confined Space Entry Permit Singapore: The 4 Legal Items",
  "date": "2026-08-29",
  "image": "/images/blog/2026_08_5.png",
  "excerpt": "A confined space entry permit in Singapore is treated as a form to fill. Regulation 9(c) requires four items, and most site permits carry fifteen without anyone knowing which four "
 },
 {
  "slug": "post-confined-space-supervisor-course-singapore-what-you-sign",
  "title": "Confined Space Supervisor Course Singapore: What You Sign",
  "date": "2026-08-28",
  "image": "/images/blog/2026_08_4.png",
  "excerpt": "The confined space supervisor course Singapore employers book is usually treated as an attendance formality. Regulation 11 disagrees. The supervisor applies for the entry permit, a"
 },
 {
  "slug": "post-confined-space-gas-testing-singapore-o2-lel-toxic-limits",
  "title": "Confined Space Gas Testing Singapore: O2, LEL, Toxic Limits",
  "date": "2026-08-27",
  "image": "/images/blog/2026_08_3.png",
  "excerpt": "Confined space gas testing in Singapore fails quietly. The detector reads 10% LEL, the permit gets signed, and nobody checks which gas the instrument was calibrated on. MOM recorde"
 },
 {
  "slug": "post-confined-space-safety-assessor-course-singapore-reg-9b",
  "title": "Confined Space Safety Assessor Course Singapore: Reg 9(b)",
  "date": "2026-08-26",
  "image": "/images/blog/2026_08_2.png",
  "excerpt": "Search interest in the confined space safety assessor course Singapore employers rely on stays high, but the appointment itself carries the legal weight. MOM logged 36 workplace fa"
 },
 {
  "slug": "post-confined-space-safety-assessor-singapore-who-you-need",
  "title": "Confined Space Safety Assessor Singapore: Who You Need",
  "date": "2026-08-25",
  "image": "/images/blog/2026_08_1.png",
  "excerpt": "A confined space safety assessor is the competent person Singapore law requires to confirm a tank, sewer or vessel is safe before anyone enters. MOM recorded 43 workplace fatalitie"
 },
 {
  "slug": "post-banksman-fatality-lessons-singapore-5-incidents-analysed",
  "title": "Banksman Fatality Lessons Singapore: 5 Incidents Analysed",
  "date": "2026-07-28",
  "image": "/images/blog/2026_07_6.png",
  "excerpt": "Banksman fatality lessons in Singapore come from a short, specific record: four workers killed between 2022 and 2025, plus a further incident in May 2026. WSH Council published all"
 },
 {
  "slug": "post-danger-zone-demarcation-construction-singapore-2026-rules",
  "title": "Danger Zone Demarcation Construction Singapore: 2026 Rules",
  "date": "2026-07-25",
  "image": "/images/blog/2026_07_5.png",
  "excerpt": "Danger zone demarcation on Singapore construction sites means physically marking the area around operating plant and vehicles so unauthorised persons stay out. WSH Council made it "
 },
 {
  "slug": "post-vehicular-safety-technology-singapore-worksite-4-compared",
  "title": "Vehicular Safety Technology Singapore Worksite: 4 Compared",
  "date": "2026-07-23",
  "image": "/images/blog/2026_07_4.png",
  "excerpt": "Vehicular safety technology on Singapore worksites covers vehicle-mounted cameras, worker and obstacle detection systems, automated traffic management systems, and traffic mannequi"
 },
 {
  "slug": "post-vehicular-safety-awareness-workshop-singapore-2026-guide",
  "title": "Vehicular Safety Awareness Workshop Singapore 2026 Guide",
  "date": "2026-07-22",
  "image": "/images/blog/2026_07_3.png",
  "excerpt": "A vehicular safety awareness workshop is a short briefing that keeps drivers, banksmen, and traffic controllers sharp on blind spots, reversing hazards, and signalling between form"
 },
 {
  "slug": "post-traffic-management-plan-singapore-worksite-tmp-guide-2026",
  "title": "Traffic Management Plan Singapore Worksite: TMP Guide 2026",
  "date": "2026-07-21",
  "image": "/images/blog/2026_07_2.png",
  "excerpt": "A traffic management plan for a Singapore worksite sets out how vehicles, machinery, and people move around a site without meeting. WSH Council named it the first of seven controls"
 },
 {
  "slug": "post-wsh-council-vehicular-safety-advisory-2026-7-controls",
  "title": "WSH Council Vehicular Safety Advisory 2026: 7 Controls",
  "date": "2026-07-20",
  "image": "/images/blog/2026_07_1.png",
  "excerpt": "The WSH Council vehicular safety advisory published on 12 June 2026 sets out seven risk controls for protecting banksmen and traffic controllers, following four fatalities between "
 },
 {
  "slug": "post-reversing-vehicle-accidents-on-singapore-worksites",
  "title": "Reversing Vehicle Accidents on Singapore Worksites",
  "date": "2026-06-30",
  "image": "/images/blog/2026_06_20-1.png",
  "excerpt": "Reversing vehicle accidents on Singapore worksites follow the country's most common vehicular fatality pattern: a worker on foot struck in the blind spot directly behind a reversin"
 },
 {
  "slug": "post-bcls-vs-cpr-aed-singapore",
  "title": "BCLS vs CPR + AED Singapore: Which Course You Need",
  "date": "2026-06-30",
  "image": "/images/blog/2026_06_23.png",
  "excerpt": "BCLS vs CPR + AED in Singapore comes down to one question: how deep does your workplace's cardiac response need to be? Both are SRFAC-accredited and valid 2 years, but they train d"
 },
 {
  "slug": "post-traffic-control-certification-lapsed-in-singapore",
  "title": "Traffic Control Certification Lapsed in Singapore",
  "date": "2026-06-29",
  "image": "/images/blog/2026_06_Right-Space-Blog-Thumbnail-Hinh-o-trong.png",
  "excerpt": "A traffic control certification that has lapsed in Singapore is one no longer backed by current competency to the LTA Code of Practice, now in its April 2026 edition. There is no s"
 },
 {
  "slug": "post-worksite-traffic-risk-assessment-singapore-2026",
  "title": "Worksite Traffic Risk Assessment Singapore (2026)",
  "date": "2026-06-29",
  "image": "/images/blog/2026_06_17-1-e1796635151579.png",
  "excerpt": "A worksite traffic risk assessment in Singapore is the process of identifying vehicle and machinery hazards, rating the risk, and setting controls before site work begins. It is re"
 },
 {
  "slug": "post-traffic-control-refresher-course-singapore-2026",
  "title": "Traffic Control Refresher Course Singapore (2026)",
  "date": "2026-06-28",
  "image": "/images/blog/2026_06_14-1.png",
  "excerpt": "A traffic control refresher course in Singapore is not a separate product you book. It is retraining to the current LTA Code of Practice, now in its April 2026 edition. Vehicular i"
 },
 {
  "slug": "post-banksman-hand-signals-singapore-the-standard-system",
  "title": "Banksman Hand Signals Singapore: The Standard System",
  "date": "2026-06-27",
  "image": "/images/blog/2026_06_11-1.png",
  "excerpt": "Banksman hand signals in Singapore are the standard gestures a trained signaller uses to guide reversing vehicles, cranes, and heavy machinery when the operator cannot see clearly."
 },
 {
  "slug": "post-worksite-vehicle-safety-singapore",
  "title": "Worksite Vehicle Safety Singapore: The Top Fatality Risk",
  "date": "2026-06-26",
  "image": "/images/blog/2026_06_8-2.png",
  "excerpt": "Worksite vehicle safety in Singapore is no longer a secondary concern. In 2025, vehicular incidents were the leading cause of workplace deaths, 15 of 36 fatalities reported by MOM."
 },
 {
  "slug": "post-bcls-aed-refresher-singapore-renewal-window-lapse-rules",
  "title": "BCLS AED Refresher Singapore: Renewal Window & Lapse Rules",
  "date": "2026-06-26",
  "image": "/images/blog/2026_06_20.png",
  "excerpt": "A BCLS AED refresher in Singapore keeps a healthcare professional's Basic Cardiac Life Support certification valid on its 2-year cycle. Let it lapse past the window and you retake "
 },
 {
  "slug": "post-first-aid-refresher-course-singapore-bcls-vs-ofa-vs-sfa",
  "title": "First Aid Refresher Course Singapore: BCLS vs OFA vs SFA",
  "date": "2026-06-24",
  "image": "/images/blog/2026_06_17.png",
  "excerpt": "A first aid refresher course in Singapore only counts if it matches the exact certificate you already hold. Renew the wrong one and your first aider stays uncertified at audit. Mos"
 },
 {
  "slug": "post-lta-code-of-practice-traffic-control-2026-checklist",
  "title": "LTA Code of Practice Traffic Control: 2026 Checklist",
  "date": "2026-06-20",
  "image": "/images/blog/2026_06_14.png",
  "excerpt": "The LTA Code of Practice for traffic control governs how every Singapore worksite manages public traffic before a single cone goes down. LTA moved to a new April 2026 edition this "
 },
 {
  "slug": "post-banksman-vs-traffic-controller-singapore-which-you-need",
  "title": "Banksman vs Traffic Controller Singapore: Which You Need",
  "date": "2026-06-18",
  "image": "/images/blog/2026_06_11.png",
  "excerpt": "Banksman vs traffic controller in Singapore is a distinction most worksites get wrong, and it shows up at audit. In 2025, vehicular incidents were the leading cause of workplace fa"
 },
 {
  "slug": "post-traffic-control-courses-singapore-by-role",
  "title": "Traffic Control Courses Singapore by Role",
  "date": "2026-06-17",
  "image": "/images/blog/2026_06_8.png",
  "excerpt": "Singapore recorded 43 workplace fatalities in 2024, and vehicular incidents were the leading cause, the Ministry of Manpower reported. The right traffic control course in Singapore"
 },
 {
  "slug": "post-bizsafe-level-2-prerequisites-singapore",
  "title": "bizSAFE Level 2 Prerequisites Singapore: Check Before You Book",
  "date": "2026-04-23",
  "image": "/images/blog/2026_04_22.png",
  "excerpt": "Most companies check bizSAFE Level 2 course dates before they check whether the nominee is actually eligible. The bizSAFE Level 2 prerequisites in Singapore go beyond availability:"
 },
 {
  "slug": "post-bizsafe-level-2-course-for-supervisors-singapore",
  "title": "bizSAFE Level 2 Course for Supervisors Singapore: Who Attends",
  "date": "2026-04-22",
  "image": "/images/blog/2026_04_Blog-5-3.png",
  "excerpt": "The bizSAFE Level 2 course for supervisors in Singapore is meant for one specific role in your company: the Risk Management Champion. That person can be a supervisor, a team leader"
 },
 {
  "slug": "post-child-first-aid-certification-expired-singapore",
  "title": "Child First Aid Certification Expired Singapore: What Next",
  "date": "2026-04-21",
  "image": "/images/blog/2026_04_Blog-4-4.png",
  "excerpt": "A lapsed child first aid certification in Singapore is not a missed deadline you can quietly sort out later. SRFAC applies a strict 3-month window that decides whether you can take"
 },
 {
  "slug": "post-who-needs-child-first-aid-certification-singapore",
  "title": "Who Needs Child First Aid Certification Singapore?",
  "date": "2026-04-20",
  "image": "/images/blog/2026_04_Blog-4.png",
  "excerpt": "Childcare centres in Singapore cannot operate without staff who hold valid child first aid certification. But the requirement is not a blanket rule for every employee. ECDA specifi"
 },
 {
  "slug": "post-fire-watchman-course-singapore",
  "title": "Fire Watchman Course Singapore: Renewal & Retake Guide",
  "date": "2026-04-20",
  "image": "/images/blog/2026_04_Blog-2-2.png",
  "excerpt": "A fire watchman course in Singapore certifies fire watchers and patrollers for four years. Once that window closes, the certification lapses. There is no grace period. This blog wi"
 },
 {
  "slug": "post-workplace-fire-safety-training-singapore",
  "title": "Workplace Fire Safety Training Singapore: Role-Based Guide",
  "date": "2026-04-20",
  "image": "/images/blog/2026_04_Blog-1.png",
  "excerpt": "Most Singapore companies book one fire safety course for the entire office. Everyone sits through the same half-day session regardless of whether they answer phones or operate angl"
 },
 {
  "slug": "post-how-to-claim-skillsfuture-credit-for-safety-course",
  "title": "How to Claim SkillsFuture Credit for Safety Course",
  "date": "2026-03-25",
  "image": "/images/blog/2026_03_unnamed-12.png",
  "excerpt": "If you want to know how to claim SkillsFuture credit for safety course or first aid training, the process must be done correctly from the start. This blog will walk you through who"
 },
 {
  "slug": "post-bizsafe-level-2-certification-services-singapore-2",
  "title": "BizSAFE Level 2 Certification Services Singapore 2026",
  "date": "2026-03-25",
  "image": "/images/blog/2026_03_unnamed.png",
  "excerpt": "Searching for bizSAFE Level 2 certification services Singapore often leads companies into a mix of course pages, consultancy offers, and vague claims about approval. This blog will"
 },
 {
  "slug": "post-bizsafe-level-2-certification-cost-singapore",
  "title": "BizSAFE Level 2 Certification Cost Singapore 2026",
  "date": "2026-03-25",
  "image": "/images/blog/2026_03_unnamed-3.png",
  "excerpt": "If you are comparing bizSAFE Level 2 certification cost Singapore , the biggest mistake is to treat the course fee as the full project cost. This blog will walk you through what co"
 },
 {
  "slug": "post-bizsafe-level-2-safety-consultant-singapore",
  "title": "BizSAFE Level 2 Safety Consultant Singapore Guide",
  "date": "2026-03-25",
  "image": "/images/blog/2026_03_unnamed-6.png",
  "excerpt": "Companies searching for a bizSAFE Level 2 safety consultant Singapore often mix up two very different roles: the course provider and the consultant who helps turn training into wor"
 },
 {
  "slug": "post-skillsfuture-workplace-safety-courses-singapore",
  "title": "SkillsFuture Workplace Safety Courses Singapore 2026",
  "date": "2026-03-25",
  "image": "/images/blog/2026_03_unnamed-9.png",
  "excerpt": "Many people searching for SkillsFuture workplace safety courses Singapore assume any safety course can be paid with credit. That is not how the system works. This blog will walk yo"
 },
 {
  "slug": "post-occupational-first-aid-refresher-singapore-2",
  "title": "Occupational First Aid Refresher Singapore (2026 Renewal Guide)",
  "date": "2026-02-27",
  "image": "/images/blog/2026_02_Blog-1.png",
  "excerpt": "An occupational first aid refresher Singapore is not just a routine renewal. It determines whether your workplace remains compliant under current WSH regulations. This blog will wa"
 },
 {
  "slug": "post-first-aid-course-singapore-2",
  "title": "First Aid Course Singapore: Top 5 Required for Workplaces",
  "date": "2026-02-27",
  "image": "/images/blog/2026_02_unnamed-18.png",
  "excerpt": "Choosing the right first aid course Singapore employers need is not about ticking a box. It affects response time, injury outcomes, and audit defensibility. This blog will walk you"
 },
 {
  "slug": "post-child-first-aid-course-singapore",
  "title": "Child First Aid Course Singapore ECDA Guide 2026",
  "date": "2026-02-27",
  "image": "/images/blog/2026_02_Blog-2-1.png",
  "excerpt": "A child first aid course Singapore is not optional for preschool environments. It is tied directly to ECDA licensing, staff competency, and audit readiness. This blog will walk you"
 },
 {
  "slug": "post-occupational-first-aid-course-singapore-2",
  "title": "Occupational First Aid Course Singapore: Who Needs It and When",
  "date": "2026-02-23",
  "image": "/images/blog/2026_02_unnamed-12.png",
  "excerpt": "Choosing the right occupational first aid course Singapore employers rely on is a compliance decision, not a training preference. This blog will walk you through who needs Occupati"
 },
 {
  "slug": "post-mom-approved-safety-training-centre-singapore",
  "title": "MOM Approved Safety Training Centre Singapore",
  "date": "2026-02-23",
  "image": "/images/blog/2026_02_unnamed-6.png",
  "excerpt": "Searching for a MOM approved safety training centre Singapore employers can trust often leads to confusion about what approval truly covers. This blog will walk you through what MO"
 },
 {
  "slug": "post-workplace-safety-and-health-consultancy-singapore",
  "title": "Top 6 Workplace Safety and Health Consultancies in Singapore",
  "date": "2026-02-23",
  "image": "/images/blog/2026_02_unnamed.png",
  "excerpt": "Choosing a workplace safety and health consultancy Singapore businesses can rely on has become harder in 2026, not easier. Regulatory pressure is tighter, enforcement is sharper, a"
 },
 {
  "slug": "post-workplace-safety-training-singapore",
  "title": "Workplace Safety Training Singapore: Turning HIRADC Into Control",
  "date": "2026-01-30",
  "image": "/images/blog/2026_01_unnamed-15.png",
  "excerpt": "Many companies complete risk assessments but still struggle with incidents. Workplace safety training Singapore only works when it turns identified risks into real controls on the "
 },
 {
  "slug": "post-fire-watchman-course-singapore-when-fire-watch-is-required",
  "title": "Fire Watchman Course Singapore: When Fire Watch Is Required",
  "date": "2026-01-25",
  "image": "/images/blog/2026_01_unnamed-12.png",
  "excerpt": "Fire incidents linked to hot works rarely fail because equipment was missing. They fail because supervision and response were not fit for the risk. A fire watchman course Singapore"
 },
 {
  "slug": "post-fire-watch-training-course-singapore",
  "title": "Fire Watch Training Course Singapore vs Fire Safety Awareness",
  "date": "2026-01-20",
  "image": "/images/blog/2026_01_unnamed-9.png",
  "excerpt": "Choosing the right fire training is not a paperwork decision. A fire watch training course Singapore serves a very different purpose from general awareness training. This blog will"
 },
 {
  "slug": "post-fire-safety-course-singapore-planning-beyond-extinguishers",
  "title": "Fire Safety Course Singapore: Planning Beyond Extinguishers",
  "date": "2026-01-15",
  "image": "/images/blog/2026_01_unnamed-6.png",
  "excerpt": "Fire safety planning in Singapore has moved well beyond wall-mounted extinguishers and exit signs. A modern fire safety course Singapore must prepare people, systems, and response "
 },
 {
  "slug": "post-occupational-first-aid-course-singapore",
  "title": "Occupational First Aid vs CPR AED: Choose the Right Training",
  "date": "2026-01-10",
  "image": "/images/blog/2026_02_unnamed-12.png",
  "excerpt": "When you evaluate workplace safety training, deciding between an occupational first aid course Singapore and focused cardiac response instruction can feel confusing. This blog will"
 },
 {
  "slug": "post-first-aid-course-singapore",
  "title": "First Aid Course Singapore: Smarter Coverage Planning for 2026",
  "date": "2026-01-08",
  "image": "/images/blog/2026_02_Blog-2-1.png",
  "excerpt": "First aid planning in Singapore is no longer about ticking boxes or sending staff for a first aid course Singapore once every few years. This blog will walk you through how compani"
 },
 {
  "slug": "post-workplace-safety-culture-singapore",
  "title": "Workplace Safety Culture Singapore: SME Guide With Case Studies",
  "date": "2025-12-30",
  "image": "/images/blog/2025_12_unnamed-15.png",
  "excerpt": "A strong workplace safety culture in Singapore allows SMEs to operate confidently even with tight manpower and fast-moving schedules. This blog will walk you through how SMEs can b"
 },
 {
  "slug": "post-hiradc-assessment-singapore",
  "title": "HIRADC Assessment Singapore: A Practical Guide",
  "date": "2025-12-30",
  "image": "/images/blog/2025_12_unnamed-9.png",
  "excerpt": "A thorough HIRADC assessment is one of the most practical ways for Singapore workplaces to prevent avoidable injuries. Managers often know the requirement, but not the workflow. Th"
 },
 {
  "slug": "post-safety-audit-singapore",
  "title": "Safety Audit Singapore: Ensuring Compliance Today",
  "date": "2025-12-27",
  "image": "/images/blog/2025_12_unnamed-12.png",
  "excerpt": "A safety audit in Singapore is one of the most important checkpoints for ensuring legal compliance and real workplace safety. This blog will walk you through how to prepare for a s"
 },
 {
  "slug": "post-first-aid-training-requirements-singapore",
  "title": "First Aid Training Requirements Singapore: 2025 Workplace Guide",
  "date": "2025-12-22",
  "image": "/images/blog/2025_12_unnamed-6.png",
  "excerpt": "First aid can feel like “one more thing” on a long compliance checklist, but the law treats it very seriously. If you are trying to understand first aid training requirements in Si"
 },
 {
  "slug": "post-cert-first-aider-course-singapore",
  "title": "CERT First Aider Course Singapore: Skills & Workplace Needs",
  "date": "2025-12-20",
  "image": "/images/blog/2025_12_unnamed-3.png",
  "excerpt": "A CERT First Aider Course in Singapore Can Be A Game Changer - Especially If You're Liable for Workplace Safety"
 },
 {
  "slug": "post-bcls-aed-course-singapore",
  "title": "BCLS AED Course Singapore 2025 Guide for First Responders",
  "date": "2025-12-18",
  "image": "/images/blog/2025_12_unnamed.png",
  "excerpt": "Learning how to respond in a cardiac emergency can literally be the difference between life and death, and a BCLS AED course in Singapore will get you that skill. This blog's going"
 },
 {
  "slug": "post-bizsafe-level-2-risk-management-plan-a-practical-guide",
  "title": "BizSAFE Level 2 Risk Management Plan: A Practical Guide",
  "date": "2025-11-29",
  "image": "/images/blog/2025_11_Blog-4-_-BizSAFE-Level-2-Risk-Management-Plan_-A-Practical-Guide.png",
  "excerpt": "To earn bizSAFE Level 2 , you must develop a risk management plan that meets Singapore’s WSH requirements. This guide shows you how to form the team, identify hazards, assess and c"
 },
 {
  "slug": "post-top-8-workplace-hazards-in-singapore-and-prevention-tips",
  "title": "Top 8 Workplace Hazards in Singapore and Prevention Tips",
  "date": "2025-11-29",
  "image": "/images/blog/2025_11_Blog-5-_-Top-8-Workplace-Hazards-in-Singapore-and-Prevention-Tips.png",
  "excerpt": "Singapore’s overall workplace injury rates have fallen over the past decade, but fatalities rose again in 2024 , largely due to vehicular incidents and falls from height , accordin"
 },
 {
  "slug": "post-first-aid-certificate-renewal-singapore-clear-timeline",
  "title": "First Aid Certificate Renewal Singapore: Clear Timeline",
  "date": "2025-11-27",
  "image": "/images/blog/2025_11_Blog-3-_-First-Aid-Certificate-Renewal-Singapore_-Clear-Timeline.png",
  "excerpt": "If you’ve ever taken a first aid course, you know how empowering it feels to be ready for emergencies. But, that certification doesn’t last forever. Keeping your certificate valid "
 },
 {
  "slug": "post-standard-first-aid-course-singapore-vs-child-first-aid",
  "title": "Standard First Aid Course Singapore vs Child First Aid",
  "date": "2025-11-26",
  "image": "/images/blog/2025_11_Blog-2-_-Standard-First-Aid-Course-Singapore-vs-Child-First-Aid.png",
  "excerpt": "Choosing between a standard first aid course Singapore and a child first aid course Singapore depends on who you serve and the emergencies you’re most likely to face. This guide sh"
 },
 {
  "slug": "post-occupational-first-aid-course-singapore-for-smes-advance-safe",
  "title": "Occupational First Aid Course Singapore for SMEs | Advance Safe",
  "date": "2025-11-19",
  "image": "/images/blog/2025_11_Blog-1-_-Occupational-First-Aid-Course-Singapore-for-SMEs-_-Advance-Safe.png",
  "excerpt": "Every SME in Singapore should have certified first aiders on site. An Occupational First Aid Course in Singapore equips staff to stabilise injuries, comply with WSH rules, and prot"
 },
 {
  "slug": "post-how-to-use-a-fire-extinguisher-a-simple-guide",
  "title": "How to Use a Fire Extinguisher: A Simple Guide for Every Home and Workplace",
  "date": "2025-10-14",
  "image": "/images/blog/2025_10_howtouseafireextinguisher.jpg",
  "excerpt": "What would you do if a small fire broke out in your kitchen or office pantry right now?"
 },
 {
  "slug": "post-risk-management-in-singapore-why-every-sme-needs-to-take-it-seriously",
  "title": "Risk Management in Singapore: Why Every SME Needs to Take It Seriously",
  "date": "2025-10-09",
  "image": "/images/blog/2025_10_workplacesafety_sq.jpg",
  "excerpt": "Workplace safety in Singapore has been under the spotlight, with 17 workplace deaths recorded in the first half of 2025 alone , many caused by vehicular incidents. Behind every sta"
 },
 {
  "slug": "post-why-women-receive-less-cpr-and-why-that-needs-to-change",
  "title": "Why Women Receive Less CPR: And Why That Needs to Change",
  "date": "2025-10-02",
  "image": "/images/blog/2025_10_womencpr_sq.jpg",
  "excerpt": "When someone collapses from sudden cardiac arrest, every second counts. Yet studies show that women are less likely than men to receive bystander CPR , and even when they do, their"
 },
 {
  "slug": "post-serangoon-north-fire-electrical-safety-reminders-for-every-home",
  "title": "Serangoon North Fire: Electrical Safety Reminders for Every Home",
  "date": "2025-09-17",
  "image": "/images/blog/2025_09_electricalsafety_sq.jpg",
  "excerpt": "The recent fire at Blk 502, Serangoon North Avenue 4 is a strong reminder of how dangerous electrical hazards can be. SCDF reported that the blaze started in a bedroom. Several peo"
 },
 {
  "slug": "post-how-the-progressive-wage-model-helps-retail-workers-in-singapore",
  "title": "How the Progressive Wage Model (PWM) Helps Retail Workers in Singapore",
  "date": "2025-09-03",
  "image": "/images/blog/2025_09_retailbags.jpg",
  "excerpt": "The Progressive Wage Model (PWM) is changing the way retail workers in Singapore are paid. It makes sure that workers get fair wages and also have clear career paths to grow in the"
 },
 {
  "slug": "post-pwm-in-retail-dont-miss-out-on-wage-benefits",
  "title": "PWM in Retail: Don’t Miss Out on Wage Benefits",
  "date": "2025-08-12",
  "image": "/images/blog/2025_08_retail-cashier.png",
  "excerpt": "As of August 11, 2025, the Ministry of Manpower (MOM) has accepted the Tripartite Cluster for Retail (TCR)'s recommendations on the Retail Progressive Wage Model (PWM) . This inclu"
 },
 {
  "slug": "post-traffic-control-tips-how-to-prevent-5-costly-worksite-mistakes",
  "title": "Traffic Control Tips: How to Prevent 5 Costly Worksite Mistakes",
  "date": "2025-05-21",
  "image": "/images/blog/2025_05_Blog-Images-SQUARE-47.jpg",
  "excerpt": "As a supervisor, poor traffic management can lead to serious accidents, legal violations, and costly delays. Traffic control is more than just cones and signs. you play a critical "
 },
 {
  "slug": "post-office-fires-emergency-6-life-saving-steps",
  "title": "Office Fires Emergency: 6 Life-Saving Steps",
  "date": "2025-05-20",
  "image": "/images/blog/2025_05_Blog-Images-SQUARE-46.jpg",
  "excerpt": "Office fires are rare, but when they happen — whether from electrical faults, pantry mishaps, or overloaded sockets — the consequences can escalate fast. In high-rise buildings acr"
 },
 {
  "slug": "post-fatigue-management-in-singapores-workplace",
  "title": "Fatigue Management in Singapore’s Workplace",
  "date": "2025-05-15",
  "image": "/images/blog/2025_05_Blog-Images-SQUARE-45.jpg",
  "excerpt": "Singapore’s fast-paced work environment — whether in construction, manufacturing, warehousing, or transport — can lead to one unnoticed hidden: fatigue ."
 },
 {
  "slug": "post-cardiac-arrest-in-singapore-what-to-do-when-someone-collapses",
  "title": "Cardiac Arrest in Singapore: What to Do When Someone Collapses",
  "date": "2025-05-13",
  "image": "/images/blog/2025_05_Blog-Images-SQUARE-44.jpg",
  "excerpt": "Cardiac arrest is a critical emergency — the person’s heart stops beating effectively, and every second counts. Such incidents can happen anywhere around Singapore: MRT stations, h"
 },
 {
  "slug": "post-8-essential-steps-for-managing-workplace-hazards-in-singapore",
  "title": "8 Essential Steps for Managing Workplace Hazards in Singapore",
  "date": "2025-05-08",
  "image": "/images/blog/2025_05_Blog-Images-SQUARE-41.jpg",
  "excerpt": "While many companies focus on obvious hazards, smaller, hidden risks are just as dangerous. A proactive approach can help you identify these risks before they lead to serious incid"
 },
 {
  "slug": "post-child-choking-a-quick-guide-for-singapore-parents",
  "title": "Child Choking: A Quick Guide for Singapore Parents",
  "date": "2025-05-06",
  "image": "/images/blog/2025_05_Blog-Images-SQUARE-42.jpg",
  "excerpt": "Choking is one of the most frightening emergencies a parent can face. It happens suddenly and can turn serious within seconds. Singaporean children are often cared for by parents, "
 },
 {
  "slug": "post-customer-relationships-in-singapores-digital-era",
  "title": "Customer Relationships in Singapore’s Digital Retail Era",
  "date": "2025-04-30",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-34.jpg",
  "excerpt": "Have you ever thought about how building strong customer relationships can be important in this digital age? As consumers become increasingly tech-savvy and choices expand rapidly,"
 },
 {
  "slug": "post-child-first-aid-for-parents-in-singapore",
  "title": "Child First Aid for Parents in Singapore",
  "date": "2025-04-29",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-33.jpg",
  "excerpt": "Hey mums and dads, have you ever felt that moment of panic when your child falls at the playground, has an allergic reaction to food at the hawker centre, or suddenly starts chokin"
 },
 {
  "slug": "post-power-tools-safety-in-singapore-workplaces-a-practical-guide",
  "title": "Power Tools Safety in Singapore Workplaces: A Practical Guide",
  "date": "2025-04-24",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-31.jpg",
  "excerpt": "Power tools drive productivity in construction, logistics, and facilities maintenance across Singapore. However, without clear precautions, they can cause serious injuries. To help"
 },
 {
  "slug": "post-fire-safety-in-singapore-workplace",
  "title": "Fire Safety in the Singapore Workplace",
  "date": "2025-04-22",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-29.jpg",
  "excerpt": "In densely-populated Singapore, where businesses operate in high-rise towers, commercial units, and industrial spaces, workplace fire prevention is more than good practice—it’s a l"
 },
 {
  "slug": "post-fire-safety-for-every-singaporean-home",
  "title": "Fire Safety for Every Singaporean Home",
  "date": "2025-04-17",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-27.jpg",
  "excerpt": "Fire safety is a vital part of protecting lives and property in Singapore. With many people living in high-rise HDB flats and condos, have you ever thought about being prepared wit"
 },
 {
  "slug": "post-why-traffic-control-certification-matters-in-singapore",
  "title": "Why Traffic Control Certification Matters in Singapore",
  "date": "2025-04-15",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-25.jpg",
  "excerpt": "In construction, safety is everything. And if you're a site supervisor or manager in Singapore, one of the most important things you need to know is how to manage traffic on-site. "
 },
 {
  "slug": "post-boost-customer-retention-proven-strategies-for-retail-success",
  "title": "Boost Customer Retention: Proven Strategies for Retail Success",
  "date": "2025-04-09",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-19.jpg",
  "excerpt": "Discover actionable methods to boost customer retention in the retail industry. Learn how to turn one-time buyers into loyal customers and achieve sustainable growth."
 },
 {
  "slug": "post-ensuring-workplace-safety-in-high-risk-logistics-transportation",
  "title": "Ensuring Workplace Safety in High-Risk Logistics & Transportation",
  "date": "2025-04-08",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-18.jpg",
  "excerpt": "Workplace safety in logistics and transportation is crucial for preventing accidents and maintaining a secure working environment. This is especially important in high-risk areas l"
 },
 {
  "slug": "post-cardiac-emergency-training-cpr-aed-for-healthcare",
  "title": "Cardiac Emergency Training: CPR & AED for Healthcare",
  "date": "2025-04-03",
  "image": "/images/blog/2025_04_Blog-Images-SQUARE-15.jpg",
  "excerpt": "For healthcare workers and caregivers, being ready for emergencies is key. Imagine you are caring for a senior or disabled person, and they suddenly collapse from cardiac arrest. I"
 },
 {
  "slug": "post-hidden-dangers-why-power-tools-safety-training-is-essential",
  "title": "Hidden Dangers: Why Power Tool Safety Training is Essential",
  "date": "2025-04-02",
  "image": "/images/blog/2025_03_Blog-Images-SQUARE-14.jpg",
  "excerpt": "Power tools can be incredibly useful, but are your workers aware of the hidden dangers they pose? Proper training could save lives."
 },
 {
  "slug": "post-protecting-your-retail-business-from-cyber-threats",
  "title": "Cyber Threats in Retail: Key Crisis Management Strategies",
  "date": "2025-03-28",
  "image": "/images/blog/2025_03_Blog-Images-SQUARE-13.jpg",
  "excerpt": "Cyber threats are growing problems for businesses, especially in retail. Whether it’s a product recall, stock shortage, customer safety incident, or data breach, businesses must ha"
 },
 {
  "slug": "post-effective-crisis-management-strategies-for-retailers-in-singapore",
  "title": "Effective Crisis Management Strategies for Retailers in Singapore",
  "date": "2025-03-26",
  "image": "/images/blog/2025_03_Blog-Images-SQUARE-12.jpg",
  "excerpt": "In the dynamic world of retail, unexpected challenges can arise at any moment, making effective crisis management essential for keeping your business successful."
 },
 {
  "slug": "post-how-customer-loyalty-drives-business-growth-in-singapore",
  "title": "How Customer Loyalty Drives Business Growth in Singapore",
  "date": "2025-03-21",
  "image": "/images/blog/2025_03_CLT-.jpg",
  "excerpt": "Loyal customers are essential to a business's growth. Not only do they contribute to steady income, but they also become advocates for your brand, helping to expand your customer b"
 },
 {
  "slug": "post-why-first-aid-certification-is-crucial-for-sports-professionals",
  "title": "Why First Aid Certification is Crucial for Sports Professionals",
  "date": "2025-03-14",
  "image": "/images/blog/2025_03_SFA-square.jpg",
  "excerpt": "In the high-energy world of sports, preparing for emergencies is not just a good idea—it’s essential. First aid certification equips sports professionals with the skills needed to "
 },
 {
  "slug": "post-top-workplace-safety-tips-to-prevent-accidents-in-singapore",
  "title": "Top Workplace Safety Tips to Prevent Accidents in Singapore",
  "date": "2025-03-12",
  "image": "/images/blog/2025_03_bizSAFE-1.jpg",
  "excerpt": "Workplace safety is a critical component of a healthy and productive work environment. In Singapore, where industries range from high-tech manufacturing to bustling service sectors"
 },
 {
  "slug": "post-importance-of-bcls-training-for-caregivers-in-singapore",
  "title": "Importance of BCLS Training for Caregivers in Singapore",
  "date": "2025-03-11",
  "image": "/images/blog/2025_03_Blog-Images-SQUARE-9.jpg",
  "excerpt": "Imagine you're caring for a loved one and suddenly, they collapse. Time is ticking, and every second counts. Would you know what to do? Basic Cardiac Life Support (BCLS) training c"
 },
 {
  "slug": "post-women-making-a-difference-first-aid-heroes-worldwide",
  "title": "Women Making a Difference: First Aid Heroes Worldwide",
  "date": "2025-03-07",
  "image": "/images/blog/2025_03_IWD.jpg",
  "excerpt": "Women around the world have become first aid heroes, saving lives and making a significant impact in their communities."
 },
 {
  "slug": "post-choking-hazards-for-children-in-singapore-how-to-keep-your-kids-safe",
  "title": "Child Choking Hazards: Safety Tips for Singapore Parents",
  "date": "2025-03-04",
  "image": "/images/blog/2025_03_Blog-Images-LANDSCAPE-1.png",
  "excerpt": "Choking hazards are a significant concern for parents and caregivers, especially when you’ve got a curious little one. Kids love to explore their world by putting everything in the"
 },
 {
  "slug": "post-logistics-and-transportation-the-importance-of-safety",
  "title": "Logistics and Transportation: The Importance of Safety",
  "date": "2025-02-13",
  "image": "/images/blog/2025_03_logistic-square.jpg",
  "excerpt": "The logistics and transportation industry is essential to the global economy. It ensures that goods are moved efficiently from point A to point B. However, behind every successful "
 },
 {
  "slug": "post-building-strong-customer-relationships-in-singapore-retail",
  "title": "Building Strong Customer Relationships in Singapore Retail",
  "date": "2025-02-06",
  "image": "/images/blog/2025_03_CRM-square.png",
  "excerpt": "In Singapore’s dynamic retail environment, building lasting customers relationships is essential for business success. Retailers must go beyond simple transactions and focus on fos"
 },
 {
  "slug": "post-the-critical-role-of-first-aid-and-aed-training-in-singapore",
  "title": "First Aid and AED Training: Life-Saving Skills for Emergencies",
  "date": "2025-02-04",
  "image": "/images/blog/2025_03_Blog-Images-SQUARE-1.jpg",
  "excerpt": "Emergencies can strike when you least expect it, whether in a mall, at a workplace, or during outdoor activities. When every second counts, being equipped with first aid and AED tr"
 },
 {
  "slug": "post-essential-child-first-aid-training-for-parents-and-teachers",
  "title": "Child First Aid Training for Singapore Parents and Teachers",
  "date": "2025-01-31",
  "image": "/images/blog/2025_03_CFA-square.jpg",
  "excerpt": "As a parent or teacher in Singapore, keeping children safe is a top priority. Accidents can happen anytime, from minor cuts to life-threatening emergencies. Therefore, knowing how "
 },
 {
  "slug": "post-master-fire-safety-fire-watchman-course-by-advance-safe",
  "title": "Fire Watchman Course: Master Fire Safety Skills for the Workplace",
  "date": "2025-01-27",
  "image": "/images/blog/2025_03_Fire-watchman.jpg",
  "excerpt": "In workplaces where hot works like welding, cutting, or grinding are common, fire risks are an ongoing concern. However, with proper training, these fire hazards can be minimized, "
 },
 {
  "slug": "post-mastering-active-listening-skills-for-retail-success",
  "title": "Active Listening in Retail: How to Win Customers and Build Loyalty",
  "date": "2025-01-25",
  "image": "/images/blog/2025_03_CRM-retail-square.jpg",
  "excerpt": "In Singapore’s fast-paced retail world, outstanding customer service is the key to success—and active listening is a game-changer! When retail staff truly listen to customers, they"
 },
 {
  "slug": "post-chinese-new-year-office-closure",
  "title": "Chinese New Year Office Closure",
  "date": "2025-01-24",
  "image": "/images/blog/2024_12_blog-pic5.jpg",
  "excerpt": "Please be informed that our office will be closed for the Chinese New Year holidays, starting from 9th February and will reopen on 13th February."
 },
 {
  "slug": "post-chinese-new-year-first-aid-tips-for-a-safe-celebration",
  "title": "Chinese New Year First Aid Tips for a Safe Celebration",
  "date": "2025-01-20",
  "image": "/images/blog/2025_03_1st-aid-new-year-square.jpg",
  "excerpt": "Chinese New Year is just around the corner! It’s time for family, feasts, and fun. But amid the excitement, safety should still come first. Whether you’re decorating, cooking, or l"
 },
 {
  "slug": "post-master-basic-traffic-control-with-advance-safe-consultants",
  "title": "Basic Traffic Control Course: Enhance Traffic Safety",
  "date": "2025-01-15",
  "image": "/images/blog/2025_03_traffic-control-square.jpg",
  "excerpt": "In Singapore, roadworks, construction, and events that temporarily affect traffic flow are inevitable. However, with proper management, we can prevent accidents, ensure smooth flow"
 },
 {
  "slug": "post-securing-your-workplace-the-importance-of-risk-management-implementation-in-singapore",
  "title": "Enhance Workplace Safety with Risk Management Training",
  "date": "2025-01-14",
  "image": "/images/blog/2025_03_BS2.jpg",
  "excerpt": "In Singapore, ensuring workplace safety is crucial for protecting employees and complying with regulations. A solid Risk Management (RM) plan can help reduce accidents and create a"
 },
 {
  "slug": "post-building-strong-customer-relationships-in-retail",
  "title": "Building Strong Customer Relationships in Retail",
  "date": "2025-01-10",
  "image": "/images/blog/2025_03_Blog-Images-SQUARE-7.jpg",
  "excerpt": "In Singapore’s competitive retail market, establishing strong customer relationships is vital for long-term business success. Retailers must go beyond simple transactions and focus"
 },
 {
  "slug": "post-the-power-of-customer-relationships-for-business-success",
  "title": "The Power of Customer Relationships for Business Success",
  "date": "2025-01-10",
  "image": "/images/blog/2025_03_customer-relationship-1.jpg",
  "excerpt": "Competition is fierce, and everyone’s vying for the next big thing, so building strong customer relationships is no longer something optional – it's a must ."
 },
 {
  "slug": "post-5-essential-workplace-first-aid-skills-everyone-must-know-in-singapore",
  "title": "5 Essential First Aid Skills Every Employee Should Know",
  "date": "2024-12-31",
  "image": "/images/blog/2025_01_5-Essential-Workplace-1.jpg",
  "excerpt": "As we enter the new year, ensuring a safe workplace is paramount. While not every employee may require formal first aid training, everyone can contribute to providing basic first a"
 },
 {
  "slug": "post-myresponder-app",
  "title": "post-myresponder-app",
  "date": "2024-07-22",
  "image": "/images/blog/2025_01_scdf-1.jpg",
  "excerpt": ""
 },
 {
  "slug": "post-7-characteristics-of-a-good-standard-first-aider-in-singapore",
  "title": "7 Characteristics of a Good Standard First Aider in Singapore",
  "date": "2023-09-01",
  "image": "/images/blog/2024_12_blog-pic10.jpg",
  "excerpt": "A good first aider has a solid understanding of first aid principles and techniques. They are trained in basic life-saving skills, CPR (cardiopulmonary resuscitation), use of AED ("
 }
];
