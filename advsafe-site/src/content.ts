// Loads the Advance Safe content from the admin API (the database) when the storefront starts.
// Each loader replaces the contents of the bundled data in place, so the pages that already read it show the
// database copy. If the API does not answer in time, or returns nothing usable, the bundled copy is kept.
import { CATEGORIES, COURSES } from "./data/courses";
import type { CategorySlug } from "./data/courses";
import { COURSE_DETAILS } from "./data/courseDetails";
import { COURSE_CARD } from "./data/courseImages";
import { COURSE_BANNERS } from "./data/courseBanners";
import { BLOG_POSTS } from "./data/cmsPages";
import { CMS_PAGES } from "./data/cmsSite";
import type { CmsPage } from "./data/cmsPages";
import { FAQS } from "./StaticPages";

export const CONTENT_API = "https://advsafe-admin-api.vercel.app";
const TIMEOUT_MS = 6000;

// Category descriptions are not in the database yet, so the bundled ones are kept by slug.
const BUNDLED_BLURB: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.slug, c.blurb]));

// Set when any part of the content fell back to the bundled copy, so the storefront can say so.
let usingBundled = false;

/** True when the page is showing the built-in copy because the live content did not load. */
export function isUsingBundledContent(): boolean {
  return usingBundled;
}

async function fetchRows<T>(kind: string): Promise<T[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${CONTENT_API}/api/public/advsafe/${kind}`, { signal: controller.signal });
    const rows = res.ok ? ((await res.json()) as T[]) : null;
    if (Array.isArray(rows) && rows.length > 0) return rows;
  } catch {
    // Timeout or network error: keep the bundled copy below.
  } finally {
    clearTimeout(timer);
  }
  usingBundled = true;
  return null;
}

function replaceList<T>(target: T[], items: T[]) {
  target.splice(0, target.length, ...items);
}

function replaceRecord<T>(target: Record<string, T>, items: Record<string, T>) {
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, items);
}

type DbCourse = { slug: string; title: string; subtitle: string; category: string; duration: string; code: string; fee: string; excerpt: string; image: string; banner: string; overview: string; outcomes: string[]; outline: string[] };
type DbCategory = { slug: string; name: string };
type DbBlog = { slug: string; title: string; post_date: string; excerpt: string; image: string };
type DbPage = { slug: string; title: string; banner: string; blocks: CmsPage["blocks"] };
type DbFaq = { question: string; answer: string };

async function loadCourses(): Promise<void> {
  const rows = await fetchRows<DbCourse>("courses");
  if (!rows) return;
  replaceList(COURSES, rows.map((r) => ({
    slug: r.slug, title: r.title, subtitle: r.subtitle, category: r.category as CategorySlug, duration: r.duration,
  })) as typeof COURSES);
  replaceRecord(COURSE_DETAILS, Object.fromEntries(rows.map((r) => [r.slug, {
    code: r.code, fee: r.fee, outcomes: r.outcomes, overview: r.overview, outline: r.outline,
  }])));
  replaceRecord(COURSE_CARD, Object.fromEntries(rows.map((r) => [r.slug, { image: r.image, excerpt: r.excerpt }])));
  replaceRecord(COURSE_BANNERS, Object.fromEntries(rows.filter((r) => r.banner).map((r) => [r.slug, r.banner])));
}

async function loadCategories(): Promise<void> {
  const rows = await fetchRows<DbCategory>("categories");
  if (!rows) return;
  replaceList(CATEGORIES, rows.map((r) => ({
    slug: r.slug as CategorySlug, name: r.name, blurb: BUNDLED_BLURB[r.slug] ?? "",
  })));
}

async function loadBlog(): Promise<void> {
  const rows = await fetchRows<DbBlog>("blog");
  if (!rows) return;
  // Article bodies are not loaded here: each article page fetches its own body when it opens.
  replaceList(BLOG_POSTS, rows.map((r) => ({
    slug: r.slug, title: r.title, date: r.post_date, image: r.image, excerpt: r.excerpt,
  })));
}

async function loadPages(): Promise<void> {
  const rows = await fetchRows<DbPage>("pages");
  if (!rows) return;
  replaceRecord(CMS_PAGES, Object.fromEntries(rows.map((r) => [r.slug, { title: r.title, banner: r.banner, blocks: r.blocks }])));
}

async function loadFaqs(): Promise<void> {
  const rows = await fetchRows<DbFaq>("faqs");
  if (!rows) return;
  replaceList(FAQS, rows.map((r) => ({ q: r.question, a: r.answer })));
}

/** Resolves when the database content is loaded, or after the timeout. Never rejects. */
export async function loadContent(): Promise<void> {
  await Promise.allSettled([loadCourses(), loadCategories(), loadBlog(), loadPages(), loadFaqs()]);
}
