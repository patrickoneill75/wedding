# Working notes

## Standing decisions

1. **This repo is public.** Guest names, addresses, emails and the planning spreadsheet
   never get committed. Real data reaches D1 only through the control panel's import.
   Test data is made up (`scripts/make_test_fixture.py`). `ADMIN_EMAILS` is a secret for
   the same reason.
2. **Zero npm runtime dependencies in `src/`.** Build on platform APIs (`fetch`,
   `crypto.subtle`, `DecompressionStream`, `FormData`). Wrangler is the only dev dependency.
3. **D1 for everything**, one binding (`DB`). The schema migrates itself
   (`src/db.js`). To change it, append a new entry to `MIGRATIONS`; never edit one that
   has shipped.
4. **Workers Free limits**: 50 D1 queries and 50 subrequests per request. Bulk writes use
   multi-row INSERTs with escaped literals (`sqlValue` in `src/importer.js`), not one
   statement per row. D1 also allows only 100 bound parameters a statement: put lists of
   integer ids into the SQL as literals, not one `?` each.
5. Look up keys from request bodies with own-property checks or `Object.create(null)`.
   A plain `{}` inherits `constructor`, `toString` and friends.
6. Drive uploads **upsert by name** (find, then update), so syncs update files instead of
   piling up copies. Receipts are the exception: they get unique, timestamped names. Website photos
   start with the photo's own id, so an upload never replaces another photo.
7. The budget math lives in `src/calc.js` and is mirrored for live previews in
   `public/admin/expenses.html` and `public/admin/settings.html`. Change both together.
8. Guests never see budget data. `GET /api/public/info`, the RSVP name search and the
   lookup return only what the RSVP page needs; tests check for leaks. The search
   returns names and signed picks only (2+ letters, 8 results), and a household opens
   from a pick, never from a raw guest id. The lookup shows email addresses masked
   (`maskEmail`), and a blank email on submit keeps the one on file. While RSVPs are closed, the RSVP routes answer only a
   signed-in admin, as a preview: submit runs every check but saves nothing and sends no email. The coordinator's day-of view (`/api/dayof`,
   a key in the link instead of a sign-in) gets steps, names, tables and vendor contacts
   only: no budgets, addresses or RSVP details, also checked by a test. The post-wedding
   call page (`/call/`, a signed link from `{call_link}`) gets the names of that one
   household's guests who said no and the registry link, and only tags that household.
   The registry page and its API show items and totals only, never a giver's name or email.

9. **The control panel shell** (`public/admin/admin.js`): a sidebar of areas (`AREAS`:
   Home, Guests, Expenses, The Day Of, Pages; then Settings and Playground), each area's pages as
   tabs in the toolbar (Things to Do and Registry are `under` Pages: no tabs, a link back), and a bottom tab bar on phones. An area shows only the tabs a
   person's pages allow. Light only: the couple asked for no dark mode. Glass (blur) is
   only on the sidebar, toolbar, menus and tab bar; content stays opaque, and the
   Appearance setting (Glass, Tinted, Solid) plus reduced-transparency fall back to
   solid. Settings, Budget settings and Things to Do are parts of `settings.html` (`?part=`),
   so decision 7 still points at one file. The search box (`/api/admin/search`) is the
   one admin route outside `ROUTE_PAGES`: anyone signed in may call it, it looks only in
   the pages that person has, and it returns names, never amounts. Playground
   (`playground.html`) is for `PERSONAL_EMAILS` only and links to the finance tool.

10. **Who signs in**: the owners in `ADMIN_EMAILS` (always admins), plus the `users` table
    (admin, or user with a list of pages). Every `/api/admin/*` route belongs to a page in
    `ROUTE_PAGES` (`src/admin_api.js`); a route left out of it is admin-only, so add new
    routes there. Page access is a convenience, not a wall: a page's API returns what
    that page shows.

11. **Guest emails** (`src/comms.js`) go one per household, recorded in `comm_sends`
    (unique per email and household), so a retry, the cron and an automatic send after
    an RSVP can never send the same email twice. Sends go in batches of `SEND_BATCH` with
    one Gmail token read per batch and batched status updates, to stay under the D1
    query limit; the cron leaves the Drive sync to the next run when it sent email.
    A run claims its rows first (queued -> sending in one UPDATE ... RETURNING), so two
    overlapping runs never send the same row; a row stuck in sending is marked failed,
    never re-queued.
    Rich-text bodies are cleaned on save by `sanitizeHtml` (`src/email_html.js`), a short
    allowlist of tags; fill-ins are escaped into HTML. Calendar invites attach as
    `application/ics` and go only to guests who haven't declined (`eventsFor`). An email's `title` is a name for
    admins on the Communications page; it never goes into an email (a test checks).

12. **The website** (`src/website.js`) is the public site at `/`; nothing about it comes
    from Zola any more (the copy, its daily GitHub job and the font proxy are gone, and a
    test checks that serving the site fetches nothing and names no Zola). The couple
    edit its words and photos under Pages (`src/site_content.js`, `page-editor.html`), never
    its layout. `src/website_content.js` is only what a page starts with. `site_content` holds
    what's published and a draft per page: guests never see a draft, and a stale `rev` is
    refused. The editor shows the page `src/website.js` draws, marked with `data-ed` paths,
    so new text there needs its mark, its field in `cleanPage` and its default. Photos are
    resized in the browser: web copies in D1 (base64, under 2 MB a row), the original in
    Drive. Every photo has a center point; `.ph` in `site.css` does the crop, copied in the
    editor's previews. `tileSizes` (gallery) is mirrored in the editor: change both together.
    Guest data still never goes there. The date, venue and address come from Settings through
    `weddingFacts` (`src/site_common.js`), which falls back to `WEDDING` in the code.
    The look is `public/_site/site.css`, shared with the RSVP and call pages: Newsreader
    for headings and Instrument Sans for the rest (Google Fonts), glass only on what floats
    (the bar, menus, map controls), few icons, each page its own page. Light only, on every
    guest page: the couple asked for no dark mode. The design before this one is commit
    `5f4df0b`; README says how to bring it back.
    The `site_pages`, `web_pages` and `web_photos` tables and the `zola_url` and
    `web_live` settings are no longer used; the migrations that made them stay as shipped.

13. **The finance tool** (`/admin/personal/`, `src/personal.js`) is for `PERSONAL_EMAILS`
    only, checked in the Worker for the page, its files and every `/api/personal/` route.
    Wedding admins don't get it automatically, and it isn't in `ROUTE_PAGES`. Its numbers live in one
    JSON file in a Drive folder linked with `drive.file`. D1 keeps only the link (setting
    `_personal_drive`), never the numbers. Numbers travel only in request bodies and are
    never logged; Drive's error replies are reduced to their status. Spotting the other
    person's save uses our own marker in the file's `appProperties.rev`, never Drive's
    `version`, which Drive raises by itself after an upload. The page's content
    policy allows no outside script or connection. The folder picker page is the one
    exception: it shows no numbers. The math is plain functions in
    `public/admin/personal/engine.js`, run in the browser and in
    `tests/finance_test.mjs` (hand-checked numbers). Default amounts there are
    placeholders, never real figures.

14. **Map links are Google Maps**, always: `https://www.google.com/maps/search/?api=1&query=…`
    (with `&query_place_id=` when the place id is known), never Bing or Apple, even when
    a request pastes another kind of map link. The couple asked for this.

15. **The honeymoon registry** (`src/registry.js`, the page in `src/registry_page.js`, the
    Registry control panel page) takes gifts through Stripe Checkout with plain `fetch`.
    The server sets every amount: what the browser sends is only a choice, checked against
    the item. A gift can't take an item past its total: one on its way through Stripe holds
    its share until `expires_at`. Only Stripe marks a gift paid (the signed webhook, or a
    check with Stripe when the guest comes back), and a Checkout Session counts once.
    Guests see totals, never who gave. Its settings and the gift-alert addresses live in
    D1 (`_registry`), never in the repo. The fee math (`feeFor`) is mirrored in the page's
    script and the Registry page: change all three together.

16. **The Things to Do map** is our own drawing (`public/_site/map.json`, built by
    `scripts/build_map.mjs`), never a map service: it must stay free. Roads and pins come
    from OpenStreetMap, so the credit link stays on the map. Pins (`src/guide_spots.js`)
    are never copied from Google, whose terms don't allow it. On a phone the page opens on
    Start here as a list, with nothing there pointing at the map; the other tabs offer
    "Show the map". A guide line that names two places has a `without` for each, so hiding
    one (`guide_hidden`) leaves a sentence that still reads right.

## Workflow

When a piece of work is finished (tests green, pushed), open a pull request for it
without waiting to be asked. If the branch's last PR already merged, open a new one.

## Tests

`npm test` (`node tests/worker_test.mjs`, then `node tests/finance_test.mjs` for the finance engine; Node 22.5+) drives the real Worker `fetch()`
against an in-memory SQLite D1 stub and a stubbed `fetch` for Google. Keep it green, and
name the bug in each regression test.
