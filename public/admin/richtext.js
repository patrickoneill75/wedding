// The rich-text editor for emails (Communications, and the Registry page's thank-you
// email). The server keeps only the tags it allows (src/email_html.js sanitizeHtml).
import { h } from "/admin/admin.js";

const escapeText = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Bold, italics, headings, lists, links and buttons. The server keeps only these
 * tags (src/email_html.js), so what's pasted comes in as plain text.
 */
export function richEditor(html, { disabled = false, placeholder = "" } = {}) {
  const area = h("div", { class: "area", contenteditable: disabled ? "false" : "true", "data-placeholder": placeholder, role: "textbox", "aria-multiline": "true" });
  area.innerHTML = html || "";
  let saved = null;
  const inArea = (node) => node && area.contains(node.nodeType === 1 ? node : node.parentNode);
  document.addEventListener("selectionchange", () => {
    const sel = getSelection();
    if (sel.rangeCount && inArea(sel.anchorNode)) saved = sel.getRangeAt(0).cloneRange();
  });
  const restore = () => {
    area.focus();
    if (saved) {
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(saved);
    }
  };
  const run = (command, value = null) => {
    restore();
    document.execCommand("defaultParagraphSeparator", false, "p");
    document.execCommand(command, false, value);
  };
  const askLink = (button) => {
    restore();
    const sel = getSelection();
    const current = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest("a");
    const href = prompt("Link address: https://… or a fill-in like {rsvp_link}", current?.getAttribute("href") || "https://");
    if (!href || href === "https://") return;
    if (!/^(https?:\/\/|mailto:)\S+$|^\{[a-z_]+\}$/i.test(href.trim())) return alert("Links start with https://, http:// or mailto:, or are a fill-in like {rsvp_link}.");
    // An existing link is changed where it is, keeping all of its words.
    if (current) {
      current.setAttribute("href", href.trim());
      current.classList.toggle("button", button);
      return;
    }
    const label = sel.toString() || (button ? prompt("Button text", "RSVP now") : href.trim());
    if (!label) return;
    run("insertHTML", `<a href="${escapeText(href.trim())}"${button ? ' class="button"' : ""}>${escapeText(label)}</a>`);
  };
  const tool = (label, title, fn) => h("button", { type: "button", title, onmousedown: (ev) => ev.preventDefault(), onclick: fn }, label);
  const toolbar = h("div", { class: "toolbar" },
    tool(h("b", {}, "B"), "Bold", () => run("bold")),
    tool(h("i", {}, "I"), "Italic", () => run("italic")),
    tool(h("u", {}, "U"), "Underline", () => run("underline")),
    h("span", { class: "sep" }),
    tool("Heading", "Big heading", () => run("formatBlock", "h2")),
    tool("Label", "Small capitals heading", () => run("formatBlock", "h3")),
    tool("Text", "Normal paragraph", () => run("formatBlock", "p")),
    h("span", { class: "sep" }),
    tool("• List", "Bulleted list", () => run("insertUnorderedList")),
    tool("1. List", "Numbered list", () => run("insertOrderedList")),
    tool("Quote", "Quote", () => run("formatBlock", "blockquote")),
    tool("Divider", "A line across", () => run("insertHorizontalRule")),
    h("span", { class: "sep" }),
    tool("Link", "Link the selected words", () => askLink(false)),
    tool("Button", "A button that links somewhere", () => askLink(true)),
    tool("Unlink", "Remove the link", () => run("unlink")),
    tool("Clear", "Clear formatting", () => { run("removeFormat"); run("formatBlock", "p"); }));
  area.addEventListener("paste", (ev) => {
    ev.preventDefault();
    document.execCommand("insertText", false, ev.clipboardData.getData("text/plain"));
  });
  // Clicking a button in the editor shouldn't follow it.
  area.addEventListener("click", (ev) => { if (ev.target.closest("a")) ev.preventDefault(); });
  const box = h("div", { class: `rte${disabled ? " locked" : ""}` }, disabled ? null : toolbar, area);
  return {
    el: box,
    html: () => area.innerHTML,
    insert: (text) => run("insertText", text),
  };
}
