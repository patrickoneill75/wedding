/**
 * What the website says and shows, page by page: the couple edit it in the control panel
 * under Pages (public/admin/page-editor.html). src/website_content.js holds the words and
 * photos a page starts with; a page they've changed is one row in site_content, with the
 * published version (`data`) and their unpublished changes (`draft`), both JSON.
 *
 * Routes, under /api/admin/website/ (the Pages page's access):
 *   GET  pages/:page            { data, draft, rev }: the draft if there is one, else what guests see
 *   PUT  pages/:page            { data, rev } saves the draft
 *   GET  pages/:page/preview    the page itself, as the editor shows it
 *   POST pages/:page/publish    { rev }
 *   POST pages/:page/discard    { rev }
 *   POST photos?w=&h=           a photo's web copy (the JPEG is the body); returns its id
 *   PUT  photos/:id/small       its small copy, for phones and thumbnails
 *   PUT  photos/:id/original    the file as it was, kept in Google Drive
 *
 * `rev` goes up on every save. A save from a page opened before someone else's change is
 * refused, so two people can't silently undo each other.
 *
 * A photo's web copies are made in the browser (no location data survives that) and live
 * in D1 as base64 text, one row per size: D1 rows stop at 2 MB, and text costs the Worker
 * far less to read than a BLOB, which D1 hands over as a list of numbers.
 */

import { json } from "./auth.js";
import { all, first, run } from "./db.js";
import { keepOriginal } from "./google.js";
import { FAQS, GALLERY, photo, SITE, TRAVEL } from "./website_content.js";

/* ------------------------------------------------------------------ the pages -- */

const builtIn = (n, x, y, alt) => ({ id: `g${n}`, x, y, w: 1000, h: 1000, alt });

const DEFAULTS = {
  home: { names: SITE.header.replace(" & ", "\n& "), footer: SITE.footer, photo: builtIn(3, 50, 30, SITE.header) },
  gallery: { title: "Gallery", photos: GALLERY.map((p) => builtIn(p.n, p.x, p.y, p.alt)) },
  travel: {
    title: "Travel", intro: TRAVEL.intro, married: "Where we're getting married", near: "Near the venue", down: "Downtown",
    hotels: TRAVEL.hotels.map((h) => ({ near: Boolean(h.near), menu: Boolean(h.menu), name: h.name, address: h.address.join(", "), phone: h.phone || "", note: h.note || "", url: h.url })),
  },
  faqs: { title: "FAQs", where: "Where is the wedding?", faqs: FAQS.map((f) => ({ q: f.q, a: f.a })), photo: builtIn(9, 49, 60, "") },
};
export const EDITABLE = Object.keys(DEFAULTS);

const parse = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

/** Every page's words and photos as guests see them; `draft` names one to show unpublished. */
export async function siteContent(env, draft = null) {
  const out = structuredClone(DEFAULTS);
  for (const row of await all(env, "SELECT page, data, draft FROM site_content")) {
    if (!Object.hasOwn(out, row.page)) continue;
    Object.assign(out[row.page], parse((row.page === draft && row.draft) || row.data));
  }
  return out;
}

/** The names on one line, for the bar and the browser tab. */
export const oneLine = (names) => names.replace(/\s*\n\s*/g, " ").trim();

/** Where a photo is served from: { large, small }. */
export function photoUrls(id) {
  if (/^g\d+$/.test(id)) return { large: photo(id.slice(1)), small: photo(id.slice(1)) };
  return { large: `/_photos/${id}-large.jpg`, small: `/_photos/${id}-small.jpg` };
}

/* --------------------------------------------------------------- checking a save -- */

const MAX_PHOTOS = 300;
const PHOTO_ID = /^[0-9a-f]{20}$/;
const isBuiltIn = (id) => GALLERY.some((p) => `g${p.n}` === id);

const line = (v, max = 300) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const lines = (v, max = 4000) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
const list = (v, max, what) => {
  if (!Array.isArray(v)) throw new Error(`${what} must be a list.`);
  if (v.length > max) throw new Error(`That's more ${what} than the page can hold (${max}).`);
  return v.map((x) => (x && typeof x === "object" ? x : {}));
};
const share = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n)) * 10) / 10 : 50;
};
function link(v) {
  const url = String(v ?? "").trim().slice(0, 1000);
  if (url && !/^https?:\/\/[^\s"<>]+$/i.test(url)) throw new Error("A hotel's link should start with https://.");
  return url;
}

function cleanPhoto(p) {
  const id = String(p?.id ?? "");
  if (!isBuiltIn(id) && !PHOTO_ID.test(id)) throw new Error("Pick a photo.");
  return { id, x: share(p.x), y: share(p.y), w: 1000, h: 1000, alt: line(p.alt) };
}

/** Just what the page is made of, whatever the browser sent. */
function cleanPage(page, input) {
  const d = input && typeof input === "object" ? input : {};
  if (page === "home") return { names: lines(d.names, 120), footer: line(d.footer, 120), photo: cleanPhoto(d.photo) };
  if (page === "gallery") return { title: line(d.title, 80), photos: list(d.photos, MAX_PHOTOS, "photos").map(cleanPhoto) };
  if (page === "travel") {
    return {
      title: line(d.title, 80), intro: lines(d.intro), married: line(d.married), near: line(d.near, 80), down: line(d.down, 80),
      hotels: list(d.hotels, 60, "hotels").map((h) => ({ near: Boolean(h.near), menu: Boolean(h.menu), name: line(h.name, 120), address: line(h.address), phone: line(h.phone, 40), note: line(h.note, 600), url: link(h.url) })),
    };
  }
  return { title: line(d.title, 80), where: line(d.where), faqs: list(d.faqs, 60, "questions").map((f) => ({ q: line(f.q), a: lines(f.a) })), photo: cleanPhoto(d.photo) };
}

const photosOf = (data) => [data.photo, ...(data.photos || [])].filter(Boolean);

/** The size of each uploaded photo comes from what we stored, never from the browser. */
async function measure(env, data) {
  const ids = [...new Set(photosOf(data).map((p) => p.id).filter((id) => PHOTO_ID.test(id)))];
  if (!ids.length) return data;
  // Ids go in as literals (20 hex digits each, checked): D1 allows only 100 bound parameters.
  const rows = await all(env, `SELECT id, width, height FROM site_photos WHERE id IN (${ids.map((id) => `'${id}'`).join(",")})`);
  const sizes = new Map(rows.map((r) => [r.id, r]));
  for (const p of photosOf(data)) {
    if (!PHOTO_ID.test(p.id)) continue;
    const size = sizes.get(p.id);
    if (!size) throw new Error("One of the photos is no longer here. Upload it again.");
    p.w = size.width;
    p.h = size.height;
  }
  return data;
}

/** What has to be right before guests see it. Rows left completely blank are dropped. */
function finished(page, data) {
  const need = (v, what) => { if (!v) throw new Error(`${what} can't be blank.`); };
  if (page === "home") {
    need(data.names, "Your names");
    return data;
  }
  need(data.title, "The page's title");
  if (page === "gallery" && !data.photos.length) throw new Error("Add at least one photo.");
  if (page === "travel") {
    data.hotels = data.hotels.filter((h) => h.name || h.address || h.phone || h.note || h.url);
    for (const h of data.hotels) need(h.name, "A hotel's name");
    if (data.hotels.some((h) => h.near)) need(data.near, "The first list's title");
    if (data.hotels.some((h) => !h.near)) need(data.down, "The second list's title");
  }
  if (page === "faqs") {
    need(data.where, "The first question");
    data.faqs = data.faqs.filter((f) => f.q || f.a);
    for (const f of data.faqs) {
      need(f.q, "A question");
      if (!f.a) throw new Error(`"${f.q}" needs an answer.`);
    }
  }
  return data;
}

/* ------------------------------------------------------------------- the routes -- */

const readRow = (env, page) => first(env, "SELECT data, draft, rev FROM site_content WHERE page = ?", page);
const liveData = (page, row) => ({ ...structuredClone(DEFAULTS[page]), ...parse(row?.data) });
const view = (page, row) => ({ page, data: { ...liveData(page, row), ...parse(row?.draft) }, draft: Boolean(row?.draft), rev: row?.rev || 0 });
const CHANGED = "Someone else changed this page while you had it open. Reload to see their version.";

/** Write the row only if nobody has since `rev`; the fresh view, or a 409. */
async function write(env, page, rev, data, draft) {
  const done = await run(
    env,
    `INSERT INTO site_content (page, data, draft, rev) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT(page) DO UPDATE SET data = excluded.data, draft = excluded.draft, rev = site_content.rev + 1, updated_at = datetime('now')
      WHERE site_content.rev = ?4`,
    page, data, draft, rev
  );
  if (!done.meta.changes) return json({ error: CHANGED }, 409);
  return json(view(page, { data, draft, rev: rev + 1 }));
}

export async function handleSitePages(parts, method, env, body) {
  const [, , page, action] = parts;
  if (!EDITABLE.includes(page)) return json({ error: "No such page." }, 404);
  const row = await readRow(env, page);
  if (!action && method === "GET") return json(view(page, row));
  if (!(action ? method === "POST" && ["publish", "discard"].includes(action) : method === "PUT")) return json({ error: "Not found." }, 404);
  const input = await body();
  if (Number(input.rev) !== (row?.rev || 0)) return json({ error: CHANGED }, 409);
  const rev = row?.rev || 0;
  if (!action) {
    const data = await measure(env, cleanPage(page, input.data));
    // Back to exactly what guests see: nothing to publish.
    const same = JSON.stringify(data) === JSON.stringify(await measure(env, cleanPage(page, liveData(page, row))));
    return await write(env, page, rev, row?.data ?? null, same ? null : JSON.stringify(data));
  }
  if (action === "discard") return row ? await write(env, page, rev, row.data, null) : json(view(page, row));
  if (!row?.draft) return json(view(page, row));
  const data = finished(page, await measure(env, cleanPage(page, parse(row.draft))));
  const answer = await write(env, page, rev, JSON.stringify(data), null);
  if (answer.ok) await clearUnused(env);
  return answer;
}

/** Web copies no page uses any more. A day's grace: one just uploaded isn't in a draft yet. */
async function clearUnused(env) {
  await run(
    env,
    `DELETE FROM site_photos WHERE created_at < datetime('now', '-1 day') AND NOT EXISTS (
       SELECT 1 FROM site_content c WHERE instr(COALESCE(c.data, ''), site_photos.id) OR instr(COALESCE(c.draft, ''), site_photos.id))`
  );
  await run(env, "DELETE FROM site_photo_data WHERE photo_id NOT IN (SELECT id FROM site_photos)");
}

/* ------------------------------------------------------------------- the photos -- */

// As base64 each stays under D1's 2 MB a row.
const MAX_COPY = 1400000;
const MAX_ORIGINAL = 40 * 1024 * 1024;

// Native where the platform has it (Workers do), a plain loop where it doesn't (older Node).
function toBase64(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
function fromBase64(text) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function jpegBody(request) {
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_COPY) throw new Error("That copy of the photo is too big.");
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) throw new Error("That isn't a JPEG photo.");
  return toBase64(bytes);
}

export async function handleSitePhotos(parts, method, request, env) {
  const [, , id, what] = parts;
  const query = new URL(request.url).searchParams;
  if (!id && method === "POST") {
    const [w, h] = [Number(query.get("w")), Number(query.get("h"))];
    if (![w, h].every((n) => Number.isInteger(n) && n > 0 && n <= 5000)) throw new Error("The photo's size is missing.");
    const { n } = await first(env, "SELECT COUNT(*) AS n FROM site_photos");
    if (n >= MAX_PHOTOS) throw new Error(`The website holds ${MAX_PHOTOS} photos. Remove some and publish, then try again tomorrow.`);
    const data = await jpegBody(request);
    // Random, not counted: nobody can guess their way to a photo that isn't published.
    const key = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO site_photos (id, width, height) VALUES (?, ?, ?)").bind(key, w, h),
      env.DB.prepare("INSERT INTO site_photo_data (photo_id, size, data) VALUES (?, 'large', ?)").bind(key, data),
    ]);
    return json({ id: key, w, h }, 201);
  }
  if (!PHOTO_ID.test(id || "") || method !== "PUT" || !(await first(env, "SELECT id FROM site_photos WHERE id = ?", id))) return json({ error: "No such photo." }, 404);
  if (what === "small") {
    await run(env, "INSERT INTO site_photo_data (photo_id, size, data) VALUES (?, 'small', ?) ON CONFLICT(photo_id, size) DO UPDATE SET data = excluded.data", id, await jpegBody(request));
    return json({ ok: true });
  }
  if (what === "original") {
    const type = request.headers.get("content-type") || "";
    if (!/^image\/[\w.+-]+$/.test(type)) throw new Error("That file isn't a photo.");
    if (Number(request.headers.get("content-length")) > MAX_ORIGINAL) throw new Error("The original is over 40 MB.");
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_ORIGINAL) throw new Error("The original is over 40 MB.");
    const file = await keepOriginal(env, `${id} ${query.get("name") || "photo"}`, bytes, type);
    await run(env, "UPDATE site_photos SET drive_file_id = ? WHERE id = ?", file.id, id);
    return json({ ok: true });
  }
  return json({ error: "Not found." }, 404);
}

/** GET /_photos/<id>-<size>.jpg. An id's photo never changes, so it's cached for good. */
export async function servePhoto(request, env) {
  const [, id, size] = new URL(request.url).pathname.match(/^\/_photos\/([0-9a-f]{20})-(large|small)\.jpg$/) || [];
  if (!id) return new Response("Not found.", { status: 404 });
  const cache = globalThis.caches?.default;
  const key = `${new URL(request.url).origin}/_photos/${id}-${size}.jpg`;
  const kept = await cache?.match(key);
  if (kept) return kept;
  // No small copy (its upload failed): the large one will do.
  const row = await first(env, "SELECT data FROM site_photo_data WHERE photo_id = ? ORDER BY size = ? DESC LIMIT 1", id, size);
  if (!row) return new Response("Not found.", { status: 404 });
  const response = new Response(fromBase64(row.data), {
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" },
  });
  await cache?.put(key, response.clone());
  return response;
}
