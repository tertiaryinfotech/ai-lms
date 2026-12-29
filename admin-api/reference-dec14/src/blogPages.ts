// Blog pages ported from mmd/blog/list.phtml (list, tag, search) and mmd/blog/view.phtml (post), inside
// page/1column.phtml. Icons are read from the PHP templates themselves so they stay identical.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { q } from "./db.js";
import { coursesBySku, publicHtml } from "./catalog.js";
import { processHtml } from "./cms.js";
import { layoutHtml } from "./cmsPage.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TPL = path.join(here, "../../app/design/frontend/ultimo/default/template/mmd/blog");
const LIST_PHP = readFileSync(path.join(TPL, "list.phtml"), "utf8");
const VIEW_PHP = readFileSync(path.join(TPL, "view.phtml"), "utf8");
const SHARE: Record<string, string> = JSON.parse(readFileSync(path.join(here, "snippets/course/share-icons.json"), "utf8"));
const svgAfter = (src: string, marker: string) => {
  const i = src.indexOf(marker);
  const m = /<svg[\s\S]*?<\/svg>/.exec(src.slice(i));
  return i >= 0 && m ? m[0] : "";
};
const SEARCH_SVG = svgAfter(LIST_PHP, 'class="mmd-blog-search-icon"');
const LIKE_SM_SVG = svgAfter(LIST_PHP, 'class="mmd-blog-likes-inline"');
const AUTHOR_SVG = svgAfter(VIEW_PHP, 'class="mmd-blog-meta-item"');
const DATE_SVG = svgAfter(VIEW_PHP.slice(VIEW_PHP.indexOf('itemprop="author"')), 'class="mmd-blog-meta-item"');
const CLOCK_SVG = svgAfter(VIEW_PHP.slice(VIEW_PHP.indexOf('itemprop="datePublished"')), 'class="mmd-blog-meta-item"');
const COPY_SVG = svgAfter(VIEW_PHP, 'id="mmd-blog-copy"');
const LIKE_SVG = svgAfter(VIEW_PHP, 'id="mmd-blog-like"');
const TAGS_SVG = svgAfter(VIEW_PHP, 'class="mmd-blog-tags-label"');
const TAGS_LABEL = /class="mmd-blog-tags-label">[\s\S]*?<\/svg>([^<]*)<\/span>/.exec(VIEW_PHP)?.[1] ?? "Tags";
const LIST_SCRIPT = /<script>\s*\(function \(\) \{\s*var strip[\s\S]*?<\/script>/.exec(LIST_PHP)?.[0] ?? "";
const VIEW_SCRIPT = VIEW_PHP.slice(VIEW_PHP.lastIndexOf("<script>"));
const SITE = "https://www.tertiarycourses.com.sg";
const STORE_NAME = "Tertiary Courses Singapore";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const phpUrlencode = (s: string) => encodeURIComponent(s).replace(/%20/g, "+").replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const tagUrl = (t: string) => `/blog/tag/${phpUrlencode(t)}`;
const dmy = (v: Date | string, fmt: "d-m-Y" | "d M Y") => {
  const x = v instanceof Date ? v : new Date(v);
  const dd = String(x.getDate()).padStart(2, "0");
  return fmt === "d-m-Y"
    ? `${dd}-${String(x.getMonth() + 1).padStart(2, "0")}-${x.getFullYear()}`
    : `${dd} ${x.toLocaleString("en-US", { month: "short" })} ${x.getFullYear()}`;
};

async function tagsFor(ids: number[]) {
  const out = new Map<number, string[]>(ids.map((id) => [id, []]));
  if (!ids.length) return out;
  const rows = await q<any>(
    "SELECT bpt.post_id, t.name FROM mmd_blog_post_tag bpt JOIN tag t ON t.tag_id = bpt.tag_id WHERE bpt.post_id IN (?) ORDER BY t.name",
    [ids],
  );
  for (const r of rows) out.get(r.post_id)!.push(r.name);
  return out;
}

const heroOf = (u: string | null) => String(u ?? "").trim().replace(/^https:\/\/www\.tertiarycourses\.com\.sg\//, "/");
const fallbackHero = (title: string, tags: string[]) =>
  `<span class="mmd-blog-hero-fallback"><span class="mmd-blog-hero-kicker">[ ${esc(tags.length ? tags.slice(0, 2).join(" · ").toUpperCase() : "ARTICLE")} ]</span><span class="mmd-blog-hero-title">${esc(title)}</span></span>`;

/** mmd/blog/list.phtml — /blog, /blog?q=, /blog/tag/<name> */
export async function blogListHtml(opts: { tag?: string; q?: string; page?: number }) {
  const PER = 12, WINDOW = 5;
  const where = ["p.status = 1"];
  const params: unknown[] = [];
  let join = "";
  if (opts.tag) {
    join = "JOIN mmd_blog_post_tag bpt ON bpt.post_id = p.post_id JOIN tag tg ON tg.tag_id = bpt.tag_id";
    where.push("tg.name = ?");
    params.push(opts.tag);
  }
  const query = (opts.q ?? "").trim();
  if (query) {
    const like = `%${query.replace(/[%_\\]/g, "\\$&")}%`;
    where.push("(p.title LIKE ? OR p.excerpt LIKE ? OR p.content LIKE ?)");
    params.push(like, like, like);
  }
  const from = `FROM mmd_blog_post p ${join} WHERE ${where.join(" AND ")}`;
  const [{ n }] = await q<any>(`SELECT COUNT(DISTINCT p.post_id) n ${from}`, params);
  const last = Math.max(1, Math.ceil(Number(n) / PER));
  const cur = Math.min(last, Math.max(1, opts.page ?? 1));
  const posts = await q<any>(
    `SELECT DISTINCT p.post_id, p.title, p.url_key, p.excerpt, p.hero_image_url, p.published_at, p.likes ${from}
      ORDER BY p.published_at DESC, p.post_id DESC LIMIT ? OFFSET ?`,
    [...params, PER, (cur - 1) * PER],
  );
  const [{ total }] = await q<any>("SELECT COUNT(*) total FROM mmd_blog_post WHERE status = 1");
  const allTags = (await q<any>(
    `SELECT DISTINCT t.name FROM tag t JOIN mmd_blog_post_tag bpt ON bpt.tag_id = t.tag_id
       JOIN mmd_blog_post p ON p.post_id = bpt.post_id WHERE p.status = 1 ORDER BY t.name`,
  )).map((r) => r.name as string);
  const tags = await tagsFor(posts.map((p) => p.post_id));
  const base = opts.tag ? tagUrl(opts.tag) : "/blog";
  const pageUrl = (i: number) => {
    const qs: string[] = [];
    if (query) qs.push(`q=${phpUrlencode(query)}`);
    if (i > 1) qs.push(`p=${i}`);
    return qs.length ? `${base}?${qs.join("&amp;")}` : base;
  };
  const t = Number(total);

  const cards = posts
    .map((p) => {
      const url = `/blog/${p.url_key}`;
      const hero = heroOf(p.hero_image_url);
      const likes = Number(p.likes) || 0;
      const tg = tags.get(p.post_id)!;
      return `        <article class="mmd-blog-card">
            <a class="mmd-blog-card-hero" href="${url}">
${hero ? `                    <img src="${esc(hero)}" alt="${esc(p.title)}" loading="lazy"/>` : `                    ${fallbackHero(p.title, tg)}`}
            </a>
            <div class="mmd-blog-card-body">
                <div class="mmd-blog-card-meta">
                    <span class="mmd-blog-date">${dmy(p.published_at, "d-m-Y")}</span>
                    <span class="mmd-blog-likes-inline" aria-label="${likes} likes">${LIKE_SM_SVG}${likes > 0 ? ` ${likes}` : ""}</span>
                </div>
                <h2><a href="${url}">${esc(p.title)}</a></h2>
${p.excerpt ? `                    <p class="mmd-blog-card-excerpt">${esc(p.excerpt)}</p>\n` : ""}${tg.length ? `                <div class="mmd-blog-taglist">
${tg.slice(0, 4).map((x) => `                        <a class="mmd-blog-tag" href="${tagUrl(x)}">#${esc(x)}</a>`).join("\n")}
                </div>\n` : ""}            </div>
        </article>`;
    })
    .join("\n");

  let pager = "";
  if (last > 1) {
    const half = Math.floor(WINDOW / 2);
    let start = Math.max(1, cur - half);
    const end = Math.min(last, start + WINDOW - 1);
    start = Math.max(1, end - WINDOW + 1);
    pager = `<nav class="mmd-blog-pager" aria-label="Blog pages">
${cur > 1 ? `            <a class="mmd-blog-pg mmd-blog-pg-edge" href="${pageUrl(1)}" rel="first">&laquo; First</a>
            <a class="mmd-blog-pg mmd-blog-pg-edge" href="${pageUrl(cur - 1)}" rel="prev">&lsaquo; Back</a>\n` : ""}${start > 1 ? '        <span class="mmd-blog-pg-gap">&hellip;</span>\n' : ""}${Array.from({ length: end - start + 1 }, (_, k) => start + k)
      .map((i) => `                    <a class="mmd-blog-pg${i === cur ? " is-active" : ""}" href="${pageUrl(i)}"${i === cur ? ' aria-current="page"' : ""}>${i}</a>`)
      .join("\n")}
${end < last ? '        <span class="mmd-blog-pg-gap">&hellip;</span>\n' : ""}${cur < last ? `                    <a class="mmd-blog-pg mmd-blog-pg-edge" href="${pageUrl(cur + 1)}" rel="next">Next &rsaquo;</a>
            <a class="mmd-blog-pg mmd-blog-pg-edge" href="${pageUrl(last)}" rel="last">Last &raquo;</a>\n` : ""}        <span class="mmd-blog-pg-count">Page ${cur} of ${last}</span>
    </nav>`;
  }

  const ld = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Blog — Tertiary Courses",
    url: `${SITE}/blog`,
    publisher: { "@type": "Organization", name: STORE_NAME },
    mainEntity: { "@type": "ItemList", itemListElement: posts.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.title, url: `${SITE}/blog/${p.url_key}` })) },
  };

  const inner = `<div class="mmd-blog">
    <header class="mmd-blog-header">
                <p class="mmd-blog-kicker">[ BLOG &middot; ${t} ${t === 1 ? "ARTICLE" : "ARTICLES"} ]</p>
        <h1>Level up with <span class="mmd-blog-accent">AI &amp; tech skills</span> that pay for themselves.</h1>
                <p class="mmd-blog-sub">Practical guides from our trainers — plus how to fund your upskilling with
            <strong>WSQ funding</strong> and <strong>SkillsFuture Credit</strong>.</p>
            </header>
    <form class="mmd-blog-search" method="get" action="/blog" role="search">
        <span class="mmd-blog-search-icon" aria-hidden="true">${SEARCH_SVG}</span>
        <input type="search" name="q" value="${esc(query)}" placeholder="Search blog posts&hellip;" aria-label="Search blog posts" maxlength="200"/>
        <button type="submit">Search</button>
    </form>
${query ? `        <p class="mmd-blog-search-summary">
        <strong>${n}</strong> ${Number(n) === 1 ? "article" : "articles"} matching &ldquo;${esc(query)}&rdquo;
        <a class="mmd-blog-search-clear" href="/blog">Clear search</a>
    </p>\n` : ""}${allTags.length ? `            <div class="mmd-blog-filter${opts.tag ? "" : " is-collapsed"}" id="mmd-blog-filter">
        <span class="mmd-blog-filter-label">Tags</span>
        <a class="mmd-blog-tag${opts.tag ? "" : " is-active"}" href="/blog">All</a>
${allTags.map((x) => `            <a class="mmd-blog-tag${opts.tag === x ? " is-active" : ""}" href="${tagUrl(x)}">#${esc(x)}</a>`).join("\n")}
        </div>
    <button type="button" class="mmd-blog-filter-toggle" id="mmd-blog-filter-toggle"
            aria-controls="mmd-blog-filter" aria-expanded="${opts.tag ? "true" : "false"}">
        ${opts.tag ? "Show fewer tags &#9650;" : "Show all tags &#9660;"}    </button>
    ${LIST_SCRIPT}` : ""}
${posts.length ? `<div class="mmd-blog-grid">\n${cards}\n    </div>\n${pager}` : `    <p class="mmd-blog-empty">No articles found.</p>`}
        </div>
${posts.length ? `<script type="application/ld+json">\n${JSON.stringify(ld)}</script>` : ""}`;
  return layoutHtml("col1-layout", inner, "");
}

/** mmd/blog/view.phtml */
export async function blogPostHtml(urlKey: string) {
  const [p] = await q<any>("SELECT * FROM mmd_blog_post WHERE url_key = ? AND status = 1", [urlKey]);
  if (!p) return null;
  const tags = (await tagsFor([p.post_id])).get(p.post_id)!;
  const content = publicHtml(await processHtml(p.content));
  const hero = heroOf(p.hero_image_url);
  const likes = Number(p.likes) || 0;
  const author = String(p.author || STORE_NAME);
  const words = String(p.content ?? "").replace(/<[^>]*>/g, " ").match(/[A-Za-z'-]+/g)?.length ?? 0;
  const minutes = Math.max(1, Math.round(words / 220));
  const postUrl = `${SITE}/blog/${p.url_key}`;
  const eu = encodeURIComponent(postUrl);
  const et = encodeURIComponent(p.title);
  const share = [
    ["linkedin", "LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${eu}`],
    ["x", "X", `https://twitter.com/intent/tweet?url=${eu}&amp;text=${et}`],
    ["facebook", "Facebook", `https://www.facebook.com/sharer/sharer.php?u=${eu}`],
    ["whatsapp", "WhatsApp", `https://wa.me/?text=${et}%20${eu}`],
    ["email", "Email", `mailto:?subject=${et}&amp;body=${eu}`],
  ];
  const courses = await coursesBySku(String(p.related_skus ?? "").split(",").map((s: string) => s.trim()).filter(Boolean), 4);
  const pub = p.published_at instanceof Date ? p.published_at : new Date(p.published_at);
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: p.title,
    description: String(p.meta_description || p.excerpt || "").replace(/<[^>]*>/g, "").trim(),
    url: postUrl,
    inLanguage: "en",
    wordCount: words,
    datePublished: pub.toISOString(),
    dateModified: (p.updated_at ? new Date(p.updated_at) : pub).toISOString(),
    author: { "@type": "Organization", name: author, url: SITE },
    publisher: { "@type": "Organization", name: STORE_NAME, logo: { "@type": "ImageObject", url: `${SITE}/skin/frontend/ultimo/default/images/TertiaryCoursesSingapore.png` } },
    mainEntityOfPage: { "@type": "WebPage", "@id": postUrl },
    image: hero || `${SITE}/skin/frontend/ultimo/default/images/TertiaryCoursesSingapore.png`,
  };
  if (tags.length) schema.keywords = tags.join(", ");
  if (likes > 0) schema.interactionStatistic = { "@type": "InteractionCounter", interactionType: "https://schema.org/LikeAction", userInteractionCount: likes };
  const crumbsLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE}/blog` },
      { "@type": "ListItem", position: 3, name: p.title, item: postUrl },
    ],
  };

  const inner = `<article class="mmd-blog mmd-blog-post" itemscope itemtype="https://schema.org/Article">
    <div class="mmd-blog-post-hero${hero ? "" : " is-fallback"}" style="aspect-ratio:32/9;max-height:300px;">
${hero ? `            <img src="${esc(hero)}" alt="${esc(p.title)}" itemprop="image"/>` : `            ${fallbackHero(p.title, tags)}`}
    </div>
    <header class="mmd-blog-post-head">
        <p class="mmd-blog-crumb"><a href="/blog">Blog</a> <span>/</span> ${esc(p.title)}</p>
        <h1 itemprop="headline">${esc(p.title)}</h1>
        <div class="mmd-blog-post-meta">
            <span class="mmd-blog-meta-item">
                ${AUTHOR_SVG}
                <span itemprop="author">${esc(author)}</span>
            </span>
            <span class="mmd-blog-meta-item">
                ${DATE_SVG}
                <time itemprop="datePublished" datetime="${esc(String(p.published_at instanceof Date ? p.published_at.toISOString().slice(0, 10) : p.published_at))}">${dmy(p.published_at, "d M Y")}</time>
            </span>
            <span class="mmd-blog-meta-item">
                ${CLOCK_SVG}
                ${minutes} min read
            </span>
        </div>
        <div class="mmd-blog-actions">
            <div class="mmd-blog-share" aria-label="Share this article">
                <span class="mmd-blog-share-label">Share</span>
${share.map(([k, l, h]) => `                    <a class="mmd-blog-share-ic mmd-share-${k}" href="${h}" target="_blank" rel="noopener nofollow" title="Share on ${l}" aria-label="Share on ${l}">${SHARE[k]}</a>`).join("\n")}
                <button type="button" class="mmd-blog-share-ic mmd-share-copy" id="mmd-blog-copy" data-url="${postUrl}" title="Copy link" aria-label="Copy link">${COPY_SVG}</button>
            </div>
            <button type="button" class="mmd-blog-like" id="mmd-blog-like"
                 data-post="${p.post_id}"
                 data-url="/blog/index/like/"
                 aria-label="Like this article">
                ${LIKE_SVG}
                <span class="mmd-blog-like-count" id="mmd-blog-like-count">${likes > 0 ? likes : ""}</span>
                <span class="mmd-blog-like-label">Like</span>
            </button>
        </div>
    </header>
    <div class="mmd-blog-post-body" itemprop="articleBody">
        ${content}
    </div>
    <!-- Lead magnet CTA: every post funnels readers to course registration. -->
    <aside class="mmd-blog-cta">
        <h2>Ready to build this skill? &#127891;</h2>
        <p>Join the hands-on, instructor-led training below. <strong>WSQ courses enjoy up to 70% SkillsFuture (WSQ) funding</strong> for eligible Singaporeans and PRs, and you can <strong>offset the fee with your SkillsFuture Credit</strong>. Seats are limited — reserve yours today.</p>
${courses.length ? `        <div class="mmd-blog-cta-courses">
${courses.map((c) => `            <a class="mmd-blog-cta-course" href="${c.url}">
                <span class="mmd-blog-cta-course-name">${esc(c.name)}</span>
                <span class="mmd-blog-cta-course-action">View schedule &amp; register &rarr;</span>
            </a>`).join("\n")}
        </div>` : `        <p><a class="mmd-blog-cta-course" href="/">Browse all courses &rarr;</a></p>`}
    </aside>
${tags.length ? `    <footer class="mmd-blog-post-tags">
        <span class="mmd-blog-tags-label">${TAGS_SVG}${TAGS_LABEL}</span>
${tags.map((x) => `            <a class="mmd-blog-tag" href="${tagUrl(x)}">#${esc(x)}</a>`).join("\n")}
    </footer>` : ""}
    <p class="mmd-blog-backlink-row"><a class="mmd-blog-backlink" href="/blog">&larr; Back to all articles</a></p>
</article>
<script type="application/ld+json">
${JSON.stringify(schema)}
</script>
<script type="application/ld+json">
${JSON.stringify(crumbsLd)}
</script>
${VIEW_SCRIPT}`;
  return layoutHtml("col1-layout", inner, "");
}
