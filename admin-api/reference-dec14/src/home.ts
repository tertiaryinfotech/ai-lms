// Homepage body, ported from the PHP templates that render it on the SG store:
//   ultraslideshow slideshow, cms page "home" (with catalog/product/list_featured_slider.phtml blocks),
//   mmd/blog/home.phtml and mmd/reviews/home.phtml in the postscript, sidebar = categories.phtml.

import { createHash, randomBytes } from "node:crypto";
import { q, STORE_ID } from "./db.js";
import { cmsBlock, renderSegments } from "./cms.js";
import { featured } from "./catalog.js";
import { sidebarBlockHtml } from "./chrome.js";
import { convert, formatPrice } from "./currency.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
const hash = () => randomBytes(16).toString("hex");
const money = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** PHP float-to-string for the hidden GST inputs (750 -> "750", 817.5 -> "817.5"). */
const phpNum = (n: number) => String(Math.round(n * 10000) / 10000);

type Card = Awaited<ReturnType<typeof featured>>[number];

/** catalog/product/price.phtml, SG store, simple price (the course list price). */
export function priceBoxHtml(c: Card, suffix: string) {
  const price = c.specialPrice != null && c.specialPrice < (c.price ?? Infinity) ? c.specialPrice : c.price ?? 0;
  const base = c.price ?? 0;
  return `    <div class="price-box">
                                                                <span class="regular-price" id="product-price-${c.id}${suffix}">
                                            <span class="price">${formatPrice(price)}</span>                                                        </span><span style='font-weight:bold' class='gst_price'>(GST-exclusive)</span>
<span class='gst_price'>
<input id='mainGPrice' name="mainGPrice" type='hidden' value="${phpNum(convert(convert(base)))}"/>
<input id='gtPH' name="gtPH" type='hidden' value="${phpNum(convert(convert(base) * 1.09))}"/>
<div class="gst_tax" id="gst_wrapper" style="display:block;">
<span class="price" id='gtP'>
${formatPrice(price * 1.09)}</span>
(GST-inclusive)</div><style>.gst_tax { display:block !important; } .gst_tax .price { color:grey !important;font-size: 1em !important;}</style>
        </div>`;
}

/** review/helper/summary_short.phtml */
export function ratingsShortHtml(r: { pct: number; count: number } | null) {
  if (!r) return "";
  return `    <div class="ratings">
                    <div class="rating-box">
                <div class="rating" style="width:${Math.round(r.pct)}%"></div>
            </div>
                <span class="amount">${r.count} Review(s)</span>
    </div>
`;
}

/** catalog/product/list_featured_slider.phtml (one {{block type="ultimo/product_list_featured"}}). */
export function featuredSliderHtml(title: string, courses: Card[], opts: { breakpoints: string; pagination: boolean; centered: boolean }) {
  if (!courses.length) return "";
  const h = hash();
  const id = `itemslider-featured-${h}`;
  const cls = ` itemslider-responsive${courses.length === 1 ? " single-item" : ""}`;
  const grid = opts.centered ? " centered" : "";
  const items = courses
    .map((c) => {
      const img = c.image
        ? `<img width="1600" height="900" style="height:auto" class="lazyOwl" data-src="${esc(c.image)}" alt="${esc(c.name)}" />`
        : `<img class="lazyOwl" data-src="/skin/frontend/ultimo/default/images/catalog/product/placeholder/small_image.jpg" alt="${esc(c.name)}" />`;
      return `        <div class="item">
            <div class="product-image-wrapper" style="max-width:250px;">
                <a href="${c.url}" title="${esc(c.name)}" class="product-image">
                        ${img}
                </a>
            </div> <!-- end: product-image-wrapper -->
            <h3 class="product-name"><a href="${c.url}" title="${esc(c.name)}">${esc(c.name)}</a></h3>
                        <div class="home-rating">${c.rating ? ratingsShortHtml(c.rating) : ""}</div>
${priceBoxHtml(c, h)}
            <div class="actions">
<p><button type="button" title="Register Now" class="button btn-cart" onclick="setLocation('${c.url}')"><span><span>Register Now</span></span></button></p>
            </div>
        </div>`;
    })
    .join("\n");
  return `<h3 class="section-title padding-right">${esc(title)}</h3>
<div class="itemslider-wrapper slider-arrows1 slider-arrows1-pos-top-right slider-pagination1">
    <div id="${id}" class="itemslider${cls} products-grid${grid}">
${items}
    </div> <!-- end: itemslider -->
</div> <!-- end: itemslider-wrapper -->
<script type="text/javascript">
//<![CDATA[
    jQuery(function($) {
        var owl = $('#${id}');
        owl.owlCarousel({
            lazyLoad: true,
            itemsCustom: [ ${opts.breakpoints} ],
            responsiveRefreshRate: 50,
            slideSpeed: 200,
            paginationSpeed: 500,
            scrollPerPage: true,
            stopOnHover: true,
            rewindNav: true,
            rewindSpeed: 600,
            pagination: ${opts.pagination ? "true" : "false"},
            navigation: true,
            navigationText: false
        }); //end: owl
    });
//]]>
</script>`;
}

/** Infortis_UltraSlideshow: blocks from ultraslideshow/general/blocks, Owl singleItem with fadeUp. */
async function slideshowHtml() {
  const [cfg] = await q<any>("SELECT value FROM core_config_data WHERE path = 'ultraslideshow/general/blocks' AND scope_id IN (0, ?) ORDER BY scope_id DESC LIMIT 1", [STORE_ID]);
  const ids = String(cfg?.value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const slides: string[] = [];
  for (const id of ids) {
    const html = await cmsBlock(id);
    if (html) slides.push(html);
  }
  if (!slides.length) return "";
  const id = `slideshow-${createHash("md5").update(ids.join(",")).digest("hex")}`;
  return `            <div class="the-slideshow-wrapper-outer" >
            <div class="the-slideshow-wrapper">
                <div class="the-slideshow    slider-arrows2 slider-pagination2 pagination-pos-over-bottom-centered">
                    <div id="${id}" class="slides">
${slides.map((s) => `                        <div class="item slide">\n                                ${s}                            </div>`).join("\n")}
                    </div> <!-- end: slides -->
                </div> <!-- end: the-slideshow -->
            </div> <!-- end: the-slideshow-wrapper -->
            </div> <!-- end: the-slideshow-wrapper-outer -->
<script type="text/javascript">
//<![CDATA[
    jQuery(function($) {
        var owl = $('#${id}');
        owl.owlCarousel({
            singleItem: true,
            slideSpeed: 200,
            paginationSpeed: 500,
            autoPlay: 10000,
            stopOnHover: true,
            rewindNav: true,
            rewindSpeed: 600,
            autoHeight: true,
            transitionStyle: 'fadeUp',
            navigation: true,
            navigationText: false
        }); //end: owl
    });
//]]>
</script>`;
}

const LIKE_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>`;

/** mmd/blog/home.phtml: latest 4 published posts. */
async function blogHomeHtml() {
  const posts = await q<any>(
    "SELECT post_id, title, url_key, excerpt, hero_image_url, published_at, likes FROM mmd_blog_post WHERE status = 1 ORDER BY published_at DESC, post_id DESC LIMIT 4",
  );
  if (!posts.length) return "";
  const tags = await q<any>(
    "SELECT bpt.post_id, t.name FROM mmd_blog_post_tag bpt JOIN tag t ON t.tag_id = bpt.tag_id WHERE bpt.post_id IN (?) ORDER BY t.name",
    [posts.map((p) => p.post_id)],
  );
  const d = (v: Date | string) => {
    const x = v instanceof Date ? v : new Date(v);
    return `${String(x.getDate()).padStart(2, "0")}-${String(x.getMonth() + 1).padStart(2, "0")}-${x.getFullYear()}`;
  };
  const cards = posts
    .map((p) => {
      const url = `/blog/${p.url_key}`;
      const hero = String(p.hero_image_url ?? "").replace(/^https:\/\/www\.tertiarycourses\.com\.sg\//, "/");
      const kicker = tags.filter((t) => t.post_id === p.post_id).slice(0, 2).map((t) => t.name);
      const heroHtml = hero
        ? `<img src="${esc(hero)}" alt="${esc(p.title)}" loading="lazy"/>`
        : `<span class="mmd-blog-hero-fallback"><span class="mmd-blog-hero-kicker">[ ${esc(kicker.length ? kicker.join(" · ").toUpperCase() : "ARTICLE")} ]</span><span class="mmd-blog-hero-title">${esc(p.title)}</span></span>`;
      const likes = Number(p.likes) || 0;
      return `        <article class="mmd-blog-card">
            <a class="mmd-blog-card-hero" href="${url}">
                    ${heroHtml}
            </a>
            <div class="mmd-blog-card-body">
                <div class="mmd-blog-card-meta">
                    <span class="mmd-blog-date">${d(p.published_at)}</span>
                    <span class="mmd-blog-likes-inline" aria-label="${likes} likes">${LIKE_SVG} ${likes}</span>
                </div>
                <h3><a href="${url}">${esc(p.title)}</a></h3>
${p.excerpt ? `                    <p class="mmd-blog-card-excerpt">${esc(p.excerpt)}</p>\n` : ""}                <a class="mmd-blog-readmore" href="${url}">Read article &rarr;</a>
            </div>
        </article>`;
    })
    .join("\n");
  return `<div class="mmd-blog-home">
    <div class="mmd-blog-home-head">
        <div>
            <p class="mmd-blog-kicker">[ FROM OUR BLOG ]</p>
            <h2>Guides to upskill — and fund it</h2>
        </div>
        <a class="mmd-blog-home-all" href="/blog">View all articles &rarr;</a>
    </div>
    <div class="mmd-blog-grid">
${cards}
    </div>
</div>`;
}

/** PHP crc32() (unsigned) for MMD_Reviews_Helper_Data::getAvatarIndex. */
function crc32(s: string) {
  let c = ~0;
  for (const b of Buffer.from(s, "utf8")) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (~c >>> 0);
}
const initials = (name: string) => {
  const p = name.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return ((p[0][0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
};

/** MMD_Reviews_Helper_Data::getFeaturedReviews: random (homepage, 4) or newest first (testimonials, all). */
async function featuredReviewCards(random: boolean, limit: number, readMore: boolean) {
  const rows = await q<any>(
    `SELECT r.review_id, r.entity_pk_value, r.created_at, d.title, d.detail, d.nickname
       FROM review r JOIN review_detail d ON d.review_id = r.review_id
       JOIN review_store s ON s.review_id = r.review_id AND s.store_id = ?
      WHERE r.is_featured = 1 AND r.status_id = 1 ORDER BY ${random ? "RAND()" : "r.created_at DESC"}${limit ? ` LIMIT ${limit}` : ""}`,
    [STORE_ID],
  );
  if (!rows.length) return "";
  const avg = await q<any>("SELECT review_id, AVG(value) v FROM rating_option_vote WHERE review_id IN (?) GROUP BY review_id", [rows.map((r) => r.review_id)]);
  const score = new Map(avg.map((a) => [a.review_id, Math.round(Number(a.v) * 10) / 10]));
  const names = await q<any>(
    `SELECT e.entity_id, n.value name, u.value url_key FROM catalog_product_entity e
       LEFT JOIN catalog_product_entity_varchar n ON n.entity_id = e.entity_id AND n.store_id = 0
            AND n.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 4 AND attribute_code = 'name')
       LEFT JOIN catalog_product_entity_varchar u ON u.entity_id = e.entity_id AND u.store_id = 0
            AND u.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 4 AND attribute_code = 'url_key')
      WHERE e.entity_id IN (?)`,
    [rows.map((r) => r.entity_pk_value)],
  );
  const course = new Map(names.map((n) => [n.entity_id, n]));
  const month = (v: Date | string) => (v instanceof Date ? v : new Date(v)).toLocaleDateString("en-US", { month: "short", year: "numeric" });
  const isoDay = (v: Date | string) => {
    const x = v instanceof Date ? v : new Date(v);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  };
  const cards = rows
    .map((r) => {
      const s = score.get(r.review_id) ?? 5;
      const full = Math.floor(s);
      const stars = [1, 2, 3, 4, 5].map((i) => `                        <span class="mmd-rev-star${i <= full ? " is-on" : ""}">&#9733;</span>`).join("\n");
      const c = course.get(r.entity_pk_value);
      const name = String(r.nickname ?? "");
      return `        <article class="mmd-rev-card">
            <div class="mmd-rev-meta">
                <div class="mmd-rev-stars" aria-label="${s} out of 5">
${stars}
                </div>
                    <time class="mmd-rev-date" datetime="${isoDay(r.created_at)}">${month(r.created_at)}</time>
            </div>
${r.title ? `                <h3 class="mmd-rev-title">${esc(r.title)}</h3>\n` : ""}            <blockquote class="mmd-rev-quote">${esc(String(r.detail ?? ""))}</blockquote>
${readMore && [...String(r.detail ?? "")].length > 600 ? `                <details class="mmd-rev-more">\n                    <summary>Read more</summary>\n                </details>\n` : ""}            <div class="mmd-rev-foot">
                <span class="mmd-rev-avatar mmd-rev-av-${crc32(name) % 6}">${esc(initials(name))}</span>
                <div class="mmd-rev-who">
                    <span class="mmd-rev-name">${esc(name)}</span>
${c?.name ? (c.url_key ? `                            <a class="mmd-rev-course" href="/${c.url_key}.html">${esc(c.name)}</a>` : `                            <span class="mmd-rev-course">${esc(c.name)}</span>`) : ""}
                </div>
            </div>
        </article>`;
    })
    .join("\n");
  return cards;
}

/** mmd/reviews/home.phtml: 4 random featured reviews. */
async function reviewsHomeHtml() {
  const cards = await featuredReviewCards(true, 4, false);
  if (!cards) return "";
  return `<div class="mmd-rev-home">
    <div class="mmd-rev-head">
        <div>
            <p class="mmd-rev-kicker">[ LEARNER STORIES ]</p>
            <h2>What our learners say</h2>
        </div>
        <a class="mmd-rev-all" href="/testimonials">View all testimonials &rarr;</a>
    </div>
    <div class="mmd-rev-grid">
${cards}
    </div>
</div>`;
}

/** mmd/reviews/list.phtml — /testimonials, every featured review newest first. */
export async function testimonialsInnerHtml() {
  const cards = await featuredReviewCards(false, 0, true);
  return `<div class="mmd-rev-page">
    <div class="mmd-rev-header">
        <p class="mmd-rev-kicker">[ TESTIMONIALS ]</p>
        <h1>What our <span class="mmd-rev-accent">learners say</span></h1>
        <p class="mmd-rev-sub">Real feedback from learners who trained with
            <strong>Tertiary Infotech Academy</strong> — across WSQ, IBF and
            self-sponsored courses.</p>
    </div>
${cards ? `    <div class="mmd-rev-grid mmd-rev-grid-page">\n${cards}\n    </div>` : `        <p class="mmd-rev-empty">No testimonials have been published yet.</p>`}
</div>`;
}

/** Full <main> of the homepage (page/2columns-left.phtml with the blocks the SG layout puts in it). */
export async function homeMainHtml() {
  const [page] = await q<any>(
    `SELECT p.content_heading, p.content FROM cms_page p JOIN cms_page_store s ON s.page_id = p.page_id
      WHERE p.identifier = 'home' AND p.is_active = 1 AND s.store_id IN (0, ?) ORDER BY s.store_id DESC LIMIT 1`,
    [STORE_ID],
  );
  const segments = page ? await renderSegments(page.content) : [];
  let std = "";
  for (const s of segments) {
    if (s.type === "html") std += s.html;
    else std += featuredSliderHtml(s.title, s.courses, { breakpoints: s.breakpoints, pagination: s.pagination, centered: s.centered });
  }
  return `<main class="main-container col2-left-layout" role="main">
            <div class="main-before-top-container"></div>
            <div class="main container">
                <div class="inner-container">
                    <div class="preface"></div>
                    <div class="col-main grid12-9 grid-col2-main no-gutter">
${await slideshowHtml()}
    <div class="page-title">
        <h1>${esc(page?.content_heading ?? "")}</h1>
    </div>
<div class="std">${std}</div>                    </div>
                    <div class="col-left sidebar grid12-3 grid-col2-sidebar no-gutter">${await sidebarBlockHtml(null)}</div>
                    <div class="postscript">${await blogHomeHtml()}${await reviewsHomeHtml()}</div>
                </div>
            </div>
        </main>`;
}
