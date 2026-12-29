import { layoutHtml } from "./cmsPage.js";
import { cartMainHtml } from "./miscPages.js";
import { checkoutQuote, countries, paymentMethods } from "./registrations.js";
import { priceCart, showCents } from "./registrationPricing.js";
import type { Cart } from "./storefrontState.js";

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));

export function cartError() {
  return '<p class="storefront-form-error error-msg" data-form-error role="alert" hidden></p>';
}

export async function populatedCartHtml(cart: Cart | null, added?: string) {
  if (!cart?.items.length) return cartMainHtml();
  const priced = await priceCart(cart.items, cart.coupon);
  const addedLine = priced.available.find((line) => line.key === added);
  const lines = cart.items.map((item) => {
    const line = priced.available.find((entry) => entry.key === item.key);
    const remove = `<button type="submit" class="btn-remove btn-remove2" name="remove" value="${item.key}" title="Remove item" aria-label="Remove item" formnovalidate>Remove item</button>`;
    if (!line) return `<tr><td colspan="5">A course in your cart is no longer available with the selected options.</td><td>${remove}</td></tr>`;
    return `<tr class="cart-course">
      <td><h2 class="product-name"><a href="${escapeHtml(line.url)}">${escapeHtml(line.name)}</a></h2>
        <dl class="item-options">${line.details.map((option) => `<dt>${escapeHtml(option.label)}</dt><dd>${escapeHtml(option.value)}</dd>`).join("")}</dl></td>
      <td class="col-edit"><a href="${escapeHtml(line.url)}?edit=${item.key}" title="Edit course options">Edit</a></td>
      <td class="col-unit-price a-right"><span class="cell-label">Unit Price</span><span class="cart-price"><span class="price">${showCents(line.displayUnit)}</span></span></td>
      <td class="a-center"><span class="cell-label">Pax</span><input type="number" min="1" max="20" class="input-text qty" name="qty[${item.key}]" value="${line.qty}" aria-label="Number of participants for ${escapeHtml(line.name)}" required /></td>
      <td class="col-total a-right"><span class="cell-label">Subtotal</span><span class="cart-price"><span class="price">${showCents(line.displaySubtotal)}</span></span></td><td class="col-delete a-center last">${remove}</td>
    </tr>`;
  }).join("");
  return layoutHtml("col1-layout", `<div class="cart">
    <div class="page-title title-buttons"><h1>Course Booking Review</h1></div>
    <div class="cart-info-callout" role="note" aria-label="Payment information">
      <svg class="cart-info-callout__icon" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 12v4M12 8h.01"/></svg>
      <div class="cart-info-callout__body"><strong class="cart-info-callout__title">No upfront payment required</strong>
      <p class="cart-info-callout__text">You do not need to pay upfront during registration if you opt for an applicable funding scheme, e-invoice or Company Invoicing. Please click on the <strong>Register</strong> button to proceed — you'll fill in contact, funding/payment details and submit the booking order on the next step.</p></div>
    </div>
    ${addedLine ? `<ul class="messages" role="status"><li class="success-msg"><ul><li><span>${escapeHtml(addedLine.name)} was added to your shopping cart.</span></li></ul></li></ul>` : ""}
    <form class="the-cart-form" action="/local-storefront/cart-update" method="post" data-local-form>
      ${cartError()}
      <div class="cart-table-wrapper">
      <table id="shopping-cart-table" class="data-table cart-table">
        <colgroup><col /><col style="width:1px" /><col style="width:1px" /><col style="width:1px" /><col style="width:1px" /><col style="width:1px" /></colgroup>
        <thead><tr><th scope="col">Courses</th><th class="col-edit" scope="col" aria-label="Edit"></th><th class="col-unit-price a-center" scope="col"><span class="nobr">Unit Price</span></th><th class="a-center" scope="col">Pax</th><th class="a-center" scope="col">Subtotal</th><th class="col-delete" scope="col" aria-label="Remove"></th></tr></thead>
        <tbody>${lines}</tbody>
        <tfoot><tr><td colspan="6" class="cart-booking-actions a-right">
          <a class="button btn-continue btn-inline" href="/">Continue to Browse Courses</a>
          <button type="submit" class="cart-clear" name="clear" value="1" formnovalidate>Clear Shopping Cart</button>
          <button type="submit" class="button btn-update btn-inline"><span><span>Update Booking</span></span></button>
        </td></tr></tfoot>
      </table>
      </div>
    </form>
    <div class="cart-collaterals nested-container">
    <div class="cart-left-column grid12-8"><div class="grid-full alpha omega cart-coupon">
    <form id="discount-coupon-form" action="/local-storefront/cart-coupon" method="post" data-local-form>
      <div class="discount"><h2>Discount Code</h2>
      ${cart.coupon && !priced.coupon ? '<p class="error-msg" role="alert">This discount code is unavailable for the courses in your cart.</p>' : ""}
      ${cartError()}
      <div class="discount-form"><label for="coupon-code">Enter your discount code if you have one.</label>
      <div class="input-box"><input type="text" id="coupon-code" class="input-text" name="coupon" maxlength="255" value="${escapeHtml(cart.coupon)}" /></div>
      <div class="buttons-set"><button type="submit" class="button">Apply Coupon</button>
      ${cart.coupon ? '<button type="submit" class="button" name="remove_coupon" value="1">Cancel Coupon</button>' : ""}</div>
      </div></div>
    </form>
    <p class="cart-coupon__note">Funded courses are not eligible for discount.</p>
    </div></div>
    <div class="cart-right-column grid12-4"><div class="totals grid-full alpha omega"><div class="totals-inner">
      <table id="shopping-cart-totals-table"><colgroup><col /><col style="width:1px" /></colgroup><tbody>
        <tr><td class="a-right">Subtotal</td><td class="a-right"><span class="price">${showCents(priced.displaySubtotal)}</span></td></tr>
        ${priced.coupon ? `<tr><td class="a-right">Discount</td><td class="a-right"><span class="price">−${showCents(priced.displayDiscount)}</span></td></tr>` : ""}
      </tbody><tfoot>
        <tr><td class="a-right"><strong>Grand Total Excl. Tax</strong></td><td class="a-right"><strong><span class="price">${showCents(priced.displaySubtotal - priced.displayDiscount)}</span></strong></td></tr>
        <tr><td class="a-right">GST</td><td class="a-right"><span class="price">${showCents(priced.displayTax)}</span></td></tr>
        <tr><td class="a-right"><strong>Grand Total Incl. Tax</strong></td><td class="a-right"><strong><span class="price">${showCents(priced.displayTotal)}</span></strong></td></tr>
      </tfoot></table>
      ${priced.available.length === priced.lines.length && (!cart.coupon || priced.coupon) ? '<ul class="checkout-types"><li><a class="button btn-checkout" href="/checkout/onepage/">Proceed to Register</a></li></ul>' : ""}
    </div></div></div>
    </div>
  </div>`, "");
}

export async function checkoutData(cart: Cart | null) {
  if (!cart?.items.length) return null;
  const priced = await priceCart(cart.items, cart.coupon);
  if (priced.lines.length !== priced.available.length || (cart.coupon && !priced.coupon)) return null;
  const [methods, regions] = await Promise.all([paymentMethods(priced), countries()]);
  const labels = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" });
  return {
    quote: checkoutQuote(priced), methods, countries: regions.map(({ code }) => ({ code, label: labels.of(code) ?? code })),
    lines: priced.available.map(({ name, key, details, qty, displayUnit, displaySubtotal }) => ({
      name, key, details, qty, unit: showCents(displayUnit), amount: showCents(displaySubtotal),
    })),
    subtotal: showCents(priced.displaySubtotal), tax: showCents(priced.displayTax), total: showCents(priced.displayTotal),
    beforeTax: showCents(priced.displaySubtotal - priced.displayDiscount),
    discount: priced.coupon ? showCents(priced.displayDiscount) : null,
  };
}
