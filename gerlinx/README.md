# GerLinx Sprachtest

German speaking test: register → pay (card via Stripe, or Easypaisa / JazzCash verified by the admin; price set in the admin panel) → 10 spoken questions (2 per level A1→B2, random order; 10 s preparation + 50 s answer each, about 11 minutes) → Gemini grades the audio (/100, pass ≥ 70) → result shown to the candidate and emailed to the admin.

## Questions

`backend/src/questions.json` holds 500 questions: 100 for each level (A1, A2, B1, B1+, B2). Each exam takes 2 random questions per level (10 in total) and shuffles their order. A candidate never gets a question they had in an earlier attempt; only after 50 attempts, when a level is used up, can questions repeat.

To change the questions, edit that file (plain JSON: one list of strings per level), then run `docker compose up -d --build`. A question whose wording you change counts as a new question.

## Structure

```
docker-compose.yml        3 containers: frontend, backend, db
.env                      all settings (copy from .env.example)

frontend/                 React (Vite + Tailwind), served by nginx
  nginx.conf              serves the app, forwards /api/* to the backend
  src/App.jsx             app state + which screen is shown
  src/pages/              AuthPage, Dashboard, PaymentWait, Precheck, Exam, Grading, Result,
                          ResetPassword, MockCheckout (test mode)
  src/pages/admin/        admin panel at /admin: AdminApp (login, sidebar, routing), Overview, Results,
                          Transactions, Students, AdminReport (printable), ui.jsx, charts.jsx
  src/lib/api.js          fetch wrapper (login token)
  src/lib/audio.js        microphone, German text-to-speech, recording
  src/components/ui.jsx   Card, Button, Field, Spinner

backend/                  Node.js + Express
  src/server.js           app setup + routes
  src/config.js           reads .env
  src/db.js               Postgres pool, creates tables on start (schema.sql)
  src/auth.js             JWT login tokens
  src/routes/auth.js      register, login, me, forgot/reset password
  src/routes/payments.js  Stripe checkout, webhook, mock payment
  src/routes/attempts.js  list attempts, start exam, evaluate
  src/routes/admin.js     admin panel API (login, stats, transactions, results, CSV, report)
  src/questions.json      the 500 exam questions (100 per level)
  src/services/questions.js  picks 10 questions (2 per level, shuffled), never repeating one for the same candidate
  src/services/ai.js      Gemini grading (or mock)
  src/services/email.js   admin report + reset emails (Gmail)
```

## Run

```bash
cp .env.example .env      # then set POSTGRES_PASSWORD and JWT_SECRET
docker compose up -d --build
```

Open **http://localhost** (port set by `APP_PORT`).

The default `.env` runs in **test mode**, without any API keys:

- `MOCK_STRIPE=true`: fake card checkout page
- `MOCK_GEMINI=true`: a score simulated from how long you spoke, instead of AI grading
- No Gmail set: emails (admin report, reset links) are printed in `docker compose logs backend`

```bash
docker compose ps                    # status
docker compose logs -f backend       # backend logs
docker compose exec db psql -U gerlinx gerlinx   # database shell
docker compose down                  # stop (add -v to delete the database)
```

## Real services

Edit `.env`, then run `docker compose up -d`:

| Feature | Settings |
|---|---|
| AI grading | `MOCK_GEMINI=false`, `GEMINI_API_KEY`, `GEMINI_MODEL` |
| Payments | `MOCK_STRIPE=false`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SITE_URL`: see [Stripe setup](#stripe-setup) |
| Email | `ADMIN_EMAIL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD` |
| Admin panel | `ADMIN_LOGIN_EMAIL`, `ADMIN_PASSWORD`: see [Admin panel](#admin-panel) |

### Admin panel

Set `ADMIN_LOGIN_EMAIL` and `ADMIN_PASSWORD` (at least 12 characters) in `.env`. On every start the backend creates that account (or updates its password) and marks it as admin. Sign in on the **normal login page** with that email and password: admins are sent to **`/admin`**, everyone else to the test. The backend checks the admin flag on every admin request.

To make another registered account an admin: `docker compose exec db psql -U gerlinx gerlinx -c "update users set is_admin = true where email = '...'"`. Registering with an email never makes anyone an admin.

Pages:

- **Overview**: revenue, tests taken, pass rate, students; tests and revenue per day (7 / 30 / 90 days, each chart also as a table); CEFR level distribution; latest results and payments
- **Test results**: search (name, email, mobile, roll number), filter passed / not passed, sort, **Export CSV**; click a row for the report
- **Transactions**: every checkout with amount, payment status, test status and Stripe reference; **Export CSV**
- **Students**: everyone registered with tests taken and best score; click for a profile with all their tests and payments
- **Report** per test: student details (name, roll number, mobile, email, date of birth, city), marks per category, total, pass/fail and CEFR level, examiner remarks and transcripts. **Print / Save as PDF** prints just the report.

Every student gets a fixed roll number (`GLX-00001`, …) on registration; students registered earlier get one on the next start. Payments made before this version have no stored amount and are counted at €1.

### Payments: price, stop / start, Easypaisa & JazzCash

Admin panel → **Payment settings**:

- **Stop payments / Start payments**: while stopped, candidates see your message instead of the pay buttons. Paid tests can still be taken and pending payments can still be approved.
- **Price**: one EUR price (card). Easypaisa / JazzCash cost the EUR price × your **PKR per EUR** rate, rounded to whole rupees. A new price applies to payments started after saving.
- **Methods**: switch card, Easypaisa and JazzCash on or off. Easypaisa / JazzCash need the account number and account title candidates send money to.

Easypaisa / JazzCash are **verified by hand**: the candidate sends the money, then enters the number they paid from, the transaction ID (TID) and optionally a screenshot. The payment appears under **Transactions → Pending** (with a counter in the sidebar, and an email to `ADMIN_EMAIL` if Gmail is set). Check the TID in your Easypaisa / JazzCash account, then **Approve** (the test unlocks at once) or **Reject** with a reason (the candidate sees it and can submit again). The same TID cannot be used twice. Revenue figures add PKR payments in EUR at the rate stored with each payment.

### Stripe setup

Card payments happen on Stripe's own checkout page. The attempt is unlocked when Stripe confirms the payment: by the webhook, or by the backend asking Stripe directly while the candidate waits on the "Confirming your payment" screen.

1. In the Stripe dashboard, switch to **test mode** and copy the secret key (`sk_test_...`).
2. Add a webhook endpoint (Developers → Webhooks):
   - URL: `https://<your-domain>/api/payments/webhook`
   - Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`
   - Copy its signing secret (`whsec_...`).
3. In `.env` set:
   ```
   MOCK_STRIPE=false
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   SITE_URL=https://<your-domain>
   ```
4. Run `docker compose up -d`. If a value is missing or wrong, the backend stops with a message saying which one: check `docker compose logs backend`.
5. Pay with the test card `4242 4242 4242 4242` (any future date, any CVC). The exam should start right after.
6. To take real money, repeat steps 1–4 in **live mode** (`sk_live_...` and the live webhook's own `whsec_...`; test and live webhooks have different secrets).

Testing on your own computer, where Stripe cannot reach the webhook: install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and run `stripe listen --forward-to localhost/api/payments/webhook`. It prints the `whsec_...` to use.

## Server (EC2 / Contabo)

```bash
curl -fsSL https://get.docker.com | sudo sh
git clone <repo> && cd <repo>
cp .env.example .env && nano .env
docker compose up -d --build
```

Open port 80 in the firewall or Security Group. To update: `git pull && docker compose up -d --build`.

**Microphone:** browsers only allow the microphone on `https://` or `localhost`. On `http://<server-ip>` the exam cannot record. For production, put HTTPS in front of port 80 (for example a domain with a load balancer, Cloudflare, or a host-level certificate).

**Backup:** `docker compose exec db pg_dump -U gerlinx gerlinx > backup.sql`
