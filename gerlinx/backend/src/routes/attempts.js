const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { gradeAnswers } = require("../services/ai");
const { QUESTION_COUNT, levelOf, pickQuestions } = require("../services/questions");
const { sendReportEmail } = require("../services/email");
const { confirmPayment } = require("./payments");

const router = express.Router();
router.use(requireAuth);

// 50 s at 24 kbps is ~150 KB. Some browsers ignore the bitrate, so allow far more,
// while 10 clips still fit the 25 MB request limit (server.js and nginx.conf).
const MAX_CLIP_BASE64 = 2.4 * 1024 * 1024;

router.get("/", async (req, res) => {
  const { rows } = await query(
    `select id, paid, completed, total_score, passed, cefr_level, created_at, completed_at,
            payment_method, payment_status, transaction_ref, review_note, submitted_at, amount_cents, currency
     from exam_attempts where user_id = $1 order by created_at desc`,
    [req.userId]
  );
  res.json({ attempts: rows });
});

// Polled after the Stripe redirect until the attempt is paid.
router.get("/:id", async (req, res) => {
  const { rows } = await query(
    "select id, paid, completed, stripe_session_id from exam_attempts where id = $1 and user_id = $2",
    [req.params.id, req.userId]
  );
  const attempt = rows[0];
  if (!attempt) return res.status(404).json({ error: "Attempt not found." });

  // Don't rely on the webhook alone: ask Stripe directly while the candidate waits.
  let paid = attempt.paid;
  if (!paid) {
    paid = await confirmPayment(attempt.stripe_session_id).catch((err) => {
      console.error("Stripe payment check failed:", err.message);
      return false;
    });
  }
  res.json({ id: attempt.id, paid, completed: attempt.completed });
});

// Returns the questions and their levels. Picked once, so reloading cannot reroll them.
router.post("/:id/start", async (req, res) => {
  const { rows } = await query("select * from exam_attempts where id = $1 and user_id = $2", [req.params.id, req.userId]);
  const attempt = rows[0];
  if (!attempt || !attempt.paid) return res.status(403).json({ error: "Payment not verified." });
  if (attempt.completed) return res.status(400).json({ error: "This attempt was already used." });

  if (Array.isArray(attempt.questions) && attempt.questions.length === QUESTION_COUNT) {
    return res.json({ questions: attempt.questions, levels: attempt.questions.map(levelOf) });
  }
  // Never repeat a question this candidate had in an earlier attempt.
  const { rows: earlier } = await query(
    "select questions from exam_attempts where user_id = $1 and id <> $2 and questions is not null",
    [req.userId, attempt.id]
  );
  const questions = pickQuestions(new Set(earlier.flatMap((r) => r.questions)));
  await query("update exam_attempts set questions = $1, started_at = now() where id = $2", [JSON.stringify(questions), attempt.id]);
  res.json({ questions, levels: questions.map(levelOf) });
});

router.post("/:id/evaluate", async (req, res) => {
  const { answers } = req.body;
  if (!Array.isArray(answers) || answers.length !== QUESTION_COUNT) {
    return res.status(400).json({ error: `Exactly ${QUESTION_COUNT} recordings are required.`, retryable: false });
  }
  if (answers.some((a) => !a || typeof a.data !== "string" || a.data.length > MAX_CLIP_BASE64)) {
    return res.status(400).json({ error: "Invalid or oversized recording.", retryable: false });
  }

  // Lock the attempt atomically so a double submit cannot grade it twice.
  const { rows } = await query(
    // A lock older than 6 minutes is left over from a crash or restart (grading gives up after ~4.5 min).
    `update exam_attempts set grading_locked = true, grading_locked_at = now()
     where id = $1 and user_id = $2 and paid and not completed
       and (not grading_locked or grading_locked_at is null or grading_locked_at < now() - interval '6 minutes')
     returning *`,
    [req.params.id, req.userId]
  );
  const attempt = rows[0];
  if (!attempt) {
    return res.status(403).json({ error: "Invalid, already completed, or currently grading attempt.", retryable: false });
  }
  if (!Array.isArray(attempt.questions) || attempt.questions.length !== QUESTION_COUNT) {
    await query("update exam_attempts set grading_locked = false where id = $1", [attempt.id]);
    return res.status(400).json({ error: "Exam was not started properly.", retryable: false });
  }

  let evaluation;
  try {
    evaluation = await gradeAnswers(attempt.questions, answers);
    await query(
      `update exam_attempts set completed = true, total_score = $1, passed = $2, cefr_level = $3,
              evaluation = $4, completed_at = now()
       where id = $5`,
      [evaluation.total_score, evaluation.passed, evaluation.cefr_level, JSON.stringify(evaluation), attempt.id]
    );
  } catch (err) {
    console.error("Grading failed:", err);
    await query("update exam_attempts set grading_locked = false where id = $1", [attempt.id]);
    return res.status(500).json({ error: "Grading failed. Your recordings are kept — please press Retry.", retryable: true });
  }

  // The result is already saved, so a mail problem must not fail the request.
  const { rows: users } = await query(
    `select email, full_name, to_char(date_of_birth, 'YYYY-MM-DD') as date_of_birth, city, mobile_number,
            'GLX-' || lpad(roll_number::text, 5, '0') as roll_number
     from users where id = $1`,
    [req.userId]
  );
  sendReportEmail(users[0], attempt.id, evaluation).catch((err) => console.error("Report email failed:", err.message));

  res.json(evaluation);
});

module.exports = router;
