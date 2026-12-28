/**
 * The wedding website. The words and photos are in src/website_content.js, the look
 * below. RSVP, the call page and the control panel are pages of their own.
 *
 * Pages: / (the names, date and place), /photo (the gallery), /travel (the hotels),
 * /faq, /things-to-do (our guide and its map, src/guide.js) once the Website page publishes
 * it, and /registry (the honeymoon registry, src/registry.js) once the Registry page shows it.
 *
 * The look is public/_site/site.css, which the RSVP and call pages share.
 *
 * Control panel routes (the Website page):
 *   GET    website            its pages, and which ones guests can see
 *   GET    website/places     every place in the guide: its links, its pin, whether it's hidden
 */

import { currentUser, json } from "./auth.js";
import { loadSettings } from "./store.js";
import { daysToGo, RESERVED, RSVP_COLOR, weddingFacts } from "./site_common.js";
import { guideBody, guidePlaces } from "./guide.js";
import { FAQS, GALLERY, MENU, photo, SITE, TRAVEL } from "./website_content.js";
import { registryForPage, registryLive, stripeMode } from "./registry.js";
import { REGISTRY_CSS, REGISTRY_SCRIPT, registryBody } from "./registry_page.js";

const escapeHtml = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* ------------------------------------------------------------------- routes ---- */

async function overview(env) {
  const s = await loadSettings(env);
  const registry = await registryLive(env);
  return {
    pages: MENU.map((m) => ({ path: `/${m.path}`, label: m.label, shown: m.guide ? Boolean(s.things_to_do_published) : m.registry ? registry : true })),
    rsvp_open: Boolean(s.rsvp_open),
  };
}

export async function handleWebsite(parts, method, request, env) {
  const [, section] = parts;
  if (!section && method === "GET") return json(await overview(env));
  if (section === "places" && method === "GET") return json({ places: guidePlaces((await loadSettings(env)).guide_hidden) });
  return json({ error: "Not found." }, 404);
}

/* ---------------------------------------------------------------- the pages ---- */

const FONTS = "https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Newsreader:opsz,wght@6..72,400;6..72,500&display=swap";
const out = `target="_blank" rel="noopener"`;
const icon = (d, size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
// The state and zip stay on one line.
const addressHtml = (text) => escapeHtml(text).replace(/ ([A-Z]{2}) (\d{5})\b/g, ' <span class="nw">$1 $2</span>');
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function home({ facts, days }) {
  return `<div class="hero"><img src="${photo(3)}" alt="${escapeHtml(SITE.header)}" width="1000" height="1000" fetchpriority="high"></div>`
    + `<div class="pad names"><h1>${escapeHtml(SITE.header).replace(" &#38; ", "<br>&#38; ")}</h1>`
    + `<div class="when"><p>${escapeHtml(facts.dateLong)}</p>`
    + `<p><a class="tl" href="${escapeHtml(facts.mapUrl)}" ${out}>${escapeHtml(facts.venue)}</a><br>${addressHtml(facts.address)}</p>`
    + (days ? `<p class="days">${days}</p>` : "") + `</div></div>`;
}

function gallery() {
  return `<div class="pad pg"><h1 class="ttl">Gallery</h1><ul class="gal">`
    + GALLERY.map((p, i) => `<li${p.size ? ` class="${p.size}"` : ""}><button type="button" aria-label="Open photo ${i + 1}"><img src="${p.src}" alt="${escapeHtml(p.alt)}" width="1000" height="1000" style="object-position:${p.at}"${i > 4 ? ' loading="lazy"' : ""}></button></li>`).join("")
    + `</ul></div><dialog class="lightbox" aria-label="Photo"><div class="box"><img alt=""><div class="row">`
    + `<button type="button" class="two prev">Previous</button><button type="button" class="two next">Next</button></div></div>`
    + `<button type="button" class="ic close" aria-label="Close the photo">${icon("M6 6l12 12M18 6L6 18", 26)}</button></dialog>`;
}

function travel({ facts }) {
  const hotel = (h) => `<li class="hotel" id="${slug(h.name)}"><div><h3>${escapeHtml(h.name)}</h3><address>${addressHtml(h.address.join(", "))}`
    + (h.phone ? `<br><a class="tl" href="tel:+1${h.phone.replace(/\D/g, "")}">${escapeHtml(h.phone)}</a>` : "") + `</address>`
    + (h.note ? `<p>${escapeHtml(h.note)}</p>` : "")
    + `</div><a class="tl" href="${escapeHtml(h.url)}" ${out}>View rooms<span class="sr"> at ${escapeHtml(h.name)}</span></a></li>`;
  const hotels = (near) => `<ul class="card hotels">${TRAVEL.hotels.filter((h) => Boolean(h.near) === near).map(hotel).join("")}</ul>`;
  return `<div class="pad pg split"><div><h1 class="ttl">Travel</h1><p class="lead">${escapeHtml(TRAVEL.intro)}</p>`
    + `<section class="venue-panel" id="venue"><h2>${escapeHtml(facts.venue)}</h2><p>Where we're getting married<br>${escapeHtml(facts.dateLong)}</p><address>${addressHtml(facts.address)}</address>`
    + `<a class="two" href="${escapeHtml(facts.mapUrl)}" ${out}>Directions<span class="sr"> to ${escapeHtml(facts.venue)}</span></a></section></div>`
    + `<div><h2 class="sub" id="near">Near the venue</h2>${hotels(true)}<h2 class="sub" id="downtown">Downtown</h2>${hotels(false)}</div></div>`;
}

function faq({ facts }) {
  // Where the wedding is comes first, from Settings, so the address lives in one place.
  const one = (q, a) => `<div class="faq"><h2>${escapeHtml(q)}</h2><p>${a}</p></div>`;
  return `<div class="pad pg faqs"><div><h1 class="ttl">FAQs</h1>`
    + one("Where is the wedding?", `${escapeHtml(facts.venue)}, ${addressHtml(facts.address)}. <a class="tl" href="${escapeHtml(facts.mapUrl)}" ${out}>Get directions</a>`)
    + FAQS.map((f) => one(f.q, escapeHtml(f.a))).join("")
    + `</div><img src="${photo(9)}" alt="" width="1000" height="1000"></div>`;
}

const HIDDEN_GUIDE = `<p class="note"><b>Preview.</b> Things to Do is hidden from guests until you publish it on the Website page.</p>`;

function guide({ s, facts, foot, guideHidden }) {
  return guideBody({ hidden: s.guide_hidden, venue: facts.usual ? { name: facts.venue } : null, note: guideHidden ? HIDDEN_GUIDE : "", foot });
}

function registry({ extra }) {
  return registryBody(extra.registry, { preview: extra.registryPreview, mode: extra.stripeMode });
}

const PAGES = { "": home, photo: gallery, travel, faq, "things-to-do": guide, registry };

// What drops down from the bar on a computer: columns of [heading, links]. A link is
// [text, address, big].
const near = TRAVEL.hotels.filter((h) => h.near);
const FLYOUTS = {
  travel: [
    ["Travel", [["Where to stay", "/travel#near", true], ["Getting to the venue", "/travel#venue", true]]],
    ["Near the venue", near.map((h) => [h.name, `/travel#${slug(h.name)}`])],
    ["Downtown", [["Conrad Indianapolis", "/travel#conrad-indianapolis"], ["JW Marriott Indianapolis", "/travel#jw-marriott-indianapolis"], [`All ${TRAVEL.hotels.length} places`, "/travel"]]],
  ],
  "things-to-do": [
    ["Our guide to Indy", [["Start here", "/things-to-do", true], ["Places to eat", "/things-to-do#eat", true]]],
    ["Drinks", [["Coffee", "/things-to-do#coffee"], ["Bars and breweries", "/things-to-do#drinks"]]],
    ["More", [["Breakfast", "/things-to-do#breakfast"], ["Beyond eating", "/things-to-do#beyond"]]],
  ],
};
const flyout = (path) => (Object.hasOwn(FLYOUTS, path)
  ? `<div class="fly"><div>${FLYOUTS[path].map(([head, links]) => `<div><p>${escapeHtml(head)}</p>${links.map(([text, href, big]) => `<a href="${href}"${big ? ' class="bg"' : ""}>${escapeHtml(text)}</a>`).join("")}</div>`).join("")}</div></div>`
  : "");

/**
 * One page of the website (`path` one of PAGES' keys, or null for not found).
 * `guideHidden`: an admin's preview of Things to Do before it's published.
 */
export function renderWebPage({ path, s, guideHidden = false, registryShown = false, extra = {} }) {
  const found = path !== null && Object.prototype.hasOwnProperty.call(PAGES, path);
  const menu = MENU.filter((m) => (!m.guide || s.things_to_do_published || (guideHidden && path === m.path))
    && (!m.registry || registryShown || (extra.registryPreview && path === m.path)));
  const facts = weddingFacts(s);
  const days = daysToGo(s);
  const link = (m, cls = "") => `<a${cls} href="/${m.path}"${found && m.path === path ? ' aria-current="page"' : ""}>${escapeHtml(m.label)}</a>`;
  const label = found ? MENU.find((m) => m.path === path)?.label : "Not found";
  const foot = `<footer class="foot"><p>${escapeHtml(SITE.footer)}</p>${s.contact_email ? `<a class="tl" href="mailto:${escapeHtml(s.contact_email)}">Contact us</a>` : ""}</footer>`;
  const isGuide = found && path === "things-to-do";
  const main = found ? PAGES[path]({ s, extra, facts, days, foot, guideHidden })
    : `<div class="pad pg"><h1 class="ttl">This page isn't here</h1><p class="lead"><a class="tl" href="/">Go to the home page</a></p></div>`;
  const accent = /^#[0-9a-f]{6}$/i.test(s.rsvp_button_color) ? s.rsvp_button_color : RSVP_COLOR;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="only light">
<meta name="theme-color" content="#F5EFE8">
<meta name="robots" content="noindex">
<title>${path === "" ? "" : `${escapeHtml(label)} · `}${escapeHtml(SITE.header)}</title>
<link rel="icon" href="/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/_site/site.css">${isGuide ? '<link rel="stylesheet" href="/_site/guide.css"><script>document.documentElement.classList.add("js")</script>' : ""}
<style>:root{--accent:${accent}}${found && path === "registry" ? REGISTRY_CSS : ""}</style>
</head><body>
<a class="skip" href="#main">Skip to the page</a>
<div class="abar"><header class="glass"><div class="arow"><a class="al nm" href="/">${escapeHtml(SITE.header)}</a>
<nav class="wide" aria-label="Site"><ul>${menu.map((m) => `<li>${link(m, ' class="al"')}${flyout(m.path)}</li>`).join("")}</ul></nav>
<div class="end">${s.rsvp_open ? '<a class="go rsvp" href="/rsvp/">RSVP</a>' : ""}<button type="button" class="ic burger" aria-label="Open the menu" aria-expanded="false" aria-controls="menu">${icon("M4 9h16M4 15h16")}</button></div></div></header>
<nav class="glass full" id="menu" aria-label="Menu">${menu.map((m) => link(m)).join("")}<p>${escapeHtml(facts.dateLong)}${days ? `<br>${days}` : ""}</p></nav></div>
<main id="main">${main}</main>
${isGuide ? "" : foot}
<script src="/_site/site.js"></script>${isGuide ? `<script src="/_site/guide.js" onerror="document.documentElement.classList.remove('js')"></script>` : ""}${found && path === "registry" ? `<script>${REGISTRY_SCRIPT}</script>` : ""}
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
  const html = renderWebPage({ path: known ? path : null, s, guideHidden, registryShown, extra });
  const fresh = guideHidden || path === "registry";
  const headers = {
    "content-type": "text/html; charset=utf-8",
    "x-robots-tag": "noindex",
    "cache-control": fresh ? "private, no-store" : "public, max-age=60",
  };
  return new Response(request.method.toUpperCase() === "HEAD" ? null : html, { status: known ? 200 : 404, headers });
}
