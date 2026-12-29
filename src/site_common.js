/**
 * Small pieces the website (src/website.js), its Things to Do page (src/guide.js) and
 * the emails (src/comms.js) share.
 */

import { WEDDING } from "./website_content.js";

// The RSVP button's color unless Settings picks another.
export const RSVP_COLOR = "#8F5E6B";

// The website's background, text color and heading font (src/website.js), for the emails' wedding design.
export const WEB_THEME = { background: "#F5EFE8", text: "#5E423C", font: "Newsreader" };

// Our own paths: every top-level entry in public/ plus the Worker's. The website never
// answers for one of these (a test checks public/ against this list).
export const RESERVED = new Set(["admin", "api", "rsvp", "submit", "dayof", "call", "things-to-do", "_site", "_photos", "_headers", "favicon.svg"]);

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The date and place every guest page shows, from Settings, or from the code where
 * Settings is blank: { date, dateLong, venue, address, mapUrl, usual }. `usual` says the
 * address is the one the map's venue pin was placed for.
 */
export function weddingFacts(s) {
  const date = ISO.test(String(s.wedding_date || "")) ? s.wedding_date : WEDDING.date;
  const venue = String(s.venue || "").trim() || WEDDING.venue;
  const address = String(s.venue_address || "").trim() || WEDDING.address;
  return {
    date,
    dateLong: new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }),
    venue,
    address,
    // Google Maps, always (a search by name and address opens the Maps app on phones).
    mapUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue}, ${address}`).replace(/%20/g, "+")}`,
    usual: address === WEDDING.address,
  };
}

/** "138 days to go", counted in calendar days where the wedding is; "" once it's past. */
export function daysToGo(s, now = new Date()) {
  let today;
  try {
    today = now.toLocaleDateString("en-CA", { timeZone: s.time_zone || "America/Indiana/Indianapolis" });
  } catch {
    today = now.toISOString().slice(0, 10);
  }
  const days = Math.round((Date.parse(weddingFacts(s).date) - Date.parse(today)) / 86400000);
  if (days < 0) return "";
  return days === 0 ? "Today!" : days === 1 ? "Tomorrow!" : `${days} days to go`;
}
