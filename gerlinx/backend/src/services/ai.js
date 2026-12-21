// Grading with Gemini. MOCK_GEMINI=true works without an API key.
const config = require("../config");
const { levelOf } = require("./questions");

const CEFR = ["Below A1", "A1", "A2", "B1", "B2", "C1"];
const ALLOWED_MIME = ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav", "audio/aac"];

let client;
function gemini() {
  if (!client) {
    const { GoogleGenAI } = require("@google/genai");
    client = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return client;
}

// Gemini sometimes wraps JSON in ```json fences even in JSON mode.
const parseJson = (text) =>
  JSON.parse(String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));

const clamp25 = (n) => Math.max(0, Math.min(25, Math.round(Number(n) || 0)));

// ------------------------------------------------------------------ grading

// Gemini must answer in exactly this shape (structured output), so the JSON is always complete and parseable.
const SCORE = { type: "integer", minimum: 0, maximum: 25 };
const GRADING_SCHEMA = {
  type: "object",
  properties: {
    grammar_score: SCORE,
    vocabulary_score: SCORE,
    pronunciation_score: SCORE,
    sentence_structure_score: SCORE,
    cefr_level: { type: "string", enum: ["Below A1", "A1", "A2", "B1", "B2", "C1"] },
    answers: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question_number: { type: "integer" },
          transcript: { type: "string" },
          on_topic: { type: "boolean" },
          feedback: { type: "string" }
        },
        required: ["question_number", "transcript", "on_topic", "feedback"]
      }
    },
    strengths: { type: "array", items: { type: "string" } },
    improvements: { type: "array", items: { type: "string" } },
    summary: { type: "string" }
  },
  required: ["grammar_score", "vocabulary_score", "pronunciation_score", "sentence_structure_score",
             "cefr_level", "answers", "strengths", "improvements", "summary"],
  propertyOrdering: ["answers", "grammar_score", "vocabulary_score", "pronunciation_score",
                     "sentence_structure_score", "cefr_level", "strengths", "improvements", "summary"]
};

// Never turn a missing score into a 0: an incomplete answer is an error, and the next model is tried.
function checkGrading(raw, questionCount) {
  const scoreKeys = ["grammar_score", "vocabulary_score", "pronunciation_score", "sentence_structure_score"];
  const bad = scoreKeys.filter((k) => !Number.isFinite(Number(raw?.[k])) || raw[k] === null || raw[k] === "");
  if (bad.length) throw new Error(`Gemini response is missing scores: ${bad.join(", ")}`);
  if (!Array.isArray(raw.answers) || raw.answers.length < questionCount) {
    throw new Error(`Gemini response has ${raw.answers?.length ?? 0} of ${questionCount} answers`);
  }
  return raw;
}

const gradingPrompt = (n) => `You are an official German CEFR oral examiner for GerLinx.de.
Evaluate the candidate's ${n} spoken German responses below. Each audio clip follows the question it answers.
Questions range from A1 to B2 in random order; each is labelled with its level. Listen to the actual audio carefully; do not invent content.

Score strictly out of 100 total points (${config.passMark}/100 is required to PASS):
- grammar_score (0-25): Verb conjugation, cases, word order (Nebensätze), tense accuracy.
- vocabulary_score (0-25): Range, precision, appropriateness for B1/B2 workplace readiness.
- pronunciation_score (0-25): Clarity, German phonetics, word stress, natural fluency.
- sentence_structure_score (0-25): Coherent sentence formation, connectors, completeness of answers.

Each category score reflects ALL ${n} answers together. If an audio clip is silent, English-only, or off-topic,
that answer contributes 0 to every category (i.e. each such answer costs up to 1/${n} of each category).

For every question provide a verbatim transcript of what the candidate actually said (in the original language;
write "[keine Antwort]" if silent) and short feedback in English.

Return ONLY valid JSON matching this schema:
{
  "grammar_score": number,
  "vocabulary_score": number,
  "pronunciation_score": number,
  "sentence_structure_score": number,
  "cefr_level": "Below A1" | "A1" | "A2" | "B1" | "B2" | "C1",
  "answers": [{ "question_number": 1, "transcript": string, "on_topic": boolean, "feedback": string }],
  "strengths": [string],
  "improvements": [string],
  "summary": string
}`;

async function geminiGrade(questions, answers) {
  const parts = [{ text: gradingPrompt(questions.length) }];
  questions.forEach((q, i) => {
    parts.push({ text: `\n--- Frage ${i + 1} (${levelOf(q)}): ${q}\nCandidate's spoken answer:` });
    const mime = String(answers[i].mimeType || "").split(";")[0].trim().toLowerCase();
    if (answers[i].data && ALLOWED_MIME.includes(mime)) {
      parts.push({ inlineData: { mimeType: mime, data: answers[i].data } });
    } else {
      parts.push({ text: "[No audio recorded — treat as silent.]" });
    }
  });
  return generateJsonWithRetry([{ role: "user", parts }], (raw) => checkGrading(raw, questions.length));
}

// A wrong key or a rejected request fails the same way on every try, so stop at once.
const isFatal = (err) => [400, 401, 403, 404].includes(Number(err?.status));

// An overloaded model (503 "high demand") usually stays overloaded for minutes, so on any failure switch to
// the other model straight away instead of waiting on the same one: main, fallback, main, fallback.
// Everything has to finish before nginx gives up on the request (proxy_read_timeout 300s).
async function generateJsonWithRetry(contents, check) {
  const [main, fallback] = [config.geminiModel, config.geminiFallbackModel];
  const plan = fallback && fallback !== main ? [main, fallback, main, fallback] : [main, main, main];
  const deadline = Date.now() + 270000;
  let lastErr;
  for (const [i, model] of plan.entries()) {
    const remaining = deadline - Date.now();
    if (remaining < 20000) break;
    const started = Date.now();
    try {
      const response = await gemini().models.generateContent({
        model,
        contents,
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: GRADING_SCHEMA,
          temperature: 0.2,
          httpOptions: { timeout: Math.min(config.geminiTimeoutMs, remaining) }
        }
      });
      const result = check(parseJson(response.text));
      if (i > 0) console.log(`Gemini: graded with ${model} on try ${i + 1}`);
      return { ...result, _model: model }; // the model that actually graded, for the report
    } catch (err) {
      lastErr = err;
      console.warn(`Gemini ${model} try ${i + 1}/${plan.length} failed after ${Math.round((Date.now() - started) / 1000)}s: ${err?.status || ""} ${err?.message}`);
      if (isFatal(err)) throw err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw lastErr || new Error("Gemini grading timed out");
}

// Test mode: the score scales with how much audio was recorded (Opus compresses silence heavily).
function mockGrade(answers) {
  const ratios = answers.map((a) => {
    const bytes = Math.floor(((a.data || "").length * 3) / 4);
    return Math.max(0, Math.min(1, (bytes - 8000) / 90000));
  });
  const avg = ratios.reduce((s, r) => s + r, 0) / ratios.length;
  const score = () => clamp25(25 * avg * (0.8 + Math.random() * 0.2));
  const [g, v, p, s] = [score(), score(), score(), score()];
  const total = g + v + p + s;
  return {
    grammar_score: g,
    vocabulary_score: v,
    pronunciation_score: p,
    sentence_structure_score: s,
    cefr_level: total >= 85 ? "B2" : total >= 70 ? "B1" : total >= 50 ? "A2" : total >= 20 ? "A1" : "Below A1",
    answers: ratios.map((r, i) => ({
      question_number: i + 1,
      transcript: `[TEST MODE — no real transcription. ~${Math.round(r * 100)}% of answer time used]`,
      on_topic: r > 0.05,
      feedback: "Mock feedback. Set MOCK_GEMINI=false and a GEMINI_API_KEY for real AI grading."
    })),
    strengths: ["(test mode) Recording and upload pipeline works"],
    improvements: ["(test mode) Real feedback appears once Gemini is enabled"],
    summary: "TEST MODE: this score is simulated from recording length, not from your German."
  };
}

// Never trust the model's own sum: clamp every category and compute total + pass on the server.
function normalize(raw, questions) {
  const scores = {
    grammar_score: clamp25(raw.grammar_score),
    vocabulary_score: clamp25(raw.vocabulary_score),
    pronunciation_score: clamp25(raw.pronunciation_score),
    sentence_structure_score: clamp25(raw.sentence_structure_score)
  };
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  const rawAnswers = Array.isArray(raw.answers) ? raw.answers : [];
  const list = (items) => (Array.isArray(items) ? items : []).map(String).slice(0, 6);

  return {
    ...scores,
    total_score: total,
    passed: total >= config.passMark,
    cefr_level: CEFR.includes(raw.cefr_level) ? raw.cefr_level : "Below A1",
    answers: questions.map((question, i) => {
      const a = rawAnswers.find((x) => Number(x?.question_number) === i + 1) || rawAnswers[i] || {};
      return {
        question_number: i + 1,
        level: levelOf(question),
        question,
        transcript: String(a.transcript || "[keine Antwort]").slice(0, 4000),
        on_topic: a.on_topic !== false,
        feedback: String(a.feedback || "").slice(0, 1500)
      };
    }),
    strengths: list(raw.strengths),
    improvements: list(raw.improvements),
    summary: String(raw.summary || "").slice(0, 2000),
    model: config.mockGemini ? "mock" : raw._model || config.geminiModel
  };
}

async function gradeAnswers(questions, answers) {
  const raw = config.mockGemini ? mockGrade(answers) : await geminiGrade(questions, answers);
  return normalize(raw, questions);
}

module.exports = { gradeAnswers };
