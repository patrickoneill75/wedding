/* Things to Do: the tabs, and our own sketch map with the guide's places pinned on it.
   The drawing is /_site/map.json (scripts/build_map.mjs), made from OpenStreetMap; no
   map service is involved. On a phone the page is a list first: "Show the map" appears on
   every tab but Start here, and the map stays up from tab to tab until they go back. */
(() => {
  const root = document.documentElement;
  const page = document.getElementById("guide");
  const box = document.getElementById("map");
  const data = JSON.parse(document.getElementById("guide-data").textContent);
  const canvas = box.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const holder = box.querySelector(".pins");
  const card = box.querySelector(".pc");
  const list = page.querySelector(".gd");
  const swap = page.querySelector(".sw");
  const row = page.querySelector(".sx");
  const phone = matchMedia("(max-width: 760px)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const links = [...row.querySelectorAll("a")];
  const tabs = [...page.querySelectorAll(".tab")];
  root.classList.add("js");
  box.hidden = false;

  /* ------------------------------------------------------------- the drawing ---- */
  // view: the map point at the middle of the box, and how many pixels one unit takes.
  // The drawing is WIDE by TALL units; zooming out stops where it would run out.
  const WIDE = 9700, TALL = 12600, CLOSEST = 1.6;
  const view = { x: data.center[0], y: data.center[1], k: 0.3 };
  let size = { w: 1, h: 1 };
  let paths = null;
  let pins = [];
  let selected = null;
  let tab = "start";
  let frame = 0;
  const redraw = () => { frame ||= requestAnimationFrame(() => { frame = 0; draw(); }); };

  // [layer, color, width in units, narrowest and widest in pixels, drawn from this zoom on]
  const LINES = [
    ["creeks", "#BFD0D3", 8, 1, 10, 0], ["river", "#BFD0D3", 38, 3, 70, 0], ["canal", "#BFD0D3", 9, 1, 12, 0.08],
    ["street", "#F8F3ED", 6, 0.8, 9, 0.2], ["local", "#FBF8F4", 8, 1, 11, 0.12],
    ["secondary", "#FBF8F4", 9, 1.2, 13, 0], ["primary", "#FBF8F4", 11, 1.8, 16, 0], ["motorway", "#FFFDFB", 15, 3, 22, 0],
  ];
  function draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const { w, h } = size;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const { x, y, k } = view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#EFE4DA";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (paths) {
      ctx.setTransform(k * dpr, 0, 0, k * dpr, (w / 2 - x * k) * dpr, (h / 2 - y * k) * dpr);
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.fillStyle = "#D3D3B4";
      ctx.fill(paths.parks);
      for (const [name, color, width, min, max, from] of LINES) {
        if (k < from) continue;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.min(max, Math.max(min, width * k)) / k;
        ctx.stroke(paths[name]);
        if (name === "river") { ctx.fillStyle = "#BFD0D3"; ctx.fill(paths.lakes); }
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '700 17px "Instrument Sans", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillStyle = "#7A5850";
    ctx.strokeStyle = "#EFE4DA";
    ctx.lineWidth = 5;
    const words = place();
    for (const [name, lx, ly] of data.labels) {
      if (pins.some((p) => p.label === name)) continue; // its pin already says it
      const px = (lx - x) * k + w / 2, py = (ly - y) * k + h / 2, half = ctx.measureText(name).width / 2 + 6;
      if (px < -half || px > w + half || py < 0 || py > h + 20) continue;
      const r = [px - half, py - 18, px + half, py + 6];
      if (words.some((o) => hits(r, o))) continue;
      words.push(r);
      ctx.strokeText(name, px, py);
      ctx.fillText(name, px, py);
    }
  }

  // Boxes on the screen: [left, top, right, bottom].
  const hits = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

  /** Puts the pins where the view says, shows the names that have room, and returns the boxes used. */
  function place() {
    const spot = (p) => [(p.at[0] - view.x) * view.k + size.w / 2, (p.at[1] - view.y) * view.k + size.h / 2];
    const taken = pins.map(spot).map(([px, py]) => [px - 10, py - 10, px + 10, py + 10]);
    const order = [...pins].sort((a, b) => (b.key === selected) - (a.key === selected) || (b.venue || 0) - (a.venue || 0));
    for (const p of order) {
      const [px, py] = spot(p);
      p.el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`;
      p.wide ||= p.name.offsetWidth;
      const r = [px + 12, py - 17, px + 18 + p.wide, py + 17];
      const clash = p.key !== selected && taken.some((o) => hits(r, o));
      p.name.classList.toggle("off", clash);
      if (!clash) taken.push(r);
    }
    return taken;
  }

  /* ---------------------------------------------------------------- moving it ---- */
  const clampK = (k) => Math.min(CLOSEST, Math.max((size.w - (phone.matches ? 0 : 460)) / WIDE, size.h / TALL, k));
  const keepIn = () => {
    view.x = Math.min(WIDE, Math.max(0, view.x));
    view.y = Math.min(TALL, Math.max(0, view.y));
  };
  function zoomAt(factor, px = middle().x, py = middle().y) {
    const k = clampK(view.k * factor);
    const mx = view.x + (px - size.w / 2) / view.k, my = view.y + (py - size.h / 2) / view.k;
    view.k = k;
    view.x = mx - (px - size.w / 2) / k;
    view.y = my - (py - size.h / 2) / k;
    keepIn();
    redraw();
  }
  // The middle of the part of the map nothing covers: right of the list, or above the card.
  const middle = () => (phone.matches ? { x: size.w / 2, y: (size.h - (card.hidden ? 0 : card.offsetHeight) + 40) / 2 } : { x: (size.w + 460) / 2, y: (size.h + 100) / 2 });
  let anim = 0;
  function moveTo(x, y, k, jump = false) {
    cancelAnimationFrame(anim);
    const m = middle();
    const end = { x: x - (m.x - size.w / 2) / k, y: y - (m.y - size.h / 2) / k, k };
    const from = { ...view }, t0 = performance.now();
    if (jump || calm.matches) { Object.assign(view, end); redraw(); return; }
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 420), e = 1 - (1 - t) ** 3;
      view.k = from.k * (end.k / from.k) ** e;
      view.x = from.x + (end.x - from.x) * e;
      view.y = from.y + (end.y - from.y) * e;
      redraw();
      if (t < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  /** Shows the tab's pins near downtown; the far ones are a drag or a zoom away. */
  function fit(jump) {
    const near = pins.map((p) => p.at).filter((p) => Math.hypot(p[0] - data.center[0], p[1] - data.center[1]) < 1700);
    if (!near.length) near.push(data.center);
    const xs = near.map((p) => p[0]), ys = near.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = size.w - (phone.matches ? 110 : 660), h = size.h - (phone.matches ? 260 : 220);
    moveTo((x0 + x1) / 2, (y0 + y1) / 2, clampK(Math.max(phone.matches ? 0.16 : 0.12, Math.min(0.6, w / (x1 - x0 + 1), h / (y1 - y0 + 1)))), jump);
  }

  const touches = new Map();
  let moved = false, last = null;
  const spread = () => {
    const [a, b] = [...touches.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  box.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".zoom, .pc, .credit") || (e.pointerType === "mouse" && e.button)) return;
    cancelAnimationFrame(anim);
    if (!touches.size) moved = false;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    last = touches.size === 2 ? spread() : null;
  });
  addEventListener("pointermove", (e) => {
    const p = touches.get(e.pointerId);
    if (!p) return;
    // A tap on a pin that wobbles a little is still a tap.
    if (!moved && touches.size === 1 && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6) return;
    if (!moved) { moved = true; box.classList.add("drag"); }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (touches.size === 1) {
      view.x -= dx / view.k; view.y -= dy / view.k;
      keepIn();
      redraw();
    } else if (touches.size === 2 && last) {
      const now = spread();
      view.x -= (now.x - last.x) / view.k; view.y -= (now.y - last.y) / view.k;
      zoomAt(now.d / (last.d || 1), now.x, now.y);
      last = now;
    }
  });
  const lift = (e) => {
    if (!touches.delete(e.pointerId)) return;
    last = touches.size === 2 ? spread() : null;
    if (!touches.size) box.classList.remove("drag");
  };
  addEventListener("pointerup", lift);
  addEventListener("pointercancel", lift);
  box.addEventListener("click", (e) => { if (moved && !e.target.closest(".zoom, .pc, .credit")) { e.preventDefault(); e.stopPropagation(); } moved = false; }, true);
  box.addEventListener("dragstart", (e) => e.preventDefault());
  box.addEventListener("wheel", (e) => {
    if (e.target.closest(".pc")) return;
    e.preventDefault();
    cancelAnimationFrame(anim);
    const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomAt(Math.exp(-Math.max(-120, Math.min(120, step)) * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY);
  }, { passive: false });
  for (const b of box.querySelectorAll("[data-zoom]")) b.addEventListener("click", () => zoomAt(Number(b.dataset.zoom)));

  /* -------------------------------------------------------- tabs, list and pins ---- */
  const onMap = () => root.classList.contains("on-map");
  const panel = () => tabs.find((t) => t.id === tab);
  const entryOf = (key) => panel().querySelector(`[data-place="${key}"]`)?.closest(".ent");

  function drawPins() {
    const keys = [...new Set([...panel().querySelectorAll("[data-place]")].map((a) => a.dataset.place))].filter((k) => Object.hasOwn(data.spots, k));
    const make = (key, name, at, venue = false) => {
      const el = document.createElement(venue ? "div" : "button");
      el.className = venue ? "pin venue" : "pin";
      const dot = document.createElement("span"), label = document.createElement("span");
      dot.className = "dot"; label.className = "nm"; label.textContent = name;
      el.append(dot, label);
      if (!venue) {
        el.type = "button";
        el.dataset.pin = key;
        el.setAttribute("aria-pressed", "false");
        el.addEventListener("click", () => select(key, { at, scroll: true }));
        // Tabbing to a pin that's off the screen brings it in.
        el.addEventListener("focus", () => { if (el.matches(":focus-visible")) bring(at); });
      }
      return { key, el, at, name: label, label: name, venue };
    };
    pins = keys.flatMap((key) => data.spots[key].at.map((at) => make(key, data.spots[key].name, at)));
    if (data.venue) pins.push(make("", data.venue.name, data.venue.at, true));
    holder.replaceChildren(...pins.map((p) => p.el));
  }

  function bring(at) {
    const px = (at[0] - view.x) * view.k + size.w / 2, py = (at[1] - view.y) * view.k + size.h / 2;
    const m = middle(), rx = phone.matches ? size.w / 2 - 50 : (size.w - 460) / 2 - 110, ry = phone.matches ? 110 : size.h / 2 - 110;
    if (Math.abs(px - m.x) > rx || Math.abs(py - m.y) > ry) moveTo(at[0], at[1], Math.max(view.k, 0.22));
  }

  function select(key, { at = null, scroll = false, center = false } = {}) {
    selected = key;
    for (const p of pins) if (!p.venue) p.el.setAttribute("aria-pressed", String(p.key === key));
    for (const el of page.querySelectorAll(".ent.cur")) el.classList.remove("cur");
    const entry = key && entryOf(key);
    card.hidden = !entry;
    if (entry) {
      entry.classList.add("cur");
      const words = entry.querySelector("p").cloneNode(true);
      const go = document.createElement("a");
      const link = entry.querySelector(`a[data-place="${key}"]`);
      Object.assign(go, { className: "tl", href: link.href, target: "_blank", rel: "noopener", textContent: entry.querySelectorAll("[data-place]").length > 1 ? `Directions to ${data.spots[key].name}` : "Directions" });
      card.replaceChildren(words, go);
      card.scrollTop = 0;
      if (scroll && !phone.matches) list.scrollTop = entry.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 24;
      const spot = at || data.spots[key].at[0];
      if (center) moveTo(spot[0], spot[1], Math.max(view.k, 0.3)); else bring(spot);
    }
    redraw();
  }

  function setMap(on) {
    root.classList.toggle("on-map", on);
    swap.querySelector("button").textContent = on ? "Show the list" : "Show the map";
    if (on) load();
    measure();
  }

  function setTab(id, { push = true, top = true } = {}) {
    tab = tabs.some((t) => t.id === id) ? id : "start";
    for (const t of tabs) t.classList.toggle("cur", t.id === tab);
    for (const a of links) {
      const here = a.hash === `#${tab}`;
      if (here) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
      if (here) row.scrollTo({ left: a.offsetLeft - row.offsetLeft - 90, behavior: calm.matches ? "auto" : "smooth" });
    }
    swap.hidden = tab === "start";
    if (tab === "start" && onMap()) setMap(false);
    if (push) history.replaceState(null, "", tab === "start" ? location.pathname : `#${tab}`);
    if (top) { list.scrollTop = 0; scrollTo(0, 0); }
    drawPins();
    select(null);
    fit(false);
  }

  for (const a of links) a.addEventListener("click", (e) => { e.preventDefault(); setTab(a.hash.slice(1)); });
  addEventListener("hashchange", () => setTab(location.hash.slice(1), { push: false }));
  swap.querySelector("button").addEventListener("click", () => {
    const on = !onMap();
    setMap(on);
    if (on) { fit(true); scrollTo(0, 0); }
  });
  list.addEventListener("click", (e) => {
    const b = e.target.closest("[data-spot]");
    if (!b) return;
    if (phone.matches) { setMap(true); fit(true); }
    select(b.dataset.spot, { center: true });
  });

  /* ------------------------------------------------------------------ start up ---- */
  let asked = false;
  function load() {
    if (asked) return;
    asked = true;
    fetch("/_site/map.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((layers) => {
      paths = Object.fromEntries(Object.entries(layers).map(([name, d]) => [name, new Path2D(d)]));
      redraw();
    }).catch(() => { asked = false; });
  }
  function measure() {
    const r = box.getBoundingClientRect();
    size = { w: r.width || innerWidth, h: r.height || innerHeight };
    redraw();
  }
  addEventListener("resize", measure);
  phone.addEventListener("change", () => { if (!phone.matches) { setMap(false); load(); } measure(); fit(true); });
  document.fonts?.ready.then(() => { for (const p of pins) p.wide = 0; redraw(); });
  measure();
  if (!phone.matches) load();
  setTab(location.hash.slice(1), { push: false, top: false });
  cancelAnimationFrame(anim);
  fit(true);
})();
