# Setup

One-time steps to get the Worker live on `workers.dev`, signed in with Google, and
saving to Google Drive. Plan on about 30 minutes. Nothing here costs money: the Workers
Free plan, D1 and a Google Cloud project with the Drive API are all free at this size.

## 1. Create the D1 database (Cloudflare)

1. Cloudflare dashboard → **Storage & Databases → D1 SQL Database → Create**.
2. Name it `wedding`, leave the location on automatic, and create it.
3. Copy its **Database ID** and paste it into `wrangler.jsonc`, replacing
   `REPLACE_WITH_D1_DATABASE_ID`. Commit that change.

You don't need to create any tables. The Worker creates them on its first request.

(With Wrangler on your own machine, `npx wrangler d1 create wedding` does the same thing
and prints the ID.)

## 2. Create the Worker and connect it to this repo

1. **Workers & Pages → Create → Import a repository** and pick `patrickoneill75/wedding`.
2. Project name: `wedding`. This must match `"name"` in `wrangler.jsonc`.
3. Build command: leave empty. Deploy command: `npx wrangler deploy`.
4. Deploy. Every push to `main` deploys again from now on.
5. Note the URL it gives you, something like `https://wedding.<your-subdomain>.workers.dev`.
   It's `YOUR_URL` in the steps below.

## 3. Google Cloud: sign-in and Drive

1. Go to <https://console.cloud.google.com/>, create a project (for example "Wedding planner")
   and select it.
2. **APIs & Services → Library**: search for **Google Drive API** and enable it. Do the
   same for the **Gmail API**, which sends the guest emails from Communications.
3. **APIs & Services → OAuth consent screen** (now called **Google Auth Platform**):
   - User type: **External**. Fill in the app name, your email as support and developer
     contact, and save.
   - **Audience**: click **Publish app** to move it from *Testing* to *In production*.
     This matters. In Testing mode, Google expires the Drive connection every 7 days
     and syncing silently stops. You don't need to submit for verification. Because
     it's unverified, Google shows a "Google hasn't verified this app" screen the first
     time each of you signs in: click **Advanced → Go to … (unsafe)**. That's expected
     for a personal app.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URIs:
     - `YOUR_URL/api/auth/callback`
     - `http://localhost:8787/api/auth/callback` (only if you'll run it locally)
   - Create, then copy the **Client ID** and **Client secret**.

### Gmail, for guest emails

Once the site is running, an admin connects Gmail in **Settings → Gmail for guest
emails**. Google asks permission to *send email on your behalf* (the `gmail.send` scope;
the site can't read your mail). The emails come from that account under the name set in
**Communications → RSVP page**, and replies land in its inbox. The same unverified-app
screen as Drive appears; click through it. If emails stop, Settings shows why
(usually "Reconnect Gmail") and nothing is lost: they wait and go out once it's fixed.

## 4. Add the secrets in GitHub and send them to Cloudflare

The secrets live in GitHub, and a workflow hands them to the Worker. No terminal is
needed.

1. **Make a Cloudflare API token:** Cloudflare → **My Profile → API Tokens → Create Token**.
   Use the **Edit Cloudflare Workers** template, pick your account, and create it. Copy
   the token: Cloudflare only shows it once.
2. **Find your Account ID:** it's on the **Workers & Pages** overview, under **Account
   details**.
3. **Add the repository secrets** on GitHub: repo → **Settings → Secrets and variables →
   Actions → New repository secret**:

   | Name | Value |
   |---|---|
   | `CLOUDFLARE_API_TOKEN` | the token from step 1 |
   | `CLOUDFLARE_ACCOUNT_ID` | the ID from step 2 |
   | `GOOGLE_CLIENT_ID` | from section 3 |
   | `GOOGLE_CLIENT_SECRET` | from section 3 |
   | `ADMIN_EMAILS` | both of your Google addresses, comma-separated, e.g. `you@gmail.com, partner@gmail.com` |
   | `ZOLA_INGEST_SECRET` | a long random string you make up (a password manager's generator is fine) |
   | `PANEL_GITHUB_TOKEN` | optional, for the **Refresh from Zola** button: see below |
   | `ANTHROPIC_API_KEY` | optional, for the expense form's conversation with Claude: see below |

4. **Run the workflow:** repo → **Actions → Set Cloudflare secrets → Run workflow**. Each
   secret is sent to the `wedding` Worker and deployed straight away. Run it again any
   time you change one of the values.

Check it worked: open `YOUR_URL/api/config-check`. It should say `"ready": true`. It
reports whether each secret is set, never its value.

## 5. First run

1. Open `YOUR_URL/admin/` and **Sign in with Google**.
2. **Settings → Import the planning spreadsheet**: upload `Wedding_Data.xlsx` with all three
   boxes ticked. This brings in 82 households / 133 guests (the spreadsheet's 14 "Guest Guest …" rows become
   nameless plus-ones on their hosts), all 53 budget lines, and the
   weights and drink assumptions. Guest names and addresses go straight into the database,
   never into this repo.
3. **Settings → Google Drive → Log in with Google to connect Drive**, then **Pick a folder**
   (or create one). The first sync runs right away. After that it runs every five
   minutes whenever something changed, and **Sync now** forces one.
4. **Settings → Wedding details**: names, date and venue. The RSVP deadline, whether RSVPs
   are open, and the RSVP page's wording are in **Communications → RSVP page**.
5. **The expense form** is `https://www.patrickandkaitlyn.com/submit`: save it on both of your
   phones. It asks for the same Google sign-in as the control panel the first time, and
   picks whichever of you is signed in.
6. **The website.** Zola refuses requests from Cloudflare's servers, so GitHub copies your
   Zola site instead (the **Refresh website from Zola** workflow, daily). Make the first
   copy: repo → **Actions → Refresh website from Zola → Run workflow**. The home page
   becomes your Zola site, without Zola's branding and with an RSVP button at the top.
   Settings → **Website (copied from Zola)** shows when it last checked and changed.

   For the **Refresh from Zola** button in Settings to start that workflow, make a GitHub
   token: GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained
   tokens → Generate new token**. Repository access: **Only select repositories →
   wedding**. Permissions: **Actions: Read and write**. Save it as the repository secret
   `PANEL_GITHUB_TOKEN` and run **Set Cloudflare secrets** again. Without it, the daily
   copy still runs; only the button can't start it.

7. **The expense form's conversation.** The expense form link opens a chat: describe an
   expense or add a receipt photo, and Claude works out where it goes ("there's already
   Place Settings, put the glassware there?"), asks what it can't tell, and shows the
   entry with a Save button. It needs a Claude API key: go to
   <https://console.anthropic.com/>, add a little credit under **Billing** (a few dollars
   lasts a long time at a few cents an entry), create a key under **API keys**, save it as
   the repository secret `ANTHROPIC_API_KEY` and run **Set Cloudflare secrets** again.
   Without it, the link says so and offers the plain form (`/submit/form.html`).

The website is `YOUR_URL/` and the RSVP page is `YOUR_URL/rsvp/`. Until the first copy
is made, `YOUR_URL/` sends visitors to the RSVP page.

## Finance tool (/admin/personal/)

A private page for your own finances, separate from the wedding. Only the emails in the
`PERSONAL_EMAILS` secret can open it or its data. Being a wedding admin isn't enough. The
numbers are saved as one file in a Google Drive folder you pick. They never go into this
repo or the database. Everything below happens in web dashboards.

### Google Cloud (the same project as section 3)

1. **Turn on the folder picker:** **APIs & Services → Library**, search **Google Picker
   API**, click it, then click **Enable**.
2. **Make a browser key for the picker:** **APIs & Services → Credentials → Create
   credentials → API key**. Copy the key, then click **Edit API key**:
   - **Application restrictions:** choose **Websites** and add
     `https://www.patrickandkaitlyn.com/*`.
   - **API restrictions:** choose **Restrict key** and tick only **Google Picker API**.
   - Click **Save**.
3. **Allow the narrow Drive permission:** **Google Auth Platform → Data access → Add or
   remove scopes**. Find `.../auth/drive.file` ("See, edit, create, and delete only the
   specific Google Drive files you use with this app"), tick it, then click **Update**
   and **Save**. This permission lets the tool see only the files it makes and the folder
   you pick, not the rest of your Drive.

### Cloudflare

Go to **Workers & Pages → wedding → Settings → Variables and Secrets → Add**. Add each of
these with **Type: Secret**, then click **Deploy**:

| Name | Value |
|---|---|
| `PERSONAL_EMAILS` | your Google address and Kaitlyn's, comma-separated |
| `GOOGLE_PICKER_API_KEY` | the key from step 2 |

To add or remove someone later, edit `PERSONAL_EMAILS` the same way. You can also keep
them as GitHub repository secrets and run **Set Cloudflare secrets** (section 4), which
sends both.

### First use

1. Open `/admin/personal/` (the **Finances** link in the control panel's top bar).
2. Go to **Settings & Drive → Link Google Drive** and pick the Google account whose Drive
   should hold the file.
3. Click **Choose a folder** and pick one in Google's window. If Google won't let the
   tool use that folder, click **Make a "Finances" folder for me** instead. You can drag
   that folder anywhere in Drive afterwards.
4. From then on, changes save to `lifetime-finances.json` in that folder about two
   seconds after you stop typing. Use **Export JSON** now and then for a backup.

### Check that strangers are blocked

1. In a private browser window (signed out), open `/admin/personal/`. You land on the
   sign-in page.
2. In the same window, open `/api/personal/model`. It answers `{"error":"Not signed in."}`.
3. Sign in with a Google account that's on the wedding Users list but not in
   `PERSONAL_EMAILS`, then open `/admin/personal/`. You get "This page is private" with
   no numbers, and `/api/personal/model` answers `{"error":"This page is private."}`.

## Honeymoon registry (Stripe)

The registry at `/registry` takes gifts by card through Stripe Checkout. Guests pay on
Stripe's page and come back to a thank-you. The money goes to your Stripe account.
Items, the card-fee box and the two gift emails are all on the control panel's
**Registry** page. Nothing here needs code.

Stripe's dashboard changes now and then, so the menu names below may move.

### Try it in a sandbox first

Stripe calls its test mode a **sandbox**. Nothing in a sandbox charges a real card.

1. **Make a Stripe account** at stripe.com and stay in the sandbox until you've tried a
   gift end to end.
2. **Copy the sandbox secret key:** open the **API keys** page
   (dashboard.stripe.com/apikeys) in sandbox mode and copy the **Secret key**. It starts
   with `sk_test_`. If Stripe asks which permissions a new key gets, the site only
   creates and reads Checkout Sessions.
3. **Add the webhook:** open the **Webhooks** tab in Workbench
   (dashboard.stripe.com/webhooks), click **Create an event destination**, then:
   - Pick **Your account**.
   - Payload format: **Snapshot**, not Thin. The site reads the payment from the event
     itself, and a Thin event leaves it out.
   - Events: `checkout.session.completed`, `checkout.session.expired`,
     `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`.
   - Destination type **Webhook endpoint**, Endpoint URL
     `https://www.patrickandkaitlyn.com/api/public/registry/webhook`.
   - On the endpoint's page, reveal the **signing secret**. It starts with `whsec_`.
4. **Add both in Cloudflare:** **Workers & Pages → wedding → Settings → Variables and
   Secrets → Add**, **Type: Secret**, then **Deploy**:

   | Name | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | the `sk_test_` key |
   | `STRIPE_WEBHOOK_SECRET` | the `whsec_` signing secret |

5. **Try a gift:** add an item on the Registry page, open **View the registry** (only you
   can see it while it's hidden) and give with Stripe's test card `4242 4242 4242 4242`,
   any future date and any CVC. The gift should appear on the Registry page with both
   emails marked sent.

### Go live

1. Finish Stripe's account setup (dashboard.stripe.com/account/onboarding): your details
   and the bank account for payouts.
2. Switch to **live mode** and repeat steps 2 to 4: the live key starts with `sk_live_`
   and shows only once, and the live webhook has its own signing secret. Replace both
   secrets in Cloudflare.
3. On the Registry page, click **Show to guests**. The registry joins the website's menu.
4. Optional: in **Settings → Business → Customer emails**, under **Payments**, turn off
   **Successful payments**, so guests get only your thank-you.

Test gifts stay on the Registry page marked **Test**, and the tiles leave them out once
Stripe is live.

## Your own domain

The site is served at `patrickandkaitlyn.com` and `www.patrickandkaitlyn.com` as well as
the workers.dev address (`routes` in `wrangler.jsonc`). The domain is registered at
Hover with its DNS on Cloudflare (Cloudflare → **Add a domain** → Free plan, then
Cloudflare's two nameservers set at Hover). Deploying creates the DNS records and
certificates for both names; a deploy fails if the domain isn't active in this
Cloudflare account.

For Google sign-in on the domain, add each address's callback to the OAuth client's
**Authorized redirect URIs** (section 3): `https://patrickandkaitlyn.com/api/auth/callback`
and `https://www.patrickandkaitlyn.com/api/auth/callback`. The bare domain redirects to the www address (`PUBLIC_URL` in `wrangler.jsonc`), so the
www callback is the one sign-in uses.

## Running it locally

```sh
npm install
printf 'GOOGLE_CLIENT_ID=...\nGOOGLE_CLIENT_SECRET=...\nADMIN_EMAILS=you@gmail.com\n' > .dev.vars
npx wrangler dev --local-upstream localhost:8787   # http://localhost:8787, local D1
# (--local-upstream keeps requests on localhost; without it they carry the custom
# domain's host and get redirected to the live www address)
npm test                # the test suite (Node 22.5+)
```

`.dev.vars` is git-ignored.

## Troubleshooting

- **"isn't on the control panel's list of people who can sign in"**: the Google account
  you picked isn't in `ADMIN_EMAILS` or on the Users page. Check the spelling, then redeploy or wait a minute after editing secrets.
- **Drive sync says "token refresh failed"**: the app is probably still in Testing mode
  (step 3). Publish it, then disconnect and reconnect Drive in Settings.
- **Settings says the Zola refresh failed**: the last good copy stays up. Open the latest
  **Refresh website from Zola** run in the Actions tab for the details. A 401 there means
  `ZOLA_INGEST_SECRET` differs between GitHub and the Worker: re-run **Set Cloudflare
  secrets**.
- **Settings says the daily copy hasn't run in over two days**: GitHub turns off a public
  repo's scheduled workflows after 60 days with no commits (per GitHub's docs). Open
  **Actions → Refresh website from Zola** and click **Enable workflow** if it's offered.
- **`redirect_uri_mismatch` from Google**: the redirect URI in step 3 must match
  `YOUR_URL/api/auth/callback` exactly, including `https://` and with no trailing slash.
- **Secrets set but `config-check` says false**: check that the **Set Cloudflare secrets**
  run finished green and didn't skip any steps (a skipped secret shows a yellow warning).
  The Worker's name in the Cloudflare dashboard must match `"name"` in `wrangler.jsonc`.
  Secrets added under the dashboard's **Settings → Build** section are only for builds,
  and the running Worker never sees them.
- **A merge to `main` never reaches the site**: the Builds page (Workers & Pages → wedding
  → Deployments → Builds) shows no new build after the merge. Check **Settings → Build →
  Branch control**: the production branch must be `main`. Changing it doesn't build
  anything by itself, so retry the latest build or push to `main` afterwards.
- **Pull request builds fail with "missing a `previews` block"**: Cloudflare builds every
  branch but `main` with `wrangler preview`, which needs the `previews` section in
  `wrangler.jsonc`. It points at its own D1 database (`wedding-preview`) so previews never
  touch the real guest list.
