# Jeri's Choice

Bangladeshi fashion e-commerce storefront. React + Vite frontend, Cloudflare
Pages Functions API, and a free Cloudflare D1 database for products and orders.

## Run locally

```bash
npm install
npm run dev
```

For the full stack locally (Pages Functions + local D1):

```bash
npm run build
npm run db:migrate:local
npm run pages:dev
```

Local admin login needs a `.dev.vars` file (never commit it):

```text
ADMIN_PASSWORD=<choose-a-strong-password>
SESSION_SECRET=<long-random-string>
```

## Deploy on Cloudflare Pages

1. Create a D1 database named `jerischoice-db` in the Cloudflare dashboard
   (Workers & Pages -> D1), or with `wrangler d1 create jerischoice-db`.
2. Put the real `database_id` in `wrangler.toml` (replace
   `REPLACE_WITH_D1_DATABASE_ID`), or bind the database in the Pages project
   settings with binding name `DB`.
3. Apply the schema and seed products:

   ```bash
   wrangler d1 migrations apply jerischoice-db --remote
   ```

4. Create the Pages project from this GitHub repository:
   - Build command: `npm run build`
   - Build output directory: `dist`
5. In the Pages project settings, add encrypted secrets (never commit values):
   - `ADMIN_PASSWORD` - the admin login password, chosen by the owner.
   - `SESSION_SECRET` - a long random string used to sign admin sessions.
6. Deploy, then verify `/api/products` returns the catalog, place a test
   order, and log in at `/#admin`.

## How ordering works

- Products load from `GET /api/products` (falls back to the bundled catalog in
  `src/data.ts` if the API is unavailable).
- Checkout posts to `POST /api/orders`. Prices, discounts, coupon and stock
  are recomputed on the server from D1; client totals are never trusted.
- After ordering, the customer confirms on WhatsApp. Delivery charge and
  stock are confirmed by the seller before any payment is sent.
- Payment methods: Cash on Delivery and bKash (confirm on WhatsApp first).

## Security notes

- There is no client-side admin password. Admin login is server-side only:
  the password is checked against the encrypted `ADMIN_PASSWORD` secret,
  sessions are HMAC-signed HttpOnly Secure SameSite=Strict cookies, and
  login attempts are rate-limited in D1.
- Admin is reachable only via `/#admin`; there is no public Admin link.
- No secret values, tokens or database IDs for production secrets belong in
  this repository. `.env*` files are git-ignored.
- Security headers are set in `public/_headers` (Cloudflare) and
  `vercel.json` (interim Vercel deploy).

## Admin dashboard

Open `/#admin` (no public link). Tabs: Dashboard (sales, orders, collected vs
pending, revenue by payment method, low stock, recent orders, top products),
Orders (search/filter, detail, status, delivery charge, notes), Products
(add/edit/deactivate, stock adjustment), Payments (collected/pending by
method, mark Paid with transaction reference), Settings (WhatsApp, manual
bKash/Nagad numbers, delivery charges, shop address).

## Payments: COD, manual bKash/Nagad, SSLCommerz gateway

Checkout options: Cash on Delivery, bKash (Gateway), Nagad (Gateway),
Card / Online Banking, Manual bKash (Send Money), Manual Nagad (Send Money).
Manual bKash and manual Nagad number is 01748460707 (editable in admin
Settings); the customer confirms on WhatsApp and the admin verifies the
transaction ID and marks the order Paid.

Gateway bKash/Nagad/Card runs through one SSLCommerz merchant account
(hosted checkout, `multi_card_name=bkash` / `nagad` / cards), so separate
direct bKash PG / Nagad PG merchant integrations are not needed now; they can
be added later if separate merchant accounts are opened. The mobile number
above is not a gateway credential.

To activate the gateway, set these encrypted Cloudflare Pages secrets
(never commit values, never paste the store password in chat):

- `SSLCOMMERZ_STORE_ID`
- `SSLCOMMERZ_STORE_PASSWD`
- `SSLCOMMERZ_SANDBOX` - `true` for sandbox, `false` for live
- `APP_URL` - for example `https://jerischoice.pages.dev`
- `PAYMENT_GATEWAY_ENABLED` - `true` to show gateway payment as available

Steps: create an SSLCommerz sandbox merchant account and test with sandbox
credentials (`SSLCOMMERZ_SANDBOX=true`), verify a test payment end to end,
then complete SSLCommerz live onboarding, replace the secrets with live
credentials and set `SSLCOMMERZ_SANDBOX=false`. Until then gateway options
show as unavailable and COD/manual payment keep working. Payment is only
marked Paid after the SSLCommerz Order Validation API confirms the
transaction id, amount and currency against the D1 order.
