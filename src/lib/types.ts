export interface Question {
  id: string;
  /** Number as printed in the source PDF; used to match answer keys. */
  number: number;
  text: string;
  options: string[];
  /** Index into `options`, or null when no key is available. */
  answer: number | null;
  explanation?: string;
}

export interface QuestionSet {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  questions: Question[];
}

export interface MarkingScheme {
  correct: number;
  incorrect: number; // stored as a positive number, subtracted
  unattempted: number; // usually 0, can be negative
}

export interface TestConfig {
  timed: boolean;
  durationMinutes: number;
  marking: MarkingScheme;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  /** Show correct/incorrect right after answering each question. */
  instantFeedback: boolean;
  /** Restrict to a subset; null = all questions. */
  questionLimit: number | null;
  /** Pick the subset randomly instead of from the start. */
  randomSubset: boolean;
  /** Only questions that have an answer key. */
  onlyKeyed: boolean;
}

export type QuestionStatus = "notVisited" | "notAnswered" | "answered" | "marked" | "answeredMarked";

export interface AttemptQuestion {
  questionId: string;
  /** optionOrder[displayIndex] = original option index */
  optionOrder: number[];
  /** Selected original option index. */
  selected: number | null;
  visited: boolean;
  markedForReview: boolean;
  /** Seconds spent on this question. */
  timeSpent: number;
  /** Locked when instant feedback has revealed the answer. */
  locked: boolean;
}

export interface Attempt {
  id: string;
  setId: string;
  setTitle: string;
  config: TestConfig;
  startedAt: number;
  submittedAt: number | null;
  /** Seconds elapsed (accumulated, survives reloads). */
  elapsed: number;
  current: number;
  items: AttemptQuestion[];
  /** Snapshot of questions at start so later edits don't corrupt results. */
  questions: Record<string, Question>;
  autoSubmitted?: boolean;
}

export interface AttemptResult {
  total: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  noKey: number;
  score: number;
  maxScore: number;
  accuracy: number; // correct / attempted(keyed)
  percentage: number;
}
