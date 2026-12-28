/* The website's bar (its phone menu and drop-downs) and the gallery's full-size photos. */
(() => {
  const bar = document.querySelector(".abar");
  const burger = bar?.querySelector(".burger");
  const full = bar?.querySelector(".full");
  const root = document.documentElement;

  // The phone menu covers the page, so the page behind it can't take the keyboard.
  const setMenu = (open) => {
    root.classList.toggle("menu-open", open);
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Close the menu" : "Open the menu");
    burger.querySelector("path").setAttribute("d", open ? "M6 6l12 12M18 6L6 18" : "M4 9h16M4 15h16");
    for (const el of document.querySelectorAll("main, .foot")) el.inert = open;
  };
  if (burger && full) {
    burger.addEventListener("click", () => setMenu(!root.classList.contains("menu-open")));
    full.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
    matchMedia("(max-width: 760px)").addEventListener("change", () => setMenu(false));
  }

  // The drop-downs open under the mouse or the keyboard, and close on Escape.
  let closing;
  const fly = (li) => {
    clearTimeout(closing);
    const panel = li?.querySelector(".fly") || null;
    for (const f of bar.querySelectorAll(".fly")) f.classList.toggle("open", f === panel);
    bar.classList.toggle("fl", Boolean(panel));
  };
  if (bar) {
    for (const li of bar.querySelectorAll(".wide li")) {
      li.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") fly(li); });
      li.addEventListener("focusin", () => { if (li.querySelector(":focus-visible")) fly(li); });
      li.addEventListener("click", (e) => { if (e.target.closest(".fly a")) fly(null); });
    }
    bar.addEventListener("pointerleave", () => { closing = setTimeout(() => fly(null), 120); });
    bar.addEventListener("pointerenter", () => clearTimeout(closing));
    bar.addEventListener("focusout", (e) => { if (!bar.contains(e.relatedTarget)) fly(null); });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (root.classList.contains("menu-open")) { setMenu(false); burger.focus(); }
    if (bar?.classList.contains("fl")) {
      bar.querySelector(".fly.open")?.closest("li").querySelector("a").focus();
      fly(null);
    }
  });

  const box = document.querySelector(".lightbox");
  const tiles = [...document.querySelectorAll(".gal button")];
  if (box && tiles.length) {
    const img = box.querySelector("img");
    let at = 0;
    const show = (i) => {
      at = (i + tiles.length) % tiles.length;
      const tile = tiles[at].querySelector("img");
      img.src = tiles[at].dataset.full;
      img.alt = tile.alt;
    };
    tiles.forEach((t, i) => t.addEventListener("click", () => { show(i); box.showModal(); }));
    box.querySelector(".prev").addEventListener("click", () => show(at - 1));
    box.querySelector(".next").addEventListener("click", () => show(at + 1));
    box.querySelector(".close").addEventListener("click", () => box.close());
    box.addEventListener("click", (e) => { if (e.target.classList.contains("box")) box.close(); });
    box.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") show(at - 1);
      if (e.key === "ArrowRight") show(at + 1);
    });
  }
})();
