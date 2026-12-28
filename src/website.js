/**
 * The wedding website. The words and photos come from src/site_content.js (the couple edit
 * them under Pages), the look is below. RSVP, the call page and the control panel are pages of their own.
 *
 * Pages: / (the names, date and place), /photo (the gallery), /travel (the hotels),
 * /faq, /things-to-do (our guide and its map, src/guide.js) once Settings publishes
 * it, and /registry (the honeymoon registry, src/registry.js) once the Registry page shows it.
 *
 * The look is public/_site/site.css, which the RSVP and call pages share.
 *
 * Every page is drawn by the same code for guests and for the page editor. For the editor
 * (`edit`), each piece of text it can change carries data-ed="the.path.in.the.page's.data",
 * and what comes from Settings carries data-from.
 *
 * Control panel routes (the Pages page):
 *   GET    website            its pages, which ones guests can see, and unpublished changes
 *   *      website/pages/*, website/photos/*   the page editor (src/site_content.js)
 *   GET    website/places     every place in the guide: its links, its pin, whether it's hidden
 */

import { currentUser, json } from "./auth.js";
import { loadSettings } from "./store.js";
import { daysToGo, RESERVED, RSVP_COLOR, weddingFacts } from "./site_common.js";
import { guideBody, guidePlaces } from "./guide.js";
import { all } from "./db.js";
import { handleSitePages, handleSitePhotos, oneLine, photoUrls, siteContent } from "./site_content.js";
import { MENU } from "./website_content.js";
import { registryForPage, registryLive, stripeMode } from "./registry.js";
import { REGISTRY_CSS, REGISTRY_SCRIPT, registryBody } from "./registry_page.js";

const escapeHtml = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* ------------------------------------------------------------------- routes ---- */

// The website's address for each page the editor changes.
const EDIT_PATHS = { home: "", gallery: "photo", travel: "travel", faqs: "faq" };

async function overview(env) {
  const s = await loadSettings(env);
  const registry = await registryLive(env);
  const drafts = new Set((await all(env, "SELECT page FROM site_content WHERE draft IS NOT NULL")).map((r) => r.page));
  const c = await siteContent(env);
  const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const about = {
    home: { what: "1 photo, names", photo: c.home.photo },
    gallery: { what: `${count(c.gallery.photos.length, "photo")}, title`, photo: c.gallery.photos[0] },
    travel: { what: `Introduction, ${count(c.travel.hotels.length, "place")} to stay` },
    faqs: { what: `1 photo, ${count(c.faqs.faqs.length + 1, "question")}`, photo: c.faqs.photo },
  };
  return {
    pages: MENU.map((m) => {
      const edit = Object.keys(EDIT_PATHS).find((key) => EDIT_PATHS[key] === m.path);
      const { what, photo } = about[edit] || { what: m.guide ? "Guide and map" : "Items, gifts and emails" };
      return {
        path: `/${m.path}`, label: m.label, shown: m.guide ? Boolean(s.things_to_do_published) : m.registry ? registry : true,
        what, ...(edit ? { edit, draft: drafts.has(edit) } : {}), ...(photo ? { photo: photoUrls(photo.id).small, at: `${photo.x}% ${photo.y}%` } : {}),
      };
    }),
    rsvp_open: Boolean(s.rsvp_open),
  };
}

export async function handleWebsite(parts, method, request, env, body) {
  const [, section, page, action] = parts;
  if (!section && method === "GET") return json(await overview(env));
  if (section === "places" && method === "GET") return json({ places: guidePlaces((await loadSettings(env)).guide_hidden) });
  if (section === "pages" && action === "preview" && method === "GET" && Object.hasOwn(EDIT_PATHS, page || "")) {
    const html = renderWebPage({ path: EDIT_PATHS[page], s: await loadSettings(env), c: await siteContent(env, page), registryShown: await registryLive(env), edit: true });
    // Only the editor shows this, in a frame, and nothing in it runs by itself.
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-frame-options": "SAMEORIGIN", "content-security-policy": "script-src 'none'; frame-ancestors 'self'" } });
  }
  if (section === "pages") return await handleSitePages(parts, method, env, () => body(request));
  if (section === "photos") return await handleSitePhotos(parts, method, request, env);
  return json({ error: "Not found." }, 404);
}

/* ---------------------------------------------------------------- the pages ---- */

const FONTS = "https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Newsreader:opsz,wght@6..72,400;6..72,500&display=swap";
const out = `target="_blank" rel="noopener"`;
const icon = (d, size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
// The state and zip stay on one line.
const addressHtml = (text) => escapeHtml(text).replace(/ ([A-Z]{2}) (\d{5})\b/g, ' <span class="nw">$1 $2</span>');
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "place";

/**
 * Text the couple can change: what goes inside a tag (`<h1${t.at(...)}>${...}</h1>`). In the
 * editor it's marked with its path and a name; blank text is left out for guests.
 */
const marker = (edit) => (path, label, { lines = false, hint = "" } = {}) =>
  (edit ? ` data-ed="${path}" data-label="${escapeHtml(label)}"${lines ? " data-lines" : ""}${hint ? ` data-hint="${escapeHtml(hint)}"` : ""}` : "");
// Line breaks someone typed stay line breaks.
const linesHtml = (text) => escapeHtml(text).replace(/\n/g, "<br>");

/**
 * A photo that fills whatever frame it's put in, keeping its center point (p.x, p.y) as near
 * the middle as the photo's edges allow. .ph in site.css does the math, for any frame.
 */
function framed(p, { sizes, eager = false, alt = p.alt }) {
  const { large, small } = photoUrls(p.id);
  const wide = Math.min(1, 1000 / Math.max(p.w, p.h)) * p.w;
  return `<span class="ph"><img src="${large}"${small === large ? "" : ` srcset="${small} ${Math.round(wide)}w, ${large} ${p.w}w" sizes="${sizes}"`} alt="${escapeHtml(alt)}"`
    + ` width="${p.w}" height="${p.h}" style="--x:${p.x / 100};--y:${p.y / 100};--r:${Math.round((p.w / p.h) * 10000) / 10000}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}></span>`;
}

/**
 * How big each gallery tile is, by its place, so any number of photos fills the rows: the
 * first is two by two ("g4"), then every third is two wide ("gw"). What's left over at the
 * end widens to fit ("g1" is a whole row). Mirrored in public/admin/page-editor.html.
 */
export function tileSizes(n) {
  const out = Array.from({ length: n }, (_, i) => (i === 0 ? "g4" : i > 4 && (i - 5) % 3 === 0 ? "gw" : ""));
  const extra = n > 5 ? (n - 5) % 3 : 0;
  if (extra === 1) out[n - 1] = "g1";
  if (extra === 2) out[n - 1] = out[n - 2] = "gw";
  return out;
}

function home({ c, facts, days, at, edit }) {
  const from = edit ? " data-from" : "";
  return `<div class="hero"${edit ? ' data-photo="photo"' : ""}>${framed(c.home.photo, { sizes: "100vw", eager: true })}</div>`
    + `<div class="pad names"><h1${at("names", "Your names", { lines: true })}>${linesHtml(c.home.names)}</h1>`
    + `<div class="when"${from}><p>${escapeHtml(facts.dateLong)}</p>`
    + `<p><a class="tl" href="${escapeHtml(facts.mapUrl)}" ${out}>${escapeHtml(facts.venue)}</a><br>${addressHtml(facts.address)}</p>`
    + (days ? `<p class="days">${days}</p>` : "") + `</div></div>`;
}

function gallery({ c, at }) {
  const { title, photos } = c.gallery;
  const sizes = tileSizes(photos.length);
  return `<div class="pad pg"><h1 class="ttl"${at("title", "Page title")}>${escapeHtml(title)}</h1><ul class="gal">`
    + photos.map((p, i) => `<li${sizes[i] ? ` class="${sizes[i]}"` : ""}><button type="button" aria-label="Open photo ${i + 1}" data-full="${photoUrls(p.id).large}">${framed(p, { sizes: sizes[i] ? "(max-width:760px) 100vw, 50vw" : "(max-width:760px) 50vw, 25vw", eager: i < 5 })}</button></li>`).join("")
    + `</ul></div><dialog class="lightbox" aria-label="Photo"><div class="box"><img alt=""><div class="row">`
    + `<button type="button" class="two prev">Previous</button><button type="button" class="two next">Next</button></div></div>`
    + `<button type="button" class="ic close" aria-label="Close the photo">${icon("M6 6l12 12M18 6L6 18", 26)}</button></dialog>`;
}

const phoneLink = (phone) => {
  const digits = phone.replace(/\D/g, "");
  return `tel:+${phone.trim().startsWith("+") || (digits.length === 11 && digits[0] === "1") ? "" : "1"}${digits}`;
};

function travel({ c, facts, at, edit }) {
  const t = c.travel;
  const from = edit ? " data-from" : "";
  const hotel = ([h, i]) => {
    const k = `hotels.${i}`;
    if (edit) {
      return `<li class="hotel" data-item="${k}"><div><h3${at(`${k}.name`, "Name", { hint: "Name" })}>${escapeHtml(h.name)}</h3><address><span${at(`${k}.address`, "Address", { hint: "Address" })}>${escapeHtml(h.address)}</span>`
        + `<span${at(`${k}.phone`, "Phone", { hint: "Phone (optional)" })}>${escapeHtml(h.phone)}</span></address><p${at(`${k}.note`, "A line about it", { hint: "A line about it (optional)" })}>${escapeHtml(h.note)}</p></div>`
        + `<span class="tl">View rooms</span></li>`;
    }
    return `<li class="hotel" id="${slug(h.name)}"><div><h3>${escapeHtml(h.name)}</h3><address>${addressHtml(h.address)}`
      + (h.phone ? `${h.address ? "<br>" : ""}<a class="tl" href="${phoneLink(h.phone)}">${escapeHtml(h.phone)}</a>` : "") + `</address>`
      + (h.note ? `<p>${escapeHtml(h.note)}</p>` : "")
      + `</div>${h.url ? `<a class="tl" href="${escapeHtml(h.url)}" ${out}>View rooms<span class="sr"> at ${escapeHtml(h.name)}</span></a>` : ""}</li>`;
  };
  // A list with no hotels in it isn't shown to guests.
  const hotels = (id, key, near) => {
    const rows = t.hotels.map((h, i) => [h, i]).filter(([h]) => h.near === near);
    return rows.length || edit ? `<h2 class="sub" id="${id}"${at(key, "List title")}>${escapeHtml(t[key])}</h2><ul class="card hotels"${edit ? ` data-near="${near}"` : ""}>${rows.map(hotel).join("")}</ul>` : "";
  };
  return `<div class="pad pg split"><div><h1 class="ttl"${at("title", "Page title")}>${escapeHtml(t.title)}</h1>${t.intro || edit ? `<p class="lead"${at("intro", "Introduction", { lines: true, hint: "Introduction (optional)" })}>${linesHtml(t.intro)}</p>` : ""}`
    + `<section class="venue-panel" id="venue"${from}><h2>${escapeHtml(facts.venue)}</h2><p>${t.married || edit ? `<span${at("married", "Line under the venue", { hint: "Line under the venue (optional)" })}>${escapeHtml(t.married)}</span><br>` : ""}${escapeHtml(facts.dateLong)}</p><address>${addressHtml(facts.address)}</address>`
    + `<a class="two" href="${escapeHtml(facts.mapUrl)}" ${out}>Directions<span class="sr"> to ${escapeHtml(facts.venue)}</span></a></section></div>`
    + `<div>${hotels("near", "near", true)}${hotels("downtown", "down", false)}</div></div>`;
}

function faq({ c, facts, at, edit }) {
  // Where the wedding is comes first, from Settings, so the address lives in one place.
  const f = c.faqs;
  return `<div class="pad pg faqs"><div><h1 class="ttl"${at("title", "Page title")}>${escapeHtml(f.title)}</h1>`
    + `<div class="faq"${edit ? " data-from" : ""}><h2${at("where", "Question")}>${escapeHtml(f.where)}</h2><p>${escapeHtml(facts.venue)}, ${addressHtml(facts.address)}. <a class="tl" href="${escapeHtml(facts.mapUrl)}" ${out}>Get directions</a></p></div>`
    + f.faqs.map((x, i) => `<div class="faq"${edit ? ` data-item="faqs.${i}"` : ""}><h2${at(`faqs.${i}.q`, "Question", { hint: "Your question" })}>${escapeHtml(x.q)}</h2><p${at(`faqs.${i}.a`, "Answer", { lines: true, hint: "Your answer" })}>${linesHtml(x.a)}</p></div>`).join("")
    + `</div><div class="fpic"${edit ? ' data-photo="photo"' : ""}>${framed(f.photo, { sizes: "(max-width:760px) 100vw, 45vw", eager: true })}</div></div>`;
}

const HIDDEN_GUIDE = `<p class="note"><b>Preview.</b> Things to Do is hidden from guests until you publish it under Pages, Things to Do.</p>`;

function guide({ s, facts, foot, guideHidden }) {
  return guideBody({ hidden: s.guide_hidden, venue: facts.usual ? { name: facts.venue } : null, note: guideHidden ? HIDDEN_GUIDE : "", foot });
}

function registry({ extra }) {
  return registryBody(extra.registry, { preview: extra.registryPreview, mode: extra.stripeMode });
}

const PAGES = { "": home, photo: gallery, travel, faq, "things-to-do": guide, registry };

// What drops down from the bar on a computer: columns of [heading, links]. A link is
// [text, address, big].
function flyouts(t) {
  const link = (h) => [h.name, `/travel#${slug(h.name)}`];
  const near = t.hotels.filter((h) => h.near).slice(0, 4).map(link);
  const down = t.hotels.filter((h) => !h.near);
  const picked = down.filter((h) => h.menu);
  return {
    travel: [
      [t.title, [["Where to stay", near.length ? "/travel#near" : "/travel", true], ["Getting to the venue", "/travel#venue", true]]],
      ...(near.length ? [[t.near, near]] : []),
      ...(down.length ? [[t.down, [...(picked.length ? picked : down).slice(0, 2).map(link), [`All ${t.hotels.length} places`, "/travel"]]]] : []),
    ],
    "things-to-do": [
      ["Our guide to Indy", [["Start here", "/things-to-do", true], ["Places to eat", "/things-to-do#eat", true]]],
      ["Drinks", [["Coffee", "/things-to-do#coffee"], ["Bars and breweries", "/things-to-do#drinks"]]],
      ["More", [["Breakfast", "/things-to-do#breakfast"], ["Beyond eating", "/things-to-do#beyond"]]],
    ],
  };
}
const flyout = (columns) => (columns
  ? `<div class="fly"><div>${columns.map(([head, links]) => `<div><p>${escapeHtml(head)}</p>${links.map(([text, href, big]) => `<a href="${href}"${big ? ' class="bg"' : ""}>${escapeHtml(text)}</a>`).join("")}</div>`).join("")}</div></div>`
  : "");

/**
 * One page of the website (`path` one of PAGES' keys, or null for not found).
 * `c` is siteContent()'s; `edit` marks it up for the page editor and leaves the scripts out.
 * `guideHidden`: an admin's preview of Things to Do before it's published.
 */
export function renderWebPage({ path, s, c, edit = false, guideHidden = false, registryShown = false, extra = {} }) {
  const found = path !== null && Object.prototype.hasOwnProperty.call(PAGES, path);
  const menu = MENU.filter((m) => (!m.guide || s.things_to_do_published || (guideHidden && path === m.path))
    && (!m.registry || registryShown || (extra.registryPreview && path === m.path)));
  const facts = weddingFacts(s);
  const at = marker(edit);
  const header = oneLine(c.home.names);
  const flies = flyouts(c.travel);
  const days = daysToGo(s);
  const link = (m, cls = "") => `<a${cls} href="/${m.path}"${found && m.path === path ? ' aria-current="page"' : ""}>${escapeHtml(m.label)}</a>`;
  const label = found ? MENU.find((m) => m.path === path)?.label : "Not found";
  const foot = `<footer class="foot"><p${path === "" ? at("footer", "Names at the foot of every page") : ""}>${escapeHtml(c.home.footer)}</p>${s.contact_email ? `<a class="tl" href="mailto:${escapeHtml(s.contact_email)}">Contact us</a>` : ""}</footer>`;
  const isGuide = found && path === "things-to-do";
  const main = found ? PAGES[path]({ s, c, at, edit, extra, facts, days, foot, guideHidden })
    : `<div class="pad pg"><h1 class="ttl">This page isn't here</h1><p class="lead"><a class="tl" href="/">Go to the home page</a></p></div>`;
  const accent = /^#[0-9a-f]{6}$/i.test(s.rsvp_button_color) ? s.rsvp_button_color : RSVP_COLOR;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="only light">
<meta name="theme-color" content="#F5EFE8">
<meta name="robots" content="noindex">
<title>${path === "" ? "" : `${escapeHtml(label)} · `}${escapeHtml(header)}</title>
<link rel="icon" href="/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/_site/site.css">${isGuide ? '<link rel="stylesheet" href="/_site/guide.css"><script>document.documentElement.classList.add("js")</script>' : ""}
<style>:root{--accent:${accent}}${found && path === "registry" ? REGISTRY_CSS : ""}</style>
</head><body>
<a class="skip" href="#main">Skip to the page</a>
<div class="abar"><header class="glass"><div class="arow"><a class="al nm" href="/">${escapeHtml(header)}</a>
<nav class="wide" aria-label="Site"><ul>${menu.map((m) => `<li>${link(m, ' class="al"')}${flyout(flies[m.path])}</li>`).join("")}</ul></nav>
<div class="end">${s.rsvp_open ? '<a class="go rsvp" href="/rsvp/">RSVP</a>' : ""}<button type="button" class="ic burger" aria-label="Open the menu" aria-expanded="false" aria-controls="menu">${icon("M4 9h16M4 15h16")}</button></div></div></header>
<nav class="glass full" id="menu" aria-label="Menu">${menu.map((m) => link(m)).join("")}<p>${escapeHtml(facts.dateLong)}${days ? `<br>${days}` : ""}</p></nav></div>
<main id="main">${main}</main>
${isGuide ? "" : foot}
${edit ? "" : '<script src="/_site/site.js"></script>'}${isGuide ? `<script src="/_site/guide.js" onerror="document.documentElement.classList.remove('js')"></script>` : ""}${found && path === "registry" ? `<script>${REGISTRY_SCRIPT}</script>` : ""}
</body></html>`;
}

/**
 * A page of the website, or null to let the request fall through (our own paths like
 * /rsvp/). Unknown paths get the site's own "not found" page.
 */
export async function serveWebsite(env, request) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/index\.html$/, "/").replace(/^\/+|\/+$/g, "");
  // Our own paths (the RSVP page, the control panel...) are never pages of the site.
  if (path && ((RESERVED.has(path) && path !== "things-to-do") || !/^[a-z0-9-]+$/.test(path))) return null;
  const s = await loadSettings(env);
  let known = Object.prototype.hasOwnProperty.call(PAGES, path);
  let guideHidden = false;
  if (path === "things-to-do" && !s.things_to_do_published) {
    // Hidden: a signed-in admin still previews it.
    if ((await currentUser(request, env))?.role === "admin") guideHidden = true;
    else known = false;
  }
  // The registry: its items and totals, fresh on every visit. While it's hidden, only
  // someone signed in with the Website or Registry page sees it, as a preview.
  const extra = {};
  let registryShown;
  if (known && path === "registry") {
    const data = await registryForPage(env);
    registryShown = data.live;
    if (!data.live) {
      const user = await currentUser(request, env);
      if (user && (user.role === "admin" || user.pages.includes("registry") || user.pages.includes("website"))) extra.registryPreview = true;
      else known = false;
    }
    extra.registry = data;
    extra.stripeMode = stripeMode(env);
  } else {
    registryShown = await registryLive(env);
  }
  const html = renderWebPage({ path: known ? path : null, s, c: await siteContent(env), guideHidden, registryShown, extra });
  const fresh = guideHidden || path === "registry";
  const headers = {
    "content-type": "text/html; charset=utf-8",
    "x-robots-tag": "noindex",
    "cache-control": fresh ? "private, no-store" : "public, max-age=60",
  };
  return new Response(request.method.toUpperCase() === "HEAD" ? null : html, { status: known ? 200 : 404, headers });
}
