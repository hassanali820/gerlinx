const crypto = require("crypto");
const express = require("express");
const config = require("../config");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { LOCAL_METHODS, METHOD_LABELS, getPaymentSettings, publicOptions, pkrPrice } = require("../services/settings");
const { sendManualPaymentAdminEmail } = require("../services/email");

const router = express.Router();

let stripeClient;
const stripe = () => (stripeClient ||= new (require("stripe"))(config.stripeSecretKey));

// Which payment methods are open right now and what each costs (set by the admin).
router.get("/options", requireAuth, async (req, res) => {
  res.json(publicOptions(await getPaymentSettings()));
});

// Creates an unpaid card attempt and returns the checkout URL (Stripe, or the fake page in mock mode).
router.post("/checkout", requireAuth, async (req, res) => {
  const { rows: users } = await query("select email from users where id = $1", [req.userId]);
  if (!users[0]) return res.status(401).json({ error: "Please log in again." });
  const settings = await getPaymentSettings();
  if (!settings.enabled) return res.status(403).json({ error: settings.paused_message });
  if (!settings.methods.card.enabled) return res.status(403).json({ error: "Card payment is not available at the moment." });
  const price = settings.price_eur_cents;

  const { rows } = await query(
    `insert into exam_attempts (user_id, payment_method, amount_cents, currency, amount_eur_cents)
     values ($1, 'card', $2, 'eur', $2) returning id`,
    [req.userId, price]
  );
  const attemptId = rows[0].id;
  const base = config.baseUrl(req);

  if (config.mockStripe) {
    const sessionId = `mock_${crypto.randomBytes(18).toString("hex")}`;
    await query("update exam_attempts set stripe_session_id = $1 where id = $2", [sessionId, attemptId]);
    return res.json({ url: `${base}/mock-checkout?attemptId=${attemptId}&session=${sessionId}` });
  }

  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    customer_email: users[0].email,
    line_items: [
      {
        price_data: {
          currency: "eur",
          unit_amount: price,
          product_data: {
            name: "GerLinx German Oral Proficiency Test (10 Questions)",
            description: `AI-evaluated German speaking assessment (Pass mark: ${config.passMark}/100)`
          }
        },
        quantity: 1
      }
    ],
    metadata: { attemptId, userId: req.userId },
    client_reference_id: attemptId,
    success_url: `${base}/?payment=success&attemptId=${attemptId}`,
    cancel_url: `${base}/?payment=cancelled`
  });
  await query("update exam_attempts set stripe_session_id = $1 where id = $2", [session.id, attemptId]);
  res.json({ url: session.url });
});

// Test mode only: the fake checkout page calls this to mark the attempt as paid.
router.post("/mock-pay", requireAuth, async (req, res) => {
  if (!config.mockStripe) return res.status(404).json({ error: "Not found" });
  const { rowCount } = await query(
    `update exam_attempts set paid = true, paid_at = coalesce(paid_at, now())
     where id = $1 and user_id = $2 and stripe_session_id = $3`,
    [req.body.attemptId, req.userId, req.body.session]
  );
  if (!rowCount) return res.status(400).json({ error: "Invalid payment session." });
  res.json({ redirect: `/?payment=success&attemptId=${req.body.attemptId}` });
});

// ------------------------------------------------------------------ Easypaisa / JazzCash (manual)

// The candidate has sent money to our Easypaisa / JazzCash account and reports the transaction.
// The attempt stays locked (paid = false, payment_status = 'pending') until an admin approves it.
const PROOF_TYPES = { "image/png": true, "image/jpeg": true, "image/webp": true };
const MAX_PROOF_BYTES = 3 * 1024 * 1024;

router.post("/manual", requireAuth, async (req, res) => {
  const method = String(req.body.method || "");
  const payerNumber = String(req.body.payer_number || "").trim();
  const ref = String(req.body.transaction_ref || "").trim();
  if (!LOCAL_METHODS.includes(method)) return res.status(400).json({ error: "Unknown payment method." });
  if (!/^[0-9+\-\s]{10,16}$/.test(payerNumber)) return res.status(400).json({ error: "Please enter the mobile number you paid from (e.g. 0300-1234567)." });
  if (!/^[A-Za-z0-9-]{6,30}$/.test(ref)) return res.status(400).json({ error: "Please enter the transaction ID (TID) from your payment SMS." });

  // Optional screenshot as a data URL: data:image/png;base64,....
  let proof = null;
  if (req.body.proof) {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.proof));
    if (!m || !PROOF_TYPES[m[1]]) return res.status(400).json({ error: "The screenshot must be a PNG, JPG or WebP image." });
    const data = Buffer.from(m[2], "base64");
    if (data.length > MAX_PROOF_BYTES) return res.status(400).json({ error: "The screenshot is too large (max 3 MB)." });
    proof = { mime: m[1], data };
  }

  const settings = await getPaymentSettings();
  if (!settings.enabled) return res.status(403).json({ error: settings.paused_message });
  if (!settings.methods[method]?.enabled) return res.status(403).json({ error: `${METHOD_LABELS[method]} is not available at the moment.` });

  const { rows: pending } = await query(
    "select count(*)::int as n from exam_attempts where user_id = $1 and payment_status = 'pending'",
    [req.userId]
  );
  if (pending[0].n >= 2) return res.status(429).json({ error: "You already have payments waiting for verification. Please wait for them to be checked." });

  const pkr = pkrPrice(settings);
  let attemptId;
  try {
    const { rows } = await query(
      `insert into exam_attempts (user_id, payment_method, payment_status, amount_cents, currency, amount_eur_cents,
                                  payer_number, transaction_ref, submitted_at)
       values ($1, $2, 'pending', $3, 'pkr', $4, $5, $6, now()) returning id`,
      [req.userId, method, pkr * 100, settings.price_eur_cents, payerNumber, ref]
    );
    attemptId = rows[0].id;
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "This transaction ID has already been submitted." });
    throw err;
  }
  if (proof) await query("insert into payment_proofs (attempt_id, mime, data) values ($1, $2, $3)", [attemptId, proof.mime, proof.data]);

  const { rows: users } = await query("select full_name, email, mobile_number from users where id = $1", [req.userId]);
  sendManualPaymentAdminEmail(users[0], { method: METHOD_LABELS[method], amount: `PKR ${pkr}`, payerNumber, ref }).catch((err) =>
    console.error("Payment notification email failed:", err.message)
  );
  res.status(201).json({ id: attemptId, status: "pending" });
});

// Marks the attempt as paid if this Checkout Session has been paid. Returns true if it is now paid.
async function markPaid(session) {
  if (session.payment_status !== "paid" || !session.metadata?.attemptId) return false;
  const { rowCount } = await query(
    `update exam_attempts set paid = true, paid_at = coalesce(paid_at, now()), amount_cents = $3, currency = $4,
            amount_eur_cents = case when $4 = 'eur' then $3 else amount_eur_cents end
     where id = $1 and stripe_session_id = $2`,
    [session.metadata.attemptId, session.id, session.amount_total ?? config.priceCents, session.currency || "eur"]
  );
  return rowCount > 0;
}

// Asks Stripe directly whether a checkout was paid, for when the webhook is late or misconfigured.
async function confirmPayment(stripeSessionId) {
  if (config.mockStripe || !String(stripeSessionId || "").startsWith("cs_")) return false;
  return markPaid(await stripe().checkout.sessions.retrieve(stripeSessionId));
}

// Stripe webhook: unlocks the attempt once Stripe confirms the payment.
async function webhook(req, res) {
  if (config.mockStripe) return res.status(404).end();
  let event;
  try {
    event = stripe().webhooks.constructEvent(req.body, req.headers["stripe-signature"], config.stripeWebhookSecret);
  } catch (err) {
    return res.status(400).send(`Webhook error: ${err.message}`);
  }
  if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) {
    await markPaid(event.data.object);
  }
  res.json({ received: true });
}

module.exports = { router, webhook, confirmPayment };
