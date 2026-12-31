// About Us, Location and FAQs, with the text published on https://www.advancesafe.com.sg/.

import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import type { LegalBlock } from "./legal";

export function AboutPage() {
  return (
    <section className="section">
      <div className="container narrow">
        <p className="eyebrow">About Us</p>
        <h1>Who We Are</h1>
        <p>At Advance Safe, we are your trusted partner in building safe, compliant, and productive workplaces. Our services are anchored in two core areas: Safety Consultancy and Training Academy, providing a comprehensive, one-stop solution for all your workplace safety needs.</p>
        <p>Our Training Academy goes beyond safety training. We are committed to lifelong learning and equipping individuals and organisations with practical, future-ready skills.</p>
        <ul className="detail-list">
          <li>WSH (Workplace Safety &amp; Health) certification courses</li>
          <li>Lifelong learning pathways for personal and professional growth</li>
          <li>Soft skills development in areas like communication, and customer service</li>
          <li>Industry-relevant content designed for real-world application</li>
        </ul>
        <p>We deliver cost-effective, customised safety solutions tailored to your business operations. Our experienced consultants support businesses across diverse industries by helping them:</p>
        <ul className="detail-list">
          <li>Comply with local regulations (MOM, NEA, SCDF, LTA)</li>
          <li>Identify risks and hazards through workplace assessments</li>
          <li>Implement effective control measures</li>
          <li>Align with industry-specific safety best practices</li>
        </ul>
        <h2>Enhance Your Safety Skills with Our Courses</h2>
        <p>Our training programs equip you with essential skills in first aid, emergency response, and workplace safety, ensuring you are prepared for any situation.</p>
        <ul className="detail-list">
          <li><strong>Expert-Led Training:</strong> learn from experienced professionals who provide practical, hands-on instruction.</li>
          <li><strong>Boost Your Employability:</strong> enhance your qualifications and stand out in a competitive job market.</li>
          <li><strong>Industry-Relevant Skills:</strong> stay updated with the latest safety protocols and best practices.</li>
          <li><strong>Certification Recognition:</strong> earn industry-recognised certifications that validate your skills and enhance your career prospects.</li>
        </ul>
        <h2>The Difference We&rsquo;ve Made</h2>
        <ul className="detail-list">
          <li>4.67 TRAQOM rating (Training Quality Outcome Measurement)</li>
          <li>Over 5,000 learners equipped with competencies</li>
          <li>5-star Google review from 540+ learners</li>
        </ul>
        <p><Link to="/courses">Browse our courses</Link> · <Link to="/contact">Contact us</Link></p>
      </div>
    </section>
  );
}

export function LocationPage() {
  return (
    <section className="section">
      <div className="container narrow">
        <p className="eyebrow">Location</p>
        <h1>Visiting Our Training Centre</h1>
        <p><strong>Primz Bizhub</strong><br />21 Woodlands Close #06-44, Singapore 737854</p>
        <p>Phone: <a href="tel:+6562524456">+65 6252 4456</a> (WhatsApp available)</p>
        <h2>Directions and Tips</h2>
        <h3>Cab / Own Transport</h3>
        <ul className="detail-list">
          <li>Exit SLE Woodlands Ave 12.</li>
          <li>Drive along Woodlands Ave 12 until you turn left into Woodlands Close.</li>
          <li>Immediately turn right; the first building is Primz Bizhub (the first brown building).</li>
        </ul>
        <h3>MRT and Bus</h3>
        <ul className="detail-list">
          <li>Take Bus 901M from Admiralty MRT Station (NS10), bus stop 46779.</li>
          <li>Alight 3 bus stops later, opposite Blk 630 (bus stop 47559).</li>
          <li>Walk along Woodlands 11 past the cafe shop, then to the back of the Primz Bizhub building.</li>
          <li>Walk past the canteen and turn right to the front lobby.</li>
        </ul>
        <p className="muted">The site&rsquo;s map and photos are not migrated yet.</p>
      </div>
    </section>
  );
}

export const FAQS: { q: string; a: string }[] = [
  { q: "What types of courses does Advance Safe offer?", a: "Advance Safe offers a wide range of workplace safety and first aid training courses including Occupational First Aid, CPR + AED, Standard First Aid, Fire Safety & Fire Watch training, Traffic Control & Banksman safety, bizSAFE Level 2 risk management, power tool safety, and other workplace safety skills designed to meet regulatory and operational needs in Singapore." },
  { q: "Are your courses accredited or recognised in Singapore?", a: "Yes. Many of our courses are accredited or recognised under relevant Singapore authorities such as the Ministry of Manpower (MOM), the Singapore Resuscitation and First Aid Council (SRFAC), National Registry of Coaches (NROC), Early Childhood Development Agency (ECDA), and other workplace safety frameworks." },
  { q: "Who are your courses suitable for?", a: "Our courses are suitable for employees, safety officers, supervisors, and individuals across industries who need workplace safety certifications, compliance training, or emergency response skills. Specific suitability can vary by course, so check the individual course page for detailed guidance." },
  { q: "Where are your training locations?", a: "Our training is at 21 Woodlands Close #06-44, Primz Bizhub, Singapore 737854. We also do on-site training anywhere in Singapore. Please contact us for arrangements." },
  { q: "How do I register for a course?", a: "You can register by clicking the \u201cRegister Interest\u201d or \u201cView Upcoming Course Dates\u201d links on each course page, or contact us via the form, phone, or email." },
  { q: "What payment methods do you accept?", a: "We accept various payment methods including bank transfers and PayNow. Specific details will be provided upon registration." },
  { q: "Can I change my course date or transfer enrolment?", a: "Yes, you can request course date changes or transfers before the course start date:\nMore than 14 days before course start date: no cancellation fees.\n14 to 7 days before course start date: 25% of the full course fee.\nLess than 7 days before course start date, or no-show: 100% of the full course fee.\nPlease contact us for assistance." },
  { q: "How long are course certificates valid?", a: "Certificate validity varies by course. For example, first aid certifications are generally valid for around two years, while some workplace safety certificates may vary by course. Please check individual course pages for exact validity periods." },
  { q: "Will I receive a certificate after completion?", a: "Yes. Upon successful completion of most courses and assessments, you will receive a certificate of attainment specific to that training course." },
  { q: "What should I bring on the day of training?", a: "We recommend bringing a pen, and having your Singpass app ready for attendance taking." },
  { q: "What happens if I can\u2019t attend the course after paying?", a: "If you need to cancel or reschedule, please contact us as soon as possible. Charges may apply depending on timing and course policies.\nMore than 14 days before course start date: no cancellation fees.\n14 to 7 days before course start date: 25% of the full course fee.\nLess than 7 days before course start date, or no-show: 100% of the full course fee." },
  { q: "What happens if I need a refund?", a: "Refund requests must be submitted through our REFUND_FORM refund request form. All requests are subject to review and approval. Factors such as course commencement, notice period, and reasons may be considered. Our team will respond within 7 working days." },
  { q: "Are workplace safety courses required by law in Singapore?", a: "Certain training, such as Occupational First Aid and other workplace safety competencies, is required to meet Workplace Safety and Health (WSH) obligations in Singapore, especially for organisations with staff coverage needs and compliance schedules." },
  { q: "Can my company use SkillsFuture credits or subsidies for training?", a: "Subsidy eligibility depends on your course and profile (for example, Singapore Citizens vs PR vs Work Pass holders). Eligible courses and subsidy options such as SkillsFuture credits, Absentee Payroll or specific enterprise support schemes may apply. Check the course details or contact us to confirm." },
  { q: "How can I get in touch for support or enquiries?", a: "Address: 21 Woodlands Close #06-44 Primz Bizhub, Singapore 737854. Phone: +65 6252 4456 (WhatsApp available). Email before registration: sales@advancesafe.com.sg. Email after registration: training@advancesafe.com.sg." },
];

// Refund form: the client's FAQ links it to a Google Form (forms.gle/rtUUVgufEiFdACZC9). Linked as published.
const REFUND_FORM = "https://forms.gle/rtUUVgufEiFdACZC9";
function linkRefund(line: string) {
  const [before, after] = line.split("REFUND_FORM");
  if (after === undefined) return line;
  return <>{before}<a href={REFUND_FORM} target="_blank" rel="noopener noreferrer">refund request form</a>{after}</>;
}

export function FaqPage() {
  return (
    <section className="section">
      <div className="container narrow">
        <h1>Frequently Asked Questions</h1>
        {FAQS.map((f, i) => (
          <div key={f.q} className="faq-item">
            <h3>{i + 1}. {f.q}</h3>
            {f.a.split("\n").map((line) => <p key={line}>{linkRefund(line)}</p>)}
          </div>
        ))}
        <p><Link to="/contact">Still have a question? Contact us.</Link></p>
      </div>
    </section>
  );
}

// "Privacy Policy (PDPA)" in the Terms points at our own privacy policy page.
function withPdpaLink(text: string): ReactNode {
  const parts = text.split("Privacy Policy (PDPA)");
  if (parts.length === 1) return text;
  return parts.flatMap((part, i) => (i === 0 ? [part] : [<Link key={"pdpa" + i} to="/privacy-policy">Privacy Policy (PDPA)</Link>, part]));
}

export function LegalPage({ title, blocks }: { title: string; blocks: LegalBlock[] }) {
  // Consecutive list items are grouped into one numbered list, as on the client site.
  const groups: ReactNode[] = [];
  let run: string[] = [];
  const flush = (key: number) => {
    if (run.length) groups.push(<ol key={"ol" + key} className="legal-list">{run.map((t, j) => <li key={j}>{withPdpaLink(t)}</li>)}</ol>);
    run = [];
  };
  blocks.forEach(([tag, text], i) => {
    if (tag === "li") { run.push(text); return; }
    flush(i);
    if (tag === "h2") groups.push(<h2 key={i}>{text}</h2>);
    else if (tag === "h3") groups.push(<h3 key={i}>{text}</h3>);
    else groups.push(<p key={i}>{withPdpaLink(text)}</p>);
  });
  flush(blocks.length);
  return (
    <>
      <section className="legal-hero" style={{ backgroundImage: "url(/images/inner-banner.jpg)" }}>
        <div className="legal-hero-inner">
          <h1>{title}</h1>
          <p className="legal-crumbs"><Link to="/">Home</Link> <span className="sep">/</span> <strong>{title}</strong></p>
        </div>
      </section>
      <section className="legal-body">
        <div className="legal-inner legal-static">{groups}</div>
      </section>
    </>
  );
}
