# MyWylo QR Loyalty MVP

A QR-first, mobile-friendly loyalty application for cafés and small businesses. It includes:

- One permanent QR board per business (`/board/<slug>`).
- First-visit customer registration with name, Indian mobile number and optional birthday.
- Persistent, passwordless customer sessions using a secure, HTTP-only cookie.
- Automatic opening of the existing loyalty card on later visits.
- Automatic generation and timed refresh of a temporary customer stamp QR.
- Staff sign-in and phone-camera QR scanning (`/staff`).
- Atomic stamp approval in PostgreSQL: one temporary token can award at most one stamp.
- Unique customer records per business/mobile number.
- Multi-business data separation and a configurable stamp threshold.

## Important identity limitation

This MVP deliberately does not use customer OTP, PIN or password. A business/mobile-number unique constraint prevents a second customer record using the same Indian mobile number at the same business. If a customer manually signs out or changes devices, they can reopen the card using the registered mobile number only. This recovery is intentionally passwordless and does not verify phone ownership: anyone who knows that number could access the card. Because the number is not verified, it also cannot prove that two different mobile numbers belong to two different people. For valuable rewards, add OTP or a staff-assisted identity check before production.

## Stack

- Next.js App Router + React + TypeScript
- Supabase PostgreSQL and Supabase Auth for staff accounts
- Server-only Supabase service-role access for customer sessions and token issuance
- `html5-qrcode` for the staff phone camera
- `qrcode.react` for customer and café QR displays

## Local setup

Prerequisites: Node.js 20 or newer and a Supabase project.

1. Create a Supabase project.
2. Open **SQL Editor** in Supabase and run the complete contents of `supabase/schema.sql` once. This creates the database tables, uniqueness rules, row-level security, safe registration/token functions and the demo business `MyWylo Demo Café` with slug `demo-cafe`.
3. Copy `.env.example` to `.env.local` and fill in your Supabase project URL, anon key and service-role key.
   - Find these under Supabase Project Settings → API.
   - Keep `SUPABASE_SERVICE_ROLE_KEY` secret. It must never be prefixed with `NEXT_PUBLIC_`, committed to Git or exposed in browser code.
4. Install dependencies and start the app:

   ```bash
   npm install
   npm run dev
   ```

5. Open `http://localhost:3000/board/demo-cafe` to see the permanent café QR board.
6. Scan that QR with a phone (or open `http://localhost:3000/b/demo-cafe`) to register a test customer.
7. Create a staff login in Supabase → Authentication → Users using email/password. Copy its user UUID.
8. Add that user to the demo business by running this SQL in Supabase SQL Editor, replacing the UUID and staff name:

   ```sql
   insert into public.employees (business_id, auth_user_id, full_name, role)
   select id, 'YOUR-AUTH-USER-UUID'::uuid, 'Cafe Manager', 'manager'
   from public.businesses where slug = 'demo-cafe';
   ```

9. Open `http://localhost:3000/staff` on the café owner's or employee's phone, sign in, and scan the temporary QR displayed on the customer's phone.

## Production deployment

Deploy the Next.js app to a host that supports Next.js server routes (for example, Vercel). Configure the three environment variables from `.env.example`. Use an HTTPS custom domain before testing the camera scanner on phones. Generate the printed café QR only after the final public domain is configured; its URL is `https://YOUR-DOMAIN/b/<business-slug>`.

For each new business, insert a row into `public.businesses`. Each business gets its own permanent QR board at `/board/<slug>`. Add an employee login in Supabase Auth, then add the employee UUID to `public.employees` with the same business ID.

## Duplicate and fraud controls included

1. **Duplicate customer IDs:** `unique (business_id, phone_e164)` prevents duplicate profiles for the same mobile number at the same café, even if two registration requests arrive together.
2. **Unique customer IDs:** Every business customer receives a database UUID primary key.
3. **No customer data in QR:** Stamp QR codes contain a cryptographically random, opaque temporary token only.
4. **Token expiry:** Temporary stamp QR codes expire after 60 seconds and refresh automatically while the customer card is open.
5. **Single active token per customer:** Token issuance locks the customer's database row and invalidates earlier unconsumed tokens.
6. **One token, one stamp:** Staff redemption locks the token row, consumes it and inserts a transaction in the same database transaction. The `stamp_transactions.token_id` unique constraint prevents replay/double credit.
7. **Business isolation:** Staff can redeem only tokens for their own business. Composite foreign keys bind tokens and transactions to the correct business/customer pair.
8. **Staff audit:** Each stamp transaction records the employee who scanned it and the timestamp.
9. **Protected server secrets:** The service-role key stays on the server. The browser only receives the public anon key for staff authentication.

## Current MVP boundaries

- The app source is created, but it is not connected to your Supabase project or deployed under `mywylo.com` yet.
- Staff user creation and business setup are done from Supabase for this first MVP; a full owner/admin setup dashboard is a later step.
- The QR scanner requires HTTPS on real phones (localhost is allowed for local testing).
- The café team must verify that an eligible purchase happened before awarding a stamp. MyWylo does not verify PhonePe/UPI/cash payments automatically.
- Reward balance is tracked when the configured stamp threshold is reached. A separate reward-redemption workflow and configurable reward descriptions are the next development phase.
- Add production rate limiting, monitoring, privacy policy/terms, marketing-consent controls, and a stronger recovery option before onboarding paying customers.

## Main URLs

- Home: `/`
- Customer entry: `/b/demo-cafe`
- Printable café QR: `/board/demo-cafe`
- Staff scanner: `/staff`

