/**
 * The honeymoon registry: items the couple add on the control panel's Registry page,
 * paid for by guests through Stripe Checkout, shown on the website at /registry.
 *
 * Control panel routes under /api/admin/registry/* (the Registry page):
 *   GET    registry                  items with what each has raised, every gift, the
 *                                    settings, the two emails, whether Stripe is set up
 *   POST   registry/items            add an item
 *   PUT    registry/items/:id        change one
 *   DELETE registry/items/:id        only while nobody has paid toward it (hide it instead)
 *   POST   registry/items/order      { ids } the order guests see them in
 *   PUT    registry/settings         { live, cover_fee, fee_percent, fee_fixed, intro }
 *   PUT    registry/emails           { notify: {...}, thanks: {...} }
 *   POST   registry/emails/preview   { which: "notify" | "thanks", draft } -> { subject, html }
 *   POST   registry/emails/test      { which, draft, to? } send a made-up gift's email
 *   PUT    registry/gifts/:id        { thanked } you've written them a thank-you
 *   POST   registry/gifts/:id/resend { which } send that gift's email again
 *   GET    registry/gifts.csv        every paid gift
 *
 * Public routes under /api/public/registry/* (no sign-in):
 *   POST   registry/checkout         { item_id, amount | units, name, email, note, cover_fee }
 *                                    -> { url } of a Stripe Checkout page
 *   POST   registry/webhook          Stripe's events, checked against STRIPE_WEBHOOK_SECRET
 *   GET    registry/thanks?session=  the gift a Checkout Session paid for, for the thank-you
 *                                    on the page after Stripe sends the guest back
 *
 * Money is whole cents. The server works out every amount: what a guest sends is only
 * their choice, checked against the item. A gift can never take an item past its total:
 * a gift on its way through Stripe holds its share for HOLD_MINUTES, so two guests can't
 * both take the last $100. Only Stripe's word (the webhook, or a check with Stripe when
 * the guest comes back) marks a gift paid, and a Checkout Session counts once
 * (session_id is unique, and the update only moves a gift that isn't paid yet).
 *
 * Guests see what each item has raised, never who gave. The gift alerts go to the
 * addresses in the Emails tab: they live in D1 (_registry), not in this public repo.
 *
 * CONFIGURATION
 *   STRIPE_SECRET_KEY      (secret)  sk_test_... while testing, sk_live_... for real gifts
 *   STRIPE_WEBHOOK_SECRET  (secret)  whsec_... from the webhook set up in Stripe
 */

import { currentUser, json, sameSecret } from "./auth.js";
import { all, first, getSetting, run, setSetting } from "./db.js";
import { loadSettings } from "./store.js";
import { emailTheme, fillIn, longDate } from "./comms.js";
import { htmlToText, renderEmail, sanitizeHtml } from "./email_html.js";
import { GmailConnectionError, gmailStatus, openGmail, sendGmail } from "./gmail.js";

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;
const STRIPE_API = "https://api.stripe.com/v1";
// Stripe keeps a Checkout page open for at least 30 minutes; the hold lasts a little longer.
const CHECKOUT_MINUTES = 30;
const HOLD_MINUTES = 32;
const MAX_GIFT_CENTS = 10000 * 100;
const MAX_ITEMS = 60;

export const KINDS = ["total", "unit", "open"];
export const ICONS = ["plane", "hotel", "dinner", "drinks", "beach", "boat", "car", "camera", "spa", "ticket", "heart", "gift"];

export const REGISTRY_FILL_INS = [
  ["first_name", "The guest's first name"],
  ["guest_name", "The name they gave"],
  ["item", "What they gave toward"],
  ["amount", "Their gift, without the card fee"],
  ["note", "Their note to you (blank if none)"],
  ["couple", "Your names, from Settings"],
  ["registry_link", "A link to the registry"],
];

export const DEFAULT_REGISTRY = {
  live: false,
  cover_fee: true,
  // Stripe's usual US card price, 2.9% + 30¢ (check yours in Stripe).
  fee_percent: 2.9,
  fee_fixed_cents: 30,
  intro: "Your presence at our wedding is the greatest gift of all. If you'd like to give something more, we'd love help making memories on our honeymoon.",
  notify: {
    on: true,
    to: [],
    subject: "New gift: {guest_name} gave {amount} toward {item}",
    intro: "Someone just gave to your honeymoon registry.",
  },
  thanks: {
    on: true,
    design: "wedding",
    subject: "Thank you for your gift, {first_name}",
    body: "<p>Dear {first_name},</p><p>Thank you so much for your gift toward {item}. We can't wait to make memories with it on our honeymoon, and we'll think of you when we do.</p><p>With love,<br>{couple}</p>",
  },
};

/* ------------------------------------------------------------------ settings ---- */

export async function loadRegistry(env) {
  const stored = (await getSetting(env, "_registry")) || {};
  return {
    ...DEFAULT_REGISTRY,
    ...stored,
    notify: { ...DEFAULT_REGISTRY.notify, ...(stored.notify || {}) },
    thanks: { ...DEFAULT_REGISTRY.thanks, ...(stored.thanks || {}) },
  };
}

const cents = (dollars) => Math.round(Number(dollars) * 100);
export const fmtMoney = (c) => {
  const value = (Number(c) || 0) / 100;
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

/**
 * What covering the card fee adds, so that after Stripe takes its cut the couple get the
 * whole gift: total = (gift + fixed) / (1 - percent). $100 at 2.9% + 30¢ -> $3.30.
 * Mirrored in the registry page's script (src/website.js) for the live total.
 */
export function feeFor(amountCents, cfg) {
  const rate = Number(cfg.fee_percent) / 100;
  const fixed = Number(cfg.fee_fixed_cents) || 0;
  if (!(rate >= 0 && rate < 0.2)) return 0;
  return Math.ceil((amountCents + fixed) / (1 - rate)) - amountCents;
}

function cleanSettings(input, current) {
  const next = { ...current };
  if (has(input, "live")) next.live = input.live === true;
  if (has(input, "cover_fee")) next.cover_fee = input.cover_fee === true;
  if (has(input, "fee_percent")) {
    const v = Number(input.fee_percent);
    if (!(v >= 0 && v <= 10)) throw new Error("The card fee percent should be between 0 and 10.");
    next.fee_percent = Math.round(v * 100) / 100;
  }
  if (has(input, "fee_fixed")) {
    const v = cents(input.fee_fixed);
    if (!(v >= 0 && v <= 500)) throw new Error("The card fee's fixed part should be between $0 and $5.");
    next.fee_fixed_cents = v;
  }
  if (has(input, "intro")) next.intro = String(input.intro ?? "").trim().slice(0, 1500);
  return next;
}

function cleanEmails(input, current) {
  const next = { ...current, notify: { ...current.notify }, thanks: { ...current.thanks } };
  const n = input.notify && typeof input.notify === "object" ? input.notify : null;
  if (n) {
    if (has(n, "on")) next.notify.on = n.on === true;
    if (has(n, "to")) {
      if (!Array.isArray(n.to)) throw new Error("Send-to should be a list of addresses.");
      const to = [...new Set(n.to.map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
      const bad = to.find((t) => !EMAIL.test(t));
      if (bad) throw new Error(`"${bad}" doesn't look like an email address.`);
      if (to.length > 10) throw new Error("Ten addresses at most.");
      next.notify.to = to;
    }
    if (has(n, "subject")) next.notify.subject = String(n.subject ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
    if (has(n, "intro")) next.notify.intro = String(n.intro ?? "").trim().slice(0, 1000);
  }
  const t = input.thanks && typeof input.thanks === "object" ? input.thanks : null;
  if (t) {
    if (has(t, "on")) next.thanks.on = t.on === true;
    if (has(t, "design")) next.thanks.design = t.design === "plain" ? "plain" : "wedding";
    if (has(t, "subject")) next.thanks.subject = String(t.subject ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
    if (has(t, "body")) next.thanks.body = sanitizeHtml(String(t.body ?? "")).slice(0, 20000);
  }
  if (next.notify.on && !next.notify.subject) throw new Error("Give the email to you a subject.");
  if (next.thanks.on && !next.thanks.subject) throw new Error("Give the thank-you email a subject.");
  if (next.thanks.on && !htmlToText(next.thanks.body).trim()) throw new Error("Write the thank-you email first.");
  return next;
}

/* --------------------------------------------------------------------- items ---- */

const ITEM_COLUMNS = ["title", "description", "icon", "kind", "goal_cents", "unit_cents", "unit_count", "unit_label", "suggested", "min_cents", "show_progress", "shown"];

/** A whole item from the form (every field), checked. */
function cleanItem(input) {
  const title = String(input.title ?? "").trim().slice(0, 80);
  if (!title) throw new Error("Give the item a name.");
  const kind = KINDS.includes(input.kind) ? input.kind : "total";
  const item = {
    title,
    description: String(input.description ?? "").trim().slice(0, 400),
    icon: ICONS.includes(input.icon) ? input.icon : "gift",
    kind,
    goal_cents: null,
    unit_cents: null,
    unit_count: null,
    unit_label: "",
    suggested: "[]",
    min_cents: 100,
    show_progress: input.show_progress === false ? 0 : 1,
    shown: input.shown === false ? 0 : 1,
  };
  const money = (value, what, { min = 1, max = MAX_GIFT_CENTS } = {}) => {
    const c = cents(value);
    if (!Number.isFinite(c) || c < min || c > max) throw new Error(`${what} should be between ${fmtMoney(min)} and ${fmtMoney(max)}.`);
    return c;
  };
  if (kind === "total") item.goal_cents = money(input.goal, "The total", { min: 100, max: 100000 * 100 });
  if (kind === "unit") {
    item.unit_cents = money(input.unit_price, "The price of one", { min: 100 });
    const count = Math.trunc(Number(input.unit_count));
    if (!(count >= 1 && count <= 100)) throw new Error("How many should be between 1 and 100.");
    item.unit_count = count;
    item.unit_label = String(input.unit_label ?? "").trim().slice(0, 30);
    item.goal_cents = item.unit_cents * count;
  }
  if (kind !== "unit") {
    item.min_cents = money(input.min_gift ?? 10, "The smallest gift", { min: 100, max: item.goal_cents ?? MAX_GIFT_CENTS });
    const list = Array.isArray(input.suggested) ? input.suggested : String(input.suggested ?? "").split(/[,\s]+/);
    const picks = [...new Set(list.map((v) => String(v).replace(/[$,]/g, "").trim()).filter(Boolean).map((v) => {
      const c = cents(v);
      if (!Number.isFinite(c) || c < 100) throw new Error(`"${v}" isn't an amount for a suggested gift.`);
      return c;
    }))].sort((a, b) => a - b);
    if (picks.length > 6) throw new Error("Six suggested amounts at most.");
    if (item.goal_cents && picks.some((p) => p > item.goal_cents)) throw new Error("A suggested amount is more than the item's total.");
    item.suggested = JSON.stringify(picks);
  }
  if (kind === "open") item.show_progress = 0;
  return item;
}

/** Every item with what it has raised (paid) and what gifts on their way hold. */
async function itemsWithTotals(env, { shownOnly = false } = {}) {
  const rows = await all(
    env,
    `SELECT i.*,
            COALESCE(SUM(CASE WHEN g.status = 'paid' THEN g.amount_cents END), 0) AS raised_cents,
            COALESCE(SUM(CASE WHEN g.status = 'pending' AND g.expires_at > ? THEN g.amount_cents END), 0) AS held_cents,
            COUNT(CASE WHEN g.status = 'paid' THEN 1 END) AS gifts
       FROM registry_items i LEFT JOIN registry_gifts g ON g.item_id = i.id
      ${shownOnly ? "WHERE i.shown = 1" : ""}
      GROUP BY i.id ORDER BY i.sort_order, i.id`,
    new Date().toISOString()
  );
  return rows.map(withLeft);
}

function withLeft(item) {
  const suggested = (() => {
    try {
      return JSON.parse(item.suggested || "[]");
    } catch {
      return [];
    }
  })();
  const left = item.goal_cents == null ? null : Math.max(0, item.goal_cents - item.raised_cents - item.held_cents);
  return { ...item, suggested, left_cents: left, full: left !== null && left < Math.min(item.kind === "unit" ? item.unit_cents : item.min_cents, item.goal_cents) };
}

/** What guests see of an item: never who gave. */
export function publicItem(item) {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    icon: item.icon,
    kind: item.kind,
    goal: item.goal_cents,
    unit_price: item.unit_cents,
    unit_label: item.unit_label,
    units_left: item.kind === "unit" ? Math.floor((item.left_cents ?? 0) / item.unit_cents) : null,
    suggested: item.suggested,
    min: item.kind === "unit" ? item.unit_cents : item.min_cents,
    show_progress: Boolean(item.show_progress) && item.goal_cents != null,
    raised: item.raised_cents,
    left: item.left_cents,
    full: item.full,
  };
}

/** What the /registry page needs: the shown items, the wording and the fee. */
export async function registryForPage(env) {
  const cfg = await loadRegistry(env);
  const items = await itemsWithTotals(env, { shownOnly: true });
  return {
    live: cfg.live,
    intro: cfg.intro,
    cover_fee: cfg.cover_fee,
    fee_percent: cfg.fee_percent,
    fee_fixed: cfg.fee_fixed_cents,
    ready: Boolean(env.STRIPE_SECRET_KEY),
    items: items.map(publicItem),
  };
}

/** Whether guests see the registry (its menu link and page). One query. */
export async function registryLive(env) {
  return Boolean((await getSetting(env, "_registry"))?.live);
}

/* -------------------------------------------------------------------- Stripe ---- */

export const stripeMode = (env) => (!env.STRIPE_SECRET_KEY ? null : /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY) ? "live" : "test");

class StripeError extends Error {}

/** One call to Stripe's API with form-encoded params. */
async function stripe(env, path, { params = null, method = "POST", idempotency = null } = {}) {
  // Trimmed: a key pasted with a stray space or line break would break the header.
  const headers = { authorization: `Bearer ${String(env.STRIPE_SECRET_KEY).trim()}` };
  if (params) headers["content-type"] = "application/x-www-form-urlencoded";
  if (idempotency) headers["idempotency-key"] = idempotency;
  const response = await fetch(`${STRIPE_API}/${path}`, { method, headers, body: params ? new URLSearchParams(params) : undefined });
  let data = {};
  try {
    data = await response.json();
  } catch {}
  if (!response.ok) throw new StripeError(`Stripe answered ${response.status}${data?.error?.message ? `: ${data.error.message}` : ""}`);
  return data;
}

const hexOf = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Stripe signs each webhook: "t=<time>,v1=<hex HMAC-SHA256 of `${t}.${body}`>". Checked
 * with the endpoint's secret, and refused when older than five minutes (a replay).
 */
export async function verifyStripeSignature(raw, header, secret, now = Date.now()) {
  if (!secret || !header) return false;
  let stamp = null;
  const signatures = [];
  for (const piece of String(header).split(",")) {
    const at = piece.indexOf("=");
    const key = piece.slice(0, at).trim();
    const value = piece.slice(at + 1).trim();
    if (key === "t") stamp = value;
    if (key === "v1") signatures.push(value);
  }
  if (!/^\d+$/.test(stamp || "") || !signatures.length) return false;
  if (Math.abs(now / 1000 - Number(stamp)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hexOf(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${stamp}.${raw}`)));
  return signatures.some((s) => sameSecret(s, expected));
}

/* ------------------------------------------------------------------ checkout ---- */

const originOf = (env, request) => env.PUBLIC_URL || new URL(request.url).origin;
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);

async function checkout(env, request, input) {
  if (!env.STRIPE_SECRET_KEY) return json({ error: "Giving online isn't set up yet. Please check back soon." }, 503);
  const cfg = await loadRegistry(env);
  if (!cfg.live) {
    // While it's hidden, only a signed-in admin can try it (with Stripe in test mode).
    const user = await currentUser(request, env);
    if (!user || !(user.role === "admin" || user.pages.includes("registry"))) return json({ error: "The registry isn't open yet." }, 403);
  }
  const itemId = Math.trunc(Number(input.item_id));
  const row = Number.isInteger(itemId) && itemId > 0
    ? (await itemsWithTotals(env)).find((i) => i.id === itemId && i.shown)
    : null;
  if (!row) return json({ error: "That item isn't on the registry anymore." }, 404);

  let amount;
  let units = null;
  if (row.kind === "unit") {
    units = Math.trunc(Number(input.units));
    const unitsLeft = Math.floor(row.left_cents / row.unit_cents);
    if (!(units >= 1)) return json({ error: "Pick how many." }, 400);
    if (units > unitsLeft) return json({ error: unitsLeft ? `Only ${unitsLeft} left. Please pick fewer.` : "This one is fully given. Thank you!" }, 409);
    amount = units * row.unit_cents;
  } else {
    amount = Math.round(Number(input.amount));
    if (!Number.isInteger(amount) || amount < row.min_cents) return json({ error: `The smallest gift here is ${fmtMoney(row.min_cents)}.` }, 400);
    if (amount > MAX_GIFT_CENTS) return json({ error: `Gifts here go up to ${fmtMoney(MAX_GIFT_CENTS)}.` }, 400);
    if (row.left_cents !== null && amount > row.left_cents) {
      return json({ error: row.left_cents >= row.min_cents ? `Only ${fmtMoney(row.left_cents)} is left on this one. Please give that or less.` : "This one is fully given. Thank you!" }, 409);
    }
  }
  const name = clip(input.name, 100);
  const email = clip(input.email, 200).toLowerCase();
  const note = clip(String(input.note ?? "").replace(/\r\n?/g, "\n"), 500);
  if (!name) return json({ error: "Please add your name, so we know who to thank." }, 400);
  if (!EMAIL.test(email)) return json({ error: "Please check your email address." }, 400);
  const fee = cfg.cover_fee && input.cover_fee === true ? feeFor(amount, cfg) : 0;
  const total = amount + fee;

  const expires = new Date(Date.now() + HOLD_MINUTES * 60000).toISOString();
  const test = stripeMode(env) === "test" ? 1 : 0;
  const insert = await run(
    env,
    `INSERT INTO registry_gifts (item_id, amount_cents, fee_cents, total_cents, units, name, email, note, status, test, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    row.id, amount, fee, total, units, name, email, note, test, expires
  );
  const giftId = insert.meta.last_row_id;
  const origin = originOf(env, request);
  const s = await loadSettings(env);
  const what = row.kind === "unit" ? `${row.title} (${units} × ${fmtMoney(row.unit_cents)})` : row.title;
  const params = {
    mode: "payment",
    // Cards only (Stripe's newer API refuses the older payment_method_types).
    "allowed_payment_method_types[0]": "card",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(total),
    "line_items[0][price_data][product_data][name]": `Honeymoon gift: ${what}`.slice(0, 250),
    "line_items[0][price_data][product_data][description]": (fee
      ? `${fmtMoney(amount)} gift + ${fmtMoney(fee)} to cover the card fee, for ${s.couple_names || "the couple"}`
      : `A gift for ${s.couple_names || "the couple"}`).slice(0, 250),
    customer_email: email,
    client_reference_id: `gift-${giftId}`,
    "metadata[gift_id]": String(giftId),
    "payment_intent_data[metadata][gift_id]": String(giftId),
    "payment_intent_data[description]": `Honeymoon gift: ${what}`.slice(0, 250),
    success_url: `${origin}/registry?thanks={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/registry`,
    expires_at: String(Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60 + 30),
  };
  let session;
  try {
    // Unique to this attempt: a gift id can come round again, and Stripe refuses a key
    // it has seen with other parameters.
    session = await stripe(env, "checkout/sessions", { params, idempotency: `registry-gift-${giftId}-${crypto.randomUUID()}` });
  } catch (error) {
    // Nothing was charged: let the hold go. Kept as failed, not deleted, so its id
    // is never handed to the next gift.
    await run(env, "UPDATE registry_gifts SET status = 'failed' WHERE id = ?", giftId);
    console.error("Stripe checkout failed:", error.message);
    // Guests get a plain apology; the Registry page, and a signed-in admin trying the
    // page, get Stripe's own reason, so a setup problem can be fixed.
    const detail = String(error.message).slice(0, 400);
    await setSetting(env, "_registry_stripe_error", { message: detail, at: new Date().toISOString() });
    const viewer = await currentUser(request, env);
    const admin = viewer && (viewer.role === "admin" || viewer.pages.includes("registry"));
    return json({ error: "We couldn't reach the payment page just now. Please try again in a minute.", ...(admin ? { detail } : {}) }, 502);
  }
  await run(env, "UPDATE registry_gifts SET session_id = ? WHERE id = ?", String(session.id), giftId);
  // Stripe works again: clear the last refusal, so Home stops warning about it.
  await run(env, "DELETE FROM settings WHERE key = '_registry_stripe_error'");
  return json({ url: session.url });
}

/**
 * Stripe says a Checkout Session was paid: mark its gift paid, once, and send the two
 * emails. A session we don't know, or one already counted, changes nothing.
 */
export async function markPaid(env, session, origin) {
  if (!session?.id || session.payment_status !== "paid") return null;
  const [gift] = await all(
    env,
    `UPDATE registry_gifts SET status = 'paid', paid_at = ?, payment_intent = ?, total_cents = COALESCE(?, total_cents)
      WHERE session_id = ? AND status IN ('pending', 'expired') RETURNING *`,
    new Date().toISOString(),
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null,
    Number.isInteger(session.amount_total) ? session.amount_total : null,
    String(session.id)
  );
  if (!gift) return null;
  await sendGiftEmails(env, gift, origin, ["notify", "thanks"]);
  return gift;
}

async function webhook(env, request) {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ error: "STRIPE_WEBHOOK_SECRET isn't set." }, 503);
  const raw = await request.text();
  if (!(await verifyStripeSignature(raw, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET))) {
    return json({ error: "Bad signature." }, 400);
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "Expected JSON." }, 400);
  }
  const session = event?.data?.object;
  if (event?.type === "checkout.session.completed" || event?.type === "checkout.session.async_payment_succeeded") {
    await markPaid(env, session, originOf(env, request));
  } else if (event?.type === "checkout.session.expired" || event?.type === "checkout.session.async_payment_failed") {
    await run(env, "UPDATE registry_gifts SET status = ? WHERE session_id = ? AND status = 'pending'",
      event.type.endsWith("expired") ? "expired" : "failed", String(session?.id || ""));
  }
  return json({ received: true });
}

/** The thank-you after Stripe sends a guest back. Checks with Stripe if the webhook hasn't come yet. */
async function thanks(env, request) {
  const id = new URL(request.url).searchParams.get("session") || "";
  if (!/^cs_[A-Za-z0-9_]{8,250}$/.test(id)) return json({ error: "Not found." }, 404);
  let gift = await first(env, "SELECT g.*, i.title FROM registry_gifts g JOIN registry_items i ON i.id = g.item_id WHERE g.session_id = ?", id);
  if (!gift) return json({ error: "Not found." }, 404);
  if (gift.status === "pending" && env.STRIPE_SECRET_KEY) {
    try {
      const session = await stripe(env, `checkout/sessions/${encodeURIComponent(id)}`, { method: "GET" });
      if (await markPaid(env, session, originOf(env, request))) gift = { ...gift, status: "paid" };
    } catch (error) {
      console.error("Checking a Checkout Session failed:", error.message);
    }
  }
  return json({
    status: gift.status === "paid" ? "paid" : gift.status === "pending" ? "processing" : "not_paid",
    item: gift.title,
    amount: gift.amount_cents,
    fee: gift.fee_cents,
    total: gift.total_cents,
    first_name: gift.name.split(/\s+/)[0],
  });
}

export async function handleRegistryPublic(route, request, env, readBody) {
  const method = request.method.toUpperCase();
  if (route === "registry/checkout" && method === "POST") return checkout(env, request, await readBody(request));
  if (route === "registry/webhook" && method === "POST") return webhook(env, request);
  if (route === "registry/thanks" && method === "GET") return thanks(env, request);
  return json({ error: "Not found." }, 404);
}

/* -------------------------------------------------------------------- emails ---- */

const escapeHtml = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function giftValues(gift, item, settings, origin) {
  return {
    first_name: gift.name.split(/\s+/)[0] || gift.name,
    guest_name: gift.name,
    item: item.title,
    amount: fmtMoney(gift.amount_cents),
    note: gift.note || "",
    couple: settings.couple_names || "",
    registry_link: { url: `${origin}/registry`, html: `<a href="${escapeHtml(`${origin}/registry`)}">our registry</a>`, text: `our registry (${origin}/registry)` },
  };
}

const SANS = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";

/** The receipt under the thank-you: the gift, the fee they covered, what was charged. */
function receiptBox(gift, item, theme) {
  const row = (label, value, strong = false) => `<tr><td style="padding:6px 0;font-family:${SANS};font-size:14px;color:${theme.text};opacity:.85">${escapeHtml(label)}</td>`
    + `<td align="right" style="padding:6px 0;font-family:${SANS};font-size:14px;color:${theme.text};${strong ? "font-weight:700" : ""}">${escapeHtml(value)}</td></tr>`;
  const paid = gift.paid_at ? new Date(gift.paid_at) : new Date();
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;border-radius:12px;background:${theme.background}">`
    + `<tr><td style="padding:16px 18px"><div style="font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${theme.accent};margin:0 0 6px">Your gift</div>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">`
    + row(item.title, fmtMoney(gift.amount_cents))
    + (gift.fee_cents ? row("Card fee you covered", fmtMoney(gift.fee_cents)) : "")
    + row("Total charged", fmtMoney(gift.total_cents), true)
    + row("Date", paid.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Indiana/Indianapolis" }))
    + `</table></td></tr></table>`;
}

/** The thank-you email to the guest, in the wedding or plain design. */
async function thanksEmail(env, cfg, settings, gift, item, origin) {
  const values = giftValues(gift, item, settings, origin);
  const theme = await emailTheme(env, settings);
  const subject = fillIn(cfg.thanks.subject, values);
  const content = fillIn(cfg.thanks.body, values, { html: true }) + receiptBox(gift, item, cfg.thanks.design === "wedding" ? theme : { text: "#222222", accent: "#222222", background: "#f4f4f4" });
  const html = renderEmail({
    design: cfg.thanks.design,
    subject,
    content,
    theme,
    details: {
      couple: settings.couple_names,
      date: longDate(settings.wedding_date),
      venue: settings.venue,
      site: origin ? `${origin}/` : "",
      rsvp: "",
      headerImage: settings.email_design.header_image,
      footerNote: "You're getting this because you gave a gift on our registry.",
    },
  });
  const text = `${htmlToText(fillIn(cfg.thanks.body, values, { html: true }))}\n\nYour gift: ${item.title}, ${fmtMoney(gift.amount_cents)}`
    + `${gift.fee_cents ? `\nCard fee you covered: ${fmtMoney(gift.fee_cents)}` : ""}\nTotal charged: ${fmtMoney(gift.total_cents)}`;
  return { fromName: settings.email_from_name, to: [gift.email], cc: [], subject, text, html };
}

/** The alert to the couple: who gave, how much, and where the item stands. */
async function notifyEmail(env, cfg, settings, gift, item, origin) {
  const values = giftValues(gift, item, settings, origin);
  const subject = fillIn(cfg.notify.subject, values);
  const totals = await first(env, "SELECT COALESCE(SUM(amount_cents), 0) AS raised, COUNT(*) AS gifts FROM registry_gifts WHERE status = 'paid' AND test = ?", gift.test ? 1 : 0);
  const itemRaised = await first(env, "SELECT COALESCE(SUM(amount_cents), 0) AS raised FROM registry_gifts WHERE status = 'paid' AND item_id = ? AND test = ?", item.id, gift.test ? 1 : 0);
  const rows = [
    ["From", gift.name],
    ["Email", gift.email],
    ["Gift", `${fmtMoney(gift.amount_cents)} toward ${item.title}${gift.units ? ` (${gift.units})` : ""}`],
    ["Card fee", gift.fee_cents ? `They covered it (${fmtMoney(gift.fee_cents)}). Charged ${fmtMoney(gift.total_cents)}.` : "Not covered: Stripe's fee comes out of the gift."],
    ["Their note", gift.note || "(none)"],
    [item.title, item.goal_cents ? `${fmtMoney(itemRaised.raised)} of ${fmtMoney(item.goal_cents)}` : `${fmtMoney(itemRaised.raised)} so far`],
    ["Registry so far", `${fmtMoney(totals.raised)} from ${totals.gifts} gift${totals.gifts === 1 ? "" : "s"}`],
  ];
  const cell = "padding:8px 12px;border-bottom:1px solid #e5e5e5;font-family:" + SANS + ";font-size:14px;vertical-align:top";
  const content = `<p>${escapeHtml(fillIn(cfg.notify.intro, values))}</p>`
    + (gift.test ? `<p style="color:#93370d"><b>Test gift:</b> Stripe is in test mode, so no real money moved.</p>` : "")
    + `<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;max-width:560px">`
    + rows.map(([k, v]) => `<tr><td style="${cell};color:#666;width:150px">${escapeHtml(k)}</td><td style="${cell};color:#222;white-space:pre-line">${escapeHtml(v)}</td></tr>`).join("")
    + `</table><p style="margin-top:18px"><a href="${escapeHtml(`${origin}/admin/registry.html`)}">See every gift on the Registry page</a></p>`;
  const html = renderEmail({ design: "plain", subject, content });
  const text = `${fillIn(cfg.notify.intro, values)}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${origin}/admin/registry.html`;
  return { fromName: settings.email_from_name, to: cfg.notify.to, cc: [], subject, text, html };
}

/**
 * Send a paid gift's emails (`which`: "notify", "thanks"), and record how each went on
 * the gift. A failure never undoes the gift: the Registry page shows it, with Resend.
 */
async function sendGiftEmails(env, gift, origin, which) {
  const cfg = await loadRegistry(env);
  const wanted = which.filter((w) => cfg[w].on && (w !== "notify" || cfg.notify.to.length));
  const status = { notify_status: gift.notify_status, thanks_status: gift.thanks_status, email_error: null };
  for (const w of which) if (!wanted.includes(w)) status[`${w}_status`] = status[`${w}_status`] || "off";
  if (wanted.length) {
    try {
      const item = await first(env, "SELECT * FROM registry_items WHERE id = ?", gift.item_id);
      const settings = await loadSettings(env);
      const session = await openGmail(env);
      for (const w of wanted) {
        try {
          const email = w === "notify" ? await notifyEmail(env, cfg, settings, gift, item, origin) : await thanksEmail(env, cfg, settings, gift, item, origin);
          await sendGmail(env, session, email);
          status[`${w}_status`] = "sent";
        } catch (error) {
          if (error instanceof GmailConnectionError) throw error;
          status[`${w}_status`] = "failed";
          status.email_error = String(error.message).slice(0, 300);
        }
      }
    } catch (error) {
      for (const w of wanted) if (status[`${w}_status`] !== "sent") status[`${w}_status`] = "failed";
      status.email_error = String(error.message).slice(0, 300);
    }
  }
  await run(env, "UPDATE registry_gifts SET notify_status = ?, thanks_status = ?, email_error = ? WHERE id = ?",
    status.notify_status, status.thanks_status, status.email_error, gift.id);
  return status;
}

// A made-up gift for previews and test emails.
const SAMPLE_GIFT = { id: 0, name: "Maria Sample", email: "maria@example.com", amount_cents: 10000, fee_cents: 330, total_cents: 10330, units: null, note: "Have the best time! Love, Aunt Maria", test: 1 };

async function sampleFor(env) {
  const item = await first(env, "SELECT * FROM registry_items ORDER BY shown DESC, sort_order, id LIMIT 1");
  return item || { id: 0, title: "Airfare to Italy", goal_cents: 200000 };
}

/* ----------------------------------------------------------------------- API ---- */

async function overview(env) {
  const cfg = await loadRegistry(env);
  const items = await itemsWithTotals(env);
  const gifts = await all(
    env,
    `SELECT g.id, g.item_id, i.title AS item, g.amount_cents, g.fee_cents, g.total_cents, g.units, g.name, g.email, g.note,
            g.status, g.test, g.paid_at, g.created_at, g.notify_status, g.thanks_status, g.email_error, g.thanked
       FROM registry_gifts g JOIN registry_items i ON i.id = g.item_id
      WHERE g.status = 'paid' ORDER BY g.paid_at DESC`
  );
  return {
    settings: cfg,
    items,
    gifts,
    icons: ICONS,
    fill_ins: REGISTRY_FILL_INS.map(([key, label]) => ({ key, label })),
    stripe: { mode: stripeMode(env), webhook: Boolean(env.STRIPE_WEBHOOK_SECRET), last_error: await getSetting(env, "_registry_stripe_error") },
    gmail: await gmailStatus(env),
  };
}

const csvCell = (v) => {
  const t = String(v ?? "");
  // A cell starting with = + - @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function handleRegistry(parts, method, request, env, body, user) {
  const [, section, rawId, action] = parts;
  const id = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null;

  if (!section && method === "GET") return json(await overview(env));

  if (section === "items" && !rawId && method === "POST") {
    const count = await first(env, "SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), 0) AS last FROM registry_items");
    if (count.n >= MAX_ITEMS) throw new Error(`${MAX_ITEMS} items at most.`);
    const item = cleanItem(await body(request));
    await run(env, `INSERT INTO registry_items (${ITEM_COLUMNS.join(", ")}, sort_order) VALUES (${ITEM_COLUMNS.map(() => "?").join(", ")}, ?)`,
      ...ITEM_COLUMNS.map((c) => item[c]), count.last + 1);
    return json(await overview(env), 201);
  }

  if (section === "items" && rawId === "order" && method === "POST") {
    const input = await body(request);
    const ids = (Array.isArray(input.ids) ? input.ids : []).map(Number).filter(Number.isInteger);
    if (ids.length) {
      await run(env, `UPDATE registry_items SET sort_order = CASE id ${ids.map((n, i) => `WHEN ${Math.trunc(n)} THEN ${i + 1}`).join(" ")} ELSE sort_order END`);
    }
    return json(await overview(env));
  }

  if (section === "items" && id) {
    const existing = await first(env, "SELECT * FROM registry_items WHERE id = ?", id);
    if (!existing) return json({ error: "No such item." }, 404);
    const paid = await first(env, "SELECT COALESCE(SUM(amount_cents), 0) AS raised, COUNT(*) AS gifts FROM registry_gifts WHERE item_id = ? AND status = 'paid'", id);
    if (method === "PUT") {
      const input = await body(request);
      // Showing or hiding alone, from the list.
      const keys = Object.keys(input);
      if (keys.length === 1 && keys[0] === "shown") {
        await run(env, "UPDATE registry_items SET shown = ?, updated_at = datetime('now') WHERE id = ?", input.shown === false ? 0 : 1, id);
        return json(await overview(env));
      }
      const item = cleanItem(input);
      if (paid.gifts && item.kind !== existing.kind) throw new Error("Guests have already given toward this item, so its kind of gift can't change.");
      if (item.goal_cents != null && item.goal_cents < paid.raised) throw new Error(`Guests have already given ${fmtMoney(paid.raised)} toward this, so the total can't be less than that.`);
      await run(env, `UPDATE registry_items SET ${ITEM_COLUMNS.map((c) => `${c} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`,
        ...ITEM_COLUMNS.map((c) => item[c]), id);
      return json(await overview(env));
    }
    if (method === "DELETE") {
      if (paid.gifts) throw new Error("Guests have given toward this item, so it stays on your list. Untick Shown to guests to hide it.");
      await run(env, "DELETE FROM registry_gifts WHERE item_id = ?", id);
      await run(env, "DELETE FROM registry_items WHERE id = ?", id);
      return json(await overview(env));
    }
  }

  if (section === "settings" && method === "PUT") {
    await setSetting(env, "_registry", cleanSettings(await body(request), await loadRegistry(env)));
    return json(await overview(env));
  }

  if (section === "emails" && !rawId && method === "PUT") {
    await setSetting(env, "_registry", cleanEmails(await body(request), await loadRegistry(env)));
    return json(await overview(env));
  }

  if (section === "emails" && (rawId === "preview" || rawId === "test") && method === "POST") {
    const input = await body(request);
    const which = input.which === "notify" ? "notify" : "thanks";
    // The draft on screen, saved or not; switched on so the preview always shows.
    const draft = input.draft && typeof input.draft === "object" ? { [which]: { ...input.draft, on: true } } : {};
    const cfg = cleanEmails(draft, await loadRegistry(env));
    const settings = await loadSettings(env);
    const origin = originOf(env, request);
    const item = await sampleFor(env);
    const gift = { ...SAMPLE_GIFT, item_id: item.id };
    const email = which === "notify" ? await notifyEmail(env, cfg, settings, gift, item, origin) : await thanksEmail(env, cfg, settings, gift, item, origin);
    if (rawId === "preview") return json({ subject: email.subject, html: email.html, to: which === "notify" ? cfg.notify.to : ["the guest who gave"] });
    const to = String(input.to || user.email).trim();
    if (!EMAIL.test(to)) throw new Error("That test address doesn't look like an email address.");
    const session = await openGmail(env);
    await sendGmail(env, session, { ...email, to: [to], subject: `[Test] ${email.subject}` });
    return json({ ok: true, to });
  }

  if (section === "gifts" && id) {
    const gift = await first(env, "SELECT * FROM registry_gifts WHERE id = ? AND status = 'paid'", id);
    if (!gift) return json({ error: "No such gift." }, 404);
    if (method === "PUT" && !action) {
      const input = await body(request);
      if (has(input, "thanked")) await run(env, "UPDATE registry_gifts SET thanked = ? WHERE id = ?", input.thanked === true ? 1 : 0, id);
      return json(await overview(env));
    }
    if (method === "POST" && action === "resend") {
      const which = (await body(request)).which;
      const list = which === "notify" ? ["notify"] : which === "thanks" ? ["thanks"] : ["notify", "thanks"];
      const status = await sendGiftEmails(env, gift, originOf(env, request), list);
      if (list.some((w) => status[`${w}_status`] === "failed")) throw new Error(status.email_error || "The email didn't go.");
      return json(await overview(env));
    }
  }

  if (section === "gifts.csv" && method === "GET") {
    const gifts = await all(env, `SELECT g.*, i.title FROM registry_gifts g JOIN registry_items i ON i.id = g.item_id WHERE g.status = 'paid' ORDER BY g.paid_at`);
    const header = ["Paid", "Name", "Email", "Item", "Gift", "Card fee covered", "Charged", "Note", "Thank-you written", "Test"];
    const lines = [header, ...gifts.map((g) => [g.paid_at, g.name, g.email, g.title, (g.amount_cents / 100).toFixed(2), (g.fee_cents / 100).toFixed(2),
      (g.total_cents / 100).toFixed(2), g.note, g.thanked ? "yes" : "no", g.test ? "yes" : "no"])];
    return new Response(lines.map((l) => l.map(csvCell).join(",")).join("\r\n"), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="registry-gifts.csv"', "cache-control": "no-store" },
    });
  }

  return json({ error: "Not found." }, 404);
}
