import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, NavLink, Route, Routes, useLocation, useParams } from "react-router-dom";
import { CATEGORIES, COURSES, SOURCE_SITE } from "./data/courses";
import type { Course, CategorySlug } from "./data/courses";
import { COURSE_DETAILS } from "./data/courseDetails";
import { LegalPage } from "./StaticPages";
import { SchedulePage } from "./SchedulePage";
import { RegisterPage } from "./RegisterPage";
import { CmsPage } from "./CmsPage";
import { CONTENT_API, isUsingBundledContent } from "./content";

import { BLOG_POSTS } from "./data/cmsPages";
import { COURSE_BANNERS } from "./data/courseBanners";
import type { CmsPage as CmsPageData } from "./data/cmsPages";
import { PRIVACY_POLICY, TERMS_CONDITIONS } from "./legal";
import { COURSE_CARD } from "./data/courseImages";

const CATEGORY_NAME = Object.fromEntries(CATEGORIES.map((c) => [c.slug, c.name])) as Record<CategorySlug, string>;

// Contact address the client asked for (training@). Contact form opens an email to it; nothing is sent automatically.
const ENQUIRY_EMAIL = "training@advancesafe.com.sg";

const PARTNERS = [
  { file: "Ministry_of_Manpower-logo.png", name: "Ministry of Manpower" },
  { file: "ITE.png", name: "ITE" },
  { file: "Republic_Polytechnic_Logo.jpg", name: "Republic Polytechnic" },
  { file: "Mitsubishi-Heavy-Industries-Asia-Pacific-Pte-Ltd.jpg", name: "Mitsubishi Heavy Industries Asia Pacific" },
  { file: "Borr-Drilling-logo.png", name: "Borr Drilling" },
  { file: "Hai-Sia-Logo.png", name: "Hai Sia" },
  { file: "Zagro-Singapore-Pte-Ltd.png", name: "Zagro Singapore" },
  { file: "electronic-arts-asia-pacific.jpg", name: "Electronic Arts Asia Pacific" },
  { file: "woh-hup-pte-ltd-singapore.png", name: "Woh Hup" },
  { file: "Rightmen-Security-Services-Pte-Ltd.png", name: "Rightmen Security Services" },
  { file: "SG-Sports-School.jpg", name: "SG Sports School" },
];

function Header() {
  const [open, setOpen] = useState(false);
  // Phone menu: which top-level group and which category are expanded.
  const [group, setGroup] = useState<"about" | "courses" | null>(null);
  const [cat, setCat] = useState<CategorySlug | null>(null);
  const closeMenu = () => { setOpen(false); setGroup(null); setCat(null); };
  const toggleGroup = (g: "about" | "courses") => { setGroup(group === g ? null : g); setCat(null); };
  return (
    <header className={"site-header" + (open ? " open" : "")}>
      <div className="container header-inner">
        <Link to="/" className="logo"><img src="/advance-safe-logo.png" alt="Advance Safe Consultants" height={56} /></Link>
        <button type="button" className="nav-toggle" aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} onClick={() => (open ? closeMenu() : setOpen(true))}>
          <span /><span /><span />
        </button>
        <nav className="main-nav" aria-label="Main" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) closeMenu(); }}>
          {/* Desktop hover menus, as on the client's site: About Us and Our Courses open their pages' links. */}
          <div className="desk desk-drop">
            <NavLink to="/about">About Us</NavLink>
            <div className="desk-panel about-panel">
              <Link to="/about">Vision &amp; Mission</Link>
              <Link to="/our-client-reviews">Our Client Reviews</Link>
              <Link to="/join-us">Join Us</Link>
            </div>
          </div>
          <div className="desk desk-drop">
            <NavLink to="/courses">Our Courses</NavLink>
            <div className="desk-panel courses-panel">
              {/* As on the client site: four short links, no individual courses. */}
              <Link to="/courses/first-aid">First Aid</Link>
              <Link to="/courses/fire-safety">Fire Safety</Link>
              <Link to="/courses/traffic-control">Traffic Control</Link>
              <Link to="/wsh-services">WSH Services</Link>
            </div>
          </div>
          <NavLink className="desk" to="/location">Location</NavLink>
          <NavLink className="desk" to="/faq">FAQs</NavLink>
          <div className="m-menu">
            <div className="m-group">
              <button type="button" className={"m-row" + (group === "about" ? " open" : "")} aria-expanded={group === "about"} onClick={() => toggleGroup("about")}>
                About Us<span className="m-plus" aria-hidden="true">{group === "about" ? "−" : "+"}</span>
              </button>
              {group === "about" && (
                <div className="m-sub">
                  <Link to="/about">Vision &amp; Mission</Link>
                  <Link to="/our-client-reviews">Our Client Reviews</Link>
                  <Link to="/join-us">Join Us</Link>
                </div>
              )}
            </div>
            <div className="m-group">
              <button type="button" className={"m-row" + (group === "courses" ? " open" : "")} aria-expanded={group === "courses"} onClick={() => toggleGroup("courses")}>
                Our Courses<span className="m-plus" aria-hidden="true">{group === "courses" ? "−" : "+"}</span>
              </button>
              {group === "courses" && (
                <div className="m-sub">
                  {CATEGORIES.map((c) => (
                    <div key={c.slug} className="m-cat">
                      <button type="button" className={"m-row m-row-sub" + (cat === c.slug ? " open" : "")} aria-expanded={cat === c.slug} onClick={() => setCat(cat === c.slug ? null : c.slug)}>
                        {c.name}<span className="m-plus" aria-hidden="true">{cat === c.slug ? "−" : "+"}</span>
                      </button>
                      {cat === c.slug && (
                        <div className="m-sub m-sub-2">
                          {COURSES.filter((x) => x.category === c.slug).map((x) => (
                            <Link key={x.slug} to={`/courses/course/${x.slug}`}>{x.title}</Link>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <Link to="/location" className="m-row m-link">Location</Link>
            <Link to="/faq" className="m-row m-link">FAQs</Link>
          </div>
          <NavLink to="/contact" className="nav-contact desk"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2V3zm2 4v2h8V7H7zm0 4v2h8v-2H7z" /></svg>Contact Us</NavLink>
          <Link to="/courses" className="search-btn" aria-label="Search courses">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
          </Link>
        </nav>
      </div>
    </header>
  );
}

// Newsletter band above the footer, as on the client's site. The sign-up is shown but switched off:
// it does not take addresses yet (newsletter not connected).
function NewsletterBand() {
  return (
    <section className="newsletter-band">
      <div className="container">
        <h3>Stay Updated With Our Newsletter</h3>
        <form className="newsletter-form" onSubmit={(e) => e.preventDefault()}>
          <input type="email" placeholder="Enter your email address" aria-label="Email address" disabled />
          <button type="submit" disabled>Subscribe</button>
        </form>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <span className="footer-logo"><img src="/advance-safe-logo.png" alt="Advance Safe Consultants" height={48} /></span>
          <p>We strive to uphold our beliefs and core values to create a safer and more efficient work environment in Singapore.</p>
        </div>
        <div>
          <h4>Contact</h4>
          <p>21 Woodlands Close<br />#06-44, Primz Bizhub Singapore 737854</p>
          <p><a href="tel:+6562524456">+65 6252 4456</a></p>
        </div>
        <div>
          <h4>Sitemap</h4>
          <ul>
            <li><Link to="/">Home</Link></li>
            <li><Link to="/about">About Us</Link></li>
            <li><Link to="/courses">Our Courses</Link></li>
            <li><Link to="/wsh-services">WSH Services</Link></li>
            <li><Link to="/our-client-reviews">Our Client Reviews</Link></li>
            <li><Link to="/blog">Blog</Link></li>
            <li><Link to="/location">Location</Link></li>
            <li><Link to="/contact">Contact Us</Link></li>
          </ul>
        </div>
        <div>
          <h4>Helpful Links</h4>
          <ul>
            <li><Link to="/privacy-policy">Privacy Policy</Link></li>
            <li><Link to="/terms-conditions">Terms &amp; Conditions</Link></li>
          </ul>
        </div>
        <div>
          <h4>Our Socials</h4>
          <ul>
            <li><a href="https://www.facebook.com/profile.php?id=100083354586226" target="_blank" rel="noopener noreferrer">Facebook</a></li>
            <li><a href="https://www.instagram.com/advancesafe_consultants" target="_blank" rel="noopener noreferrer">Instagram</a></li>
            <li><a href="https://www.linkedin.com/company/advance-safe-consultants-pte-ltd/" target="_blank" rel="noopener noreferrer">LinkedIn</a></li>
            <li><a href="https://www.youtube.com/@ASCSafetyFirst" target="_blank" rel="noopener noreferrer">YouTube</a></li>
            <li><a href="https://www.tiktok.com/@sgadvancesafe" target="_blank" rel="noopener noreferrer">TikTok</a></li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom">
        <div className="container">Company UEN Number - 201210970H<br />Copyright © 2026 Advance Safe Consultants. All rights reserved.</div>
      </div>
    </footer>
  );
}

function CourseCard({ course }: { course: Course }) {
  return (
    <article className="course-card">
      <span className="badge">{CATEGORY_NAME[course.category]}</span>
      <h3>{course.title}</h3>
      {course.subtitle && <p className="muted">{course.subtitle}</p>}
      <p className="duration">{course.duration}</p>
      <Link className="btn btn-outline btn-pill" to={`/courses/course/${course.slug}`}>View Course</Link>
    </article>
  );
}

/** The two slides of the client home banner (the client's slider), in order. */
const BookIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ marginRight: 10, verticalAlign: "-2px" }}><path d="M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2V3zm2 4v2h8V7H7zm0 4v2h8v-2H7z" /></svg>;

const HOME_SLIDES = [
  { image: "/images/home/hero-construction.jpg", title: "Your Trusted Training and Safety Solutions", text: "Advance Safe Consultants Pte Ltd is a company in Singapore which consists of professional development and safety consultants with years of experience in the industries.", primary: { label: "Explore Our Full Course Catalog", to: "/courses" }, secondary: { label: "Protect Your Workplace with Our WSH Services", to: "/wsh-services" } },
  { image: "/images/home/child-first-aid-banner.jpg", title: "Become Certified in Child First Aid – Sign Up Now!", text: "Learn critical life-saving skills for pediatric emergencies. Our Child First Aid course is accredited by SRFAC, recognized by ECDA, and eligible for SkillsFuture credits.", primary: { label: "Sign Up Today and Get Certified in Child First Aid!", href: `${SOURCE_SITE}/courses/child-first-aid-cfa/` }, secondary: { label: "Learn More About Our Accredited Child First Aid Course", to: "/courses/course/child-first-aid-cfa" } },
];

/** The five featured courses of the client home page, in its order (three show at a time). */
const HOME_FEATURED = [
  { slug: "courses-cert-first-aid-aed-bfa", title: "CERT First Aid + AED Course | Life-Saving Skills in Singapore", excerpt: "Master life-saving skills in first aid, CPR, AED use, and emergency response in this CERT First Aid + AED course to act swiftly during emergencies." },
  { slug: "bizsafe-level-2-develop-risk-management-implementation-plan", title: "bizSAFE Level 2 Course | Risk Management & WSH Compliance", excerpt: "Master the creation and implementation of a Risk Management Plan in the bizSAFE Level 2 course. Gain skills in hazard identification, risk control strategies, and WSH compliance." },
  { slug: "effective-customer-relationships-in-retail", title: "Effective Customer Relationships in Retail | WSQ PWM Retail Course", excerpt: "Meet PWM retail training requirement and learn how to build strong customer relationships, improve communication, and boost customer satisfaction and loyalty." },
  { slug: "occupational-first-aid-ofac", title: "Occupational First Aid Course | Workplace Training in Singapore", excerpt: "OFAC teaches first aid for workplace emergencies, CPR, trauma management, and safety practices under the WSH Act. Ideal for employees and workplace responders." },
  { slug: "child-first-aid-cfa", title: "Child First Aid (Asynchronous & Practical) | First Aid Training Singapore", excerpt: "Master essential Child First Aid skills in this 2.5-day blended course. Accredited by SRFAC and recognized by ECDA to meet childcare center requirements." },
];

/** The six posts shown on the client home page (title, date, excerpt, photo, post link). */
const HOME_POSTS = [
  { title: "How to Use a Fire Extinguisher: A Simple Guide for Every Home and Workplace", date: "October 14, 2025", excerpt: "Knowing how to use a fire extinguisher properly can make all the difference before help arrives. You don’t need to be a firefighter, just knowing the basics could save lives.", img: "/images/blog/2025_10_howtouseafireextinguisher.jpg", link: "https://www.advancesafe.com.sg/2025/10/14/how-to-use-a-fire-extinguisher-a-simple-guide/" },
  { title: "Why Women Receive Less CPR: And Why That Needs to Change", date: "October 02, 2025", excerpt: "Women are less likely than men to receive bystander CPR, and even when they do, their survival rates are lower. Understanding women cardiac arrest is vital.", img: "/images/blog/2025_10_womencpr_sq.jpg", link: "https://www.advancesafe.com.sg/2025/10/02/why-women-receive-less-cpr-and-why-that-needs-to-change/" },
  { title: "Child Choking Hazards: Safety Tips for Singapore Parents", date: "March 04, 2025", excerpt: "Choking hazards are a serious concern for parents, especially in a world where kids love to explore everything by putting things in their mouths.", img: "/images/blog/2025_03_Blog-Images-LANDSCAPE-1.png", link: "https://www.advancesafe.com.sg/2025/03/04/choking-hazards-for-children-in-singapore-how-to-keep-your-kids-safe/" },
  { title: "Importance of BCLS Training for Caregivers in Singapore", date: "March 11, 2025", excerpt: "Imagine you're caring for a loved one and suddenly, they collapse. Time is ticking, and every second counts. Basic Cardiac Life Support (BCLS) training can empower you to save their life.", img: "/images/blog/2025_03_Blog-Images-SQUARE-9.jpg", link: "https://www.advancesafe.com.sg/2025/03/11/importance-of-bcls-training-for-caregivers-in-singapore/" },
  { title: "Risk Management in Singapore: Why Every SME Needs to Take It Seriously", date: "October 09, 2025", excerpt: "Workplace safety in Singapore has been under the spotlight, with 17 workplace deaths recorded in the first half of 2025 alone, many caused by vehicular incidents.", img: "/images/blog/2025_10_workplacesafety_sq.jpg", link: "https://www.advancesafe.com.sg/2025/10/09/risk-management-in-singapore-why-every-sme-needs-to-take-it-seriously/" },
  { title: "Active Listening in Retail: How to Win Customers and Build Loyalty", date: "January 25, 2025", excerpt: "In Singapore’s fast-paced retail world, outstanding customer service is the key to success, and active listening is a game-changer.", img: "/images/blog/2025_03_CRM-retail-square.jpg", link: "https://www.advancesafe.com.sg/2025/01/25/mastering-active-listening-skills-for-retail-success/" },
];

const HOME_CATEGORY_IMAGE: Record<CategorySlug, string> = {
  "first-aid": "/images/courses/occupational-first-aid-list.jpg",
  "fire-safety": "/images/courses/fire-watch-control-list.jpg",
  "traffic-control": "/images/courses/basic-traffic-control-list.jpg",
  "workplace-safety": "/images/courses/transport-and-logistics-list.jpg",
  "soft-skills": "/images/courses/customer-relations-list.jpg",
};

const ENQUIRY_PURPOSES = ["Course Information", "Corporate Training", "Enrolment and Registration", "WSH Services", "Feedback and Suggestion", "Partnership Opportunities", "General Enquiries"];

function HomeEnquiryForm() {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = [`Name: ${f.get("name")}`, `Email: ${f.get("email")}`, `Contact number: ${f.get("phone") || "-"}`, `Company: ${f.get("company") || "-"}`, "", String(f.get("message") || "")].join("\n");
    window.location.href = `mailto:${ENQUIRY_EMAIL}?subject=${encodeURIComponent("Website enquiry: " + String(f.get("purpose")))}&body=${encodeURIComponent(body)}`;
  }
  return (
    <form className="home-enquiry" onSubmit={submit}>
      <label>Full Name <span className="req">*</span><input name="name" required /></label>
      <label>Email Address <span className="req">*</span><input name="email" type="email" required /></label>
      <label>Contact Number<input name="phone" type="tel" /></label>
      <label>Company Name<input name="company" /></label>
      <label>How Can We Assist? (Enquiry Purpose)
        <select name="purpose" defaultValue="">
          <option value="" disabled>How Can We Assist? (Enquiry Purpose)</option>
          {ENQUIRY_PURPOSES.map((p) => <option key={p}>{p}</option>)}
        </select>
      </label>
      <label>Message<textarea name="message" rows={4} /></label>
      <button className="btn btn-primary btn-pill btn-block" type="submit">Submit Your Question</button>
      <p className="muted small">This opens your email app with the message ready to send to {ENQUIRY_EMAIL}. Nothing is sent automatically.</p>
    </form>
  );
}

export function EnquireBand() {
  return (
        <section className="home-enquire" style={{ backgroundImage: "url(/images/home/enquiry-bg.jpg)" }}>
          <div className="home-enquire-card">
            <h2>Reach Out Today For Tailored Training Solutions And Expert Support</h2>
            <p>Fill out the form in just a few minutes to transform your skills or your team's performance with customized training programs designed to meet your specific needs.</p>
            <HomeEnquiryForm />
          </div>
        </section>

  );
}

function Home() {
  const [slide, setSlide] = useState(0);
  const [featStart, setFeatStart] = useState(0);
  const catRef = useRef<HTMLDivElement>(null);
  // Client shows the categories as a horizontal slider with prev / next arrows.
  const shiftCats = (dir: number) => {
    const row = catRef.current;
    if (!row || !row.firstElementChild) return;
    const step = (row.firstElementChild as HTMLElement).offsetWidth + 20;
    row.scrollBy({ left: dir * step, behavior: "smooth" });
  };
  useEffect(() => {
    if (document.querySelector("script[data-elfsight-platform]")) return;
    const s = document.createElement("script");
    s.src = "https://apps.elfsight.com/p/platform.js";
    s.async = true;
    s.setAttribute("data-elfsight-platform", "");
    document.body.appendChild(s);
  }, []);
  // The client banner rotates between its two slides.
  useEffect(() => {
    const t = window.setInterval(() => setSlide((n) => (n + 1) % HOME_SLIDES.length), 7000);
    return () => window.clearInterval(t);
  }, []);
  const hero = HOME_SLIDES[slide];
  const shift = (d: number) => setFeatStart((n) => (n + d + HOME_FEATURED.length) % HOME_FEATURED.length);
  const featVisible = [0, 1, 2].map((k) => HOME_FEATURED[(featStart + k) % HOME_FEATURED.length]);
  return (
    <>
      <section className="home-hero" style={{ backgroundImage: `url(${hero.image})` }}>
        <div className="home-hero-copy">
          <h1>{hero.title}</h1>
          <p>{hero.text}</p>
          {"href" in hero.primary
            ? <a className="btn btn-primary btn-pill btn-block" href={hero.primary.href}><BookIcon />{hero.primary.label}</a>
            : <Link className="btn btn-primary btn-pill btn-block" to={hero.primary.to}><BookIcon />{hero.primary.label}</Link>}
          <Link className="btn btn-teal btn-pill btn-block" to={hero.secondary.to}><BookIcon />{hero.secondary.label}</Link>
          <div className="home-hero-dots" role="group" aria-label="Banner slides">
            {HOME_SLIDES.map((_, i) => (
              <button key={i} type="button" aria-label={`Slide ${i + 1}`} aria-pressed={i === slide} className={i === slide ? "active" : ""} onClick={() => setSlide(i)} />
            ))}
          </div>
        </div>
      </section>
      <section className="home-featured">
        <div className="home-featured-inner">
          <div className="home-featured-intro">
            <p className="eyebrow">Featured Courses</p>
            <h2>Unlock New Skills Quickly: 1-3 Day Courses</h2>
            <Link className="btn btn-primary btn-pill" to="/courses">See All Our Courses</Link>
            <div className="home-feat-arrows">
              <button type="button" aria-label="Previous courses" onClick={() => shift(-1)}>&#9664;</button>
              <button type="button" aria-label="Next courses" onClick={() => shift(1)}>&#9654;</button>
            </div>
          </div>
          <div className="home-featured-cards">
            {featVisible.map((f) => (
              <Link key={f.slug} to={`/courses/course/${f.slug}`} className="home-feature-card">
                {COURSE_CARD[f.slug] && <img src={COURSE_CARD[f.slug].image} alt="" loading="lazy" />}
                <h3>{f.title}</h3>
                <p>{f.excerpt}</p>
                <span className="view">+ View Course</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      <section className="home-categories">
        <div className="container">
          <div className="home-cat-head">
            <div>
              <p className="eyebrow dark">Course Categories</p>
              <h2>Comprehensive Learning For Every Skillset</h2>
            </div>
            <Link className="btn btn-primary btn-pill" to="/courses">Find the Right Course for You</Link>
          </div>
          <div className="home-cat-tiles" ref={catRef}>
            {CATEGORIES.map((c) => (
              <Link key={c.slug} to={`/courses/${c.slug}`} className="home-cat-tile" style={{ backgroundImage: `url(${HOME_CATEGORY_IMAGE[c.slug]})` }}>
                <span>{c.name}</span>
              </Link>
            ))}
          </div>
          <div className="home-feat-arrows home-cat-arrows">
            <button type="button" aria-label="Previous categories" onClick={() => shiftCats(-1)}>&#9664;</button>
            <button type="button" aria-label="Next categories" onClick={() => shiftCats(1)}>&#9654;</button>
          </div>
        </div>
      </section>
      <section className="home-reviews">
        <div className="container">
          <p className="eyebrow dark center">Google Review</p>
          <h2>Choose Advance Safe Consultants For Expert Training In First Aid, Safety, Fire Watch, And More</h2>
          <div className="reviews-widget elfsight-app-e75b6825-141d-4e71-bb94-699bd32c9307" data-elfsight-app-lazy="" />
        </div>
      </section>
      <section className="home-partners">
        <div className="container">
          <p className="eyebrow center">Partners</p>
          <h2>Trusted By Leading Companies For Expert Training In Singapore</h2>
          <p className="home-partners-lead">As your trusted training partner, we provide cost-effective solutions to ensure your team is well-prepared and compliant with local regulations (MOM, NEA, SCDF, LTA). Our expert trainers deliver practical courses tailored to your needs, helping you identify and manage workplace risks effectively.</p>
          <div className="partner-tiles">
            {PARTNERS.map((p) => <div key={p.file} className="partner-tile"><img src={`/images/partners/${p.file}`} alt={p.name} title={p.name} /></div>)}
          </div>
        </div>
      </section>
      <section className="home-blog">
        <div className="container">
          <p className="eyebrow dark center">Blog</p>
          <h2>Expert Tips And Insights On Safety And Professional Training In Singapore</h2>
          <div className="home-blog-grid">
            {HOME_POSTS.map((p) => {
              // Open our own article when the post is in the blog; the client's old address is only a fallback.
              const post = BLOG_POSTS.find((b) => b.title === p.title);
              const inner = (
                <>
                  <img src={p.img} alt="" loading="lazy" />
                  <h3>{p.title}</h3>
                  <p className="home-blog-date">{p.date}</p>
                  <p>{p.excerpt}</p>
                  <span className="view">+ Read More</span>
                </>
              );
              return post
                ? <Link key={p.title} to={`/blog/${post.slug.slice(5)}`} className="home-blog-card">{inner}</Link>
                : <a key={p.title} href={p.link} className="home-blog-card">{inner}</a>;
            })}
          </div>
          <div className="center"><Link className="btn btn-primary btn-pill" to="/blog">Discover More Insights</Link></div>
        </div>
      </section>
      <EnquireBand />
    </>
  );
}

/** One course tile on the listing, laid out like the client course listing (photo, green + grey pills, title, excerpt). */
function CourseTile({ course }: { course: Course }) {
  const card = COURSE_CARD[course.slug];
  return (
    <Link className={"course-tile tile-" + course.category} to={`/courses/course/${course.slug}`}>
      <div className="tile-img">
        {card && <img src={card.image} alt="" loading="lazy" />}
        <div className="tile-pills">
          <span className="pill pill-cat">{CATEGORY_NAME[course.category]}</span>
          <span className="pill pill-grey">{course.duration}</span>
        </div>
      </div>
      <div className="tile-body">
        <h3>{course.subtitle ? `${course.title} | ${course.subtitle}` : course.title}</h3>
        {card && <p>{card.excerpt}</p>}
      </div>
    </Link>
  );
}

function CourseIndex({ category }: { category?: CategorySlug }) {
  const q = (new URLSearchParams(useLocation().search).get("q") ?? "").trim();
  const [text, setText] = useState(q);
  const [cat, setCat] = useState<"all" | CategorySlug>(category ?? "all");
  const match = (x: Course) =>
    (cat === "all" || x.category === cat) &&
    (!text || `${x.title} ${x.subtitle} ${CATEGORY_NAME[x.category]}`.toLowerCase().includes(text.toLowerCase()));
  const shown = COURSES.filter(match);
  return (
    <>
      <section className="legal-hero" style={{ backgroundImage: "url(/images/pages/our-courses-2/courses-banner.jpg)" }}>
        <div className="legal-hero-inner">
          <h1>{category ? <>Tailored Courses for<br />Every Need</> : "Our Courses"}</h1>
          <p className="legal-crumbs"><Link to="/">Home</Link> <span className="sep">/</span> <strong>Our Courses</strong></p>
        </div>
      </section>
    <section className="section course-listing">
      <div className="container">
        {category && <p className="cat-intro">Explore our diverse training courses in fire safety, first aid, traffic control, and more.<br />Empower your team the skills to ensure a safer work environment</p>}
        <form className="course-search" onSubmit={(e) => e.preventDefault()} role="search">
          <input type="search" placeholder="Search courses" aria-label="Search courses" value={text} onChange={(e) => setText(e.target.value)} />
        </form>
        <div className="cat-tabs" role="tablist" aria-label="Course categories">
          {([["all", "All"], ...CATEGORIES.map((c) => [c.slug, c.name])] as [string, string][]).map(([slug, name]) => (
            <button
              key={slug}
              type="button"
              role="tab"
              aria-selected={cat === slug}
              className={cat === slug ? "cat-tab active" : "cat-tab"}
              onClick={() => setCat(slug as "all" | CategorySlug)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="course-grid">{shown.map((x) => <CourseTile key={x.slug} course={x} />)}</div>
      </div>
    </section>
    </>
  );
}

// A client site page: its text is loaded from cmsSite.ts on first view.
type SiteCmsProps = { slug: string; banner?: string; after?: ReactNode; footer?: ReactNode; intro?: ReactNode; mapSlot?: ReactNode };
function SiteCmsPage(props: SiteCmsProps) {
  const [page, setPage] = useState<CmsPageData | null>(null);
  useEffect(() => {
    let live = true;
    import("./data/cmsSite").then((m) => { if (live) setPage(m.CMS_PAGES[props.slug]); });
    return () => { live = false; };
  }, [props.slug]);
  if (!page) return <section className="section"><div className="container"><p>Loading…</p></div></section>;
  return <CmsPage {...props} page={page} />;
}

// Blog listing: one card per post, from the post index (the post text is loaded only on the post pages).
function BlogIndex() {
  return (
    <>
      <section className="legal-hero" style={{ backgroundImage: "url(/images/pages/blog/blog-banner.jpg)" }}>
        <div className="legal-hero-inner">
          <h1>Blog</h1>
          <p className="legal-crumbs"><Link to="/">Home</Link> <span className="sep">/</span> <strong>Blog</strong></p>
        </div>
      </section>
      <section className="section">
        <div className="container">
          <div className="blog-grid">
            {BLOG_POSTS.map((p) => (
              <article key={p.slug} className="blog-card">
                <Link to={`/blog/${p.slug.slice(5)}`}><img src={p.image} alt="" loading="lazy" /></Link>
                <h3><Link to={`/blog/${p.slug.slice(5)}`}>{p.title}</Link></h3>
                <p className="blog-date">{new Date(p.date + "T00:00:00Z").toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</p>
                <p>{p.excerpt.length > 110 ? p.excerpt.slice(0, 110).replace(/\s+\S*$/, "") + "..." : p.excerpt}</p>
                <Link className="blog-more" to={`/blog/${p.slug.slice(5)}`}>+ Read More</Link>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

// One blog post: its text is loaded from cmsPosts.ts on first view.
function BlogPostPage() {
  const { slug = "" } = useParams();
  const [page, setPage] = useState<CmsPageData | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    // The index links drop the "post-" prefix from the stored slug, so add it back before the lookup.
    const key = slug.startsWith("post-") ? slug : "post-" + slug;
    // The database copy of the article first; the bundled copy is the fallback if the API cannot answer.
    fetch(`${CONTENT_API}/api/public/advsafe/blog/${key}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((post: { title: string; blocks: CmsPageData["blocks"] }) => { if (live) setPage({ title: post.title, banner: "", blocks: post.blocks }); })
      .catch(() => import("./data/cmsPosts").then((m) => {
        if (!live) return;
        const p = m.CMS_POSTS[key];
        if (p) setPage(p);
        else setMissing(true);
      }));
    return () => { live = false; };
  }, [slug]);
  // Same title pattern as the client's articles: the post title, then the site name.
  useEffect(() => {
    if (page) document.title = `${page.title} - Singapore Safety Training Centre for Workplace Compliance`;
  }, [page]);
  if (missing) return <NotFound />;
  if (!page) return <section className="section"><div className="container"><p>Loading…</p></div></section>;
  return <CmsPage slug={"post-" + slug} page={page} footer={<EnquireBand />} />;
}

function CategoryPage() {
  const { category } = useParams();
  const cat = CATEGORIES.find((c) => c.slug === category);
  if (!cat) return <NotFound />;
  // The client shows each category as the course listing with that category selected.
  return <CourseIndex category={cat.slug} />;
}

function CoursePage() {
  const { slug } = useParams();
  const course = COURSES.find((c) => c.slug === slug);
  if (!course) return <NotFound />;
  // Course pages follow the client page: its title, facts, learning outcomes and outline.
  return (
    <SiteCmsPage
      slug={`course-${course.slug}`}
      banner={COURSE_BANNERS[course.slug] ?? "/images/pages/our-courses-2/courses-banner.jpg"}
      intro={
        <div className="cms-cta">
          <Link className="btn btn-primary btn-pill" to={`/courses/schedule?course=${encodeURIComponent(course.slug)}`}>Course Date and Registration</Link>
          <Link className="btn btn-primary btn-pill" to="/contact">Enquire Now</Link>
        </div>
      }
    />
  );
}

function Contact() {
  return (
    <>
      <section className="legal-hero" style={{ backgroundImage: "url(/images/pages/contact-banner.jpg)" }}>
        <div className="legal-hero-inner">
          <h1>Contact Us</h1>
          <p className="legal-crumbs"><Link to="/">Home</Link> <span className="sep">/</span> <strong>Contact Us</strong></p>
        </div>
      </section>
      <section className="contact-enquiry">
        <div className="contact-enquiry-card">
          <h2>Reach Out Today For Tailored Training Solutions And Expert Support</h2>
          <p>Fill out the form in just a few minutes to transform your skills or your team’s performance with customized training programs designed to meet your specific needs.</p>
          <HomeEnquiryForm />
        </div>
      </section>
      <section className="contact-info">
        <div className="contact-info-inner">
          <div className="contact-map">
            <iframe title="Map to 21 Woodlands Close" loading="lazy" src="https://www.google.com/maps?q=21+Woodlands+Close+%2306-44+Primz+Bizhub+Singapore+737854&output=embed" />
          </div>
          <div>
            <h2>Get In Touch With Us</h2>
            <div className="contact-box"><h3>Call Us</h3><a href="tel:+6562524456">+65 6252 4456</a></div>
            <div className="contact-box"><h3>Email</h3><a href={`mailto:${ENQUIRY_EMAIL}`}>{ENQUIRY_EMAIL}</a></div>
            <div className="contact-box"><h3>Address</h3><p>21 Woodlands Close<br />#06-44, Primz Bizhub<br />Singapore 737854</p></div>
          </div>
        </div>
      </section>
    </>
  );
}

function NotFound() {
  return (
    <section className="section">
      <div className="container narrow">
        <h1>Page not found</h1>
        <p><Link to="/courses">Browse our courses</Link></p>
      </div>
    </section>
  );
}

export default function App() {
  return (
    <>
      {isUsingBundledContent() && <p className="content-notice" role="status">We're showing our saved course list while our live system reconnects.</p>}
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<SiteCmsPage slug="about" banner="/images/pages/about/about-banner-1.jpg" footer={<EnquireBand />} />} />
          <Route path="/location" element={<SiteCmsPage slug="location" banner="/images/pages/location/location-banner.jpg" mapSlot={<div className="cms-map-wrap"><a className="cms-open-map" href="https://www.google.com/maps/search/?api=1&query=21+Woodlands+Close+%2306-44+Primz+Bizhub+Singapore+737854" target="_blank" rel="noopener noreferrer">Open in Maps</a><iframe className="cms-map" title="Map to 21 Woodlands Close" loading="lazy" src="https://www.google.com/maps?q=21+Woodlands+Close+%2306-44+Primz+Bizhub+Singapore+737854&output=embed" /></div>} />} />
          <Route path="/faq" element={<SiteCmsPage slug="faq" footer={<EnquireBand />} />} />
          <Route path="/wsh-services" element={<SiteCmsPage slug="wsh-services" footer={<EnquireBand />} />} />
          <Route path="/join-us" element={<SiteCmsPage slug="join-us" footer={<EnquireBand />} />} />
          <Route path="/our-client-reviews" element={<SiteCmsPage slug="client-reviews" after={<div className="reviews-widget elfsight-app-e75b6825-141d-4e71-bb94-699bd32c9307" data-elfsight-app-lazy="" />} footer={<EnquireBand />} />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/courses" element={<CourseIndex />} />
          <Route path="/courses/course/:slug" element={<CoursePage />} />
          <Route path="/courses/schedule" element={<SchedulePage />} />
          <Route path="/courses/register" element={<RegisterPage />} />
          <Route path="/courses/:category" element={<CategoryPage />} />
          <Route path="/blog" element={<BlogIndex />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
          <Route path="/privacy-policy" element={<LegalPage title="Privacy Policy" blocks={PRIVACY_POLICY} />} />
          <Route path="/terms-conditions" element={<LegalPage title="Terms & Conditions" blocks={TERMS_CONDITIONS} />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <NewsletterBand />
      <Footer />
    </>
  );
}
