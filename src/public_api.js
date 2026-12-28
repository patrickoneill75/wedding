/**
 * Public API, mounted under /api/public/*. No sign-in.
 *
 * RSVP (the public site):
 *   GET  info              names, date, venue, deadline, whether RSVPs are open.
 *                          Never anything budget-related.
 *   POST rsvp/search       { q } -> up to 8 guests whose names match as the guest types:
 *                          every word typed must start a different word of the name, so
 *                          "con" finds Conor Marley and Conner Moore, "mar" finds Conor
 *                          Marley, and "con mar" only him. Needs 2+ letters. Returns the
 *                          full name and a signed "pick" token per guest -- never an id,
 *                          an address or anything else.
 *   POST rsvp/lookup       { pick } (from search) or { first, last } -> the household:
 *                          first names, current answers, who may bring a plus-one, what
 *                          each guest is invited to (ceremony, reception, rehearsal
 *                          dinner) and, for a household with a rehearsal dinner guest,
 *                          when and where it is, plus a signed token good for two hours.
 *   POST rsvp/submit       { token, guests: [...], email, message }
 *   While RSVPs are closed these answer only a signed-in admin, as a preview: submit
 *   then checks the answers but saves nothing and sends no emails.
 *   A guest can only answer for their own household (the token names it), and a
 *   plus-one is only accepted for a guest who was given one, and a rehearsal dinner
 *   answer only from a guest invited to it.
 *
 * Honeymoon registry: registry/checkout, registry/webhook (Stripe), registry/thanks
 *   (src/registry.js).
 *
 * Post-wedding call (public/call, a hidden page opened from {call_link} in an email):
 *   GET  call?t=           the names of the household's guests who said no (everyone in
 *                          it when nobody did), whether each already asked, and the
 *                          registry link (Settings', else the Zola site's registry).
 *                          Names and the ids the form sends back; no
 *                          emails or addresses.
 *   POST call              { t, guests: [id] } tags those guests "post-wedding call". Only
 *                          the household's own guests count. A test email's link opens
 *                          a sample and saves nothing.
 *
 * Expense form (/submit, for anyone with the Expenses page): every route needs the
 * control panel's Google sign-in (and the X-Wedding header on POSTs), and knows who is
 * signed in.
 *   GET  expense/options      stages, categories, subcategories, items (top level, not
 *                             line items), vendors, payers, and `me`: the payer who is
 *                             signed in
 *   POST expense/chat         { messages, who, today }: one turn of the conversational
 *                             form (src/intake.js). Proposes an entry; never saves one.
 *   POST expense              multipart: a new item, a line item under an existing item
 *                             (mode=purchase), or an update to an item that isn't split
 *                             into line items (mode=update); a
 *                             payment; a receipt (to Drive). Saving at the Paid stage
 *                             records the payment by itself, so no amount is needed.
 */

import { currentUser, json, requirePage, sign, verify } from "./auth.js";
import { all, first, markDirty, run } from "./db.js";
import { STATUSES, STATUS_LABELS } from "./calc.js";
import { addPayment, createExpense, loadContext, loadSettings, listExpenses, listVendors, updateExpense } from "./store.js";
import { uploadReceipt } from "./google.js";
import { intakeTurn, payerFor } from "./intake.js";
import { householdIcs, icsFor, queueAfterRsvp, testHousehold } from "./comms.js";
import { eventsFor } from "./calendar.js";
import { siteSlug } from "./site.js";
import { MENU, SITE } from "./website_content.js";
import { handleRegistryPublic, registryLive } from "./registry.js";

export { payerFor };

const RSVP_TOKEN_TTL = 60 * 60 * 2;
const CALENDAR_TOKEN_TTL = 60 * 60 * 24 * 500;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;
const PICK_TOKEN_TTL = 60 * 30;
const SEARCH_LIMIT = 8;
const SEARCH_MIN_LETTERS = 2;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

async function body(request) {
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Lowercase, strip accents and anything that isn't a letter: "O'Neill " -> "oneill".
 * Letters of any script count, so "Ольга" stays findable.
 */
export function normalizeName(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}]/gu, "");
}

/**
 * "alex@gmail.com" -> "a•••@gmail.com". The RSVP page shows only this, so a visitor
 * who opens a household can't read its email addresses.
 */
export function maskEmail(email) {
  const [user, domain] = String(email || "").split("@");
  if (!user || !domain) return "";
  return `${user[0]}•••@${domain}`;
}

function firstNameMatches(stored, typed) {
  if (!stored || !typed) return false;
  if (stored === typed) return true;
  // "Pat" finds "Patricia" and "Patricia" finds "Pat" -- but not on one or two letters.
  const shorter = stored.length < typed.length ? stored : typed;
  const longer = stored.length < typed.length ? typed : stored;
  return shorter.length >= 3 && longer.startsWith(shorter);
}

/** When and where the rehearsal dinner is, from its calendar invite entry, if there is one. */
function rehearsalDetails(settings) {
  const event = (settings.calendar_events || []).find((e) => e.for === "rehearsal");
  // An all-day event keeps the time typed before "All day" was ticked; it isn't shown.
  return event ? { date: event.date || "", start: event.all_day ? "" : event.start || "", location: event.location || "" } : null;
}

async function householdForRsvp(env, householdId, settings) {
  const household = await first(env, "SELECT id, greeting, display_name, email, rsvp_message, rsvp_at FROM households WHERE id = ?", householdId);
  if (!household) return null;
  const guests = await all(
    env,
    `SELECT id, first_name, last_name, email, rsvp, dietary, plus_one_allowed, plus_one_name, plus_one_rsvp, plus_one_dietary,
            invite_ceremony, invite_reception, invite_rehearsal, rehearsal_rsvp, plus_one_rehearsal_rsvp
       FROM guests WHERE household_id = ? ORDER BY sort_order, id`,
    householdId
  );
  const rehearsal = guests.some((g) => g.invite_rehearsal) ? rehearsalDetails(settings) : null;
  return {
    greeting: household.greeting || household.display_name,
    // Emails come back masked: the page shows what's on file without revealing it.
    email_hint: maskEmail(household.email),
    message: household.rsvp_message || "",
    responded: Boolean(household.rsvp_at),
    // Only a household with someone invited to the rehearsal dinner hears when it is.
    ...(rehearsal ? { rehearsal } : {}),
    guests: guests.map((g) => ({
      id: g.id,
      first_name: g.first_name,
      last_name: g.last_name,
      email_hint: maskEmail(g.email),
      // What each guest is invited to, so the page can say so under their name.
      ceremony: Boolean(g.invite_ceremony),
      reception: Boolean(g.invite_reception),
      rehearsal: Boolean(g.invite_rehearsal),
      rsvp: g.rsvp,
      dietary: g.dietary || "",
      ...(g.invite_rehearsal ? { rehearsal_rsvp: g.rehearsal_rsvp } : {}),
      plus_one_allowed: Boolean(g.plus_one_allowed),
      // Only a guest who was given a plus-one sees anything about one.
      ...(g.plus_one_allowed
        ? { plus_one_name: g.plus_one_name || "", plus_one_rsvp: g.plus_one_rsvp, plus_one_dietary: g.plus_one_dietary || "",
            ...(g.invite_rehearsal ? { plus_one_rehearsal_rsvp: g.plus_one_rehearsal_rsvp } : {}) }
        : {}),
    })),
  };
}

/** "Mary-Kate O'Neill" -> ["mary", "kate", "oneill"]. */
export function nameWords(text) {
  return String(text || "")
    .split(/[\s-]+/)
    .map(normalizeName)
    .filter(Boolean);
}

/**
 * Guests whose names match a partial query: each typed word must be the start of a
 * different word in the guest's name. Guests matched on their first name sort first.
 */
export function searchGuests(guests, query, limit = SEARCH_LIMIT) {
  const typed = nameWords(query);
  if (typed.join("").length < SEARCH_MIN_LETTERS) return [];
  const hits = [];
  for (const g of guests) {
    const words = nameWords(`${g.first_name} ${g.last_name}`);
    const used = new Set();
    let firstWordHit = false;
    const ok = typed.every((t) => {
      const i = words.findIndex((w, idx) => !used.has(idx) && w.startsWith(t));
      if (i < 0) return false;
      used.add(i);
      if (i === 0) firstWordHit = true;
      return true;
    });
    if (ok) hits.push({ g, rank: firstWordHit ? 0 : 1 });
  }
  hits.sort((a, b) => a.rank - b.rank
    || String(a.g.first_name).localeCompare(String(b.g.first_name))
    || String(a.g.last_name).localeCompare(String(b.g.last_name)));
  return hits.slice(0, limit).map((h) => h.g);
}

async function rsvpSearch(env, input) {
  const rows = await all(env, "SELECT id, first_name, last_name, plus_one_allowed, plus_one_name FROM guests");
  // A plus-one whose name was preloaded finds their host's invitation: their name is a
  // search entry whose pick opens the host's household.
  const people = rows.flatMap((g) => {
    const own = { id: g.id, first_name: g.first_name, last_name: g.last_name };
    const typed = g.plus_one_allowed ? String(g.plus_one_name || "").trim() : "";
    if (!typed) return [own];
    const [first = "", ...rest] = typed.split(/\s+/);
    return [own, { id: g.id, first_name: first, last_name: rest.join(" ") }];
  });
  const results = [];
  for (const g of searchGuests(people, input.q)) {
    results.push({
      name: `${String(g.first_name).trim()} ${String(g.last_name).trim()}`.trim(),
      pick: await sign(env, { kind: "pick", g: g.id }, PICK_TOKEN_TTL),
    });
  }
  return json({ results });
}

async function rsvpLookup(env, input) {
  if (input.pick !== undefined) {
    const pick = await verify(env, input.pick);
    if (!pick || pick.kind !== "pick") return json({ error: "That search expired. Type your name again." }, 400);
    const guest = await first(env, "SELECT household_id FROM guests WHERE id = ?", pick.g);
    const household = guest ? await householdForRsvp(env, guest.household_id, await loadSettings(env)) : null;
    if (!household) return json({ error: "We couldn't find that invitation any more. Please contact us." }, 404);
    return json({ matches: [{ token: await sign(env, { kind: "rsvp", h: guest.household_id }, RSVP_TOKEN_TTL), ...household }] });
  }
  const firstName = normalizeName(input.first);
  const lastName = normalizeName(input.last);
  if (!firstName || !lastName) return json({ error: "Enter your first and last name as they appear on your invitation." }, 400);
  const guests = await all(env, "SELECT id, household_id, first_name, last_name, plus_one_allowed, plus_one_name FROM guests");
  const householdIds = new Set();
  for (const g of guests) {
    if (normalizeName(g.last_name) === lastName && firstNameMatches(normalizeName(g.first_name), firstName)) {
      householdIds.add(g.household_id);
    }
    // A plus-one whose name was preloaded can find their host's invitation.
    if (g.plus_one_allowed && g.plus_one_name && normalizeName(g.plus_one_name) === firstName + lastName) {
      householdIds.add(g.household_id);
    }
  }
  if (!householdIds.size) {
    return json({ error: "We couldn't find that name on the guest list. Try the name on your invitation, or contact us." }, 404);
  }
  const matches = [];
  const settings = await loadSettings(env);
  for (const householdId of [...householdIds].slice(0, 5)) {
    const household = await householdForRsvp(env, householdId, settings);
    if (household) matches.push({ token: await sign(env, { kind: "rsvp", h: householdId }, RSVP_TOKEN_TTL), ...household });
  }
  return json({ matches });
}

/**
 * Saves a household's RSVP. A preview (an admin trying the page while RSVPs are closed)
 * runs every check but saves nothing and queues no emails; it answers with the
 * household as it would look.
 */
async function rsvpSubmit(env, input, { preview = false } = {}) {
  const token = await verify(env, input.token);
  if (!token || token.kind !== "rsvp") return json({ error: "This RSVP page expired. Look up your name again." }, 400);
  const householdId = token.h;
  // One email for the household is required: it's where the details and reminders go.
  // The page only sees it masked, so a blank keeps the one on file.
  const onFile = await first(env, "SELECT email FROM households WHERE id = ?", householdId);
  const typed = String(input.email ?? "").trim().slice(0, 200);
  const email = typed || String(onFile?.email || "").trim();
  if (!EMAIL.test(email)) return json({ error: typed ? "That email address doesn't look right." : "Add an email address so we can send you the details." }, 400);
  const members = await all(env, "SELECT id, plus_one_allowed, invite_rehearsal, invite_ceremony, invite_reception FROM guests WHERE household_id = ?", householdId);
  const byId = new Map(members.map((m) => [m.id, m]));
  const answers = Array.isArray(input.guests) ? input.guests : [];
  const clip = (v, n = 500) => (v == null ? null : String(v).trim().slice(0, n) || null);
  // Each guest's new values, checked in full before anything is written.
  const changes = new Map();
  for (const answer of answers) {
    const guest = byId.get(Number(answer?.id));
    if (!guest) continue;
    if (!["yes", "no"].includes(answer.rsvp)) return json({ error: "Let us know whether each person is coming." }, 400);
    const set = { rsvp: answer.rsvp, dietary: clip(answer.dietary) };
    // A guest's own email is optional; a blank one leaves what's on file (the page only
    // sees it masked).
    const guestEmail = clip(answer.email, 200);
    if (guestEmail && !EMAIL.test(guestEmail)) return json({ error: `The email for one of your guests doesn't look right.` }, 400);
    if (guestEmail) set.email = guestEmail;
    // Guests invited to the rehearsal dinner answer for it too; declining the wedding
    // declines the dinner. Anyone else's rehearsal answer is ignored.
    if (guest.invite_rehearsal) {
      if (answer.rsvp === "yes" && !["yes", "no"].includes(answer.rehearsal_rsvp)) {
        return json({ error: "Let us know whether each person invited to the rehearsal dinner is coming to it." }, 400);
      }
      set.rehearsal_rsvp = answer.rsvp === "yes" ? answer.rehearsal_rsvp : "no";
    }
    // Any plus-one fields sent for a guest without one are ignored.
    if (guest.plus_one_allowed) {
      const plusOne = answer.rsvp === "yes" && answer.plus_one_rsvp === "yes" ? "yes" : "no";
      const plusOneName = plusOne === "yes" ? clip(answer.plus_one_name, 200) : null;
      if (plusOne === "yes" && !plusOneName) return json({ error: "Tell us your guest's name." }, 400);
      set.plus_one_rsvp = plusOne;
      // A blank name leaves a preloaded one in place.
      if (plusOneName) set.plus_one_name = plusOneName;
      set.plus_one_dietary = plusOne === "yes" ? clip(answer.plus_one_dietary) : null;
      // A plus-one comes to the rehearsal dinner only with a host who is coming to it.
      if (guest.invite_rehearsal) {
        const dinner = plusOne === "yes" && set.rehearsal_rsvp === "yes" ? answer.plus_one_rehearsal_rsvp : "no";
        if (!["yes", "no"].includes(dinner)) return json({ error: "Let us know whether your guest is joining you at the rehearsal dinner." }, 400);
        set.plus_one_rehearsal_rsvp = dinner;
      }
    }
    changes.set(guest.id, set);
  }
  if (!changes.size) return json({ error: "Let us know whether each person is coming." }, 400);
  const message = clip(input.message, 2000);
  const settings = await loadSettings(env);
  const calendarUrl = async () => ((await householdIcs(env, settings, householdId))
    ? `/api/public/calendar?t=${encodeURIComponent(await sign(env, { kind: "cal", h: householdId }, CALENDAR_TOKEN_TTL))}`
    : null);

  if (preview) {
    const household = await householdForRsvp(env, householdId, settings);
    // Whether a calendar button shows follows the previewed answers, not the saved ones.
    const previewed = members.map((m) => ({ ...m, ...(changes.get(m.id) || {}) }));
    const hasEvents = eventsFor(settings.calendar_events, previewed).length > 0;
    return json({
      ok: true,
      preview: true,
      household: {
        ...household,
        email_hint: maskEmail(email),
        message: message || "",
        responded: true,
        guests: household.guests.map((g) => {
          const { email: guestEmail, ...set } = changes.get(g.id) || {};
          return { ...g, ...Object.fromEntries(Object.entries(set).map(([k, v]) => [k, v ?? ""])), ...(guestEmail ? { email_hint: maskEmail(guestEmail) } : {}) };
        }),
      },
      calendar_url: hasEvents ? `/api/public/calendar?t=${encodeURIComponent(await sign(env, { kind: "cal", h: householdId }, CALENDAR_TOKEN_TTL))}` : null,
    });
  }

  for (const [id, set] of changes) {
    const columns = Object.keys(set);
    await run(env, `UPDATE guests SET ${columns.map((c) => `${c} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`, ...columns.map((c) => set[c]), id);
  }
  await run(
    env,
    "UPDATE households SET email = ?, rsvp_message = ?, rsvp_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
    email,
    message,
    householdId
  );
  await markDirty(env);
  // Emails set to go out after an RSVP are queued; the cron sends them within minutes.
  await queueAfterRsvp(env, householdId);
  return json({ ok: true, household: await householdForRsvp(env, householdId, settings), calendar_url: await calendarUrl() });
}

/** GET calendar?t=: the household's calendar invite (the token comes from the RSVP or an email). */
async function calendarDownload(env, request) {
  const token = await verify(env, new URL(request.url).searchParams.get("t"));
  if (!token || token.kind !== "cal") return json({ error: "That calendar link isn't valid. RSVP again to get a new one." }, 400);
  const settings = await loadSettings(env);
  // A test email's link carries the kind of made-up guest it was filled in as.
  const ics = token.test ? icsFor(env, settings, testHousehold(token.test).guests) : await householdIcs(env, settings, token.h);
  if (!ics) return json({ error: "There's nothing on the calendar yet." }, 404);
  return new Response(ics, {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="wedding.ics"', "cache-control": "no-store" },
  });
}

/* --------------------------------------------------------- post-wedding call ---- */

const SAMPLE_CALL_GUESTS = [{ id: 1, name: "Jane Sample", requested: false }, { id: 2, name: "John Sample", requested: false }];

/**
 * The registry link from Settings, else our own registry page once guests can see it,
 * else the registry on the Zola site the website copies.
 */
async function registryUrl(env, s) {
  if (s.registry_url) return s.registry_url;
  if (await registryLive(env)) return `${env.PUBLIC_URL || ""}/registry`;
  const slug = siteSlug(s.zola_url || env.ZOLA_URL);
  return slug ? `https://www.zola.com/wedding/${slug}/registry` : "";
}

async function callToken(env, raw) {
  const token = await verify(env, raw);
  if (!token || token.kind !== "call") throw new Error("This link isn't working. Reply to our email and we'll set up a time.");
  return token;
}

/** The household's guests who said no, or everyone in it when nobody did. */
async function callGuests(env, householdId) {
  const rows = await all(env, "SELECT id, first_name, last_name, rsvp, post_wedding_call FROM guests WHERE household_id = ? ORDER BY sort_order, id", householdId);
  const declined = rows.filter((g) => g.rsvp === "no");
  return (declined.length ? declined : rows).map((g) => ({ id: g.id, name: `${g.first_name || ""} ${g.last_name || ""}`.trim(), requested: Boolean(g.post_wedding_call) }));
}

async function callInfo(env, request) {
  const token = await callToken(env, new URL(request.url).searchParams.get("t"));
  const s = await loadSettings(env);
  const guests = token.test ? SAMPLE_CALL_GUESTS : await callGuests(env, token.h);
  if (!guests.length) throw new Error("This link isn't working. Reply to our email and we'll set up a time.");
  return json({ couple_names: s.couple_names, registry_url: await registryUrl(env, s), contact_email: s.contact_email, guests, sample: Boolean(token.test) });
}

async function callRequest(env, input) {
  const token = await callToken(env, input.t);
  const picked = new Set((Array.isArray(input.guests) ? input.guests : []).map(Number).filter(Number.isInteger));
  const s = await loadSettings(env);
  if (token.test) {
    if (!SAMPLE_CALL_GUESTS.some((g) => picked.has(g.id))) throw new Error("Pick at least one name.");
    return json({ ok: true, sample: true, registry_url: await registryUrl(env, s) });
  }
  const ids = (await callGuests(env, token.h)).filter((g) => picked.has(g.id)).map((g) => g.id);
  if (!ids.length) throw new Error("Pick at least one name.");
  await run(env, `UPDATE guests SET post_wedding_call = 1, updated_at = datetime('now') WHERE id IN (${ids.join(",")})`);
  await markDirty(env);
  return json({ ok: true, registry_url: await registryUrl(env, s) });
}

/* ------------------------------------------------------------- expense form ---- */

async function expenseOptions(env, user) {
  const ctx = await loadContext(env);
  const expenses = await listExpenses(env, ctx);
  return {
    statuses: STATUSES.filter((s) => s !== "cancelled").map((s) => ({ value: s, label: STATUS_LABELS[s] })),
    payers: ctx.settings.payers,
    me: payerFor(user, ctx.settings.payers),
    categories: [...new Set(expenses.map((e) => e.category).filter(Boolean))].sort(),
    subcategories: [...new Set(expenses.map((e) => e.subcategory).filter(Boolean))].sort(),
    vendors: await listVendors(env),
    items: expenses
      .filter((e) => e.status !== "cancelled" && !e.parent_id)
      .map((e) => ({
        id: e.id,
        category: e.category,
        subcategory: e.subcategory,
        item: e.item,
        vendor: e.vendor || "",
        purchases: e.purchases,
        status: e.status,
        pricing: e.pricing,
        unit_cost: e.unit_cost,
        quantity: e.quantity,
        total: e.current,
        estimated: e.estimated,
        incurred: e.incurred,
        paid: e.paid,
        owed: e.owed,
      })),
  };
}

async function submitExpense(env, form) {
  const field = (name) => {
    const v = form.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const by = field("submitted_by") || "Expense form";
  const ctx = await loadContext(env);
  const status = field("status") || "estimate";
  if (!STATUSES.includes(status)) return json({ error: "Pick a stage." }, 400);

  // Only a line item or an update names an existing item: a new item never does, even
  // if an id comes along with it.
  const mode = field("mode");
  let expenseId = mode === "purchase" || mode === "update" ? Number(field("expense_id")) || null : null;
  if ((mode === "purchase" || mode === "update") && !expenseId) return json({ error: "Pick the item first." }, 400);
  // Check the payment before anything is saved, so a bad amount can't leave a saved
  // item behind for a second Save to duplicate. Blank or 0 means nothing was paid.
  const paymentText = field("payment_amount");
  const paymentAmount = paymentText === "" ? 0 : Number(paymentText);
  if (!Number.isFinite(paymentAmount) || paymentAmount < 0) return json({ error: "The amount paid must be a number, zero or more." }, 400);
  const price = field("price");
  const note = field("notes");
  // Who/when/how it was paid: used for the payment Paid records, or the one typed in.
  const payment = { paid_on: field("paid_on"), payer: field("payer"), method: field("method") };
  if (expenseId) {
    const existing = await first(env, "SELECT id, pricing, parent_id FROM expenses WHERE id = ?", expenseId);
    if (!existing) return json({ error: "That item no longer exists. Reload the form." }, 400);
    // A line item can be updated (its quote went up), but takes no line items of its own.
    if (existing.parent_id && mode === "purchase") return json({ error: "A line item can't have line items of its own." }, 400);
    const split = await first(env, "SELECT id FROM expenses WHERE parent_id = ? LIMIT 1", existing.id);
    if (mode !== "purchase" && split) {
      return json({ error: "That item is split into line items. Add a line item to it instead." }, 400);
    }
    if (mode === "purchase") {
      // A new line item filed under the chosen item.
      expenseId = await createExpense(
        env,
        {
          parent_id: existing.id,
          item: field("item") || "Line item",
          vendor: field("vendor"),
          status,
          pricing: "fixed",
          unit_cost: price === "" ? null : price,
          units: field("units") || 1,
          taxable: field("taxable") === "on" || field("taxable") === "1",
          gratuity_rate: field("gratuity_percent") ? Number(field("gratuity_percent")) / 100 : 0,
          due_date: field("due_date"),
          notes: note,
          history_note: "Added from the expense form",
          ...payment,
        },
        ctx,
        by,
        "expense-form"
      );
    } else {
      const patch = { status, history_note: note ? `Form: ${note}` : "Updated from the expense form", ...payment };
      if (price !== "") patch.unit_cost = price;
      if (field("units")) patch.units = field("units");
      if (field("vendor")) patch.vendor = field("vendor");
      if (field("due_date")) patch.due_date = field("due_date");
      // Tax and tip are only ever added by an update (the chat can't see what an item
      // has), never cleared.
      if (field("taxable") === "on" || field("taxable") === "1") patch.taxable = true;
      if (Number(field("gratuity_percent")) > 0) patch.gratuity_rate = Number(field("gratuity_percent")) / 100;
      if (!payment.payer) delete patch.payer;
      await updateExpense(env, expenseId, patch, ctx, by);
    }
  } else {
    if (!field("item")) return json({ error: "Name the expense." }, 400);
    expenseId = await createExpense(
      env,
      {
        category: field("category") || "Other",
        subcategory: field("subcategory"),
        item: field("item"),
        vendor: field("vendor"),
        status,
        pricing: "fixed",
        unit_cost: price === "" ? null : price,
        units: field("units") || 1,
        taxable: field("taxable") === "on" || field("taxable") === "1",
        gratuity_rate: field("gratuity_percent") ? Number(field("gratuity_percent")) / 100 : 0,
        due_date: field("due_date"),
        notes: note,
        history_note: "Added from the expense form",
        ...payment,
      },
      ctx,
      by,
      "expense-form"
    );
  }

  let paymentId = null;
  // At the Paid stage the payment was already recorded for the full amount.
  if (paymentAmount > 0 && status !== "paid") {
    paymentId = await addPayment(
      env,
      expenseId,
      {
        amount: paymentAmount,
        paid_on: field("paid_on"),
        payer: field("payer"),
        method: field("method"),
        note: note || null,
      },
      ctx,
      by
    );
  }

  let receipt = null;
  let receiptError = null;
  const file = form.get("file");
  if (file && typeof file !== "string" && file.size > 0) {
    if (file.size > MAX_UPLOAD_BYTES) {
      receiptError = "The file was over 20 MB, so it wasn't saved.";
    } else {
      try {
        const expense = await first(env, "SELECT item, vendor FROM expenses WHERE id = ?", expenseId);
        receipt = await uploadReceipt(env, file, [expense.vendor, expense.item].filter(Boolean).join(" "));
        await run(
          env,
          "INSERT INTO attachments (expense_id, payment_id, drive_file_id, name, web_link, uploaded_by) VALUES (?, ?, ?, ?, ?, ?)",
          expenseId,
          paymentId,
          receipt.id,
          receipt.name,
          receipt.webViewLink || null,
          by
        );
      } catch (error) {
        receiptError = `The expense was saved, but the file wasn't: ${error.message}`;
      }
    }
  }
  await markDirty(env);
  return json({ ok: true, expense_id: expenseId, payment_id: paymentId, receipt: receipt ? receipt.name : null, receipt_error: receiptError }, 201);
}

/** A signed-in admin, who may preview the RSVP page while it's closed to guests. */
async function previewer(request, env) {
  const user = await currentUser(request, env);
  return user?.role === "admin";
}

/** The website's menu for the RSVP page: Things to Do once published, Registry once shown. */
async function siteMenu(env, s) {
  const registry = await registryLive(env);
  return MENU.filter((m) => (!m.guide || s.things_to_do_published) && (!m.registry || registry)).map((m) => ({ href: `/${m.path}`, label: m.label }));
}

export async function handlePublicApi(route, request, env) {
  const method = request.method.toUpperCase();
  try {
    if (route === "info" && method === "GET") {
      const s = await loadSettings(env);
      return json({
        couple_names: s.couple_names,
        wedding_date: s.wedding_date,
        venue: s.venue,
        rsvp_deadline: s.rsvp_deadline,
        rsvp_open: Boolean(s.rsvp_open),
        // While RSVPs are closed, a signed-in admin can still try the page.
        ...(!s.rsvp_open && (await previewer(request, env)) ? { preview: true } : {}),
        rsvp_intro: s.rsvp_intro,
        rsvp_page: s.rsvp_page,
        contact_email: s.contact_email,
        // The website's header and menu, so the RSVP page wears the site's look.
        site: {
          header: SITE.header,
          footer: SITE.footer,
          menu: await siteMenu(env, s),
        },
      });
    }
    if (route.startsWith("registry/")) return await handleRegistryPublic(route, request, env, body);
    if (route === "calendar" && method === "GET") return await calendarDownload(env, request);
    if (route === "call" && method === "GET") return await callInfo(env, request);
    if (route === "call" && method === "POST") return await callRequest(env, await body(request));
    if (route.startsWith("rsvp/")) {
      const s = await loadSettings(env);
      const preview = !s.rsvp_open && (await previewer(request, env));
      if (!s.rsvp_open && !preview) return json({ error: "RSVPs are closed. Please contact us directly." }, 403);
      if (route === "rsvp/search" && method === "POST") return await rsvpSearch(env, await body(request));
      if (route === "rsvp/lookup" && method === "POST") return await rsvpLookup(env, await body(request));
      if (route === "rsvp/submit" && method === "POST") return await rsvpSubmit(env, await body(request), { preview });
    }
    // The expense form takes the control panel's sign-in, with access to Expenses.
    let user = null;
    if (route === "expense" || route.startsWith("expense/")) {
      const [admin, denied] = await requirePage(request, env, "expenses");
      if (denied) return denied;
      user = admin;
    }
    // `return await` throughout, so a thrown error lands in the catch below as a 400.
    if (route === "expense/options" && method === "GET") return json(await expenseOptions(env, user));
    if (route === "expense/chat" && method === "POST") {
      const input = await body(request);
      const turn = await intakeTurn(env, input, await loadContext(env), user);
      if (turn.stream) return new Response(turn.stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
      return json(turn.body, turn.status);
    }
    if (route === "expense" && method === "POST") {
      const form = await request.formData();
      if (!form.get("submitted_by")) form.set("submitted_by", payerFor(user, (await loadSettings(env)).payers) || user.name);
      return await submitExpense(env, form);
    }
    return json({ error: "Not found." }, 404);
  } catch (error) {
    return json({ error: error.message || String(error) }, 400);
  }
}
