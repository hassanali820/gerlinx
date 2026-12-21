// Picks the exam questions from questions.json: 2 random questions per level (10 in total), in random order.
// A candidate never gets a question they had in an earlier attempt (until a level is used up).
const BANK = require("../questions.json");

const LEVELS = ["A1", "A2", "B1", "B1+", "B2"];
const PER_LEVEL = 2;
const QUESTION_COUNT = LEVELS.length * PER_LEVEL;

for (const level of LEVELS) {
  if (!Array.isArray(BANK[level]) || BANK[level].length < PER_LEVEL) {
    throw new Error(`questions.json needs at least ${PER_LEVEL} questions for ${level}`);
  }
}

const LEVEL_OF = new Map(LEVELS.flatMap((level) => BANK[level].map((q) => [q, level])));
const levelOf = (question) => LEVEL_OF.get(question) || "";

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// `seen`: Set of question texts this candidate already had.
function pickQuestions(seen = new Set()) {
  const picked = LEVELS.flatMap((level) => {
    const unseen = BANK[level].filter((q) => !seen.has(q));
    const used = BANK[level].filter((q) => seen.has(q));
    // Unseen first; once a level is used up, repeats fill the gap rather than block a paid attempt.
    return [...shuffle(unseen), ...shuffle(used)].slice(0, PER_LEVEL);
  });
  return shuffle(picked);
}

module.exports = { LEVELS, QUESTION_COUNT, levelOf, pickQuestions };
