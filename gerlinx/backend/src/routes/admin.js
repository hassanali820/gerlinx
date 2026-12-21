// Admin panel API (admins only): overview, results, transactions, students and reports.
// Admins sign in on the normal login page; requireAdmin checks users.is_admin.
const express = require("express");
const config = require("../config");
const { query } = require("../db");
const { requireAdmin } = require("../auth");
const { METHOD_LABELS, getPaymentSettings, savePaymentSettings, pkrPrice } = require("../services/settings");
const { sendPaymentReviewEmail } = require("../services/email");

const router = express.Router();

const TZ = "Europe/Berlin";
const ROLL = "'GLX-' || lpad(u.roll_number::text, 5, '0')";
// What the customer actually paid, in its own currency (EUR or PKR); payments made before amounts were stored used the default price.
const AMOUNT = `coalesce(a.amount_cents, ${Number(config.priceCents)})`;
// The same payment's value in EUR, so EUR card payments and PKR transfers can be added up.
const EUR_VALUE = `coalesce(a.amount_eur_cents, case when coalesce(a.currency, 'eur') = 'eur' then a.amount_cents end, ${Number(config.priceCents)})`;
const PAID_AT = "coalesce(a.paid_at, a.submitted_at, a.created_at)";

router.use(requireAdmin);

// ------------------------------------------------------------------ helpers

// Optional ?q= search on name, email, mobile or roll number.
function searchClause(q, params) {
  const term = String(q || "").trim().toLowerCase();
  if (!term) return "";
  params.push(`%${term}%`);
  const p = `$${params.length}`;
  return ` and (lower(u.full_name) like ${p} or lower(u.email) like ${p} or u.mobile_number like ${p} or lower(${ROLL}) like ${p})`;
}

// ?page=&pageSize= → limit/offset (pageSize 10–100, default 25).
function paging(req) {
  const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize) || 25));
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  return { page, pageSize, sql: ` limit ${pageSize} offset ${(page - 1) * pageSize}` };
}

// ?sort=key&dir=asc|desc, only from a fixed list of columns.
function sorting(req, columns, fallback) {
  const col = columns[req.query.sort] || columns[fallback];
  const dir = req.query.dir === "asc" ? "asc" : "desc";
  return ` order by ${col} ${dir} nulls last`;
}

const pageResult = (rows, { page, pageSize }, key) => ({
  [key]: rows.map(({ total_count, ...r }) => r),
  total: Number(rows[0]?.total_count ?? 0), // count(*) is bigint, which pg returns as a string
  page,
  pageSize
});

function sendCsv(res, name, cols, rows) {
  const cell = (v) => {
    if (v instanceof Date) v = v.toLocaleString("de-DE", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" });
    let s = String(v ?? "");
    // Stop Excel from running cell text as a formula; phone numbers like "+92 300 ..." are left alone.
    if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-][\d\s()-]*$/.test(s))) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [cols.map(([h]) => cell(h)).join(","), ...rows.map((r) => cols.map(([, f]) => cell(f(r))).join(","))].join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="gerlinx-${name}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send("﻿" + csv); // BOM so Excel reads umlauts correctly
}

const euros = (cents) => (cents == null ? "" : (cents / 100).toFixed(2).replace(".", ","));

// ------------------------------------------------------------------ overview

router.get("/stats", async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const [{ rows: totals }, { rows: levels }, { rows: daily }, { rows: byMethod }] = await Promise.all([
    query(`
      select
        (select count(*) from users where not is_admin)::int                      as students,
        (select count(*) from users where not is_admin and created_at > now() - interval '7 days')::int as new_students_7d,
        count(*) filter (where a.paid)::int                                       as paid_transactions,
        count(*) filter (where not a.paid and a.payment_status is null)::int     as unpaid_checkouts,
        count(*) filter (where a.payment_status = 'pending')::int                as pending_verifications,
        coalesce(sum(${EUR_VALUE}) filter (where a.paid), 0)::int                 as revenue_cents,
        count(*) filter (where a.completed)::int                                  as tests_taken,
        count(*) filter (where a.paid and not a.completed)::int                   as tests_pending,
        count(*) filter (where a.completed and a.passed)::int                     as passed,
        count(*) filter (where a.completed and not a.passed)::int                 as failed,
        round(avg(a.total_score) filter (where a.completed))::int                 as avg_score,
        count(distinct a.user_id) filter (where a.completed)::int                 as students_tested
      from exam_attempts a`),
    query(`select coalesce(cefr_level, 'Below A1') as level, count(*)::int as count
           from exam_attempts where completed group by 1`),
    query(
      `with days as (
         select generate_series((now() at time zone '${TZ}')::date - ($1::int - 1), (now() at time zone '${TZ}')::date, interval '1 day')::date as day
       )
       select to_char(d.day, 'YYYY-MM-DD') as day,
         (select count(*) from exam_attempts a
            where a.completed and (a.completed_at at time zone '${TZ}')::date = d.day)::int as tests,
         (select count(*) from exam_attempts a
            where a.completed and a.passed and (a.completed_at at time zone '${TZ}')::date = d.day)::int as passed,
         (select coalesce(sum(${EUR_VALUE}), 0) from exam_attempts a
            where a.paid and (${PAID_AT} at time zone '${TZ}')::date = d.day)::int as revenue_cents,
         (select count(*) from exam_attempts a
            where a.paid and (${PAID_AT} at time zone '${TZ}')::date = d.day)::int as payments
       from days d order by d.day`,
      [days]
    ),
    // Revenue per payment method, in each method's own currency and in EUR.
    query(`select coalesce(a.payment_method, 'card') as method, coalesce(a.currency, 'eur') as currency, count(*)::int as count,
                  coalesce(sum(${AMOUNT}), 0)::bigint as amount_cents, coalesce(sum(${EUR_VALUE}), 0)::int as eur_cents
           from exam_attempts a where a.paid group by 1, 2 order by eur_cents desc`)
  ]);
  const order = ["Below A1", "A1", "A2", "B1", "B2", "C1"];
  const cefr = order.map((level) => ({ level, count: levels.find((l) => l.level === level)?.count || 0 }));
  const by_method = byMethod.map((m) => ({ ...m, amount_cents: Number(m.amount_cents), label: METHOD_LABELS[m.method] || m.method }));
  res.json({ ...totals[0], pass_mark: config.passMark, cefr, daily, days, by_method, mock_payments: config.mockStripe, mock_grading: config.mockGemini });
});

// ------------------------------------------------------------------ results

const RESULT_COLUMNS = `a.id, a.completed_at, a.total_score, a.passed, a.cefr_level,
  (a.evaluation->>'grammar_score')::int            as grammar_score,
  (a.evaluation->>'vocabulary_score')::int         as vocabulary_score,
  (a.evaluation->>'pronunciation_score')::int      as pronunciation_score,
  (a.evaluation->>'sentence_structure_score')::int as sentence_structure_score,
  u.id as user_id, u.full_name, u.email, u.mobile_number, u.city, to_char(u.date_of_birth, 'YYYY-MM-DD') as date_of_birth,
  ${ROLL} as roll_number`;

const RESULT_SORT = { date: "a.completed_at", score: "a.total_score", name: "lower(u.full_name)", roll: "u.roll_number" };

function resultsQuery(req) {
  const params = [];
  const filter = req.query.result === "passed" ? " and a.passed" : req.query.result === "failed" ? " and not a.passed" : "";
  const sql = `select ${RESULT_COLUMNS}, count(*) over() as total_count
     from exam_attempts a join users u on u.id = a.user_id
     where a.completed${filter}${searchClause(req.query.q, params)}${sorting(req, RESULT_SORT, "date")}`;
  return [sql, params];
}

router.get("/results", async (req, res) => {
  const [sql, params] = resultsQuery(req);
  const p = paging(req);
  const { rows } = await query(sql + p.sql, params);
  res.json(pageResult(rows, p, "results"));
});

router.get("/results.csv", async (req, res) => {
  const [sql, params] = resultsQuery(req);
  const { rows } = await query(sql, params);
  sendCsv(res, "results", [
    ["Roll number", (r) => r.roll_number], ["Name", (r) => r.full_name], ["Email", (r) => r.email],
    ["Mobile", (r) => r.mobile_number], ["City", (r) => r.city], ["Date of birth", (r) => r.date_of_birth],
    ["Test date", (r) => r.completed_at], ["Grammar /25", (r) => r.grammar_score], ["Vocabulary /25", (r) => r.vocabulary_score],
    ["Pronunciation /25", (r) => r.pronunciation_score], ["Sentence structure /25", (r) => r.sentence_structure_score],
    ["Total /100", (r) => r.total_score], ["CEFR", (r) => r.cefr_level], ["Result", (r) => (r.passed ? "PASSED" : "NOT PASSED")],
    ["Test id", (r) => r.id]
  ], rows);
});

// One test's full report: candidate details, marks, grading and the AI's feedback.
router.get("/results/:id", async (req, res) => {
  const { rows } = await query(
    `select ${RESULT_COLUMNS}, a.started_at, a.paid_at, a.evaluation
     from exam_attempts a join users u on u.id = a.user_id
     where a.id = $1 and a.completed`,
    [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "Result not found." });
  res.json({ report: { ...rows[0], pass_mark: config.passMark } });
});

// ------------------------------------------------------------------ transactions

const TX_SORT = { date: PAID_AT, amount: EUR_VALUE, name: "lower(u.full_name)" };

// ?status= paid | pending | rejected | unpaid (abandoned card checkouts) | "" (all); ?method= card | easypaisa | jazzcash
const TX_STATUS = {
  paid: "a.paid",
  pending: "a.payment_status = 'pending'",
  rejected: "a.payment_status = 'rejected'",
  unpaid: "not a.paid and a.payment_status is null"
};

function transactionsQuery(req) {
  const params = [];
  let where = TX_STATUS[req.query.status] || "true";
  if (["card", "easypaisa", "jazzcash"].includes(req.query.method)) {
    params.push(req.query.method);
    where += ` and coalesce(a.payment_method, 'card') = $${params.length}`;
  }
  // Searching a transaction ID or sender number finds manual payments too.
  const term = String(req.query.q || "").trim().toLowerCase();
  let search = searchClause(req.query.q, params);
  if (term) search = search.replace(/\)$/, ` or lower(coalesce(a.transaction_ref, '')) like $${params.length} or coalesce(a.payer_number, '') like $${params.length})`);
  const sql = `select a.id, a.paid, a.completed, a.created_at, a.paid_at, a.submitted_at, a.reviewed_at, a.stripe_session_id,
            coalesce(a.payment_method, 'card') as payment_method, a.payment_status, a.payer_number, a.transaction_ref, a.review_note,
            exists (select 1 from payment_proofs pp where pp.attempt_id = a.id) as has_proof,
            ${AMOUNT} as amount_cents, coalesce(a.currency, 'eur') as currency, ${EUR_VALUE} as eur_cents,
            u.id as user_id, u.full_name, u.email, u.mobile_number, ${ROLL} as roll_number,
            count(*) over() as total_count, coalesce(sum(case when a.paid then ${EUR_VALUE} end) over(), 0)::int as total_cents
     from exam_attempts a join users u on u.id = a.user_id
     where ${where}${search}${sorting(req, TX_SORT, "date")}`;
  return [sql, params];
}

router.get("/transactions", async (req, res) => {
  const [sql, params] = transactionsQuery(req);
  const p = paging(req);
  const { rows } = await query(sql + p.sql, params);
  const totalCents = rows[0]?.total_cents ?? 0;
  res.json({ ...pageResult(rows.map(({ total_cents, ...r }) => r), p, "transactions"), total_cents: totalCents });
});

router.get("/transactions.csv", async (req, res) => {
  const [sql, params] = transactionsQuery(req);
  const { rows } = await query(sql, params);
  sendCsv(res, "transactions", [
    ["Date", (t) => t.paid_at || t.submitted_at || t.created_at], ["Roll number", (t) => t.roll_number], ["Name", (t) => t.full_name],
    ["Email", (t) => t.email], ["Mobile", (t) => t.mobile_number], ["Method", (t) => METHOD_LABELS[t.payment_method] || t.payment_method],
    ["Amount", (t) => euros(t.amount_cents)], ["Currency", (t) => t.currency.toUpperCase()], ["Value in EUR", (t) => euros(t.eur_cents)],
    ["Payment", (t) => (t.paid ? "Paid" : t.payment_status === "pending" ? "Pending verification" : t.payment_status === "rejected" ? "Rejected" : "Unpaid")],
    ["Test", (t) => (t.completed ? "Taken" : t.paid ? "Not taken yet" : "")],
    ["Reference", (t) => t.transaction_ref || t.stripe_session_id], ["Sent from", (t) => t.payer_number], ["Note", (t) => t.review_note]
  ], rows);
});

// ------------------------------------------------------------------ students

const STUDENT_SORT = {
  registered: "u.created_at", name: "lower(u.full_name)", roll: "u.roll_number",
  tests: "tests", best: "best_score", last: "last_test_at"
};

router.get("/students", async (req, res) => {
  const params = [];
  const having =
    req.query.status === "tested" ? " having count(a.id) filter (where a.completed) > 0"
    : req.query.status === "untested" ? " having count(a.id) filter (where a.completed) = 0"
    : req.query.status === "passed" ? " having coalesce(bool_or(a.passed), false)"
    : "";
  const p = paging(req);
  const { rows } = await query(
    `select u.id, ${ROLL} as roll_number, u.full_name, u.email, u.mobile_number, u.city, u.created_at,
            count(a.id) filter (where a.completed)::int as tests,
            count(a.id) filter (where a.paid)::int      as payments,
            max(a.total_score) filter (where a.completed) as best_score,
            max(a.completed_at)                         as last_test_at,
            coalesce(bool_or(a.passed), false)          as ever_passed,
            count(*) over() as total_count
     from users u left join exam_attempts a on a.user_id = u.id
     where not u.is_admin${searchClause(req.query.q, params)}
     group by u.id${having}${sorting(req, STUDENT_SORT, "registered")}${p.sql}`,
    params
  );
  res.json(pageResult(rows, p, "students"));
});

router.get("/students/:id", async (req, res) => {
  const { rows: users } = await query(
    `select u.id, ${ROLL} as roll_number, u.full_name, u.email, u.mobile_number, u.city,
            to_char(u.date_of_birth, 'YYYY-MM-DD') as date_of_birth, u.created_at
     from users u where u.id = $1`,
    [req.params.id]
  );
  if (!users[0]) return res.status(404).json({ error: "Student not found." });
  const { rows: attempts } = await query(
    `select a.id, a.paid, a.completed, a.created_at, a.paid_at, a.completed_at, a.total_score, a.passed, a.cefr_level,
            coalesce(a.payment_method, 'card') as payment_method, a.payment_status, a.transaction_ref,
            ${AMOUNT} as amount_cents, coalesce(a.currency, 'eur') as currency, case when a.paid then ${EUR_VALUE} end as eur_cents
     from exam_attempts a where a.user_id = $1 order by a.created_at desc`,
    [req.params.id]
  );
  res.json({ student: users[0], attempts, pass_mark: config.passMark });
});

// ------------------------------------------------------------------ manual payments (Easypaisa / JazzCash)

router.get("/payments/:id/proof", async (req, res) => {
  const { rows } = await query("select mime, data from payment_proofs where attempt_id = $1", [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: "No screenshot for this payment." });
  res.setHeader("Content-Type", rows[0].mime);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(rows[0].data);
});

// Approve unlocks the test; reject tells the candidate why. Only a pending payment can be decided, and only once.
async function review(req, res, approve) {
  const note = String(req.body?.note || "").trim().slice(0, 300);
  if (!approve && !note) return res.status(400).json({ error: "Please give a reason, the candidate will see it." });
  const { rows } = await query(
    `update exam_attempts set payment_status = $2, paid = $3, paid_at = case when $3 then now() end,
            review_note = $4, reviewed_at = now()
     where id = $1 and payment_status = 'pending'
     returning user_id, payment_method, transaction_ref`,
    [req.params.id, approve ? "approved" : "rejected", approve, note || null]
  );
  if (!rows[0]) return res.status(409).json({ error: "This payment is no longer pending (it was already approved or rejected)." });
  const a = rows[0];
  const { rows: users } = await query("select full_name, email from users where id = $1", [a.user_id]);
  sendPaymentReviewEmail(users[0], {
    approved: approve, method: METHOD_LABELS[a.payment_method], ref: a.transaction_ref, note, link: config.baseUrl(req) + "/"
  }).catch((err) => console.error("Payment review email failed:", err.message));
  res.json({ ok: true, status: approve ? "approved" : "rejected" });
}

router.post("/payments/:id/approve", (req, res) => review(req, res, true));
router.post("/payments/:id/reject", (req, res) => review(req, res, false));

// ------------------------------------------------------------------ payment settings

const settingsResponse = (s) => ({ settings: s, pkr_price: pkrPrice(s), stripe_mock: config.mockStripe });

router.get("/settings/payments", async (req, res) => {
  res.json(settingsResponse(await getPaymentSettings()));
});

router.put("/settings/payments", async (req, res) => {
  res.json(settingsResponse(await savePaymentSettings(req.body || {})));
});

module.exports = router;
