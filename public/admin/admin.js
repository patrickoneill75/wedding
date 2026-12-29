// Shared helpers for every control-panel page: the API client, the top bar,
// formatting, dialogs and a tiny element builder. Loaded as a module.

export async function api(path, { method = "GET", body, form } = {}) {
  const init = { method, headers: { "x-wedding": "1" }, credentials: "same-origin" };
  if (form) init.body = form;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers["content-type"] = "application/json";
  }
  const response = await fetch(path, init);
  let data = null;
  try {
    data = await response.json();
  } catch {
    throw new Error(`The server sent an unexpected reply (${response.status}).`);
  }
  if (response.status === 401) {
    location.href = "/admin/login.html";
    throw new Error("Not signed in.");
  }
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status}).`);
  return data;
}

const moneyFmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const moneyRound = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const money = (n, round = false) => (n == null || Number.isNaN(Number(n)) ? "—" : (round ? moneyRound : moneyFmt).format(Number(n)));
export const compactMoney = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1000) return `$${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}K`;
  return `$${Math.round(v)}`;
};
export const pct = (n) => `${Math.round((Number(n) || 0) * 1000) / 10}%`;
export function fmtDate(iso) {
  if (!iso) return "—";
  // A timestamp ("2026-10-19 23:30:00", stored in UTC) shows its day here, not UTC's;
  // a plain date is that day.
  const text = String(iso);
  const stamp = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text);
  const d = stamp ? new Date(`${text.replace(" ", "T")}${/Z|[+-]\d{2}:?\d{2}$/.test(text) ? "" : "Z"}`) : new Date(`${text.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
/** Today's date on this device (YYYY-MM-DD), not in UTC: an evening entry is today's. */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** h("div", { class: "x", onclick }, child, "text", [children]) -> Element */
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key in node && typeof value !== "string") node[key] = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function statusPill(status, labels) {
  return h("span", { class: `pill ${status}` }, labels?.[status] || status.replace(/_/g, " "));
}

export function setMsg(node, text, kind = "") {
  node.textContent = text || "";
  node.className = `msg ${kind}`;
}

// The control panel's map: five areas in the sidebar, each with tabs, plus Settings and
// Playground at the bottom. `under` lists pages reached from an area's first page instead of
// from tabs: they get a link back to it. A tab is [href, label, page key]; "admin" is for admins only,
// the rest can be given to a user in Settings > People (PAGES in src/auth.js). An area shows
// only the tabs its viewer has, and disappears when they have none.
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  guests: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>',
  gift: '<rect x="3" y="8" width="18" height="5" rx="1.5"/><path d="M5 13v7.5h14V13M12 8v12.5M12 8c-1.5-3.5-5.5-4.5-6-2s3 2 6 2zM12 8c1.5-3.5 5.5-4.5 6-2s-3 2-6 2z"/>',
  money: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><path d="M2.5 10.5h19M6.5 15h4"/>',
  day: '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M7.5 14h4"/>',
  website: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
  setup: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  playground: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
};
export const AREAS = [
  { id: "home", label: "Home", tabs: [["index.html", "Home", "dashboard"]] },
  { id: "guests", label: "Guests", reports: true, tabs: [
    ["guests.html", "List", "guests"],
    ["communications.html?tab=rsvp", "RSVPs", "communications"],
    ["communications.html", "Emails", "communications"],
  ] },
  { id: "money", label: "Expenses", reports: true, tabs: [
    ["budget.html", "Budget", "dashboard"],
    ["expenses.html", "Expenses", "expenses"],
    ["vendors.html", "Vendors", "vendors"],
    ["settings.html?part=budget", "Budget settings", "admin"],
  ] },
  { id: "day", label: "The Day Of", reports: true, tabs: [
    ["runofshow.html", "Run of show", "runofshow"],
    ["seating.html", "Seating", "seating"],
  ] },
  { id: "website", label: "Pages", tabs: [["pages/", "Pages", "website"]], under: [
    ["settings.html?part=guide", "Things to Do", "admin"],
    ["registry.html", "Registry", "registry"],
  ] },
];
const BOTTOM = [
  { id: "setup", label: "Settings", tabs: [["settings.html", "Settings", "admin"]] },
  // The private finance tool lives behind Playground: only for PERSONAL_EMAILS, checked
  // again on the server for every finance page and route.
  { id: "playground", label: "Playground", tabs: [["playground.html", "Playground", "personal"]] },
];
// Reports isn't an area: the Reports button on Guests, Expenses and The Day Of opens it.
const LOOSE = [["reports.html", "Reports", "reports"]];

/** Whether `user` may open the page with this key ("reports", "admin", ...). */
export const canSee = (user, key) => {
  if (key === "personal") return Boolean(user.personal);
  return user.role === "admin" || (key !== "admin" && user.pages.includes(key));
};

const icon = (name, size = 20) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "aria-hidden": "true" })) svg.setAttribute(k, v);
  svg.innerHTML = ICONS[name]; // a constant above, never page data
  return svg;
};

/** The tab this address is: the one whose file matches and whose ?query is all present. */
function findTab(active) {
  // The finance tool sits under Playground.
  if (active === "personal/") active = "playground.html";
  const params = new URLSearchParams(location.search);
  let best = null;
  for (const area of [...AREAS, ...BOTTOM]) {
    for (const tab of [...area.tabs, ...(area.under || [])]) {
      const [file, query = ""] = tab[0].split("?");
      if (file !== active) continue;
      const need = [...new URLSearchParams(query)];
      if (!need.every(([k, v]) => params.get(k) === v)) continue;
      if (!best || need.length > best.need) best = { area, tab, need: need.length };
    }
  }
  return best;
}

// Glass, Tinted or Solid (Settings > Appearance), kept on this device.
export const APPEARANCES = [["glass", "Glass", "See-through bars and menus. The default."], ["tinted", "Tinted", "Mostly solid. Easier to read."], ["solid", "Solid", "No see-through at all."]];
export function setAppearance(value) {
  if (value === "glass") localStorage.removeItem("glass");
  else localStorage.setItem("glass", value);
  applyAppearance();
}
function applyAppearance() {
  const v = localStorage.getItem("glass");
  if (v === "tinted" || v === "solid") document.documentElement.dataset.glass = v;
  else delete document.documentElement.dataset.glass;
}
applyAppearance();

/**
 * Draw the sidebar, the area toolbar and the phone tab bar, and confirm the session.
 * Resolves to the signed-in user. Someone without this page goes to the first they have.
 * `tools` (the page editor's buttons) take the place of search and New in the toolbar.
 */
export async function initPage(active, { tools = null } = {}) {
  // Any action that fails without its own message says so, rather than look stuck.
  addEventListener("unhandledrejection", (ev) => {
    if (ev.reason?.message && ev.reason.message !== "Not signed in.") alert(ev.reason.message);
  });
  const bar = document.getElementById("topbar");
  const me = await api("/api/auth/me");
  const user = me.user;
  const visible = (area) => area.tabs.filter(([, , key]) => canSee(user, key));
  // Someone with Registry but not Pages still finds it: the sidebar links straight to it.
  const open = (area) => { const tabs = visible(area); return tabs.length ? tabs : (area.under || []).filter(([, , key]) => canSee(user, key)).slice(0, 1); };
  const first = [...AREAS, ...BOTTOM].map(open).flat().concat(LOOSE.filter(([, , key]) => canSee(user, key)))[0];
  const here = findTab(active);
  const loose = LOOSE.find(([file]) => file === active);
  const key = here ? here.tab[2] : loose?.[2];
  if (key && !canSee(user, key)) {
    if (first) location.replace(`/admin/${first[0]}`);
    else document.querySelector(".wrap").replaceChildren(h("div", { class: "card" }, h("h2", {}, "No pages yet"),
      h("p", { class: "desc" }, `You're signed in as ${user.email}, but no pages have been given to you yet. Ask Patrick or Kaitlyn.`),
      h("button", { onclick: signOut }, "Sign out")));
    // Never resolve: the page's own script stops here, without an error in the console.
    return new Promise(() => {});
  }

  const areaLink = (area, cls = "") => {
    const tabs = open(area);
    if (!tabs.length) return null;
    const direct = area.under?.includes(tabs[0]);
    return h("a", { href: `/admin/${tabs[0][0]}`, class: cls, "aria-current": here?.area === area ? "page" : null }, icon(direct ? "gift" : area.icon || area.id), direct ? tabs[0][1] : area.label);
  };
  document.body.classList.add("shell");
  document.body.prepend(h("nav", { class: "sidebar glass thick", "aria-label": "Control panel" },
    h("div", { class: "brand" }, h("b", {}, "Patrick & Kaitlyn"), h("span", {}, "Wedding planner")),
    AREAS.map((a) => areaLink(a)),
    h("div", { class: "grow" }),
    BOTTOM.map((a) => areaLink(a)),
    h("div", { class: "who" }, h("span", {}, user.email),
      h("a", { href: "/", target: "_blank", rel: "noopener" }, "Open the website ↗"),
      h("button", { class: "link", onclick: signOut }, "Sign out"))));
  document.body.append(h("nav", { class: "tabbar glass", "aria-label": "Control panel" }, AREAS.map((a) => areaLink(a))));

  // The toolbar: this area's tabs, then search, Reports and New.
  const tabs = here ? visible(here.area) : [];
  const back = here && tabs.length && (tools || !tabs.includes(here.tab)) ? tabs[0] : null;
  bar.className = "toolbar";
  bar.replaceChildren(...[
    back ? h("a", { class: "btn back", href: `/admin/${back[0]}` }, icon("back", 18), back[1]) : tabs.length > 1 ? h("div", { class: "pillgroup glass tabs-area", role: "tablist" },
      tabs.map((t) => h("a", { href: `/admin/${t[0]}`, role: "tab", "aria-selected": t === here.tab ? "true" : "false" }, t[1]))) : null,
    ...(tools || [h("span", { class: "grow" }), searchBox()]),
    here?.area.reports && canSee(user, "reports") ? h("div", { class: "pillgroup glass" }, h("a", { href: "/admin/reports.html" }, "Reports")) : null,
    tools ? null : newMenu(user),
    phoneMenu(user, BOTTOM.filter((a) => visible(a).length)),
  ].filter(Boolean));
  addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      document.getElementById("globalSearch")?.focus();
    }
  });
  return user;
}

export async function signOut() {
  await api("/api/auth/logout", { method: "POST" });
  location.href = "/admin/login.html";
}

/** A menu that opens under its trigger and closes on Escape or a click elsewhere. */
function dropdown(anchor, build) {
  let menu = null;
  const close = () => { menu?.remove(); menu = null; document.removeEventListener("click", outside, true); };
  const outside = (ev) => { if (!anchor.contains(ev.target)) close(); };
  const open = (items) => {
    close();
    menu = h("div", { class: "menu glass thick", role: "menu" }, items);
    anchor.append(menu);
    document.addEventListener("click", outside, true);
  };
  anchor.addEventListener("keydown", (ev) => { if (ev.key === "Escape") close(); });
  return { open, close, get isOpen() { return Boolean(menu); }, build };
}

function searchBox() {
  const input = h("input", { type: "search", id: "globalSearch", placeholder: "Search guests, vendors, expenses", "aria-label": "Search everything", autocomplete: "off" });
  const box = h("label", { class: "searchbox glass anchor" }, icon("search", 16), input, h("kbd", {}, /Mac/.test(navigator.platform) ? "⌘K" : "Ctrl K"));
  const dd = dropdown(box);
  let timer = null;
  let seq = 0;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return dd.close();
    timer = setTimeout(async () => {
      const mine = ++seq;
      const { results } = await api(`/api/admin/search?q=${encodeURIComponent(q)}`);
      if (mine !== seq) return;
      dd.open(results.length
        ? results.map((r) => h("a", { href: r.href, role: "menuitem" }, r.label, h("small", {}, [r.kind, r.detail].filter(Boolean).join(" · "))))
        : [h("div", { class: "note" }, "Nothing matches.")]);
    }, 200);
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") box.querySelector(".menu a")?.click();
  });
  return box;
}

function newMenu(user) {
  const items = [
    ["guests", "Household", "/admin/guests.html?new=1"],
    ["expenses", "Expense", "/admin/expenses.html?new=1"],
    ["vendors", "Vendor", "/admin/vendors.html?new=1"],
    ["runofshow", "Run of show step", "/admin/runofshow.html?new=1"],
    ["communications", "Guest email", "/admin/communications.html?new=1"],
  ].filter(([key]) => canSee(user, key));
  if (!items.length) return null;
  const wrap = h("div", { class: "anchor" });
  const dd = dropdown(wrap);
  wrap.append(h("button", { class: "pillgroup glass", style: "height:40px;padding:0 16px;font-weight:600", "aria-haspopup": "menu",
    onclick: () => (dd.isOpen ? dd.close() : dd.open(items.map(([, label, href]) => h("a", { href, role: "menuitem" }, label)))) }, "+ New"));
  return wrap;
}

/**
 * Phones hide the sidebar, so this menu holds what only the sidebar has: Settings and
 * Playground (for those who have them), the website and Sign out.
 */
function phoneMenu(user, bottom) {
  const wrap = h("div", { class: "anchor only-phone" });
  const dd = dropdown(wrap);
  const items = () => [
    ...bottom.map((a) => h("a", { href: `/admin/${a.tabs[0][0]}`, role: "menuitem" }, a.label)),
    h("a", { href: "/", target: "_blank", rel: "noopener", role: "menuitem" }, "Open the website ↗"),
    h("a", { href: "#", role: "menuitem", onclick: (ev) => { ev.preventDefault(); signOut(); } }, "Sign out", h("small", {}, user.email)),
  ];
  wrap.append(h("button", { class: "pillgroup glass", style: "height:40px;padding:0 12px", "aria-label": "More", "aria-haspopup": "menu",
    onclick: () => (dd.isOpen ? dd.close() : dd.open(items())) }, icon("setup", 18)));
  return wrap;
}

/**
 * Act on links from search and the New menu, once the page's own script is ready:
 * ?q= fills the page's search box, ?new=1 presses its add button ([data-new]).
 */
export function applyLinkParams() {
  const params = new URLSearchParams(location.search);
  const q = params.get("q");
  const box = document.getElementById("search");
  if (q && box) {
    box.value = q;
    box.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (params.get("new") === "1") {
    params.delete("new");
    history.replaceState(null, "", `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`);
    document.querySelector("[data-new]")?.click();
  }
}

/** Open a modal dialog. `build(close)` returns the body. Resolves when closed. */
export function openDialog(title, build, { actions = [], sheet = document.body.dataset.sheets === "1" } = {}) {
  return new Promise((resolve) => {
    const dialog = h("dialog", { class: sheet ? "sheet" : null });
    const close = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.append(
      h("div", { class: "dlg-head" }, h("h2", {}, title), ...actions, h("button", { class: "small", onclick: () => close(null) }, "Close")),
      h("div", { class: "dlg-body" }, build(close))
    );
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      close(null);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** Read a form into a plain object; checkboxes become booleans. */
export function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === "checkbox") out[el.name] = el.checked;
    else if (el.type === "radio") {
      if (el.checked) out[el.name] = el.value;
    } else if (el.type !== "file") out[el.name] = el.value;
  }
  return out;
}

/** A labelled input. opts: { type, value, options: [[value,label]], step, placeholder, list } */
export function field(label, name, opts = {}) {
  let control;
  if (opts.options) {
    // A saved value that's no longer offered (a payer since renamed) stays as an option,
    // so saving the form doesn't quietly change it to the first one.
    const options = [...opts.options];
    const current = opts.value == null ? "" : String(opts.value);
    if (current && !options.some(([value]) => String(value) === current)) options.push([current, `${current} (no longer listed)`]);
    control = h(
      "select",
      { name },
      options.map(([value, text]) => h("option", { value, selected: String(value) === current }, text))
    );
  } else if (opts.type === "textarea") {
    control = h("textarea", { name, placeholder: opts.placeholder || "" });
    control.value = opts.value ?? "";
  } else {
    control = h("input", {
      name,
      type: opts.type || "text",
      step: opts.step,
      min: opts.min,
      placeholder: opts.placeholder,
      list: opts.list,
      required: opts.required,
    });
    control.value = opts.value ?? "";
  }
  if (opts.oninput) control.addEventListener("input", opts.oninput);
  if (opts.onchange) control.addEventListener("change", opts.onchange);
  return h("label", { class: "field", style: opts.wide ? "grid-column: 1 / -1" : null }, label, control);
}

export function check(label, name, checked, onchange) {
  const box = h("input", { type: "checkbox", name, checked: Boolean(checked) });
  if (onchange) box.addEventListener("change", onchange);
  return h("label", { class: "check" }, box, label);
}

/** One floating tooltip shared by every chart on the page. */
let tooltipNode = null;
export function showTooltip(event, title, rows) {
  if (!tooltipNode) {
    tooltipNode = h("div", { class: "tooltip" });
    document.body.append(tooltipNode);
  }
  tooltipNode.replaceChildren(
    h("div", { class: "t-title" }, title),
    // Spread: replaceChildren() turns an array argument into the text "[object …]".
    ...rows.map(([label, value]) => h("div", { class: "t-row" }, h("span", {}, label), h("b", {}, value)))
  );
  tooltipNode.hidden = false;
  const pad = 14;
  const { innerWidth, innerHeight } = window;
  const rect = tooltipNode.getBoundingClientRect();
  let x = event.clientX + pad;
  let y = event.clientY + pad;
  if (x + rect.width > innerWidth - 8) x = event.clientX - rect.width - pad;
  if (y + rect.height > innerHeight - 8) y = event.clientY - rect.height - pad;
  tooltipNode.style.left = `${Math.max(8, x)}px`;
  tooltipNode.style.top = `${Math.max(8, y)}px`;
}
export function hideTooltip() {
  if (tooltipNode) tooltipNode.hidden = true;
}
