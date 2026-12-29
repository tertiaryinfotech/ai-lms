import express, { type Request, type Response } from "express";
import type { ResultSetHeader } from "mysql2/promise";
import { registrationProduct } from "./catalog.js";
import { pool, q, STORE_ID } from "./db.js";
import { register } from "./registrations.js";
import { saveLead, notifyLead, sendAutoReply } from "./leads.js";
import { verifyTurnstile } from "./turnstile.js";
import { awaitingParams, cancelOrder, confirmation, createPayment, paymentStatus, webhook } from "./hitpay.js";
import { emailAddress, field, FormError, optionFields, priceCart, priceItem, qtyValue, registrationConfig, type Fields } from "./registrationPricing.js";
import { cartCookie, createCart, newItemKey, readCart, saveCart, withCart } from "./storefrontState.js";
import { learnerAction, learnerActionNames } from "./learnerActions.js";

const cartUrl = "/checkout/cart/";

async function changeCart(req: Request, res: Response, fields: Fields) {
  let cart = readCart(req.headers.cookie);
  if (!cart && req.params.action !== "cart-add") throw new FormError("Your cart has expired. Add a course again.");
  if (!cart) {
    cart = createCart();
    const { id } = cart;
    // Give the same session to the redirected page and later form submissions.
    res.setHeader("Set-Cookie", cartCookie(id));
  }
  return withCart(cart.id, async () => {
    const current = readCart(cartCookie(cart.id));
    if (!current) throw new FormError("Your cart has expired. Add a course again.");
    if (req.params.action === "checkout") {
      if (!current.items.length && current.receipt) return current.held ? "/hitpay/payment/create/" : "/checkout/onepage/success/";
      const { number, redirect } = await register(current, fields);
      // Like Magento's quote, the cart is emptied at once and restored if an online payment does not complete.
      saveCart(current, [], number, current.coupon, redirect === "/hitpay/payment/create/" ? { items: current.items, coupon: current.coupon } : null);
      return redirect;
    }
    if (req.params.action === "cart-coupon") {
      const code = field(fields, "remove_coupon", 1) === "1" ? "" : field(fields, "coupon", 255, "discount code");
      const priced = await priceCart(current.items, code);
      if (code && !priced.coupon) throw new FormError("This discount code is unavailable for the courses in your cart.");
      saveCart(current, current.items, null, priced.coupon?.code ?? "");
      return cartUrl;
    }
    if (req.params.action === "cart-add") {
      const editing = field(fields, "edit", 48);
      const item = {
        key: newItemKey(), product: Number(field(fields, "product", 10)),
        qty: qtyValue(field(fields, "qty", 2)), options: optionFields(fields, "options"),
      };
      if (!Number.isSafeInteger(item.product) || item.product < 1) throw new FormError("Choose a course.");
      const edited = editing ? current.items.find((line) => line.key === editing && line.product === item.product) : null;
      if (editing && !edited) throw new FormError("This course is no longer in your cart.");
      const same = edited || current.items.find((line) => line.product === item.product && JSON.stringify(line.options) === JSON.stringify(item.options));
      if (same && !edited) item.qty = qtyValue(String(same.qty + item.qty));
      if (!same && current.items.length >= 20) throw new FormError("Register for up to 20 courses at a time.");
      await priceItem(item, await registrationConfig());
      saveCart(current, same ? current.items.map((line) => line.key === same.key ? item : line) : [...current.items, item]);
      return edited ? cartUrl : `${cartUrl}?added=${item.key}`;
    }
    const remove = field(fields, "remove", 48);
    if (remove && !current.items.some((line) => line.key === remove)) throw new FormError("This course is no longer in your cart.");
    const items = field(fields, "clear", 1) === "1" ? [] : remove
      ? current.items.filter((line) => line.key !== remove)
      : current.items.map((line) => ({ ...line, qty: qtyValue(field(fields, `qty[${line.key}]`, 2) || String(line.qty)) }));
    saveCart(current, items);
    return cartUrl;
  });
}

/** MMD_MagentoCaptcha_IndexController::postAction: Turnstile, lead row, staff notice, auto-reply. */
async function sendContact(req: Request, fields: Fields) {
  if (field(fields, "hideit", 200).trim()) throw new FormError("Unable to submit your request. Please, try again later");
  const text = (key: string, limit: number) => field(fields, key, limit);
  const lead = {
    name: text("name", 255), email: text("email", 255), telephone: text("telephone", 64), company: text("company", 255),
    courses: text("courses", 512), courseCode: text("course_code", 64), comment: text("comment", 20000),
    ip: req.ip ?? "", userAgent: String(req.get("x-local-user-agent") ?? ""),
  };
  if (!lead.name.trim() || !lead.comment.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email.trim())) {
    throw new FormError("Please fill in all required fields with a valid email.");
  }
  if (!(await verifyTurnstile(fields["cf-turnstile-response"]))) throw new FormError("Spam check failed. Please refresh the page and try again.");
  const id = await saveLead(lead);
  try {
    // UTAP / SFEC claim-kit leads also go to the enquiry mailbox.
    const kit = lead.comment.startsWith("UTAP Claim Kit request") ? "UTAP" : lead.comment.startsWith("SFEC Claim Kit request") ? "SFEC" : "";
    await notifyLead(id, kit ? `${kit} Claim Kit Request` : "Website Enquiry", lead,
      [["Company", lead.company], ["Courses Interested", lead.courses], ["Course Code", lead.courseCode]], kit ? ["enquiry@tertiaryinfotech.com"] : []);
    await sendAutoReply(id, lead);
  } catch (error) {
    console.error("Contact form mail failed for lead", id, (error as Error).message);
  }
  return "/contacts/?sent=1";
}

type Rating = { rating_id: number; option_id: number; value: number };

async function submitReview(fields: Fields) {
  if (!(await verifyTurnstile(fields["cf-turnstile-response"]))) throw new FormError("Spam check failed. Please refresh the page and try again.");
  const id = Number(field(fields, "product", 10));
  if (!Number.isSafeInteger(id) || id < 1) throw new FormError("Choose a course to review.");
  const product = await registrationProduct(id);
  if (!product) throw new FormError("This course is unavailable for review.");
  const nickname = field(fields, "nickname", 100, "nickname");
  const title = field(fields, "title", 150, "review summary");
  const detail = field(fields, "detail", 5000, "review");
  const ratings = optionFields(fields, "ratings");
  const choices = await q<Rating>(
    `SELECT r.rating_id, o.option_id, o.value FROM rating r JOIN rating_store s USING (rating_id)
       JOIN rating_option o USING (rating_id) JOIN review_entity e ON e.entity_id = r.entity_id
      WHERE s.store_id = ? AND e.entity_code = 'product'`, [STORE_ID],
  );
  const ratingIds = [...new Set(choices.map((row) => row.rating_id))];
  const selected = choices.filter((row) => ratings[row.rating_id]?.length === 1 && ratings[row.rating_id][0] === String(row.option_id));
  if (selected.length !== ratingIds.length || Object.keys(ratings).length !== ratingIds.length) throw new FormError("Select a rating for each question.");

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.execute<ResultSetHeader>(
      "INSERT INTO review (entity_id, entity_pk_value, status_id) SELECT entity_id, ?, 2 FROM review_entity WHERE entity_code = 'product'", [id],
    );
    await conn.execute("INSERT INTO review_detail (review_id, store_id, title, detail, nickname) VALUES (?, ?, ?, ?, ?)", [result.insertId, STORE_ID, title, detail, nickname]);
    await conn.execute("INSERT INTO review_store (review_id, store_id) VALUES (?, 0), (?, ?)", [result.insertId, result.insertId, STORE_ID]);
    for (const vote of selected) {
      const max = Math.max(...choices.filter((row) => row.rating_id === vote.rating_id).map((row) => row.value));
      await conn.execute(
        "INSERT INTO rating_option_vote (option_id, entity_pk_value, rating_id, review_id, percent, value) VALUES (?, ?, ?, ?, ?, ?)",
        [vote.option_id, id, vote.rating_id, result.insertId, Math.round(vote.value * 100 / max), vote.value],
      );
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  return `${product.url}?review=submitted#review-form`;
}

const hitpayErrors = {
  create: "HitPay Create Payment Request failed. ",
  canceled: "Transaction canceled by customer/gateway. ",
  reference: "Transaction references check failed. ",
  missing: "No relation found with this transaction in the store.",
} as const;

/** PaymentController::cancelAction / restoreQuote: cancel the session's pending order and give the cart back. */
async function restoreHeld(cartId: string, comment: string) {
  await withCart(cartId, async () => {
    const cart = readCart(cartCookie(cartId));
    if (!cart?.receipt || !cart.held) return;
    await cancelOrder(cart.receipt, comment);
    saveCart(cart, cart.held.items, null, cart.held.coupon);
  });
}

/** Routes behind web/src/app/hitpay/payment/*: the learner's own browser session, plus HitPay's webhook. */
export const hitpayRoutes = express.Router();
hitpayRoutes.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
const heldOrder = (req: Request) => {
  const cart = readCart(req.headers.cookie);
  return cart?.receipt && cart.held ? cart : null;
};
hitpayRoutes.post("/create", async (req, res) => {
  const cart = heldOrder(req);
  if (!cart) return void res.json({ redirect: cartUrl });
  try {
    const url = await createPayment(cart.receipt!);
    res.json(url ? { url } : { redirect: cartUrl });
  } catch (error) {
    console.error("HitPay create payment failed:", (error as Error).message);
    await restoreHeld(cart.id, hitpayErrors.create + (error as Error).message);
    res.json({ redirect: "/checkout/onepage/?hitpay=create" });
  }
});
hitpayRoutes.get("/confirmation/:order", async (req, res) => {
  const cart = readCart(req.headers.cookie);
  const result = await confirmation(req.params.order, { status: String(req.query.status ?? ""), reference: String(req.query.reference ?? "") });
  if (!result.canceled) return void res.json({ redirect: "/hitpay/payment/awaiting/" });
  const code = Object.entries(hitpayErrors).find(([, text]) => text === result.canceled)?.[0] ?? "canceled";
  if (cart?.receipt === req.params.order) await restoreHeld(cart.id, result.canceled);
  res.json({ redirect: `/checkout/onepage/?hitpay=${code}` });
});
hitpayRoutes.get("/awaiting", async (req, res) => {
  const cart = heldOrder(req);
  res.json(cart ? await awaitingParams(cart.receipt!) : null);
});
hitpayRoutes.get("/status", async (req, res) => {
  const cart = readCart(req.headers.cookie);
  if (!cart?.receipt) return void res.json({ status: "error", redirect: "", message: "This order is not found." });
  try {
    const result = await paymentStatus(cart.receipt, String(req.query.payment_id ?? "").replace(/<[^>]*>/g, "").trim());
    if (result.status === "failed") await restoreHeld(cart.id, "Order canceled.");
    else if (result.status === "completed" && cart.held) await withCart(cart.id, async () => {
      const latest = readCart(cartCookie(cart.id));
      if (latest?.held) saveCart(latest, latest.items, latest.receipt, latest.coupon);
    });
    res.json(result);
  } catch (error) {
    res.json({ status: "error", redirect: "", message: (error as Error).message });
  }
});
hitpayRoutes.post("/webhook/:order", express.urlencoded({ extended: false, limit: "16kb" }), async (req, res) => {
  try {
    await webhook(req.params.order, req.body as Record<string, string>);
  } catch (error) {
    console.error("HitPay webhook failed:", (error as Error).message);
  }
  res.end();
});

export const storefrontActions = express.Router();
storefrontActions.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
storefrontActions.post("/:action", express.urlencoded({ extended: false, limit: "32kb", parameterLimit: 250 }), async (req, res) => {
  if (req.get("origin") || req.get("x-local-storefront") !== "next") {
    res.status(403).json({ error: "Submit forms through the local storefront." });
    return;
  }
  if (!req.is("application/x-www-form-urlencoded")) {
    res.status(415).json({ error: "Unsupported form format." });
    return;
  }
  try {
    const fields: Fields = req.body;
    const action = req.params.action;
    if (action === "cart-add" || action === "cart-update" || action === "cart-coupon" || action === "checkout") {
      res.json({ redirect: await changeCart(req, res, fields) });
    } else if (action === "contact") {
      res.json({ redirect: await sendContact(req, fields) });
    } else if (action === "review") {
      res.json({ redirect: await submitReview(fields) });
    } else if (learnerActionNames.includes(action)) {
      res.json({ redirect: await learnerAction(req, res, fields) });
    } else {
      res.status(404).json({ error: "Unknown storefront action." });
    }
  } catch (error) {
    if (error instanceof FormError) res.status(422).json({ error: error.message });
    else {
      console.error("Local storefront form failed:", (error as NodeJS.ErrnoException).code ?? (error as Error).name);
      res.status(500).json({ error: "This request could not be completed. Please try again." });
    }
  }
});
