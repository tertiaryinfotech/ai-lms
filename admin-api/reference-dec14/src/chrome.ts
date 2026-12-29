// Page chrome as the PHP theme renders it for the SG store: page/html/header.phtml (+ logo, search,
// user_menu, mini-cart, currency switcher) and page/html/footer.phtml. Same markup and class names, so
// the theme's own stylesheets style it identically.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { q, STORE_ID } from "./db.js";
import { cmsBlock } from "./cms.js";
import { mainMenuHtml, sidebarHtml } from "./menuHtml.js";
import { currentCurrency } from "./currency.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// Fixed helper output for the SG store (MMD_MobileApi appBadgesHtml, mmd_whatsapp widget).
const APP_BADGES = readFileSync(path.join(here, "snippets/app-badges.html"), "utf8");
const WHATSAPP = readFileSync(path.join(here, "snippets/whatsapp.html"), "utf8");
// The theme's own inline scripts, as the live templates print them (they run on the jQuery stack the layout loads).
const snippet = (f: string) => readFileSync(path.join(here, "snippets", f), "utf8");
const MEGAMENU_JS = snippet("megamenu.js.html");
const SMARTHEADER_JS = snippet("smartheader.js.html");
const SIDEBAR_JS = snippet("sidebar.js.html");
const THEME_FOOTER_JS = snippet("theme-footer.js.html");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function config(paths: string[]) {
  const rows = await q<any>(
    `SELECT path, value FROM core_config_data WHERE path IN (?)
       AND ((scope = 'default' AND scope_id = 0) OR (scope = 'stores' AND scope_id = ?) OR scope = 'websites')
     ORDER BY scope = 'default' DESC`,
    [paths, STORE_ID],
  );
  const c: Record<string, string> = {};
  for (const r of rows) c[r.path] = String(r.value ?? "");
  return c;
}

const CURRENCY_NAMES: Record<string, string> = { SGD: "Singapore Dollar", MYR: "Malaysian Ringgit", GHS: "Ghanaian Cedi", USD: "US Dollar", NGN: "Nigerian Naira" };

export async function headerHtml(currentCategory: number | null, isHome: boolean, cartCount = 0, signedIn = false) {
  const c = await config([
    "design/header/welcome", "design/header/logo_src", "design/header/logo_alt",
    "currency/options/allow", "currency/options/default", "currency/options/base",
  ]);
  const topLeft = await cmsBlock("block_header_top_left");
  const navLinks = await cmsBlock("block_nav_links");
  const menu = await mainMenuHtml(currentCategory, isHome, navLinks);
  const logo = `/skin/frontend/ultimo/default/${c["design/header/logo_src"] || "images/logo.png"}`;
  const alt = esc(c["design/header/logo_alt"] ?? "");
  const current = currentCurrency();
  const allowed = (c["currency/options/allow"] || current).split(",").filter(Boolean);
  const currencies = allowed
    .map((code) =>
      code === current
        ? `<li class="current">${code} - ${CURRENCY_NAMES[code] ?? code}</li>`
        : `<li><a href="/directory/currency/switch/currency/${code}/" rel="nofollow">${code} - ${CURRENCY_NAMES[code] ?? code}</a></li>`,
    )
    .join("");

  return `<div class="header-container2">
<div class="header-container3">
	<div class="header-top-container">
		<div class="header-top header container clearer">
			<div class="inner-container">
				${topLeft ? `<div class="block_header_top_left item item-left">${topLeft}</div>` : ""}
				<div class="item item-left hide-below-960">
					<p class="welcome-msg">${esc(c["design/header/welcome"] ?? "")} </p>
				</div>
				<div id="currency-switcher-wrapper-regular" class="item item-right">
    <div class="currency-switcher dropdown">
        <a href="#" class="dropdown-heading cover">
            <span>
                <span class="label hide-below-768">Currency:</span>
                <span class="value">${current}</span>
                <span class="caret">&nbsp;</span>
            </span>
        </a>
        <ul class="dropdown-content left-hand">${currencies}</ul>    </div>
</div>
				<div id="lang-switcher-wrapper-regular" class="item item-right"></div>
			</div>
		</div>
	</div>
	<div class="header-primary-container">
		<div class="header-primary header container">
			<div class="inner-container">
				<div class="hp-blocks-holder skip-links--4">
					<div class="logo-wrapper--mobile">
						<a class="logo logo--mobile" href="/" title="${alt}">
							<img src="${logo}" alt="${alt}" />
						</a>
					</div>
					<div class="clearer after-mobile-logo"></div>
						<a href="#header-nav" class="skip-link skip-nav">
							<span class="icon ic ic-menu"></span>
							<span class="label">Menu</span>
						</a>
						<a href="#header-search" class="skip-link skip-search">
							<span class="icon ic ic-search"></span>
							<span class="label">Search</span>
						</a>
						<a href="#header-account" class="skip-link skip-account">
							<span class="icon ic ic-user"></span>
							<span class="label">Account</span>
						</a>
						<div id="mini-cart-wrapper-mobile"></div>
						<div class="hp-block left-column grid12-4">
							<div class="logo-wrapper logo-wrapper--regular">
		<div class="logo logo--regular">
		<a href="/" title="${alt}" aria-label="${alt}"><img src="${logo}" alt="${alt}" /></a>
	</div>
</div>
						</div>
						<div class="hp-block central-column grid12-4">
							<div id="header-search" class="skip-content skip-content--style search-wrapper search-wrapper-centered">
	<form id="search_mini_form" action="/catalogsearch/result/" method="get">
    <div class="form-search">
        <label for="search">Search:</label>
        <input id="search" type="text" name="q" value="" class="input-text" maxlength="150" placeholder="Search your course here…." />
        <button type="submit" title="Search" class="button"><span><span>Search</span></span></button>
    </div>
</form>
</div>
						</div>
						<div class="hp-block right-column grid12-4">
							<div class="user-menu">
			<div id="mini-cart-wrapper-regular">
<div id="mini-cart" class="mini-cart dropdown${cartCount ? "" : " is-empty"}">
    <a href="#header-cart" class="mini-cart-heading dropdown-heading cover skip-link skip-cart">
        <span>
            <span class="icon ic ic-cart"></span>
                        <span class="label">Cart${cartCount ? ` (${cartCount})` : ""}</span>
                        <span class="caret">&nbsp;</span>
        </span>
    </a>
        <div id="header-cart" class="mini-cart-content dropdown-content left-hand block block block-cart skip-content skip-content--style">
            <div class="block-content-inner">
                                ${cartCount ? `<p>${cartCount} participant${cartCount === 1 ? "" : "s"} in your cart.</p><p><a class="button" href="/checkout/cart/">View Shopping Cart</a></p>` : '<div class="empty">You have no items in your shopping cart.</div>'}
            </div>
        </div>
</div>
		</div>
			<div id="header-account" class="top-links links-wrapper-separators-left skip-content skip-content--style">
			<ul class="links">
                        ${signedIn
                          ? '<li class="first last"><a href="/learner/">My Account</a></li>'
                          : '<li class="first"><a href="/customer/account/login/" title="Log In">Log In</a></li><li class="last" id="link-sign-up"><a href="/customer/account/create/" title="Sign Up">Sign Up</a></li>'}
            </ul>
		</div>
</div>
						</div>
				</div>
			</div>
		</div>
	</div>
	<div id="header-nav" class="nav-container sticky-container skip-content">
		<div class="nav container clearer show-bg">
			<div class="inner-container">
		<div class="mobnav-trigger-wrapper">
			<a class="mobnav-trigger" href="#">
				<span class="trigger-icon"><span class="line"></span><span class="line"></span><span class="line"></span></span>
				<span>Menu</span>
			</a>
		</div>
	<ul id="nav" class="nav-regular opt-fx-fade-inout opt-sb0">
		${menu}
	</ul>
	${MEGAMENU_JS}
			</div>
		</div>
	</div>
</div>
</div>
${SMARTHEADER_JS}`;
}

/** Ultimo helper getFormattedBlocks: blocks <id>1..6, each in grid12-(12/n) > div.std. */
async function formattedBlocks(prefix: string) {
  const cols: string[] = [];
  for (let i = 1; i < 7; i++) {
    const h = await cmsBlock(`${prefix}${i}`);
    if (h) cols.push(h);
  }
  if (!cols.length) return "";
  const n = Math.floor(12 / cols.length);
  return cols.map((h) => `<div class="grid12-${n}">	<div class="std">${h}</div></div>`).join("");
}

export async function footerHtml() {
  const c = await config(["design/footer/copyright"]);
  const copyright = (c["design/footer/copyright"] ?? "").replace("{{year}}", String(new Date().getFullYear())).replace(/�/g, "©");
  const links = await cmsBlock("block_footer_links");
  const links2 = await cmsBlock("block_footer_links2");
  const primary = await formattedBlocks("block_footer_column");
  const primaryLeft = await cmsBlock("block_footer_primary_bottom_left");
  const primaryRight = await cmsBlock("block_footer_primary_bottom_right");
  const secondary = await formattedBlocks("block_footer_row2_column");
  const payment = await cmsBlock("block_footer_payment");

  return `<div class="footer-container2">
    <div class="footer-top-container section-container">
        <div class="footer-top footer container stretched">
            <div class="inner-container">
                <div class="section clearer links-wrapper-separators">
${links ? `                        <div class="item item-left">${links}</div>` : ""}
${links2 ? `                        <div class="item item-right">${links2}</div>` : ""}
                </div>
            </div>
        </div>
    </div>
${primary || primaryLeft || primaryRight ? `    <div class="footer-primary-container section-container">
        <div class="footer-primary footer container show-bg">
            <div class="inner-container">
${primary ? `                <div class="section clearer">\n${primary}\n                </div>` : ""}
${primaryLeft || primaryRight ? `                <div class="footer-primary-bottom grid12-12">
                    <div class="${primary ? "footer-primary-bottom-spacing " : ""}clearer">
${primaryLeft ? `                        	<div class="item item-left clearer block_footer_primary_bottom_left">\n${primaryLeft}\n                            </div>` : ""}
${primaryRight ? `                        	<div class="item item-right clearer block_footer_primary_bottom_right">\n${primaryRight}\n</div>` : ""}
                    </div>
                </div>` : ""}
            </div>
        </div>
    </div>` : ""}
${secondary ? `    <div class="footer-secondary-container section-container">
        <div class="footer-secondary footer container">
            <div class="inner-container">
                <div class="section clearer">
${secondary}
</div>
            </div>
        </div>
    </div>` : ""}
    <div class="footer-bottom-container section-container">
        <div class="footer-bottom footer container">
            <div class="inner-container">
                <div class="section clearer">
                	<div class="item item-left">
                    	${APP_BADGES}
                    	<p class="footer-copyright">${copyright}</p>
                    	<p class="powered-by">Powered by <a href="https://www.tertiaryinfotech.com/" target="_blank" rel="noopener">Tertiary Infotech Academy Pte Ltd</a></p>
                    </div>
${payment ? `                    	<div class="item item-right block_footer_payment">${payment}</div>` : ""}
                </div>
            </div>
        </div>
    </div>
</div>`;
}

export const whatsappHtml = () => THEME_FOOTER_JS + WHATSAPP;

/** categories.phtml wrapper around the sidebar menu ("Course Categories"). */
export async function sidebarBlockHtml(currentCategory: number | null) {
  const inner = await sidebarHtml(currentCategory);
  if (!inner) return "";
  return `<div class="block block-vertnav hide-below-768">
    <div class="block-title">
        <strong><span>Course Categories</span></strong>
    </div>
    <div class="block-content">
        <ul class="accordion accordion-style1 vertnav vertnav-side clearer">
            ${inner}
        </ul>
    </div>
</div>
${SIDEBAR_JS}`;
}
