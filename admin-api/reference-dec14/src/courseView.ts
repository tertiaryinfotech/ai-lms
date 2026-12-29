// Course page <main>, ported from the SG templates: catalog/product/view.phtml, view/media (img-box),
// view/rightData.phtml, view/tabs.phtml (+ description / prerequisite / whoshouldattend / trainers / video /
// artefacts tabs), customoptions/*.phtml, catalog/product/price.phtml, review/product/view/list.phtml,
// catalog/product/list/upsell + related sliders. The card logic is in coursePage.ts.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { q, STORE_ID } from "./db.js";
import { course } from "./catalog.js";
import { breadcrumbsHtml } from "./categoryPage.js";
import { turnstileHtml } from "./turnstile.js";
import { ratingsShortHtml } from "./home.js";
import type { CartItem } from "./storefrontState.js";
import { fundingPercent, registrationConfig, FormError } from "./registrationPricing.js";
import { convert, currencySymbol, formatPrice, formatRaw } from "./currency.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const snip = (f: string) => readFileSync(path.join(here, "snippets/course", f), "utf8");
const ICONS: Record<string, string> = JSON.parse(snip("icons.json"));
const SHARE: Record<string, string> = JSON.parse(snip("share-icons.json"));
const JS = Object.fromEntries(
  ["zoom", "like", "funding-tag", "description-topics", "description-shims", "courseinfo-accordion", "trainers", "reviews-pager", "tabs", "recommended-tabs"].map((n) => [n, snip(`${n}.js.html`)]),
);
const CAP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 1.66 4 3 6 3s6-1.34 6-3v-5"/></svg>';
const INFO_ICONS: Record<string, string> = {
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  bar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 1 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
};
const SITE = "https://www.tertiarycourses.com.sg";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const phpNum = (n: number) => String(Math.round(n * 10000) / 10000);

type C = NonNullable<Awaited<ReturnType<typeof course>>>;

function card(kind: string, title: string, body: string, opts: { std?: boolean; extra?: string; icon?: string } = {}) {
  return `<section class="course-policy-card course-policy-card--${kind}${opts.extra ? " " + opts.extra : ""}">
							<header class="course-policy-card__header">
								<span class="course-policy-card__icon" aria-hidden="true">
									${opts.icon ?? ICONS[kind] ?? ICONS.about}
								</span>
								<h3 class="course-policy-card__title">${title}</h3>
							</header>
							<div class="course-policy-card__body${opts.std === false ? "" : " std"}">${body}</div>
						</section>`;
}

/** view/rightData.phtml */
function infoCardHtml(c: C) {
  const tiles = c.infoCard
    .map(
      (r) => `                    <li class="course-info-tile">
                <span class="course-info-tile__icon" aria-hidden="true">${INFO_ICONS[r.icon]}</span>
                <span class="course-info-tile__body">
                    <span class="course-info-tile__label">${esc(r.label)}</span>
                    <span class="course-info-tile__value">${esc(r.value)}</span>
                </span>
            </li>`,
    )
    .join("\n");
  return `<section class="course-info-card" aria-labelledby="course-info-heading">
    <header class="course-info-card__header">
        <h3 id="course-info-heading" class="course-info-card__title">Course Information</h3>
    </header>
${c.infoCard.length ? `        <ul class="course-info-grid">\n${tiles}\n            </ul>` : ""}
        <div class="course-info-venue">
        <div class="course-info-venue__head">
            <span class="course-info-venue__icon" aria-hidden="true">${INFO_ICONS.pin}</span>
            <h4 class="course-info-venue__title">Venue</h4>
        </div>
        <div class="course-info-venue__body">
            ${c.page.venue}        </div>
    </div>
    </section>`;
}

/** Media block (Ultimo view/media.phtml with Cloud Zoom + Owl thumbnails). */
function mediaHtml(c: C) {
  const img = c.image ?? "/skin/frontend/ultimo/default/images/catalog/product/placeholder/image.jpg";
  return `<div class="img-box img-box-style1">
        <p class="product-image simple-mode" style="max-width: 512px;">
            <a  href="${esc(img)}"
                class="cloud-zoom product-image-gallery"                 id="zoom1"
                rel="position:'inside',showTitle:false,lensOpacity:0.5,smoothMove:3,zoomWidth:427,zoomHeight:275,adjustX:0,adjustY:0">
                <img id="image-main"                     class="gallery-image visible"                     src="${esc(img)}"
                    alt="${esc(c.name)}"
                    title="${esc(c.name)}"
                    fetchpriority="high"                     itemprop="image" />
            </a>
                    </p>
        <div class="more-images slider-arrows3 itemslider-thumbnails count-1">
        <div id="itemslider-zoom" class="thumbnails slides">
                    <div class="item" >
                        <a href="${esc(img)}" class="cloud-zoom-gallery lightbox-group" title="${esc(c.name)}"
                            rel="useZoom:'zoom1', smallImage: '${esc(img)}'">
                                <img class="lazyOwl" data-src="${esc(img)}" alt="${esc(c.name)}" loading="lazy" decoding="async"/>
                        </a>
                    </div>
                </div>
    </div> <!-- end: more-images -->
</div> <!-- end: img-box -->
${JS.zoom}`;
}

/** customoptions/catalog-product-view-options-type-*.phtml */
type RegistrationSettings = Awaited<ReturnType<typeof registrationConfig>>;

async function optionsHtml(c: C, edit?: CartItem, settings?: RegistrationSettings) {
  if (!c.options.length) return "";
  const ids = c.options.map((o) => o.id);
  const meta = await q<any>(`SELECT option_id, qnty_input FROM catalog_product_option WHERE option_id IN (?)`, [ids]);
  const qtyId = c.options.find((o) => meta.some((m) => m.option_id === o.id && Number(m.qnty_input) === 1))?.id;
  const desc = await q<any>(
    "SELECT option_id, description FROM custom_options_option_description WHERE option_id IN (?) AND store_id IN (0, ?) ORDER BY store_id",
    [ids, STORE_ID],
  ).catch(() => []);
  const note = new Map(desc.filter((d) => String(d.description ?? "").trim()).map((d) => [d.option_id, String(d.description)]));
  const defaults = new Set(
    (await q<any>("SELECT option_type_id FROM catalog_product_option_type_value WHERE option_id IN (?) AND `default` = 1", [ids])).map((r) => r.option_type_id),
  );
  const price = (p: number) => (p ? ` <span class="price-notice">+<span class="price">${formatPrice(p)}</span></span>` : "");
  const amount = (option: { price: number; priceType: string | null }) =>
    option.priceType === "percent" ? (c.price ?? 0) * option.price / 100 : option.price;
  const pricingAttributes = (option: { price: number; priceType: string | null; title: string }) =>
    settings ? `data-option-price="${amount(option)}" data-funding-percent="${fundingPercent(settings.config, option.title)}"` : "";
  const fundingBadge = (title: string) => {
    const percent = settings ? fundingPercent(settings.config, title) : 0;
    return percent > 0 ? `<span class="mmd-sg-badge">${percent}% off</span>` : "";
  };
  const out: string[] = [];
  c.options.forEach((o, idx) => {
    const checked = (id: number) => edit ? !!edit.options[o.id]?.includes(String(id)) : defaults.has(id);
    const entered = esc(edit?.options[o.id]?.[0] ?? "");
    const isLast = idx === c.options.length - 1;
    const req = o.required ? '<span class="required">&nbsp;*</span>' : "";
    const dt = `<dt><label>${esc(o.title)}${req}</label>\n${note.has(o.id) ? `<p class="note">${note.get(o.id)}</p>` : ""}</dt>`;
    const ddOpen = `<dd${isLast ? ' class="last"' : ""}>`;
    const dl = (inner: string) => `<div  class="option">\n<dl${isLast ? ' class="last"' : ""}>${inner}</dl>\n</div>`;
    const qtyHtml = o.id === qtyId
      ? `<span class="qty-holder"><label>No. of Participants
           <select class="input-select qty" name="qty">${Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}"${edit?.qty === i + 1 ? " selected" : ""}>${i + 1}</option>`).join("")}</select>
         </label></span>` : "";
    if (o.type === "radio" || o.type === "checkbox") {
      const items = o.values
        .map((v, i) => {
          const id = `options_${o.id}_${i + 2}`;
          const cls = `${o.type} ${o.required ? " validate-one-required-by-name" : ""} product-custom-option`;
          return `<li><input ${checked(v.id) ? "checked" : ""} ${pricingAttributes(v)} type="${o.type}" class="${cls}" ${o.required && o.type === "radio" ? "required" : ""} name="options[${o.id}]${o.type === "checkbox" ? "[]" : ""}" id="${id}" value="${v.id}" /><span class="label"><label for="${id}">${esc(v.title)} ${price(amount(v))}${fundingBadge(v.title)}</label></span></li>`;
        })
        .join("");
      out.push(dl(`${dt}\n${ddOpen}\n    <ul id="options-${o.id}-list" class="options-list">${items}</ul>${o.required ? `                        <span id="options-${o.id}-container"></span>` : ""}${qtyHtml}\n            </dd>`));
    } else if (o.type === "drop_down" || o.type === "multiple") {
      const opts = o.values.map((v) => {
        const schedule = o.title === "Course Date" ? ` data-course-time-groups="${esc(v.dependentIds.join(","))}"`
          : o.title === "Course Time" ? ` data-course-time-group="${esc(v.groupId)}"` : "";
        return `<option value="${v.id}" ${pricingAttributes(v)}${schedule}${checked(v.id) ? ' selected="selected"' : ""}>${esc(v.title)} ${v.price ? `+${formatPrice(amount(v))}` : ""}</option>`;
      }).join("");
      out.push(dl(`${dt}\n${ddOpen}\n    <select name="options[${o.id}]" id="select_${o.id}" class="${o.required ? " required-entry" : ""} product-custom-option" aria-label="${esc(o.title)}" ${o.required ? "required" : ""} ${o.type === "multiple" ? "multiple" : ""}><option value="">-- Please Select --</option>${opts}</select>${qtyHtml}</dd>`));
    } else if (o.type === "area") {
      out.push(`<div  class="option">\n<dl${isLast ? ' class="last"' : ""}>\n<dt><label>${esc(o.title)}${req}</label>\n        </dt>\n${ddOpen}\n        <textarea id="options_${o.id}_text" ${pricingAttributes(o)} aria-label="${esc(o.title)}" ${o.required ? "required" : ""} maxlength="${o.maxLength || 2000}"  class="${o.required ? " required-entry" : " "} product-custom-option" name="options[${o.id}]" rows="5" cols="25">${entered}</textarea>\n</dd>\n</dl>\n</div>`);
    } else if (o.type === "field") {
      out.push(`<div  class="option">\n<dl${isLast ? ' class="last"' : ""}>\n<dt><label>${esc(o.title)}${req}</label>\n        </dt>\n${ddOpen}\n        <input type="text" ${pricingAttributes(o)} aria-label="${esc(o.title)}" ${o.required ? "required" : ""} maxlength="${o.maxLength || 2000}" id="options_${o.id}_text" class="input-text${o.required ? " required-entry" : ""} product-custom-option" name="options[${o.id}]" value="${entered}" />\n</dd>\n</dl>\n</div>`);
    }
  });
  return `<div class="product-options" id="product-options-wrapper">
    ${edit && !qtyId ? `<input type="hidden" name="qty" value="${edit.qty}" />` : ""}
    ${out.join("\n")}
            <p class="required">* Required Fields</p>
    </div>
<div class="product-options-bottom">
    <div class="add-to-cart left-side">
        <p class="storefront-form-error error-msg" data-form-error role="alert" hidden></p>
        <button type="submit" id="product-addtocart-button" class="button btn-cart"><span><span>${edit ? "Update Booking" : "Register Your Interest"}</span></span></button>
    </div>
    <div class="paypal-wrapper"></div>
</div>`;
}

/** catalog/product/price.phtml (product view: no id suffix). */
function viewPriceHtml(c: C, settings?: RegistrationSettings) {
  const base = c.price ?? 0;
  const final = settings ? base : c.specialPrice != null && c.specialPrice < base ? c.specialPrice : base;
  const gstRate = settings?.taxRate ?? 0.09;
  return `    <div class="price-box" ${settings ? `data-course-price="${base}" data-course-gst="${gstRate}" data-currency-rate="${convert(1)}" data-currency-symbol="${esc(currencySymbol())}"` : ""}>
                                                                <span class="regular-price" id="product-price-${c.id}">
                                            <span class="price" data-fee-before-tax>${formatPrice(final)}</span>                                                        </span><span style='font-weight:bold' class='gst_price'>(GST-exclusive)</span>
<span class='gst_price'>
<input id='mainGPrice' name="mainGPrice" type='hidden' value="${phpNum(convert(convert(base)))}"/>
<input id='gtPH' name="gtPH" type='hidden' value="${phpNum(convert(convert(base) * (1 + gstRate)))}"/>
<div class="gst_tax" id="gst_wrapper" style="display:block;">
<span class="price" id='gtP'>
${formatPrice(final + base * gstRate)}</span>
(GST-inclusive)</div><style>.gst_tax { display:block !important; } .gst_tax .price { color:grey !important;font-size: 1em !important;}</style>
        </div>`;
}

/** Reviews summary under the title (review/helper/summary.phtml, with schema.org). */
function ratingsSummaryHtml(r: { pct: number; count: number } | null) {
  if (!r) return "";
  return `    <div class="ratings" itemprop="aggregateRating" itemscope itemtype="http://schema.org/AggregateRating">
            <meta itemprop="ratingValue" content="${Math.round(r.pct)}" />
        <meta itemprop="ratingCount" content="${r.count}" />
        <meta itemprop="worstRating" content="0" />
        <meta itemprop="bestRating" content="100" />
        <div class="rating-box">
            <div class="rating" style="width:${Math.round(r.pct)}%"></div>
        </div>
            <p class="rating-links">
            <a id="goto-reviews" href="#customer-reviews">${r.count} Review(s)</a>
            <span class="separator">|</span>
            <a id="goto-reviews-form" href="#review-form">Add Your Review</a>
        </p>
    </div>`;
}

function shareRowHtml(c: C) {
  const url = encodeURIComponent(SITE + c.url);
  const title = encodeURIComponent(c.page.displayName).replace(/%20/g, "%20");
  const links = [
    ["linkedin", "LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${url}`],
    ["x", "X", `https://twitter.com/intent/tweet?url=${url}&amp;text=${title}`],
    ["facebook", "Facebook", `https://www.facebook.com/sharer/sharer.php?u=${url}`],
    ["whatsapp", "WhatsApp", `https://wa.me/?text=${title}%20${url}`],
    ["email", "Email", `mailto:?subject=${title}&amp;body=${url}`],
  ];
  return `<div class="course-share-row">
				<div class="course-share" aria-label="Share this course">
					<span class="course-share__label">Share</span>
${links.map(([k, l, h]) => `											<a class="course-share__ic course-share__ic--${k}" href="${h}" target="_blank" rel="noopener nofollow" title="Share on ${l}" aria-label="Share on ${l}">${SHARE[k]}</a>`).join("\n")}
										<button type="button" class="course-share__ic course-share__ic--copy" id="course-share-copy" data-url="${SITE}${c.url}" title="Copy link" aria-label="Copy link"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button>
				</div>
				<button type="button" class="course-like" id="course-like"
					data-product="${c.id}"
					data-url="/courses/index/like/"
					aria-label="Like this course"
					title="${c.views} view(s)">
					<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>
					<span class="course-like__count" id="course-like-count">${c.views}</span>
					<span class="course-like__label">Like</span>
				</button>
			</div>
${JS.like}`;
}

/** Pager with jumps (review list: frame 5, jump 5). */
function reviewPagerHtml(base: string, page: number, total: number, per: number) {
  const last = Math.max(1, Math.ceil(total / per));
  const from = (page - 1) * per + 1;
  const to = Math.min(total, page * per);
  const url = (n: number) => (n === 1 ? base : `${base}?p=${n}`);
  const frame = 5, jump = 5;
  let start = 1, end = last;
  if (last > frame) {
    const half = Math.ceil(frame / 2);
    if (page >= half && page <= last - half) { start = page - half + 1; end = start + frame - 1; }
    else if (page < half) { start = 1; end = frame; }
    else { start = last - frame + 1; end = last; }
  }
  let li = "";
  if (page > 1) li += `\n            <li class="previous">\n                <a class="previous ic ic-left" href="${url(page - 1)}" title="Previous"></a>\n            </li>`;
  if (start > 1) li += `\n            <li><a class="first" href="${url(1)}">1</a></li>`;
  if (start - 1 > 1) li += `\n            <li><a class="previous_jump" title="" href="${url(Math.max(2, start - jump))}">...</a></li>`;
  for (let n = start; n <= end; n++) li += n === page ? `\n                                    <li class="current">${n}</li>` : `\n                                                <li><a href="${url(n)}">${n}</a></li>`;
  if (last - end > 1) li += `\n                    <li><a class="next_jump" title="" href="${url(Math.min(last - 1, end + jump))}">...</a></li>`;
  if (end < last) li += `\n                  <li><a class="last" href="${url(last)}">${last}</a></li>`;
  if (page < last) li += `\n                    <li class="next">\n                <a class="next ic ic-right" href="${url(page + 1)}" title="Next"></a>\n            </li>`;
  return `        <div class="pager">
        <p class="amount">
                    ${last > 1 ? `Items ${from} to ${to} of ${total} total` : `<strong>${total} Item(s)</strong>`}            </p>
        <div class="limiter">
        <label>Show</label>
        <select onchange="setLocation(this.value)">
                    <option value="${base}?limit=10">
                10            </option>
                    <option value="${base}?limit=20">
                20            </option>
                    <option value="${base}?limit=50">
                50            </option>
                </select><span class="per-page"> per page</span>
    </div>
${last > 1 ? `        <div class="pages">\n        <strong>Page:</strong>\n        <ol>${li}\n                </ol>\n    </div>` : ""}
        </div>`;
}

/** review/product/view/list.phtml + the review form (form shown; posting reviews is a Phase 2 write). */
async function reviewsHtml(c: C, page: number, submitted: boolean) {
  const PER = 5;
  const rows = await q<any>(
    `SELECT r.review_id, r.created_at, d.title, d.detail FROM review r
       JOIN review_detail d ON d.review_id = r.review_id
       JOIN review_store s ON s.review_id = r.review_id AND s.store_id = ?
      WHERE r.entity_id = 1 AND r.entity_pk_value = ? AND r.status_id = 1
      ORDER BY r.created_at DESC, r.review_id DESC LIMIT ? OFFSET ?`,
    [STORE_ID, c.id, PER, (page - 1) * PER],
  );
  const total = c.reviews.count;
  const votes = rows.length
    ? await q<any>(
        `SELECT v.review_id, r.rating_code, v.percent FROM rating_option_vote v JOIN rating r ON r.rating_id = v.rating_id
          WHERE v.review_id IN (?) ORDER BY r.position, r.rating_id`,
        [rows.map((r) => r.review_id)],
      )
    : [];
  const ratings = await q<any>(
    `SELECT r.rating_id, r.rating_code, o.option_id, o.value FROM rating r JOIN rating_store s ON s.rating_id = r.rating_id AND s.store_id = ?
       JOIN rating_option o ON o.rating_id = r.rating_id WHERE r.entity_id = 1 ORDER BY r.position, r.rating_id, o.position`,
    [STORE_ID],
  ).catch(() => []);
  const d = (v: Date | string) => {
    const x = v instanceof Date ? v : new Date(v);
    return `${x.getMonth() + 1}/${x.getDate()}/${x.getFullYear()}`;
  };
  const items = rows
    .map((r) => {
      const vs = votes.filter((v) => v.review_id === r.review_id);
      const table = vs.length
        ? `                <table class="ratings-table">
                   <!-- <col width="1" />
                    <col />-->
                    <tbody>
${vs.map((v) => `                        <tr>
                            <th>${esc(v.rating_code)}</th>
                            <td>
                                <div class="rating-box">
                                    <div class="rating" style="width:${v.percent}%;"></div>
                                </div>
                            </td>
                        </tr>`).join("\n")}
                    </tbody>
                </table>`
        : "";
      return `            <dt>
            	<span class="heading">${esc(String(r.title ?? ""))}</span>
				Review by <span>Course Participant/Trainee</span>
            </dt>
            <dd>
${table}
                ${esc(String(r.detail ?? "")).replace(/\r?\n/g, "<br />\n")}
                <small class="date">(Posted on ${d(r.created_at)})</small>
            </dd>`;
    })
    .join("\n");
  const byRating = new Map<number, { code: string; opts: number[] }>();
  for (const r of ratings) {
    if (!byRating.has(r.rating_id)) byRating.set(r.rating_id, { code: r.rating_code, opts: [] });
    byRating.get(r.rating_id)!.opts.push(r.option_id);
  }
  const formRows = [...byRating.entries()]
    .map(([id, r]) => `                        <tr>
                            <th>${esc(r.code)}</th>
${r.opts.map((o, i) => `                                                    <td class="value"><input type="radio" name="ratings[${id}]" id="rating_${id}_${i + 1}" aria-label="${esc(r.code)}: ${i + 1}" value="${o}" class="radio" required /></td>`).join("\n")}
                                                </tr>`)
    .join("\n");
  return `
<div class="box-collateral box-reviews" id="customer-reviews">
    <div id="customer-reviews-list">
${rows.length ? `        <h2>Customer Reviews (${total})</h2>
        <dl>
${items}
        </dl>
${total > PER ? reviewPagerHtml(c.url, page, total, PER) : ""}` : ""}
    </div>
 <div class="form-add">
    <h2>Write Your Own Review</h2>
        <form action="/local-storefront/review" method="post" id="review-form" data-local-form>
          ${submitted ? '<p class="success-msg" role="status">Your review has been accepted for moderation.</p>' : ""}
          <p class="storefront-form-error error-msg" data-form-error role="alert" hidden></p>
          <input type="hidden" name="product" value="${c.id}" />
        <fieldset>
                        <h3>You're reviewing: <span>${esc(c.name)}</span></h3>
                            <h4>How do you rate this product? <em class="required">*</em></h4>
                <span id="input-message-box"></span>
                <table class="data-table" id="product-review-table">
                    <col />
                    <col width="1" />
                    <col width="1" />
                    <col width="1" />
                    <col width="1" />
                    <col width="1" />
                    <thead>
                        <tr>
                            <th>&nbsp;</th>
                            <th><span class="nobr">1 star</span></th>
                            <th><span class="nobr">2 stars</span></th>
                            <th><span class="nobr">3 stars</span></th>
                            <th><span class="nobr">4 stars</span></th>
                            <th><span class="nobr">5 stars</span></th>
                        </tr>
                    </thead>
                    <tbody>
${formRows}
                                        </tbody>
                </table>
                <input type="hidden" name="validate_rating" class="validate-rating" value="" />
                <script type="text/javascript">decorateTable('product-review-table')</script>
                            <ul class="form-list">
                    <li>
                        <label for="nickname_field" class="required"><em>*</em>Nickname</label>
                        <div class="input-box">
                            <input type="text" name="nickname" id="nickname_field" required maxlength="100" class="input-text required-entry"  />
                        </div>
                    </li>
                    <li>
                        <label for="summary_field" class="required"><em>*</em>Summary of Your Review</label>
                        <div class="input-box">
                            <input type="text" name="title" id="summary_field" required maxlength="150" class="input-text required-entry"  />
                        </div>
                    </li>
                    <li>
                        <label for="review_field" class="required"><em>*</em>Review</label>
                        <div class="input-box">
                            <textarea name="detail" id="review_field" required maxlength="5000" cols="5" rows="3" class="required-entry"></textarea>
                        </div>
                    </li>
                  </ul>
            </fieldset>
            <div class="buttons-set">
                ${turnstileHtml("Review")}${process.env.TURNSTILE_SITE_KEY ? `
                <span id="turnstile-error-msg"
                      style='display:none;color:#dc2626;font-size:13px;margin-top:6px;'>Spam check failed. Please refresh the page and try again.</span>` : ""}
                <button type="submit" title="Submit Review" class="button"><span><span>Submit Review</span></span></button>
            </div>
    </form>
</div>
</div>
<style>
#customer-reviews-list { transition: opacity .18s ease; }
#customer-reviews-list[aria-busy="true"] { opacity: .45; pointer-events: none; }
#customer-reviews-list > h2:focus { outline: none; }
#customer-reviews-list .pager .limiter { display: none; }
</style>
${JS["reviews-pager"]}`;
}

/** view/trainers.phtml */
function trainersHtml(c: C) {
  if (!c.trainers.length) return "";
  return `<style>
.course-trainers-acc{width:100%;margin:0;}
.course-trainers-acc .tacc-item{border:1px solid #e2e8f0;border-radius:10px;margin:0 0 12px;overflow:hidden;background:#fff;}
.course-trainers-acc .tacc-head{display:flex;align-items:center;gap:14px;width:100%;padding:16px 20px;background:#f8fafc;border:0;cursor:pointer;text-align:left;font:inherit;}
.course-trainers-acc .tacc-head:hover{background:#f1f5f9;}
.course-trainers-acc .tacc-item.is-open .tacc-head{background:#eef2ff;}
.course-trainers-acc .tacc-avatar{flex:0 0 auto;width:40px;height:40px;border-radius:50%;background:#2563eb;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;letter-spacing:.5px;}
.course-trainers-acc .tacc-name{flex:1 1 auto;font-size:17px;font-weight:700;color:#0f172a;}
.course-trainers-acc .tacc-chevron{flex:0 0 auto;width:12px;height:12px;border-right:2px solid #64748b;border-bottom:2px solid #64748b;transform:rotate(45deg);transition:transform .2s ease;margin-right:4px;}
.course-trainers-acc .tacc-item.is-open .tacc-chevron{transform:rotate(-135deg);}
.course-trainers-acc .tacc-body{display:none;padding:18px 22px 22px;line-height:1.7;color:#334155;}
.course-trainers-acc .tacc-item.is-open .tacc-body{display:block;}
.course-trainers-acc .tacc-body p{margin:0 0 12px;}
</style>
<h2>Trainers</h2>
<div class="std course-trainers-acc" id="trainers">
${c.trainers.map((t, i) => `        <div class="tacc-item${i === 0 ? " is-open" : ""}">
            <button type="button" class="tacc-head" aria-expanded="${i === 0 ? "true" : "false"}">
                <span class="tacc-avatar" aria-hidden="true">${esc(t.initials)}</span>
                <span class="tacc-name">${esc(t.name)}</span>
                <span class="tacc-chevron" aria-hidden="true"></span>
            </button>
            <div class="tacc-body">
                ${t.html}
            </div>
        </div>`).join("\n")}
</div>
${JS.trainers}`;
}

/** Tab "has content" rule from tabs.phtml. */
const hasContent = (html: string) => {
  const h = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/gi, "");
  if (/<(iframe|img|video|audio|object|embed|form)\b/i.test(h)) return true;
  return h.replace(/<[^>]*>/g, "").replace(/&nbsp;|[\s ]+/g, "") !== "";
};

function tabsHtml(c: C, reviews: string) {
  const description = c.description
    ? `    <h2 class="course-details-tab-heading">Course Details</h2>
    <section class="course-policy-card course-policy-card--learning course-details-card">
        <header class="course-policy-card__header">
            <span class="course-policy-card__icon" aria-hidden="true">
                ${CAP_ICON}
            </span>
            <h3 class="course-policy-card__title">What You'll Learn</h3>
        </header>
        <div class="course-policy-card__body std">
            ${c.descriptionRaw}
        </div>
    </section>
${c.assessment.length ? `        <section class="course-policy-card course-policy-card--assessment course-details-card">
            <header class="course-policy-card__header">
                <span class="course-policy-card__icon" aria-hidden="true">
                    ${ICONS.assessment}
                </span>
                <h3 class="course-policy-card__title">Assessment</h3>
            </header>
            <div class="course-policy-card__body">
                <ul class="course-assessment-list">
${c.assessment.map((a) => `                        <li>${esc(a)}</li>`).join("\n")}
                </ul>
            </div>
        </section>` : ""}
${JS["description-topics"]}
${JS["description-shims"]}`
    : "";
  const courseInfo = c.courseInfo.replace(/<[^>]*>/g, "").trim()
    ? `    <div class="std course-info-std">\n        ${c.courseInfo}    </div>\n${JS["courseinfo-accordion"]}`
    : "";
  const tabs: [string, string, string][] = [
    ["description", "Course Details", description],
    ["prerequisite", "Course Info", courseInfo],
    ["artefacts", "Artefacts", c.artefacts ? `    <h2>Artefacts</h2>\n    <div class="std course-artefacts">\n        ${c.artefacts}    </div>` : ""],
    ["video", "Video", c.video ? `    <h2>Video</h2>\n    <div class="std">\n        ${c.video}    </div>` : ""],
    ["whoshouldattend", "Job Roles", c.whoShouldAttend ? `    <h2>Job Roles</h2>\n    <div class="std course-jobroles">\n        ${c.whoShouldAttend}    </div>\n` : ""],
    ["trainers", "Trainers", trainersHtml(c)],
    ["tabreviews", "Review", reviews],
  ];
  const shown = tabs.filter(([, , h]) => hasContent(h));
  if (!shown.length) return "";
  return `<div class="box-collateral collateral-container box-tabs">
    <div id="product-tabs" class="gen-tabs gen-tabs--style1">
        <ul class="tabs clearer">
${shown.map(([a, t], i) => `                <li id="tab-${a}"><a href="#" ${i === 0 ? 'class="current"' : ""}>${t}</a></li>`).join("\n")}
        </ul>
        <div class="tabs-panels">${shown.map(([a, t, h]) => `<h2 class="acctab" id="acctab-${a}">${t}</h2><div class="panel">${h}</div>`).join("")}</div>
    </div>
${JS.tabs}
</div>`;
}

type Card2 = C["recommended"][number];
function upsellHtml(list: Card2[]) {
  if (!list.length) return "";
  return `<div class="box-collateral box-upsell"><div class="block block-upsell">
    <div class="itemslider-wrapper itemslider-upsell-wrapper slider-arrows1 slider-arrows1-pos-top-right slider-pagination1">
        <div id="itemslider-upsell" class="itemslider  itemslider-responsive products-grid centered">
${list.map((p) => `            <div class="item">
                <a href="${p.url}" title="${esc(p.name)}" class="product-image">
                        <img width="1600" height="900" style="height:auto" class="lazyOwl" data-src="${esc(p.image ?? "")}" alt="${esc(p.name)}" />
                </a>
                <h3 class="product-name"><a href="${p.url}" title="${esc(p.name)}">${esc(p.name)}</a></h3>
${p.rating ? ratingsShortHtml(p.rating) : ""}    <div class="price-box">
                                                                <span class="regular-price" id="product-price-${p.id}-upsell">
                                            <span class="price">${formatPrice(p.price ?? 0)}</span>                                                        </span><span style='font-weight:bold' class='gst_price'>(GST-exclusive)</span>
<span class='gst_price'>
<input id='mainGPrice' name="mainGPrice" type='hidden' value="${phpNum(convert(convert(p.price ?? 0)))}"/>
<input id='gtPH' name="gtPH" type='hidden' value="${phpNum(convert(convert(p.price ?? 0) * 1.09))}"/>
<div class="gst_tax" id="gst_wrapper" style="display:block;">
<span class="price" id='gtP'>
${formatPrice((p.price ?? 0) * 1.09)}</span>
(GST-inclusive)</div><style>.gst_tax { display:block !important; } .gst_tax .price { color:grey !important;font-size: 1em !important;}</style>
        </div>
            </div>`).join("\n")}
        </div> <!-- end: itemslider -->
    </div> <!-- end: itemslider-wrapper -->
    <script type="text/javascript">
    //<![CDATA[
        jQuery(function($) {
            var owl = $('#itemslider-upsell');
            owl.owlCarousel({
                lazyLoad: true,
                itemsCustom: [ [0, 1], [320, 2], [480, 3], [960, 4], [1280, 5] ],
                responsiveRefreshRate: 50,
                slideSpeed: 200,
                paginationSpeed: 500,
                scrollPerPage: true,
                stopOnHover: true,
                rewindNav: true,
                rewindSpeed: 600,
                pagination: false,
                navigation: true,
                navigationText: false
            }); //end: owl
        });
    //]]>
    </script>
</div> <!-- end: block --></div>`;
}

function relatedHtml(list: Card2[]) {
  if (!list.length) return "";
  return `<div class="box-collateral box-related"><div class="block block-related">
    <div class="itemslider-wrapper itemslider-related-wrapper slider-arrows1 slider-arrows1-pos-top-right slider-pagination1">
        <div id="itemslider-related-multi" class="itemslider  products-grid centered">
${list.map((p) => `            <div class="item">
                <a class="product-image" href="${p.url}" title="${esc(p.name)}">
                    <img width="1600" height="900" style="height:auto" src="${esc(p.image ?? "")}" alt="${esc(p.name)}" loading="lazy" decoding="async" />
                </a>
                <h3 class="product-name"><a href="${p.url}" title="${esc(p.name)}">${esc(p.name)}</a></h3>
${p.rating ? ratingsShortHtml(p.rating) : ""}            </div>`).join("\n")}
        </div> <!-- end: itemslider -->
    </div> <!-- end: itemslider-wrapper -->
    <script type="text/javascript">
    //<![CDATA[
        jQuery(function($) {
            var owl = $('#itemslider-related-multi');
            owl.owlCarousel({
                itemsCustom: [ [0, 1], [320, 2], [480, 3], [960, 4], [1280, 5] ],
                responsiveRefreshRate: 50,
                slideSpeed: 200,
                paginationSpeed: 500,
                scrollPerPage: true,
                autoPlay: 6000,
                stopOnHover: true,
                rewindNav: true,
                rewindSpeed: 600,
                pagination: false,
                navigation: true,
                navigationText: false
            }); //end: owl
        });
    //]]>
    </script>
</div> <!-- end: block --></div>`;
}

function recommendedHtml(c: C) {
  const tabs: [string, string, string][] = [];
  const up = upsellHtml(c.recommended);
  const rel = relatedHtml(c.related);
  if (up) tabs.push(["upsell", "Recommended Courses", up]);
  if (rel) tabs.push(["related", "Related Courses", rel]);
  if (!tabs.length) return "";
  let h = '<div class="box-collateral box-recommended"><ul class="recommended-tabs" role="tablist">';
  tabs.forEach(([k, l], i) => (h += `<li class="recommended-tab${i === 0 ? " is-active" : ""}" role="tab" data-target="recommended-${k}" aria-selected="${i === 0}">${l}</li>`));
  h += "</ul>";
  tabs.forEach(([k, , html], i) => (h += `<div class="recommended-panel${i === 0 ? " is-active" : ""}" id="recommended-${k}" role="tabpanel">${html}</div>`));
  h += "</div>";
  if (tabs.length > 1) h += JS["recommended-tabs"];
  return h;
}

export async function courseMainHtml(id: number, reviewPage: number, reviewSubmitted = false, edit?: CartItem) {
  const c = await course(id);
  if (!c) return null;
  const p = c.page;
  const left = p.left;
  const leftCards = [
    left.filter((x) => x.kind === "skills").map((x) => card("skills", x.title, x.html, { extra: "course-policy-card--casl-skills" })).join(""),
    p.skills
      ? card(
          "skills",
          "Skills Framework",
          `
									<dl class="skills-framework-list">
${p.skills.title ? `											<div class="skills-framework-row">\n												<dt class="skills-framework-row__label">TSC Title</dt>\n												<dd class="skills-framework-row__value">${esc(p.skills.title)}</dd>\n											</div>` : ""}
${p.skills.code ? `											<div class="skills-framework-row">\n												<dt class="skills-framework-row__label">TSC Code</dt>\n												<dd class="skills-framework-row__value skills-framework-row__value--code">${esc(p.skills.code)}</dd>\n											</div>` : ""}
									</dl>
								`,
          { std: false },
        )
      : "",
    ...left.filter((x) => x.kind === "funding-validity" || x.kind === "learning").map((x) => card(x.kind, x.title, x.html)),
    p.brochure
      ? card(
          "brochure",
          "Course Brochure",
          p.brochure.url
            ? `
										<a class="brochure-cta" href="${esc(p.brochure.url)}" target="_blank" rel="noopener">
											<span class="brochure-cta__icon" aria-hidden="true">
												<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
											</span>
											<span class="brochure-cta__label">Download Course Brochure</span>
										</a>
																	`
            : p.brochure.html,
        )
      : "",
    ...left.filter((x) => !["skills", "funding-validity", "learning"].includes(x.kind)).map((x) => card(x.kind, x.title, x.html)),
  ].join("\n");

  const WHY = [
    ["hands-on", "Hands-On Learning", "Learn by doing. Every topic is practised hands-on, so you leave with skills you can use at work straight away."],
    ["coaching", "Live Coaching", "Experienced instructors coach you live, answer your questions and guide you step by step."],
    ["consult", "Free Post-Course Consultation", "Stuck after class? Message your trainer any time for guidance as you apply what you have learned."],
    ["updated", "Always-Updated Materials", "Materials are refreshed to stay relevant. Log in to our LMS any time to get the latest version."],
  ];
  const whySrc = readFileSync(path.join(here, "../../app/design/frontend/ultimo/default/template/catalog/product/view.phtml"), "utf8");
  const whyIcon = (k: string) => (new RegExp(`why-tile--${k}">\\s*<span class="why-tile__icon" aria-hidden="true">(<svg[\\s\\S]*?</svg>)`).exec(whySrc)?.[1] ?? "");
  const why = p.whyTake
    ? card(
        "why",
        "Why Take This Course?",
        `
						<ul class="why-grid">
							${p.whyTake.custom}
${WHY.map(([k, t, d]) => `							<li class="why-tile why-tile--${k}">
								<span class="why-tile__icon" aria-hidden="true">${whyIcon(k)}</span>
								<strong class="why-tile__title">${t}</strong>
								<span class="why-tile__text">${d}</span>
							</li>`).join("\n")}
						</ul>
					`,
        { std: false },
      )
    : "";
  const fee = p.funding?.fee;
  const funding = p.funding
    ? card(
        "wsq",
        p.funding.title,
        `
${fee ? `						<div class="wsq-fee-grid" role="table" aria-label="WSQ funding fee breakdown">
							<div class="wsq-fee-tile wsq-fee-tile--full" role="row">
								<span class="wsq-fee-tile__label">Full Fee</span>
								<span class="wsq-fee-tile__value">${formatRaw(fee.full)}</span>
								<span class="wsq-fee-tile__hint">Before GST</span>
							</div>
							<div class="wsq-fee-tile wsq-fee-tile--gst" role="row">
								<span class="wsq-fee-tile__label">GST</span>
								<span class="wsq-fee-tile__value">${formatRaw(fee.gst)}</span>
								<span class="wsq-fee-tile__hint">9% of fee</span>
							</div>
							<div class="wsq-fee-tile wsq-fee-tile--baseline" role="row">
								<span class="wsq-fee-tile__label">Baseline Nett</span>
								<span class="wsq-fee-tile__value">${formatRaw(fee.baseline)}</span>
								<span class="wsq-fee-tile__hint">SG/PR age 21+ · 50% funded</span>
							</div>
${fee.mces != null ? `							<div class="wsq-fee-tile wsq-fee-tile--mces" role="row">
								<span class="wsq-fee-tile__label">MCES / SME Nett</span>
								<span class="wsq-fee-tile__value">${formatRaw(fee.mces)}</span>
								<span class="wsq-fee-tile__hint">SG age 40+ · 70% funded</span>
							</div>` : ""}
						</div>` : ""}
${p.funding.narrative ? `							<div class="wsq-funding-narrative std">${p.funding.narrative}</div>` : ""}
					`,
        { std: false, extra: "course-policy-card--wsq-in-primary" },
      )
    : "";
  const aiPerk = p.aiSubscription
    ? card(
        "aitools",
        "6 Months Free AI Subscription",
        `
						<p class="aitools-perk__lead">Complete this course and, as a Singapore Citizen aged 18 or above, redeem a <strong>6-month free subscription</strong> to a premium AI tool &mdash; ChatGPT Plus, Google AI Pro, Manus AI, Microsoft 365 Personal or Singtel AI Pass &mdash; so you can keep practising what you learn.</p>
						<p class="aitools-perk__note">After the course, SWDA emails you a redemption form; choose your tool within 60 days. One subscription per person, and the course must end on or after 16 Sep 2026. <a href="https://www.myskillsfuture.gov.sg/content/portal/en/career-resources/career-resources/education-career-personal-development/redeem-ai-subscription.html" target="_blank" rel="noopener">How redemption works</a></p>
					`,
        { std: false, extra: "course-policy-card--wsq-in-primary" },
      )
    : "";
  const badgesHtml = c.badges.length
    ? `<ul class="course-badges course-badges--view" aria-label="Funding eligibility">
${c.badges.map((b) => `											<li class="course-badge course-badge--${({ WSQ: "wsq", CASL: "casl", "SkillsFuture Credit": "sfc", PSEA: "psea", UTAP: "utap", IBF: "ibf", HRDF: "hrdf", SFEC: "sfec", "Absentee Payroll": "ap", MCES: "mces", "Free AI Subscription": "aitools" } as Record<string, string>)[b] ?? "default"}" title="${esc(b)}">${esc(b === "SkillsFuture Credit" ? "SFC" : b)}</li>`).join("\n")}
									</ul>`
    : "";
  const fundingOptId = p.fundingPill ? c.options.find((o) => /Funding Eligibility/i.test(o.title))?.id : null;
  const reviews = await reviewsHtml(c, reviewPage, reviewSubmitted);
  const settings = await registrationConfig().catch((error) => {
    if (error instanceof FormError) return undefined;
    throw error;
  });

  const main = `${snip("view-style.html")}
<div id="messages_product_view"></div>
<div class="product-view nested-container" >
	<form action="/local-storefront/cart-add" method="post" id="product_addtocart_form" data-local-form>
		<div class="no-display">
			<input type="hidden" name="product" value="${c.id}" />
			${edit ? `<input type="hidden" name="edit" value="${edit.key}" />` : ""}
			<input type="hidden" name="related_product" id="related-products-field" value="" />
		</div>
		<div class="product-img-column grid12-4">
			${mediaHtml(c)}
				<div class="course-info-stack">
					${infoCardHtml(c)}
					${leftCards}
				</div>
		</div>
		<div class="product-primary-column product-shop grid12-4">
			<div class="product-name">
				<h1 itemprop="name">${esc(p.displayName)}</h1>
			</div>
				<div class="course-code-inline">
					<span class="course-code-inline__label">Course Code:</span>
					<span class="course-code-inline__value">${esc(c.sku)}</span>
${p.popular ? `						<span class="course-popular-pill"><span aria-hidden="true">&#x1F525;&#x1F525;&#x1F525;</span> Most Popular</span>` : ""}
				</div>
${p.seriesBadge ? `				<div class="course-series-badge-wrap">\n					<span class="course-series-badge">${esc(p.seriesBadge)}</span>\n				</div>` : ""}
			${badgesHtml}
${ratingsSummaryHtml(c.rating)}
			${shareRowHtml(c)}
${p.about ? card("about", "What's This Course About", p.about, { extra: "short-description" }).replace('class="course-policy-card__body std"', 'class="course-policy-card__body std" itemprop="description"') : ""}
			${p.practiceExams ? card("practice", "Bonus: Free Practice Exams", p.practiceExams) : ""}
			${why}
			${aiPerk}
			${funding}
			${p.fundingAndGrant ? card("funding", "Funding and Grant", p.fundingAndGrant, { extra: "course-policy-card--wsq-in-primary" }) : ""}
		</div> <!-- end: product-shop -->
			<div class="product-secondary-column grid12-4 custom-sidebar-right">
				<div class="inner">
				<h2 class="course-fee-heading">Course Fee${fundingOptId ? `<span class="funding-tag" id="funding-tag" data-funding-opt="${fundingOptId}">Before Funding</span>` : ""}</h2>${fundingOptId ? JS["funding-tag"] : ""}
			<div >
				<div id="productTypeData" class="product-type-data">
${viewPriceHtml(c, settings)}
</div>
							</div>
${c.options.length ? `                        <div class="box-additional ">
                            <div class="container2-wrapper">${await optionsHtml(c, edit, settings)}</div>
                        </div>` : ""}
				</div>
${p.side.length ? `					<div class="inner course-side-policies">
${p.side.map((s) => card(s.kind, s.title === "Cancellation & Reschedule Policy" ? "Cancellation &amp; Reschedule Policy" : s.title, s.html, { extra: "course-policy-card--side" })).join("\n")}
					</div>` : ""}
                <div class="inner">
						<div class="feature-wrapper bottom-border">			</div>
${c.relatedArticles.length ? relatedArticlesHtml(c) : ""}
				</div>
			</div> <!-- end: product-secondary-column -->
	</form>
	<div class="box-additional  grid12-8" >
		${tabsHtml(c, reviews)}
	</div> <!-- end: box-tabs -->
	${recommendedHtml(c) ? `<div class="box-additional  grid12-8 ">${recommendedHtml(c)}</div>` : ""}
  </div>`;

  return `<main class="main-container col1-layout" role="main">
            <div class="main-before-top-container"></div>
            <div class="main container">
                <div class="inner-container">
                    ${breadcrumbsHtml([{ name: "Home", url: "/", cls: "home" }, { name: c.name, url: null, cls: "product" }])}
                    <div class="preface"></div>
                    <div class="col-main">
${main}
                    </div>
                    <div class="postscript"></div>
                </div>
            </div>
        </main>`;
}

function relatedArticlesHtml(c: C) {
  return `<div class="box-collateral box-related-articles"><h3 class="section-title padding-right">Related Articles</h3><ul class="related-articles-list">${c.relatedArticles
    .map((a) => `<li class="related-article-item"><a href="${a.url}">${a.hero ? `<img src="${esc(a.hero)}" alt="${esc(a.title)}" loading="lazy" />` : ""}<span class="related-article-title">${esc(a.title)}</span></a></li>`)
    .join("")}</ul></div>`;
}
