// JWT helpers + middleware that puts the logged-in user's id on req.userId.
const jwt = require("jsonwebtoken");
const config = require("./config");
const { query } = require("./db");

const signToken = (userId) => jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: "7d" });

const bearer = (req) => (req.headers.authorization || "").replace(/^Bearer\s+/i, "");

function requireAuth(req, res, next) {
  try {
    const payload = jwt.verify(bearer(req), config.jwtSecret);
    if (payload.role) throw new Error("not a candidate token");
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: "Please log in again." });
  }
}

// Same login token as candidates; the admin right is read from the database on every request,
// so removing is_admin takes effect immediately.
function requireAdmin(req, res, next) {
  requireAuth(req, res, async () => {
    try {
      const { rows } = await query("select is_admin from users where id = $1", [req.userId]);
      if (!rows[0]) return res.status(401).json({ error: "Please log in again." });
      if (!rows[0].is_admin) return res.status(403).json({ error: "You do not have access to the admin panel." });
      next();
    } catch (err) {
      next(err);
    }
  });
}

module.exports = { signToken, requireAuth, requireAdmin };
