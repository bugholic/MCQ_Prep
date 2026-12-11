"use client";

import { useMemo, useState } from "react";
import type { Go } from "./App";
import { Button, Card, Stat } from "./ui";
import { createAttempt, evaluate, outcomeOf, type Outcome } from "@/lib/exam";
import { store, useStore } from "@/lib/store";
import { formatDuration, optionLabel } from "@/lib/util";

type Filter = "all" | Outcome | "marked";

const OUTCOME_META: Record<Outcome, { label: string; cls: string; dot: string }> = {
  correct: { label: "Correct", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  incorrect: { label: "Incorrect", cls: "bg-red-50 text-red-700 border-red-200", dot: "bg-red-500" },
  unattempted: { label: "Not attempted", cls: "bg-slate-50 text-slate-600 border-slate-200", dot: "bg-slate-300" },
  noKey: { label: "No answer key", cls: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-400" },
};

export default function ResultView({ go, attemptId }: { go: Go; attemptId: string }) {
  const { attempts, sets } = useStore();
  const attempt = attempts.find((a) => a.id === attemptId);
  const [filter, setFilter] = useState<Filter>("all");

  const rows = useMemo(
    () =>
      attempt?.items.map((item, i) => {
        const q = attempt.questions[item.questionId];
        return { i, item, q, outcome: outcomeOf(item, q) };
      }) ?? [],
    [attempt],
  );

  if (!attempt) {
    return (
      <main className="mx-auto max-w-3xl flex-1 p-8 text-center text-slate-500">
        Result not found. <Button onClick={() => go({ name: "home" })}>Back</Button>
      </main>
    );
  }
  if (!attempt.submittedAt) {
    return (
      <main className="mx-auto max-w-3xl flex-1 p-8 text-center text-slate-500">
        This attempt is still in progress. <Button onClick={() => go({ name: "test", id: attempt.id }, true)}>Resume</Button>
      </main>
    );
  }

  const r = evaluate(attempt);
  const m = attempt.config.marking;
  const set = sets.find((s) => s.id === attempt.setId);
  const visible = rows.filter((row) => (filter === "all" ? true : filter === "marked" ? row.item.markedForReview : row.outcome === filter));
  const avgTime = r.attempted ? rows.filter((x) => x.item.selected !== null).reduce((s, x) => s + x.item.timeSpent, 0) / r.attempted : 0;

  const retake = (onlyMistakes: boolean) => {
    if (!set) return;
    const ids = new Set(rows.filter((x) => x.outcome === "incorrect" || x.outcome === "unattempted").map((x) => x.q.id));
    const source = onlyMistakes ? { ...set, questions: set.questions.filter((q) => ids.has(q.id)) } : set;
    if (!source.questions.length) return;
    const cfg = onlyMistakes
      ? { ...attempt.config, questionLimit: null, durationMinutes: Math.max(1, Math.ceil((attempt.config.durationMinutes * source.questions.length) / attempt.items.length)) }
      : attempt.config;
    const next = createAttempt(source, cfg);
    store.saveAttempt(next);
    go({ name: "test", id: next.id });
  };

  const pct = (n: number) => (r.total ? (n / r.total) * 100 : 0);
  const mistakes = r.incorrect + r.unattempted;

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <button onClick={() => go({ name: "home" })} className="mb-4 text-sm text-slate-500 hover:text-slate-800">
        ← Home
      </button>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{attempt.setTitle}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Submitted {new Date(attempt.submittedAt).toLocaleString()}
            {attempt.autoSubmitted && " · auto-submitted when time ran out"} · marking +{m.correct} / −{m.incorrect}
            {m.unattempted ? ` / ${m.unattempted} unattempted` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {set && mistakes > 0 && <Button onClick={() => retake(true)}>Practice {mistakes} missed</Button>}
          {set && (
            <Button variant="primary" onClick={() => retake(false)}>
              Retake
            </Button>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <Card className="flex flex-col justify-center bg-indigo-600 p-5 text-white">
          <div className="text-xs font-medium uppercase tracking-wide text-indigo-200">Score</div>
          <div className="mt-1 text-4xl font-semibold tabular-nums">
            {r.score}
            <span className="text-xl text-indigo-200"> / {r.maxScore}</span>
          </div>
          <div className="mt-1 text-sm text-indigo-100">{r.percentage}%</div>
        </Card>
        <Stat label="Accuracy" value={`${r.accuracy}%`} tone="indigo" sub="correct ÷ graded attempts" />
        <Stat label="Time taken" value={formatDuration(attempt.elapsed)} sub={attempt.config.timed ? `of ${attempt.config.durationMinutes} min` : "untimed"} />
        <Stat label="Avg / question" value={formatDuration(avgTime)} sub="on attempted" />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Attempted" value={`${r.attempted}/${r.total}`} />
        <Stat label="Correct" value={r.correct} tone="green" sub={`+${(r.correct * m.correct).toFixed(2).replace(/\.00$/, "")} marks`} />
        <Stat label="Incorrect" value={r.incorrect} tone="red" sub={m.incorrect ? `−${(r.incorrect * m.incorrect).toFixed(2).replace(/\.00$/, "")} marks` : "no penalty"} />
        <Stat label="Not attempted" value={r.unattempted} tone="gray" sub={r.noKey ? `${r.noKey} answered without key` : undefined} />
      </div>

      <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-slate-100">
        <div className="bg-emerald-500" style={{ width: `${pct(r.correct)}%` }} title={`Correct ${r.correct}`} />
        <div className="bg-red-500" style={{ width: `${pct(r.incorrect)}%` }} title={`Incorrect ${r.incorrect}`} />
        <div className="bg-amber-400" style={{ width: `${pct(r.noKey)}%` }} title={`No key ${r.noKey}`} />
      </div>

      <section className="mt-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Review</h2>
          <div className="flex flex-wrap rounded-lg bg-slate-100 p-0.5 text-xs">
            {(
              [
                ["all", `All ${r.total}`],
                ["correct", `Correct ${r.correct}`],
                ["incorrect", `Incorrect ${r.incorrect}`],
                ["unattempted", `Not attempted ${r.unattempted}`],
                ...(r.noKey ? ([["noKey", `No key ${r.noKey}`]] as const) : []),
                ["marked", `Marked ${rows.filter((x) => x.item.markedForReview).length}`],
              ] as [Filter, string][]
            ).map(([f, label]) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-md px-3 py-1 font-medium ${filter === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Compact map of every question */}
        <div className="mb-6 flex flex-wrap gap-1.5">
          {rows.map((row) => (
            <a
              key={row.i}
              href={`#q-${row.i}`}
              onClick={(e) => {
                e.preventDefault();
                setFilter("all");
                requestAnimationFrame(() => document.getElementById(`q-${row.i}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
              }}
              className={`flex h-8 w-8 items-center justify-center rounded-md text-xs font-semibold tabular-nums text-white ${OUTCOME_META[row.outcome].dot} ${
                row.outcome === "unattempted" ? "text-slate-700!" : ""
              }`}
              title={OUTCOME_META[row.outcome].label}
            >
              {row.i + 1}
            </a>
          ))}
        </div>

        <div className="grid gap-4">
          {visible.map(({ i, item, q, outcome }) => {
            const meta = OUTCOME_META[outcome];
            const delta = outcome === "correct" ? m.correct : outcome === "incorrect" ? -m.incorrect : outcome === "unattempted" && q.answer !== null ? m.unattempted : 0;
            return (
              <Card key={i} className="scroll-mt-24 p-5">
                <div id={`q-${i}`} className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900">Q{i + 1}</span>
                  <span className={`rounded-full border px-2 py-0.5 font-medium ${meta.cls}`}>{meta.label}</span>
                  {item.markedForReview && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-700">marked</span>}
                  <span className="ml-auto flex gap-3 text-slate-500 tabular-nums">
                    <span>⏱ {formatDuration(item.timeSpent)}</span>
                    <span className={delta > 0 ? "text-emerald-600" : delta < 0 ? "text-red-600" : ""}>
                      {delta > 0 ? `+${delta}` : delta}
                    </span>
                  </span>
                </div>
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900">{q.text}</div>
                <div className="mt-3 grid gap-1.5">
                  {item.optionOrder.map((orig, di) => {
                    const isAnswer = q.answer === orig;
                    const isPicked = item.selected === orig;
                    const style = isAnswer
                      ? "border-emerald-300 bg-emerald-50"
                      : isPicked
                        ? "border-red-300 bg-red-50"
                        : "border-slate-100";
                    return (
                      <div key={orig} className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm ${style}`}>
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                            isAnswer ? "bg-emerald-600 text-white" : isPicked ? "bg-red-500 text-white" : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {optionLabel(di)}
                        </span>
                        <span className="flex-1 text-slate-800">{q.options[orig]}</span>
                        {isPicked && <span className="text-xs font-medium text-slate-500">your answer</span>}
                        {isAnswer && <span className="text-xs font-medium text-emerald-700">✓ correct</span>}
                      </div>
                    );
                  })}
                </div>
                {q.explanation && (
                  <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                    <span className="font-medium">Explanation: </span>
                    <span className="whitespace-pre-wrap">{q.explanation}</span>
                  </div>
                )}
              </Card>
            );
          })}
          {visible.length === 0 && <div className="py-10 text-center text-sm text-slate-400">No questions in this filter.</div>}
        </div>
      </section>
    </main>
  );
}
