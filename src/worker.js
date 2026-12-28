import { ensureSchema } from "./db.js";
import { currentUser, handleOAuthCallback, json, logoutResponse, sameSecret, startOAuth } from "./auth.js";
import { handleAdminApi } from "./admin_api.js";
import { handlePublicApi } from "./public_api.js";
import { saveDriveTokens } from "./google.js";
import { saveGmailTokens } from "./gmail.js";
import { processComms } from "./comms.js";
import { scheduledSync } from "./sync.js";
import { serveWebsite } from "./website.js";
import { EDITABLE, servePhoto } from "./site_content.js";
import { handleDayOf } from "./runofshow.js";
import { handlePersonalApi, isPersonalPath, savePersonalTokens, servePersonalPage } from "./personal.js";

/**
 * Worker entry point. Every request comes here first (run_worker_first in
 * wrangler.jsonc): /api/* is handled below, the website's pages ("/", "/travel",
 * "/things-to-do", "/registry"...) come from src/website.js, and everything else is a
 * static file from public/ -- the RSVP page at /rsvp/, the expense form at /submit/, the
 * control panel at /admin/.
 *
 *   /api/auth/login      start Google sign-in for the control panel
 *   /api/auth/callback   Google's redirect target (sign-in, and connecting Drive or Gmail)
 *   /api/auth/me         who's signed in (401 if nobody)
 *   /api/auth/logout
 *   /api/admin/*         control panel (src/admin_api.js): admins, or users with the
 *                        page a route belongs to (ROUTE_PAGES)
 *   /api/personal/*      the private finance tool (src/personal.js): PERSONAL_EMAILS only
 *   /api/public/*        RSVP and the unlisted expense form (src/public_api.js)
 *   /api/dayof/*         the coordinator's run of show for /dayof/ (src/runofshow.js):
 *                        the day-of link's key, or a sign-in with Run of show
 *   /_photos/*           photos uploaded for the website (src/site_content.js)
 *   /api/config-check    which secrets are set -- never their values. Unauthenticated
 *                        on purpose: you can't sign in to diagnose a broken sign-in.
 *
 * CONFIGURATION (see SETUP.md)
 *   GOOGLE_CLIENT_ID      (secret)  OAuth client from Google Cloud
 *   GOOGLE_CLIENT_SECRET  (secret)
 *   ADMIN_EMAILS          (secret)  comma-separated Google accounts allowed into the
 *                                   control panel. A secret rather than a var because
 *                                   this repo is public.
 *   DB                    (D1 binding, wrangler.jsonc)
 *
 *   PUBLIC_URL            (var)     the site's address (https://www.patrickandkaitlyn.com):
 *                                   the expense form link uses it, and the bare domain
 *                                   redirects to it.
 *   ANTHROPIC_API_KEY     (secret)  Claude, for the expense form's conversation.
 *   STRIPE_SECRET_KEY     (secret)  the honeymoon registry's payments (src/registry.js):
 *   STRIPE_WEBHOOK_SECRET (secret)  sk_test_/sk_live_ key, and the webhook's whsec_ secret.
 *
 * The cron (every five minutes) sends guest emails that are due (src/comms.js), then
 * pushes CSV exports to Google Drive when something changed since the last sync.
 */

const SECRETS = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ADMIN_EMAILS"];
const OPTIONAL_SECRETS = ["ANTHROPIC_API_KEY", "PERSONAL_EMAILS", "GOOGLE_PICKER_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"];

async function handleApi(route, request, env) {
  const method = request.method.toUpperCase();

  if (route === "config-check" && method === "GET") {
    const present = Object.fromEntries([...SECRETS, ...OPTIONAL_SECRETS].map((name) => [name, Boolean(env[name])]));
    return json({ present, d1_bound: Boolean(env.DB), ready: Boolean(env.DB) && SECRETS.every((n) => present[n]) });
  }
  if (!env.DB) return json({ error: "The D1 database isn't bound to this Worker. See SETUP.md." }, 500);
  await ensureSchema(env);

  if (route === "auth/login" && method === "GET") {
    return startOAuth(request, env, "login", { next: new URL(request.url).searchParams.get("next") });
  }
  if (route === "auth/callback" && method === "GET") return handleOAuthCallback(request, env, { drive: saveDriveTokens, gmail: saveGmailTokens, personal: savePersonalTokens });
  if (route === "auth/logout" && method === "POST") return logoutResponse();
  if (route === "auth/me" && method === "GET") {
    const user = await currentUser(request, env);
    return user ? json({ user }) : json({ error: "Not signed in." }, 401);
  }
  if (route.startsWith("admin/")) return handleAdminApi(route.slice("admin/".length), request, env);
  if (route.startsWith("personal/")) return handlePersonalApi(route.slice("personal/".length), request, env);
  if (route.startsWith("public/")) return handlePublicApi(route.slice("public/".length), request, env);
  if (route === "dayof" || route.startsWith("dayof/")) return handleDayOf(route, request, env);
  return json({ error: "Not found." }, 404);
}

// The website's pages that are changed somewhere other than the page editor, and where the
// old Website page was.
const PAGE_LINKS = {
  "/admin/pages/registry": "/admin/registry.html",
  "/admin/pages/things-to-do": "/admin/settings.html?part=guide",
  "/admin/pages/rsvp": "/admin/communications.html?tab=rsvp",
  "/admin/website": "/admin/pages/",
  "/admin/website.html": "/admin/pages/",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // One address: the bare domain goes to the www one (PUBLIC_URL), so sign-in cookies
    // and links all live on one host.
    const canonical = env.PUBLIC_URL ? new URL(env.PUBLIC_URL) : null;
    if (canonical && url.hostname !== canonical.hostname && `www.${url.hostname}` === canonical.hostname) {
      return Response.redirect(`${canonical.origin}${url.pathname}${url.search}`, 301);
    }
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(url.pathname.slice("/api/".length).replace(/\/+$/, ""), request, env);
      } catch (error) {
        return json({ error: error.message || String(error) }, 500);
      }
    }
    // The private finance tool: checked here, on the server, before any of its files go out.
    if (isPersonalPath(url.pathname)) {
      if (!env.DB) return json({ error: "The D1 database isn't bound to this Worker." }, 500);
      await ensureSchema(env);
      return servePersonalPage(request, env);
    }
    const plain = url.pathname.replace(/\/$/, "");
    if (Object.hasOwn(PAGE_LINKS, plain)) return new Response(null, { status: 302, headers: { location: PAGE_LINKS[plain] } });
    // /admin/pages/home, /admin/pages/gallery...: one editor, which reads the address.
    if (plain.startsWith("/admin/pages/") && EDITABLE.includes(plain.slice("/admin/pages/".length))) {
      return env.ASSETS.fetch(new Request(`${url.origin}/admin/page-editor`, { headers: request.headers }));
    }
    const method = request.method.toUpperCase();
    // Photos the couple uploaded for the website.
    if (url.pathname.startsWith("/_photos/") && env.DB) {
      await ensureSchema(env);
      return servePhoto(request, env);
    }
    const pageLike = url.pathname === "/index.html" || !url.pathname.includes(".", url.pathname.lastIndexOf("/"));
    // The website: every page-like address that isn't one of our own (src/website.js).
    if ((method === "GET" || method === "HEAD") && env.DB && pageLike) {
      await ensureSchema(env);
      const page = await serveWebsite(env, request);
      if (page) return page;
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event, env, ctx) {
    if (!env.DB) return;
    // Emails first: they're time-sensitive. A run that sent emails leaves the Drive sync
    // to the next run, five minutes later, so one run stays under the Workers Free limits
    // (50 D1 queries and 50 subrequests).
    ctx.waitUntil(
      ensureSchema(env)
        .then(() => processComms(env))
        .catch((error) => {
          console.error("Sending emails failed:", error.message);
          return null;
        })
        .then((comms) => (comms?.sent || comms?.failed || comms?.started ? null : scheduledSync(env)))
        .catch((error) => console.error("Drive sync failed:", error.message))
    );
  },
};
