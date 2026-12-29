// CMS page <main>, ported from cms/page.phtml inside the page's own root template (cms_page.root_template):
// one_column -> col1-layout, two_columns_left -> col2-left-layout (+ "Course Categories" sidebar), etc.

import { q, STORE_ID } from "./db.js";
import { renderSegments } from "./cms.js";
import { featuredSliderHtml } from "./home.js";
import { breadcrumbsHtml } from "./categoryPage.js";
import { sidebarBlockHtml } from "./chrome.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** CMS content with {{block ultimo/product_list_featured}} rendered as the theme's sliders. */
export async function cmsContentHtml(content: string) {
  let html = "";
  for (const s of await renderSegments(content)) {
    html += s.type === "html" ? s.html : featuredSliderHtml(s.title, s.courses, { breakpoints: s.breakpoints, pagination: s.pagination, centered: s.centered });
  }
  return html;
}

/** Wrap a page body in Ultimo's page layout (page/1column.phtml, page/2columns-left.phtml, ...). */
export async function layoutHtml(layout: string, inner: string, breadcrumbs: string, sidebar = "") {
  const top = `<div class="main-before-top-container"></div>
            <div class="main container">
                <div class="inner-container">
                    ${breadcrumbs}
                    <div class="preface"></div>`;
  const end = `                    <div class="postscript"></div>
                </div>
            </div>`;
  if (layout === "col2-left-layout" || layout === "col2-right-layout") {
    const side = layout === "col2-left-layout" ? "col-left sidebar grid12-3 grid-col2-sidebar no-gutter" : "col-right sidebar grid12-3 grid-col2-sidebar no-gutter";
    return `<main class="main-container ${layout}" role="main">
            ${top}
                    <div class="col-main grid12-9 grid-col2-main no-gutter">
${inner}
                    </div>
                    <div class="${side}">${sidebar}</div>
${end}
        </main>`;
  }
  return `<main class="main-container col1-layout" role="main">
            ${top}
                    <div class="col-main">
${inner}
                    </div>
${end}
        </main>`;
}

const LAYOUTS: Record<string, string> = {
  one_column: "col1-layout",
  two_columns_left: "col2-left-layout",
  two_columns_right: "col2-right-layout",
  three_columns: "col2-left-layout",
};

export async function cmsMainHtml(identifier: string) {
  const [p] = await q<any>(
    `SELECT p.title, p.content_heading, p.content, p.root_template FROM cms_page p JOIN cms_page_store s ON s.page_id = p.page_id
      WHERE p.identifier = ? AND p.is_active = 1 AND s.store_id IN (0, ?) ORDER BY s.store_id DESC LIMIT 1`,
    [identifier, STORE_ID],
  );
  if (!p) return null;
  const layout = LAYOUTS[p.root_template] ?? "col1-layout";
  const inner = `${p.content_heading ? `                            <div class="page-title">\n        <h1>${esc(p.content_heading)}</h1>\n    </div>\n` : ""}<div class="std">${await cmsContentHtml(p.content ?? "")}</div>`;
  const crumbs = breadcrumbsHtml([
    { name: "Home", url: "/", cls: "home" },
    { name: p.title, url: null, cls: "cms_page" },
  ]);
  const sidebar = layout === "col2-left-layout" ? await sidebarBlockHtml(null) : "";
  return layoutHtml(layout, inner, crumbs, sidebar);
}
