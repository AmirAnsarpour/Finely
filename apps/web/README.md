# Finely web app

Personal finance in Persian: Next.js 16 and React 19 on Supabase (schema `finely`). Amounts are stored in rial, dates as Gregorian days shown in Jalali.

## Run it

```bash
bun install
cp .env.example .env.local   # fill in the Supabase address and publishable key
bun run dev                  # http://localhost:3000
```

To work without any real data, run the database and the login service in Docker: `deploy/local.yml` says how. It needs `deploy/.env.dev`, a file like the one `deploy/new-env.mjs` writes, with `DB_HOST=db`, `SITE_URL=http://localhost:3000` and `GATEWAY_ADDRESS=:80`. The address for `.env.local` is then `http://localhost:8000`, and the keys are `ANON_KEY` and `SERVICE_KEY`.

Database changes are in `supabase/migrations` and are applied in order. The app also runs before the newest ones are applied: parts that need them say so or stay hidden. Cheques, subcategories, divided purchases and bank messages from a phone need the newest one, `20261226180000_finely_cheques_split_inbox.sql`; profile pictures need `20261227120000_finely_avatars.sql`.

To run all of it on a server of your own, next to an ordinary Postgres and without a Supabase project, see [`SERVER.md`](../../SERVER.md).

## Test it

| Command | What it does | Needs |
|---|---|---|
| `bun run check` | Types and lint | – |
| `bun run test` | Dates, money, bank messages and spreadsheets | – |
| `bun run test:e2e` | Access rules, SQL sums, and the whole app in real browsers | Docker, Chrome |

The browser tests build the app against a throwaway Postgres in Docker (ports 3987–3989) and never touch a real project. Run some of them with `bun run test:e2e people spaces`. Add `--keep` to leave the app running afterwards, or `--no-build` to reuse the last build. Pictures and logs land in `tests/e2e/out`. The timing-sensitive ones (calendar, flicker, sidebar, theme fade) are skipped on CI.

`.github/workflows/web.yml` runs all this on every push that touches `apps/web`.

## Reminders while the site is closed

1. Make a key pair once: `node_modules/.bin/web-push generate-vapid-keys`
2. Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` and `SUPABASE_SECRET_KEY` on the server. Only the first may be public.
3. `vercel.json` calls `/api/push` once a day at 05:30 UTC (09:00 in Tehran). On another host, call it daily with the header `Authorization: Bearer <CRON_SECRET>`.

Without these, reminders still appear while the site is open.

## Bank messages from a phone

`POST /api/sms` with `{ "key", "text" }` puts a bank message in the person's inbox, where it waits for a yes. It needs `SUPABASE_SECRET_KEY` and an address the phone can reach. Settings makes the key and shows the steps for Apple's Shortcuts, separately for iOS 27 and for iOS 26 and earlier. The Android app in [`apps/android`](../android) uses the same address and sets itself up from the same card in settings. An empty `text` only tests the key.

The iPhone steps come from other projects' guides, and have not been tried on a real iPhone yet.

## Without internet, and the lock

- `public/sw.js` keeps the empty frames of the pages and their files, so the app opens without internet after one visit. This needs https (or `localhost`) and a production build. `bun run dev` does not keep them.
- A new transaction made without internet waits in `localStorage` (`lib/outbox.ts`) and is sent when the site is open and the line is back. Its id is made on the device, so sending it twice adds it once. Editing older rows, goals, cheques and the rest still need internet.
- The lock (`lib/lock.ts`) is per device: a PIN of 4 to 8 digits, and a fingerprint or face where there is one. It hides the screen and does not encrypt what is stored. Someone who forgets the PIN signs in again.

## Before real users

Each step works by itself; the site runs without them.

1. **Server key.** Set `SUPABASE_SECRET_KEY`. Limits on login attempts, bank messages from a phone, the error log, the health page, the saved gold and dollar prices and the AI connection need it.
2. **Login limits per visitor.** Supabase counts attempts per address, and sees only this server's. Turn on Authentication → Rate Limits → IP address forwarding, use a key that starts with `sb_secret_` (an older one is not accepted for this), then set `AUTH_FORWARD_IP=1`. On your own server this is already on.
3. **Captcha.** Make a Turnstile widget at Cloudflare. Put its site key in `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, deploy, and then its secret in Supabase under Authentication → Attack Protection. In the other order, nobody can log in until the deploy is done.
4. **Admin and alerts.** Open `/app/health` while logged in and copy the id it shows into `ADMIN_USER_IDS`. That account alone sees the health page and the AI page. Set `ALERT_WEBHOOK_URL` as well: a new error is reported at once, a repeated one at most every three hours.
5. **Uptime.** Point an uptime monitor outside this host at `/api/health`: 200 is fine, 503 means the database does not answer. The site cannot report its own outage.
6. **AI.** The admin connects one service at `/app/insights`, for everybody. The server itself calls the provider, so the provider has to be reachable from it. The daily limits per person and for all together are set on the same page. Changing `SUPABASE_SECRET_KEY` makes the saved key unreadable; enter it again.

### Under load

- Opening a page asks the database for everything at once (`finely_start`) and sends one heartbeat. The transactions page adds its list and sums.
- While the server is overloaded, pages show the last answer kept on the device, with its time, and retry more and more slowly. A new transaction waits on the device and is sent later; any other save says it failed and keeps the form.
- Slow queries are ended after 4 to 6 seconds. One person can write 600 rows a minute and keep 60,000 transactions. Reads are limited by time and size, not by number.

## Privacy

- A recognised bank message is read in the browser and not sent anywhere. Any other sentence pasted there goes to the AI service of the site, if one is connected, when they press the button.
- The Android app sees every new SMS once its owner allows it. It decides on the phone, and sends only messages that look like a bank transaction, never one-time passwords.
- A message that arrives through `/api/sms` is read on the server and its text is not stored. Amount, day, last four digits and balance are kept. The key is stored only as a hash and can only add messages.
- A spreadsheet to import is read in the browser. Only the rows the person confirms are saved.
- The AI key is encrypted with a secret that is not in the database, and never sent to a browser, not even the admin's. A browser can only name one of a few fixed tasks (`lib/ai-server.ts`); the server writes the request from the person's own records and passes on only the expected answer. Analysis and chat are for the admin alone. Notes are sent for guessing a category, names of debts and goals never. How often it is used is counted, not what was asked. Everybody can turn the helpers off in the settings.
- Row level security decides who sees a row. Members of a shared budget see its expenses, never each other's own transactions.
- The last answer of the database is kept in `localStorage` for when the server is away, and so are transactions that wait to be sent. Signing out removes both, and the lock; it warns first if something was not sent.
- The error log holds a code, a page and a message without quoted text or numbers. `/privacy` tells users all this; change it when the behaviour changes.
- Deleting an account removes everything in `finely`. The login itself stays only if another app in the same Supabase project uses it, and the page says so.
