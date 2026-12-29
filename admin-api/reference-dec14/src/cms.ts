import { parse } from "node-html-parser";
import { q, STORE_ID } from "./db.js";
import { featured } from "./catalog.js";
import { composeTitle } from "./titles.js";

// CMS pages/blocks are stored with Magento {{directives}}. We turn them into plain HTML,
// plus "featured" segments where a page embeds a course slider.

export type Segment =
  | { type: "html"; html: string }
  | {
      type: "featured";
      title: string;
      courses: Awaited<ReturnType<typeof featured>>;
      breakpoints: string;
      pagination: boolean;
      centered: boolean;
    };

/** CMS content as segments: HTML plus embedded featured-course sliders. */
export const renderSegments = (content: string) => render(content);

const attrs = (s: string) =>
  Object.fromEntries([...s.matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1], m[2] ?? m[3]]));

/**
 * Live-site links become site-relative so browsing stays on localhost. Cloudflare R2 image URLs
 * are kept as-is (the live pages load them from there too). Scripts are dropped (trackers).
 */
function localise(html: string) {
  // Re-serialise so stray closing tags in CMS content can't break the page structure.
  return parse(html, { comment: false })
    .toString()
    // Page scripts stay (accordions, tabs...); only analytics / ad trackers are dropped in this local build.
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (s) => (/googletagmanager|gtag\(|fbq\(|google-analytics|clarity\.ms|hotjar/i.test(s) ? "" : s))
    .replace(/https?:\/\/(www\.)?tertiarycourses\.com\.sg\//gi, "/")
    .replace(/\s+onerror="[^"]*"/gi, "")
    .replace(/�/g, "©");
}

async function blockHtml(identifier: string, depth = 0): Promise<string> {
  const [b] = await q<any>(
    `SELECT b.content FROM cms_block b JOIN cms_block_store s ON s.block_id = b.block_id
      WHERE b.identifier = ? AND b.is_active = 1 AND s.store_id IN (0, ?) ORDER BY s.store_id DESC LIMIT 1`,
    [identifier, STORE_ID],
  );
  if (!b) return "";
  const segs = await render(b.content, depth + 1);
  return segs.map((s) => (s.type === "html" ? s.html : "")).join("");
}

async function render(content: string, depth = 0): Promise<Segment[]> {
  const out: Segment[] = [];
  let html = "";
  const re = /\{\{(\w+)([^}]*)\}\}/g;
  let last = 0;
  for (let m; (m = re.exec(content)); ) {
    html += content.slice(last, m.index);
    last = re.lastIndex;
    const [, name, rest] = m;
    const a = attrs(rest);
    if (name === "store") html += "/" + (a.direct_url ?? a.url ?? "").replace(/^\//, "");
    else if (name === "media") html += "/media/" + (a.url ?? "");
    else if (name === "skin") html += "/skin/frontend/ultimo/default/" + (a.url ?? "");
    else if (name === "year") html += new Date().getFullYear();
    else if (name === "block" && a.type === "ultimo/product_list_featured" && a.category_id) {
      if (html.trim()) out.push({ type: "html", html: localise(html) });
      html = "";
      out.push({
        type: "featured",
        title: a.block_name ?? "",
        courses: await featured(Number(a.category_id), Number(a.product_count ?? 10), a.is_random === "1"),
        breakpoints: a.breakpoints ?? "[0, 1], [320, 2], [480, 3], [768, 4], [960, 5], [1280, 6]",
        pagination: a.pagination === "1",
        centered: a.centered === "1",
      });
    } else if (name === "block" && (a.id || a.block_id) && depth < 3) {
      html += await blockHtml(a.id ?? a.block_id, depth);
    }
    // any other directive (widgets, config, customVar) renders nothing for now
  }
  html += content.slice(last);
  if (html.trim()) out.push({ type: "html", html: localise(html) });
  return out;
}

/** One CMS block as page-ready HTML ('' when missing or inactive), like Mage cms/block toHtml(). */
export async function cmsBlock(identifier: string) {
  const html = await blockHtml(identifier);
  return html.trim() ? localise(html).trim() : "";
}

/** Stored HTML with Magento directives processed (catalog/output productAttribute / categoryAttribute). */
export async function processHtml(content: string | null | undefined) {
  if (!content) return "";
  const segs = await render(content, 1);
  return segs.map((s) => (s.type === "html" ? s.html : "")).join("").trim();
}

export async function cmsBlocks(ids: string[]) {
  const entries = await Promise.all(ids.map(async (id) => [id, localise(await blockHtml(id))] as const));
  return Object.fromEntries(entries);
}

export async function cmsPage(identifier: string) {
  const [p] = await q<any>(
    `SELECT p.title, p.content_heading, p.content, p.meta_description, p.meta_keywords
       FROM cms_page p JOIN cms_page_store s ON s.page_id = p.page_id
      WHERE p.identifier = ? AND p.is_active = 1 AND s.store_id IN (0, ?) ORDER BY s.store_id DESC LIMIT 1`,
    [identifier, STORE_ID],
  );
  if (!p) return null;
  return {
    title: p.title as string,
    pageTitle: await composeTitle(String(p.title)),
    heading: p.content_heading as string,
    metaDescription: p.meta_description as string | null,
    metaKeywords: p.meta_keywords as string | null,
    segments: await render(p.content),
  };
}

/** Header/footer settings from core_config_data. */
export async function siteConfig() {
  const rows = await q<any>(
    `SELECT path, value FROM core_config_data
      WHERE path IN ('design/footer/copyright','design/header/welcome','design/head/default_description')
        AND ((scope = 'default' AND scope_id = 0) OR (scope = 'stores' AND scope_id = ?))
      ORDER BY scope = 'stores'`,
    [STORE_ID],
  );
  const c: Record<string, string> = {};
  for (const r of rows) c[r.path] = r.value;
  return {
    copyright: localise((c["design/footer/copyright"] ?? "").replace("{{year}}", String(new Date().getFullYear()))),
    welcome: c["design/header/welcome"] ?? "",
    defaultDescription: c["design/head/default_description"] ?? "",
  };
}
