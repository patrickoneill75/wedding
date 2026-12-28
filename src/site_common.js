/**
 * Small pieces the website (src/website.js), its Things to Do page (src/guide.js) and
 * the emails (src/comms.js) share.
 */

import { zonedTime } from "./calendar.js";

// The RSVP button's color unless Settings picks another.
export const RSVP_COLOR = "#A4727E";

// The website's background, text color and heading font (src/website.js), for the emails' wedding design.
export const WEB_THEME = { background: "#F5EFE8", text: "#89645C", font: "Cormorant Garamond" };

// Our own paths: every top-level entry in public/ plus the Worker's. The website never
// answers for one of these (a test checks public/ against this list).
export const RESERVED = new Set(["admin", "api", "rsvp", "submit", "dayof", "call", "things-to-do", "_site", "_headers", "favicon.svg"]);

/**
 * When the home page's countdown ends, from Settings: the
 * earliest timed event on the wedding date in the calendar invite (the ceremony), else
 * midnight that day, in the wedding's time zone. Null with no wedding date.
 */
export function countdownEnd(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s.wedding_date || ""))) return null;
  const starts = (s.calendar_events || [])
    .filter((e) => e && e.date === s.wedding_date && !e.all_day && /^\d{2}:\d{2}$/.test(e.start || ""))
    .map((e) => e.start).sort();
  try {
    return zonedTime(s.wedding_date, starts[0] || "00:00", s.time_zone || "America/Indiana/Indianapolis").getTime();
  } catch {
    return null;
  }
}
