import type { Attempt, AttemptQuestion, AttemptResult, Question, QuestionSet, QuestionStatus, TestConfig } from "./types";
import { round2, shuffle, uid } from "./util";

export const DEFAULT_CONFIG: TestConfig = {
  timed: true,
  durationMinutes: 30,
  marking: { correct: 4, incorrect: 1, unattempted: 0 },
  shuffleQuestions: false,
  shuffleOptions: false,
  instantFeedback: false,
  questionLimit: null,
  randomSubset: false,
  onlyKeyed: false,
};

export const MARKING_PRESETS: { label: string; marking: TestConfig["marking"] }[] = [
  { label: "+4 / −1 (JEE/NEET)", marking: { correct: 4, incorrect: 1, unattempted: 0 } },
  { label: "+1 / −0.25", marking: { correct: 1, incorrect: 0.25, unattempted: 0 } },
  { label: "+2 / −0.66 (UPSC)", marking: { correct: 2, incorrect: 0.66, unattempted: 0 } },
  { label: "+1 / 0 (no negative)", marking: { correct: 1, incorrect: 0, unattempted: 0 } },
];

export function createAttempt(set: QuestionSet, config: TestConfig): Attempt {
  let pool = set.questions.filter((q) => q.options.some((o) => o.trim()));
  if (config.onlyKeyed) pool = pool.filter((q) => q.answer !== null);
  if (config.questionLimit && config.questionLimit < pool.length) {
    pool = config.randomSubset
      ? shuffle(pool).slice(0, config.questionLimit).sort((a, b) => set.questions.indexOf(a) - set.questions.indexOf(b))
      : pool.slice(0, config.questionLimit);
  }
  if (config.shuffleQuestions) pool = shuffle(pool);

  const items: AttemptQuestion[] = pool.map((q, i) => {
    const order = q.options.map((_, idx) => idx).filter((idx) => q.options[idx].trim() !== "");
    return {
      questionId: q.id,
      optionOrder: config.shuffleOptions ? shuffle(order) : order,
      selected: null,
      visited: i === 0,
      markedForReview: false,
      timeSpent: 0,
      locked: false,
    };
  });

  const questions: Record<string, Question> = {};
  for (const q of pool) questions[q.id] = structuredClone(q);

  return {
    id: uid(),
    setId: set.id,
    setTitle: set.title,
    config: structuredClone(config),
    startedAt: Date.now(),
    submittedAt: null,
    elapsed: 0,
    current: 0,
    items,
    questions,
  };
}

export function statusOf(item: AttemptQuestion): QuestionStatus {
  const answered = item.selected !== null;
  if (item.markedForReview) return answered ? "answeredMarked" : "marked";
  if (answered) return "answered";
  return item.visited ? "notAnswered" : "notVisited";
}

export type Outcome = "correct" | "incorrect" | "unattempted" | "noKey";

export function outcomeOf(item: AttemptQuestion, q: Question): Outcome {
  if (q.answer === null) return item.selected === null ? "unattempted" : "noKey";
  if (item.selected === null) return "unattempted";
  return item.selected === q.answer ? "correct" : "incorrect";
}

export function evaluate(attempt: Attempt): AttemptResult {
  const { marking } = attempt.config;
  let correct = 0,
    incorrect = 0,
    unattempted = 0,
    noKey = 0,
    keyed = 0;
  for (const item of attempt.items) {
    const q = attempt.questions[item.questionId];
    if (q.answer !== null) keyed++;
    const o = outcomeOf(item, q);
    if (o === "correct") correct++;
    else if (o === "incorrect") incorrect++;
    else if (o === "unattempted") unattempted++;
    else noKey++;
  }
  const total = attempt.items.length;
  const attempted = correct + incorrect + noKey;
  // Unattempted marks only apply to keyed questions (un-keyed ones are ungradable).
  const unattemptedKeyed = attempt.items.filter((i) => i.selected === null && attempt.questions[i.questionId].answer !== null).length;
  const score = round2(correct * marking.correct - incorrect * marking.incorrect + unattemptedKeyed * marking.unattempted);
  const maxScore = round2(keyed * marking.correct);
  return {
    total,
    attempted,
    correct,
    incorrect,
    unattempted,
    noKey,
    score,
    maxScore,
    accuracy: correct + incorrect ? round2((correct / (correct + incorrect)) * 100) : 0,
    percentage: maxScore ? round2((score / maxScore) * 100) : 0,
  };
}
