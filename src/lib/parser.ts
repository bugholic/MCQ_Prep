import type { Question } from "./types";
import { uid } from "./util";

/* ------------------------------------------------------------------ */
/* Option marker styles                                                */
/* ------------------------------------------------------------------ */

interface MarkerStyle {
  name: string;
  /** Builds a regex that matches the marker for option index i (0-based). Group 1 must not exist; match is the marker. */
  marker: (i: number) => RegExp;
}

const L = (i: number, upper: boolean) => String.fromCharCode((upper ? 65 : 97) + i);

// Order = preference when two styles find the same number of options.
const STYLES: MarkerStyle[] = [
  { name: "(a)", marker: (i) => new RegExp(`(?:^|\\s)\\(${L(i, false)}\\)\\s*`) },
  { name: "(A)", marker: (i) => new RegExp(`(?:^|\\s)\\(${L(i, true)}\\)\\s*`) },
  { name: "(1)", marker: (i) => new RegExp(`(?:^|\\s)\\(${i + 1}\\)\\s*`) },
  { name: "[a]", marker: (i) => new RegExp(`(?:^|\\s)\\[${L(i, false)}\\]\\s*`, "i") },
  { name: "a)", marker: (i) => new RegExp(`(?:^|\\s)${L(i, false)}\\)\\s*`) },
  { name: "A)", marker: (i) => new RegExp(`(?:^|\\s)${L(i, true)}\\)\\s*`) },
  { name: "A.", marker: (i) => new RegExp(`(?:^|\\s)${L(i, true)}\\.\\s+`) },
  { name: "a.", marker: (i) => new RegExp(`(?:^|\\s)${L(i, false)}\\.\\s+`) },
  { name: "1)", marker: (i) => new RegExp(`(?:^|\\s)${i + 1}\\)\\s*`) },
];

interface OptionSplit {
  stem: string;
  options: string[];
}

function splitOptions(block: string): OptionSplit | null {
  let best: { style: MarkerStyle; cuts: { start: number; end: number }[] } | null = null;

  for (const style of STYLES) {
    const cuts: { start: number; end: number }[] = [];
    let pos = 0;
    for (let i = 0; i < 6; i++) {
      const re = style.marker(i);
      const m = re.exec(block.slice(pos));
      if (!m) break;
      const start = pos + m.index;
      cuts.push({ start, end: start + m[0].length });
      pos = start + m[0].length;
    }
    if (cuts.length >= 2 && (!best || cuts.length > best.cuts.length)) best = { style, cuts };
  }
  if (!best) return null;

  const stem = clean(block.slice(0, best.cuts[0].start));
  const options = best.cuts.map((c, i) => clean(block.slice(c.end, i + 1 < best!.cuts.length ? best!.cuts[i + 1].start : undefined), true));
  return { stem, options };
}

function clean(s: string, singleLine = false) {
  const t = s.replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
  return singleLine ? t.replace(/\s*\n\s*/g, " ") : t;
}

/* ------------------------------------------------------------------ */
/* Answer token helpers                                                */
/* ------------------------------------------------------------------ */

/** Converts "B", "b", "(2)", "2" into an option index. */
export function answerTokenToIndex(token: string): number | null {
  const t = token.replace(/[()[\]\s.]/g, "");
  if (/^[a-fA-F]$/.test(t)) return t.toLowerCase().charCodeAt(0) - 97;
  if (/^[1-6]$/.test(t)) return Number(t) - 1;
  return null;
}

const INLINE_ANSWER_RE =
  /(?:^|\n)\s*(?:Correct\s*(?:Answer|Option)|Answer|Ans(?:wer)?|Key)\s*(?:is)?\s*[:.\-–=]?\s*(?:option\s*)?[([]?([a-fA-F1-6])[)\]]?(?=[\s.,;)]|$)/i;
const EXPLANATION_RE = /(?:^|\n)\s*(?:Explanation|Solution|Sol|Hint|Reason)\s*[:.\-–]\s*/i;

/* ------------------------------------------------------------------ */
/* Question splitting                                                  */
/* ------------------------------------------------------------------ */

const Q_PREFIXED = /^Q(?:ues(?:tion)?)?\s*\.?\s*(?:No\.?\s*)?(\d{1,4})\s*[.):\-–]?\s*(.*)$/i;
const Q_PLAIN = /^(\d{1,4})\s*[.):]\s*(.*)$/;
const NOISE = [/^page\s*\d+(\s*(of|\/)\s*\d+)?$/i, /^\d+\s*\/\s*\d+$/, /^-+\s*\d+\s*-+$/];
// Section headings that start a trailing answer-key / explanations block. Singular "Answer:" is
// deliberately excluded: that's an inline per-question answer, not a section.
const ANSWER_KEY_HEADING =
  /^\s*(?:correct\s+answers?(?:\s*key)?|answers?\s*keys?|answers|key\s*to\s*answers|keys?|solutions?\s*key)\s*[:\-–]?\s*(.*)$/i;
const EXPLANATIONS_HEADING =
  /^\s*(?:detailed\s+)?(?:explanations?|solutions?|hints?\s*(?:and|&)\s*solutions?|answers?\s*(?:and|&|with)\s*explanations?)\s*[:\-–]?\s*(.*)$/i;
const ENTRY_START = /^(?:Q(?:ues(?:tion)?)?\.?\s*)?(?:No\.?\s*)?(\d{1,4})\s*[.):\-–]\s*(.*)$/i;

export interface ParseResult {
  questions: Question[];
  keyedFromDocument: number;
  answerKeySectionFound: boolean;
  explanationsAttached: number;
  warnings: string[];
}

export function parseQuestions(raw: string): ParseResult {
  const text = normalize(raw);
  const warnings: string[] = [];

  const lines = text.split("\n").map((l) => l.trim());
  const firstQ = lines.findIndex((l) => Q_PREFIXED.test(l) || Q_PLAIN.test(l));

  // Locate trailing sections. A heading only counts if what follows actually parses as a key /
  // as numbered explanations, so a stray "Solutions" in a question stem doesn't truncate the paper.
  let keyStart = -1;
  let explStart = -1;
  for (let i = Math.max(firstQ + 1, 1); i < lines.length; i++) {
    if (keyStart < 0 && ANSWER_KEY_HEADING.test(lines[i])) {
      const rest = ANSWER_KEY_HEADING.exec(lines[i])![1];
      const until = nextHeading(lines, i + 1);
      if (parseAnswerKey([rest, ...lines.slice(i + 1, until)].join("\n")).size >= 2) keyStart = i;
    }
    if (explStart < 0 && EXPLANATIONS_HEADING.test(lines[i])) {
      const rest = EXPLANATIONS_HEADING.exec(lines[i])![1];
      const following = [rest, ...lines.slice(i + 1, i + 4)].filter(Boolean);
      if (following.length && ENTRY_START.test(following[0])) {
        const entries = parseExplanations([rest, ...lines.slice(i + 1)].join("\n"));
        const questionsBefore = splitBlocks(lines.slice(0, i)).length;
        if (entries.size >= 2 && entries.size >= questionsBefore * 0.5) explStart = i;
      }
    }
  }

  const sectionStarts = [keyStart, explStart].filter((x) => x >= 0);
  const bodyEnd = sectionStarts.length ? Math.min(...sectionStarts) : lines.length;
  const sectionText = (start: number, heading: RegExp) => {
    if (start < 0) return "";
    const end = sectionStarts.filter((x) => x > start).concat(lines.length)[0];
    return [heading.exec(lines[start])![1], ...lines.slice(start + 1, end)].join("\n");
  };
  const keyText = sectionText(keyStart, ANSWER_KEY_HEADING);
  const explText = sectionText(explStart, EXPLANATIONS_HEADING);

  const blocks = splitBlocks(lines.slice(0, bodyEnd));

  const questions: Question[] = [];
  let keyedFromDocument = 0;

  for (const b of blocks) {
    let t = b.lines.join("\n");
    let explanation: string | undefined;
    let answerToken: string | undefined;

    const ex = EXPLANATION_RE.exec(t);
    if (ex) {
      explanation = clean(t.slice(ex.index + ex[0].length));
      t = t.slice(0, ex.index);
    }
    const ans = INLINE_ANSWER_RE.exec(t);
    if (ans) {
      answerToken = ans[1];
      // Anything after the answer line that isn't options is treated as explanation.
      const after = clean(t.slice(ans.index + ans[0].length));
      if (after && !explanation) explanation = after;
      t = t.slice(0, ans.index);
    }

    const split = splitOptions(t);
    if (!split) warnings.push(`Q${b.number}: no options detected`);
    const options = split?.options ?? [];
    let answer: number | null = null;
    if (answerToken) {
      const idx = answerTokenToIndex(answerToken);
      if (idx !== null && idx < Math.max(options.length, 1)) {
        answer = idx;
        keyedFromDocument++;
      }
    }

    questions.push({
      id: uid(),
      number: b.number,
      text: split ? split.stem : clean(t),
      options: options.length ? options : ["", "", "", ""],
      answer,
      explanation: explanation || undefined,
    });
  }

  if (keyText) {
    const key = parseAnswerKey(keyText);
    const applied = applyAnswerKey(questions, key);
    keyedFromDocument += applied.matched;
  }

  let explanationsAttached = 0;
  if (explText) {
    const entries = parseExplanations(explText);
    for (const q of questions) {
      const e = entries.get(q.number);
      if (!e) continue;
      q.explanation = q.explanation ? `${q.explanation}\n${e}` : e;
      explanationsAttached++;
    }
  }

  // Last resort: explanations often end with "Hence, option C is correct."
  for (const q of questions) {
    if (q.answer !== null || !q.explanation) continue;
    const m = EXPLANATION_VERDICT_RE.exec(q.explanation);
    const idx = m ? answerTokenToIndex(m[1] ?? m[2]) : null;
    if (idx !== null && idx < q.options.length) {
      q.answer = idx;
      keyedFromDocument++;
    }
  }

  return { questions, keyedFromDocument, answerKeySectionFound: keyStart >= 0, explanationsAttached, warnings };
}

const EXPLANATION_VERDICT_RE =
  /(?:option|answer|choice)\s*(?:is\s*)?\(?([A-Fa-f1-6])\)?\s*(?:is\s*)?(?:the\s*)?(?:correct|right)|correct\s*(?:answer|option)\s*(?:is\s*)?[:\-]?\s*(?:option\s*)?\(?([A-Fa-f1-6])\)?(?![A-Za-z0-9])/i;

function nextHeading(lines: string[], from: number) {
  for (let i = from; i < lines.length; i++) if (ANSWER_KEY_HEADING.test(lines[i]) || EXPLANATIONS_HEADING.test(lines[i])) return i;
  return lines.length;
}

type Block = { number: number; lines: string[] };

function splitBlocks(body: string[]): Block[] {
  const blocks: Block[] = [];
  let expected: number | null = null;

  const blockComplete = (b: Block) => {
    const t = b.lines.join("\n");
    return (splitOptions(t)?.options.length ?? 0) >= 2 || INLINE_ANSWER_RE.test(t);
  };

  for (const rawLine of body) {
    const line = rawLine.trim();
    if (!line || NOISE.some((r) => r.test(line))) continue;

    const pref = Q_PREFIXED.exec(line);
    const plain = pref ? null : Q_PLAIN.exec(line);
    const m = pref ?? plain;
    const current = blocks[blocks.length - 1];

    if (m) {
      const n = Number(m[1]);
      // Tolerate up to 2 skipped numbers (e.g. image-only questions), but only for "Q5"/"5." style;
      // "5)" must be exact because it collides with "1) 2) 3) 4)" option numbering.
      const closeParen = /^\s*\d+\s*\)/.test(pref ? "" : line);
      const inSequence = expected === null || n === expected || (!closeParen && n > expected && n <= expected + 2);
      // A plain "2." inside an unfinished question is probably a numbered statement, not a new question.
      const allowed = inSequence && (pref !== null || !current || blockComplete(current));
      if (allowed) {
        blocks.push({ number: n, lines: m[2] ? [m[2]] : [] });
        expected = n + 1;
        continue;
      }
    }
    if (current) current.lines.push(line);
  }
  return blocks;
}

/**
 * Splits an "Explanations" section into per-question text. Entries are "1." / "Q1." / "1)" at the
 * start of a line and must be sequential, so numbers inside the working ("2x = 4") don't split it.
 */
export function parseExplanations(raw: string): Map<number, string> {
  const out = new Map<number, string>();
  let current: { n: number; lines: string[] } | null = null;
  const flush = () => {
    if (current) {
      const t = clean(current.lines.join("\n"));
      if (t) out.set(current.n, t);
    }
  };
  for (const rawLine of normalize(raw).split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = ENTRY_START.exec(line);
    if (m && (current === null || Number(m[1]) === current.n + 1)) {
      flush();
      current = { n: Number(m[1]), lines: m[2] ? [m[2]] : [] };
      continue;
    }
    current?.lines.push(line);
  }
  flush();
  return out;
}

/* ------------------------------------------------------------------ */
/* Answer key parsing                                                  */
/* ------------------------------------------------------------------ */

/**
 * Accepts formats like:
 *   1. B   2-C   3) a   Q4: (d)   5 (2)
 *   1-B, 2-C, 3-A
 *   table rows: "1 2 3 4" followed by "B C A D"
 */
export function parseAnswerKey(raw: string): Map<number, string> {
  const text = normalize(raw);
  const map = new Map<number, string>();
  const remaining: string[] = [];

  // Column tables: a line of numbers followed by a line of answer tokens with the same count.
  const lines = text.split("\n").map((l) => l.trim());
  for (let i = 0; i < lines.length; i++) {
    const nums = lines[i].replace(/^(?:Q\.?\s*No\.?|Q|Question|S\.?\s*No\.?)\s*/i, "").split(/[\s|,]+/).filter(Boolean);
    const next = (lines[i + 1] ?? "").replace(/^(?:Ans(?:wer)?s?\.?|Key)\s*[:\-]?\s*/i, "").split(/[\s|,]+/).filter(Boolean);
    if (
      nums.length >= 2 &&
      nums.length === next.length &&
      nums.every((n) => /^\d{1,4}$/.test(n)) &&
      next.every((t) => /^[([]?[a-fA-F1-6][)\]]?$/.test(t))
    ) {
      nums.forEach((n, j) => map.set(Number(n), next[j]));
      i++;
      continue;
    }
    remaining.push(lines[i]);
  }

  const rest = remaining.join("\n");
  const letterRe = /(?:^|[^\w])(?:Q\.?\s*)?(\d{1,4})\s*[.):\-–=]?\s*[([]?([a-fA-F])[)\]]?(?![A-Za-z0-9])/g;
  for (const m of rest.matchAll(letterRe)) {
    if (!map.has(Number(m[1]))) map.set(Number(m[1]), m[2]);
  }
  // Numeric answers ("4. 2", "5 (3)") need an explicit delimiter so "12 3" isn't misread.
  const numRe = /(?:^|[^\w])(?:Q\.?\s*)?(\d{1,4})\s*(?:[.):\-–=]\s*\(?([1-6])\)?|\(([1-6])\))(?![\d.])/g;
  for (const m of rest.matchAll(numRe)) {
    if (!map.has(Number(m[1]))) map.set(Number(m[1]), m[2] ?? m[3]);
  }
  return map;
}

export function applyAnswerKey(questions: Question[], key: Map<number, string>) {
  let matched = 0;
  const unmatched: number[] = [];
  for (const q of questions) {
    const tok = key.get(q.number);
    if (tok === undefined) continue;
    const idx = answerTokenToIndex(tok);
    if (idx !== null && idx < q.options.length) {
      q.answer = idx;
      matched++;
    } else unmatched.push(q.number);
  }
  const numbers = new Set(questions.map((q) => q.number));
  const extra = [...key.keys()].filter((n) => !numbers.has(n));
  return { matched, unmatched, extra, total: key.size };
}

/* ------------------------------------------------------------------ */

function normalize(s: string) {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/ /g, " ")
    .replace(/[•▪●◦]/g, " ");
}
