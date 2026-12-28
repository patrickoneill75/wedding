# Wedding planner

A Cloudflare Worker with two sides:

- **Public**:
  - The wedding website (`/`, `/photo`, `/travel`, `/faq`), coded in `src/website.js`
    with its words in `src/website_content.js`: a glass bar across the top (drop-downs on
    a computer, a menu button on a phone), the gallery, hotels and FAQs, and a footer with
    a Contact us link. The date, venue, address and contact email come from Settings. One
    light look, with no dark mode. It needs nothing from any other site but its fonts.
  - The RSVP page at `/rsvp/`, where guests find their name and answer for their
    household.
  - The expense form at `/submit` (behind the same Google sign-in, for us and anyone
    given the Expenses page; it knows who is signed in) for logging expenses, payments
    and receipts from a phone: a conversation with Claude, who reads receipt photos,
    works out which item an expense belongs to, asks what it can't tell, and shows the
    entry to save. The plain form is at `/submit/form.html`.
- **Control panel** (`/admin/`, Google sign-in: the owners, plus anyone added in
  Settings → Users with the pages they're given):
  - **Dashboard**: guest counts, projected / paid / owed / overdue, upcoming payments,
    a pie of projected cost by category or subcategory, and an estimated vs. actual cost
    table by category, subcategory and item.
  - **Expenses**: every expense moving through
    Estimate → Quote → Booked → Partially paid → Paid (stages can be skipped, or an item
    cancelled), with price history, payments, who paid, due dates, and contracts and
    receipts in Drive. Anything with a deposit paid and more to pay is Partially paid.
    An item bought in pieces gets line items, each with its own price, vendor, stage
    and payments; the item adds them up. The item reads In
    progress while everything bought so far is paid and more is to come, and Paid once
    it's marked done buying.
  - **Guests**: households and guests like a small CRM. Address, side, priority, separate
    ceremony, reception and rehearsal dinner invitations, out-of-town and international
    tags, family and wedding-party flags, plus-ones (named by the
    guest when they RSVP), save-the-date / invite / gift / thank-you tracking, RSVPs,
    dietary needs and tables. Bulk edits and filters, and a Reset RSVP to un-answer a
    household.
  - **Vendors**: every vendor with optional primary and secondary contacts, day-of and
    key vendor flags (day-of vendors start out key), and the expenses with each.
  - **Seating**: rooms (ceremony, reception) drawn to size in feet, with round or
    rectangular tables, single chairs, text notes ("North end", "DJ booth") and shapes of
    any size with centered text (dance floor, bar) you drag into place. Table templates (size and seats) for the sizes you rent. At the reception
    each guest and plus-one gets a table number and a seat letter (A, B, C ...).
  - **Run of show**: the day step by step. Each step has a lead vendor, supporting
    vendors, guest cohorts (ceremony, reception, rehearsal dinner, each side, families,
    wedding party, out-of-town, international) and any other guests, groups or tables. The coordinator gets a private link to a day-of view at
    `/dayof/` for her iPad: now and next, tap to start and finish steps, who is in each
    and where they sit, and vendor phone numbers. It never shows budgets or addresses.
  - **Reports** ("Run a report" on the Guests and Vendors pages): head counts, meal counts, dietary needs, table cards, the seating
    chart board, ceremony-only / reception-only / both lists, the chase list, mailing
    labels, thank-yous, vendor contacts and more, plus custom reports you build and
    save. Each downloads as a CSV.
  - **Communications**: emails to guests through your Gmail, one per household (copied to
    any guest who gave their own email). Write them with fill-ins like {greeting}, pick
    who gets them with the guest tags, then send now, schedule, or send automatically
    after each RSVP. Also the calendar invite guests download after they RSVP (and
    emails can attach), and the RSVP page's wording. The {call_link} fill-in is a
    "click here" link to a hidden page (`/call/`) where a guest who can't come asks for
    a video call after the wedding: their names are filled in, they hit submit, and they
    get a "post-wedding call" tag (a guest filter and an email audience) and a button to
    the registry (its link is in Settings).
  - **Things to Do** (`/things-to-do`): our guide to Indy on the public website, a list
    beside our own map of the city, with a pin for every place and directions in Google
    Maps. The map is a drawing we serve ourselves, so it costs nothing. Hide a place that
    closed, or check its pin, under Website, Things to Do. It stays hidden (guests get a 404)
    until Settings publishes it; until then admins see a preview. Publishing adds it to
    the site's menu.
  - **Website**: the list of the website's pages and RSVP, each a link to the live page
    and whether guests can see it. Its words are in `src/website_content.js`: ask Claude to change them.
  - **Finances** (`/admin/personal/`): a private lifetime money model for the two of you,
    only for the emails in `PERSONAL_EMAILS`. It covers income, taxes, budget, accounts,
    loans, the house, cars, kids and retirement, month by month to 95, with scenarios, what-if
    sliders and a range of outcomes. It saves as one file in a Google Drive folder you
    pick. See SETUP.md, "Finance tool".
  - **Settings**: wedding details, 7% tax, budget, priority weights, the drinks
    calculator, the expense-form link, Google Drive, the spreadsheet import, and Users:
    the owners in `ADMIN_EMAILS` plus anyone you add, each an admin (everything) or a
    user who sees only the pages ticked for them, such as a coordinator with Run of show
    and Seating.

Everything syncs to a Google Drive folder as CSV files (guests, expenses, payments,
price history, planning numbers, vendors).

## How costs work

Each expense is **fixed** (price × units) or **variable** (price × a quantity that follows
the guest list): the guest count, total invited, households, or one of the drinks
calculator's outputs (wine bottles, non-alcoholic drinks, …). Taxable items add the tax
rate, and any item can add a gratuity %.

The guest count starts as **weighted invites**: each invitee counts 0.9 / 0.6 / 0.4 by
High / Medium / Low priority, rounded up, as in the original spreadsheet. Once RSVPs are
in, **Convert all to confirmed RSVPs** in Settings (Guest count for costs) re-prices everything on the real
yes count.

On the Expenses page every item's cost sits in one of two columns: **Estimated** (an
estimate or a quote, not committed to yet) or **Incurred** (booked or paid). An item
with line items splits across both: its booked and paid line items are incurred, its
estimates and quotes are still estimated. **Owed** there is what's incurred and not
yet paid.

An item's **original estimate** is frozen the moment it leaves the Estimate stage, so the
dashboard can show how far each category drifted.

## Layout

```
src/worker.js      entry point and routing
src/auth.js        Google sign-in, signed session cookies, CSRF header check
src/admin_api.js   control panel API (/api/admin/*)
src/public_api.js  RSVP and expense form API (/api/public/*)
src/intake.js      the expense form's conversation with Claude
src/store.js       expense/payment writes with history and status moves
src/calc.js        the budget math (pure; most tests live here)
src/google.js      Google Drive: tokens, folder picker, uploads
src/seating.js     the seating chart: rooms, tables, shapes, templates, who sits where
src/vendors.js     vendors, their contacts, and what's spent with each
src/people.js      one row per guest and plus-one, for reports and the run of show
src/reports.js     built-in and custom reports, CSV export
src/runofshow.js   the run of show, guest groups, and the coordinator's day-of API
src/users.js       who can sign in besides the owners, and their pages
src/comms.js       guest emails: audiences, fill-ins, sending in batches, schedules
src/gmail.js       the Gmail connection and the email itself (MIME)
src/calendar.js    the calendar invite (.ics)
src/email_html.js  guest emails as HTML: the editor's cleaned tags, the plain-text twin, the designs
src/sync.js        CSV exports and the Drive sync (cron every 5 minutes)
src/site_common.js shared by the website, Things to Do and the emails: reserved paths, colors, the date and venue
src/guide.js       the Things to Do page (/things-to-do) and its copy
src/guide_spots.js where each place sits on the Things to Do map (from OpenStreetMap)
public/_site/      the website's look (site.css), scripts, map drawing and photos
scripts/build_map.mjs  redraws the map from OpenStreetMap downloads
src/website.js     the wedding website (words: src/website_content.js)
src/personal.js    the finance tool's server side: the PERSONAL_EMAILS gate and its Drive file
public/admin/personal/engine.js  the finance model's math (tests: tests/finance_test.mjs)
src/importer.js    one-time import of Wedding_Data.xlsx
src/xlsx.js        a minimal .xlsx reader (no dependencies)
src/db.js          D1 schema (self-migrating) and query helpers
public/            static pages: RSVP page (/rsvp/), expense form, control panel,
                   the coordinator's day-of view (/dayof/), the post-wedding call
                   page (/call/)
tests/             node tests/worker_test.mjs
```

See [SETUP.md](SETUP.md) to deploy.

## Bringing back the old website design (for Claude)

The design before the glass redesign (Cormorant Garamond, three lines down each side, a
sliding phone menu) is commit `5f4df0b`. If Patrick or Kaitlyn asks for it back:

1. Start a branch from the latest `main`. Run `git log --oneline 5f4df0b..origin/main` and
   note anything later than the redesign, so it isn't lost.
2. If nothing later touched these files, put them back as they were:

   ```bash
   git checkout 5f4df0b -- src/website.js src/website_content.js src/site_common.js src/guide.js src/registry_page.js src/email_html.js src/calc.js src/admin_api.js public/rsvp/index.html public/call/index.html public/admin/website.html public/admin/settings.html public/admin/registry.html tests/worker_test.mjs
   ```

   ```bash
   git rm src/guide_spots.js scripts/build_map.mjs public/_site/site.css public/_site/site.js public/_site/guide.css public/_site/guide.js public/_site/map.json
   ```

   If something later did touch them, restore the same way and then put those later
   changes back by hand. Never restore the whole repo to `5f4df0b`.
3. For the old look only, leave `src/calc.js`, `src/admin_api.js` and the three
   `public/admin/` files alone, and keep `weddingFacts` and `lineWithout`: they are what
   make the date and venue in Settings, the page list and hiding a place work.
4. No data needs changing. The redesign added two settings (`venue_address`,
   `guide_hidden`) and no tables. The old code ignores both. Registry items kept their icons.
5. Put CLAUDE.md decisions 9 and 12 and this file's description of the site back to match.
6. Run `npm test`, look at every page at 1440 px and 390 px wide, and open a pull request.
   Merging it to `main` puts the old design live.
