// Payment settings the admin edits in the panel: on/off, EUR price, PKR exchange rate, and the methods offered.
// Stored as one JSON row in the settings table; missing fields fall back to DEFAULTS.
const config = require("../config");
const { query } = require("../db");

const LOCAL_METHODS = ["easypaisa", "jazzcash"];
const METHOD_LABELS = { card: "Card (Stripe)", easypaisa: "Easypaisa", jazzcash: "JazzCash" };

const DEFAULTS = {
  enabled: true, // false = nobody can start a new payment ("stop")
  paused_message: "New test bookings are paused at the moment. Please check back later.",
  price_eur_cents: config.priceCents,
  pkr_per_eur: 300, // PKR price = EUR price × this rate, rounded to whole rupees
  methods: {
    card: { enabled: true },
    easypaisa: { enabled: false, account_number: "", account_title: "" },
    jazzcash: { enabled: false, account_number: "", account_title: "" }
  }
};

const clone = (o) => JSON.parse(JSON.stringify(o));

function merge(stored) {
  const s = clone(DEFAULTS);
  if (!stored || typeof stored !== "object") return s;
  for (const k of ["enabled", "paused_message", "price_eur_cents", "pkr_per_eur"]) if (k in stored) s[k] = stored[k];
  for (const m of Object.keys(s.methods)) Object.assign(s.methods[m], stored.methods?.[m] || {});
  return s;
}

async function getPaymentSettings() {
  const { rows } = await query("select value, updated_at from settings where key = 'payments'");
  return { ...merge(rows[0]?.value), updated_at: rows[0]?.updated_at || null };
}

// PKR price in whole rupees for the current EUR price.
const pkrPrice = (s) => Math.round((s.price_eur_cents / 100) * s.pkr_per_eur);

// Checks an edit from the admin panel; returns the clean settings or throws a 400 with a readable message.
function validate(input) {
  const fail = (msg) => { throw Object.assign(new Error(msg), { status: 400 }); };
  const s = merge(input);
  s.enabled = s.enabled === true;
  s.paused_message = String(s.paused_message || "").trim().slice(0, 300) || DEFAULTS.paused_message;

  const price = Number(s.price_eur_cents);
  if (!Number.isInteger(price) || price < 50 || price > 100000) fail("Price must be between €0.50 and €1,000 (Stripe needs at least €0.50).");
  s.price_eur_cents = price;

  const rate = Number(s.pkr_per_eur);
  if (!Number.isFinite(rate) || rate < 1 || rate > 10000) fail("PKR exchange rate must be between 1 and 10,000.");
  s.pkr_per_eur = Math.round(rate * 100) / 100;

  s.methods.card = { enabled: s.methods.card.enabled === true };
  for (const m of LOCAL_METHODS) {
    const v = s.methods[m];
    const number = String(v.account_number || "").trim();
    const title = String(v.account_title || "").trim().slice(0, 80);
    if (number && !/^[0-9+\-\s]{10,16}$/.test(number)) fail(`${METHOD_LABELS[m]}: account number looks wrong (e.g. 0300-1234567).`);
    if (v.enabled === true && (!number || !title)) fail(`${METHOD_LABELS[m]}: add the account number and account title before switching it on.`);
    s.methods[m] = { enabled: v.enabled === true, account_number: number, account_title: title };
  }
  return s;
}

async function savePaymentSettings(input) {
  const s = validate(input);
  delete s.updated_at;
  await query(
    `insert into settings (key, value, updated_at) values ('payments', $1, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify(s)]
  );
  return getPaymentSettings();
}

// What a candidate needs to see: which methods are open and what each costs.
function publicOptions(s) {
  const pkr = pkrPrice(s);
  const methods = [];
  if (s.methods.card.enabled) methods.push({ id: "card", label: METHOD_LABELS.card, amount: s.price_eur_cents / 100, currency: "EUR" });
  for (const m of LOCAL_METHODS) {
    const v = s.methods[m];
    if (v.enabled) methods.push({ id: m, label: METHOD_LABELS[m], amount: pkr, currency: "PKR", account_number: v.account_number, account_title: v.account_title });
  }
  return { enabled: s.enabled && methods.length > 0, paused_message: s.paused_message, methods };
}

module.exports = { LOCAL_METHODS, METHOD_LABELS, getPaymentSettings, savePaymentSettings, publicOptions, pkrPrice };
