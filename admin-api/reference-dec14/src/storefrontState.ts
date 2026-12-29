import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

export type CartItem = {
  key: string;
  product: number;
  qty: number;
  options: Record<string, string[]>;
};

export type Cart = { id: string; revision: number; items: CartItem[]; receipt: string | null; coupon: string; held: Held | null };
/** The cart of a registration that is waiting for an online payment, restored if the payment fails. */
type Held = { items: CartItem[]; coupon: string };
export const SESSION_COOKIE = "react_storefront";
export const localData = fileURLToPath(new URL("../../var/react-rewrite/", import.meta.url));
const lifetime = 86400 * 14;
mkdirSync(localData, { recursive: true });
const state = new DatabaseSync(join(localData, "storefront.sqlite"));
state.exec("CREATE TABLE IF NOT EXISTS cart (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, items TEXT NOT NULL, receipt TEXT, expires INTEGER NOT NULL)");
if (!state.prepare("PRAGMA table_info(cart)").all().some(({ name }) => name === "coupon")) {
  state.exec("ALTER TABLE cart ADD COLUMN coupon TEXT NOT NULL DEFAULT ''");
}
if (!state.prepare("PRAGMA table_info(cart)").all().some(({ name }) => name === "held")) {
  state.exec("ALTER TABLE cart ADD COLUMN held TEXT");
}

const now = () => Math.floor(Date.now() / 1000);
const randomId = () => randomBytes(24).toString("hex");
export const newItemKey = randomId;

export function readCart(cookie: string | undefined): Cart | null {
  const id = cookie?.split(/;\s*/).find((part) => part.startsWith(SESSION_COOKIE + "="))?.split("=")[1];
  if (!id || !/^[a-f0-9]{48}$/.test(id)) return null;
  const row = state.prepare("SELECT revision, items, receipt, coupon, held FROM cart WHERE id = ? AND expires > ?").get(id, now());
  return row ? {
    id, revision: Number(row.revision), items: JSON.parse(String(row.items)), receipt: row.receipt as string | null,
    coupon: String(row.coupon), held: row.held ? JSON.parse(String(row.held)) : null,
  } : null;
}

export function createCart() {
  const cart: Cart = { id: randomId(), revision: 0, items: [], receipt: null, coupon: "", held: null };
  state.prepare("DELETE FROM cart WHERE expires <= ?").run(now());
  state.prepare("INSERT INTO cart (id, revision, items, expires) VALUES (?, 0, '[]', ?)").run(cart.id, now() + lifetime);
  return cart;
}

export function saveCart(cart: Cart, items: CartItem[], receipt: string | null = null, coupon = cart.coupon, held: Held | null = null) {
  const r = state.prepare("UPDATE cart SET revision = revision + 1, items = ?, receipt = ?, expires = ?, coupon = ?, held = ? WHERE id = ? AND revision = ?")
    .run(JSON.stringify(items), receipt, now() + lifetime, items.length ? coupon : "", held && JSON.stringify(held), cart.id, cart.revision);
  if (r.changes !== 1) throw new Error("Cart version changed unexpectedly.");
}

export const cartCookie = (id: string) => `${SESSION_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${lifetime}`;

const writes = new Map<string, Promise<void>>();

/** Serialize mutations of each local cart, including its final MySQL transaction. */
export async function withCart<T>(id: string, run: () => Promise<T>): Promise<T> {
  const previous = writes.get(id);
  let release!: () => void;
  const active = new Promise<void>((resolve) => { release = resolve; });
  writes.set(id, active);
  try {
    await previous;
    return await run();
  } finally {
    release();
    if (writes.get(id) === active) writes.delete(id);
  }
}
