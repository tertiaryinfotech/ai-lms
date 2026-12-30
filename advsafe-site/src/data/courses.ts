// The 25 courses listed on https://www.advancesafe.com.sg/course_category/workplace-safety-courses/
// (confirmed against the sitemap). Prices and course codes are not published on the source
// site, so they are left out here. Descriptions are not migrated yet.

export type CategorySlug = "first-aid" | "fire-safety" | "traffic-control" | "workplace-safety" | "soft-skills";

export const CATEGORIES: { slug: CategorySlug; name: string; blurb: string }[] = [
  { slug: "first-aid", name: "First Aid", blurb: "Occupational, standard, child and CPR first aid training in Singapore." },
  { slug: "fire-safety", name: "Fire Safety", blurb: "Fire watch and fire safety awareness courses." },
  { slug: "traffic-control", name: "Traffic Control", blurb: "Banksman and traffic control courses for worksite safety." },
  { slug: "workplace-safety", name: "Workplace Safety", blurb: "bizSAFE, confined space and workplace safety and health courses." },
  { slug: "soft-skills", name: "Soft Skills", blurb: "Customer service and retail skills courses." },
];

export type Course = {
  slug: string;
  title: string;
  subtitle: string;
  category: CategorySlug;
  duration: string;
};

export const COURSES: Course[] = [
  { slug: "occupational-first-aid-ofac", title: "Occupational First Aid Course", subtitle: "Workplace Training in Singapore", category: "first-aid", duration: "3 Days" },
  { slug: "occupational-first-aid-refresher-ofac", title: "Occupational First Aid Refresher", subtitle: "First Aid Training in Singapore", category: "first-aid", duration: "2 Days" },
  { slug: "standard-first-aid-sfa", title: "Standard First Aid (NROC) Course", subtitle: "Singapore First Aid Training", category: "first-aid", duration: "2 Days" },
  { slug: "standard-first-aid-refresher-sfa", title: "Standard First Aid (NROC) Refresher Course", subtitle: "Singapore First Aid Training", category: "first-aid", duration: "1.5 Days" },
  { slug: "child-first-aid-cfa", title: "Child First Aid (Asynchronous & Practical)", subtitle: "First Aid Training Singapore", category: "first-aid", duration: "2.5 Days" },
  { slug: "child-first-aid-refresher-cfa", title: "Child First Aid Refresher (Asynchronous & Practical)", subtitle: "First Aid Training Singapore", category: "first-aid", duration: "2 Days" },
  { slug: "basic-cardiac-life-support-bcls", title: "BCLS + AED Course", subtitle: "First Aid Training Singapore", category: "first-aid", duration: "1 Day" },
  { slug: "basic-cardiac-life-support-refresher-bcls", title: "BCLS + AED Refresher Course", subtitle: "First Aid Training Singapore", category: "first-aid", duration: "0.5 Days" },
  { slug: "courses-cert-first-aid-aed-bfa", title: "CERT First Aid + AED Course", subtitle: "Life-Saving Skills in Singapore", category: "first-aid", duration: "1 Day" },
  { slug: "cpr-aed-hands-only", title: "CPR + AED (Hands-Only) Course", subtitle: "Life-Saving Skills in Singapore", category: "first-aid", duration: "0.5 Days" },
  { slug: "confined-space-supervisor-course", title: "Supervise Work in Confined Space Operation in Singapore", subtitle: "", category: "workplace-safety", duration: "3 Days" },
  { slug: "bizsafe-level-4-course-workplace-safety-and-health-management-system", title: "bizSAFE Level 4 Course", subtitle: "WSH Management System Implementation", category: "workplace-safety", duration: "4 Days" },
  { slug: "bizsafe-level-2-develop-risk-management-implementation-plan", title: "bizSAFE Level 2 Course", subtitle: "Risk Management & WSH Compliance", category: "workplace-safety", duration: "2 Days" },
  { slug: "working-safely-around-energised-electrical-systems", title: "Working Safely Around Energised Electrical Systems", subtitle: "", category: "workplace-safety", duration: "1 Day" },
  { slug: "apply-workplace-safety-and-health-in-logistics-and-transportation", title: "Workplace Safety & Health in Logistics and Transportation", subtitle: "", category: "workplace-safety", duration: "1 Day" },
  { slug: "power-tools-safety-course", title: "Power Tools Safety Course", subtitle: "Hazard Identification & Safe Practices", category: "workplace-safety", duration: "0.5 Day" },
  { slug: "effective-customer-relationships-in-retail", title: "Effective Customer Relationships in Retail", subtitle: "WSQ PWM Retail Course", category: "soft-skills", duration: "2 Days" },
  { slug: "customer-loyalty-the-key-to-growth", title: "Customer Loyalty: The Key to Growth", subtitle: "WSQ PWM Retail Course", category: "soft-skills", duration: "1 Day" },
  { slug: "crisis-management-strategies-course", title: "Crisis Management Strategies Course", subtitle: "WSQ PWM Retail Course", category: "soft-skills", duration: "1 Day" },
  { slug: "vehicle-and-banksman-safety-course", title: "Vehicle & Machinery Banksman Safety Course", subtitle: "Worksite Safety Singapore", category: "traffic-control", duration: "0.5 Day" },
  { slug: "btcc-traffic-control-courses-for-workers", title: "Basic Traffic Control Course", subtitle: "LTA-Approved Training", category: "traffic-control", duration: "0.5 Day" },
  { slug: "tcmc-traffic-control-manager-course", title: "Traffic Control Manager Course", subtitle: "Traffic Training in Singapore", category: "traffic-control", duration: "0.5 Day" },
  { slug: "tcsc-traffic-control-supervisor-course", title: "Traffic Control Supervisor Course", subtitle: "Traffic Training in Singapore", category: "traffic-control", duration: "1 Day" },
  { slug: "fwtc-fire-watch-training-course", title: "Fire Watch Training Course", subtitle: "Fire Safety Skills in Singapore", category: "fire-safety", duration: "0.5 Day" },
  { slug: "fire-safety-awareness-course", title: "Fire Safety Awareness Course", subtitle: "Fire Safety Skills in Singapore", category: "fire-safety", duration: "0.5 Day" },
];

export const SOURCE_SITE = "https://www.advancesafe.com.sg";
