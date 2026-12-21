const isTrue = (v) => /^(1|true|yes)$/i.test(String(v || "").trim());

const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  siteUrl: (process.env.SITE_URL || "").replace(/\/$/, ""),

  passMark: 70,
  priceCents: 100, // €1.00

  mockStripe: isTrue(process.env.MOCK_STRIPE),
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,

  mockGemini: isTrue(process.env.MOCK_GEMINI),
  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL ?? "gemini-3.5-flash",
  geminiTimeoutMs: Number(process.env.GEMINI_TIMEOUT_MS || 90000),

  adminEmail: process.env.ADMIN_EMAIL,
  // Admin account kept in sync on every start (see services/admin-account.js). Both empty = no admin from .env.
  adminLoginEmail: String(process.env.ADMIN_LOGIN_EMAIL || "").trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || "",
  gmailUser: process.env.GMAIL_USER,
  gmailAppPassword: process.env.GMAIL_APP_PASSWORD
};

if (!config.databaseUrl) throw new Error("DATABASE_URL is not set");
if (!config.jwtSecret) throw new Error("JWT_SECRET is not set");
if (!config.mockStripe) {
  if (!/^(sk|rk)_/.test(config.stripeSecretKey || "")) {
    throw new Error("MOCK_STRIPE=false needs STRIPE_SECRET_KEY: your Stripe secret key (sk_live_... or sk_test_...)");
  }
  if (!/^whsec_/.test(config.stripeWebhookSecret || "")) {
    throw new Error("MOCK_STRIPE=false needs STRIPE_WEBHOOK_SECRET: the webhook signing secret (whsec_...)");
  }
}

// Public URL of the site, used in Stripe redirects and email links.
config.baseUrl = (req) => config.siteUrl || req.headers.origin || `${req.protocol}://${req.get("host")}`;

module.exports = config;
