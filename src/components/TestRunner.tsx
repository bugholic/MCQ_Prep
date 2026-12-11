"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Go } from "./App";
import { Button, Modal } from "./ui";
import type { Attempt, QuestionStatus } from "@/lib/types";
import { statusOf } from "@/lib/exam";
import { store, useStore } from "@/lib/store";
import { formatDuration, optionLabel } from "@/lib/util";

const STATUS_STYLE: Record<QuestionStatus, string> = {
  notVisited: "bg-white text-slate-600 border-slate-300",
  notAnswered: "bg-red-500 text-white border-red-500",
  answered: "bg-emerald-500 text-white border-emerald-500",
  marked: "bg-violet-500 text-white border-violet-500",
  answeredMarked: "bg-violet-500 text-white border-violet-500 ring-2 ring-emerald-400 ring-offset-1",
};
const STATUS_LABEL: Record<QuestionStatus, string> = {
  answered: "Answered",
  notAnswered: "Not answered",
  notVisited: "Not visited",
  marked: "Marked for review",
  answeredMarked: "Answered & marked",
};

export default function TestRunner({ go, attemptId }: { go: Go; attemptId: string }) {
  const { attempts } = useStore();
  const stored = attempts.find((a) => a.id === attemptId);
  const [attempt, setAttempt] = useState<Attempt | null>(() => (stored ? structuredClone(stored) : null));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const lastSave = useRef(0);
  const forceSave = useRef(false);
  const latest = useRef(attempt);

  // Persist from an effect (never inside state updaters): immediately after user
  // actions, throttled to every 5 s for timer ticks.
  useEffect(() => {
    latest.current = attempt;
    if (!attempt) return;
    const now = Date.now();
    if (forceSave.current || attempt.submittedAt || now - lastSave.current > 5000) {
      forceSave.current = false;
      lastSave.current = now;
      store.saveAttempt(attempt);
    }
    if (attempt.submittedAt) go({ name: "result", id: attempt.id }, true);
  }, [attempt, go]);

  const mutate = useCallback((fn: (a: Attempt) => Attempt, force = true) => {
    if (force) forceSave.current = true;
    setAttempt((prev) => (!prev || prev.submittedAt ? prev : fn(prev)));
  }, []);

  const submit = useCallback(() => {
    setAttempt((prev) => (!prev || prev.submittedAt ? prev : { ...prev, submittedAt: Date.now() }));
  }, []);

  // Timer: measures wall-clock deltas so background-tab throttling doesn't lose time.
  // Closing the tab pauses the clock; it resumes when the attempt is reopened.
  const running = !!attempt && !attempt.submittedAt;
  useEffect(() => {
    if (!running) return;
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const delta = (now - last) / 1000;
      last = now;
      mutate((a) => {
        const items = a.items.slice();
        const cur = items[a.current];
        if (cur) items[a.current] = { ...cur, timeSpent: cur.timeSpent + delta };
        const elapsed = a.elapsed + delta;
        // Auto-submit when a timed test runs out; the persist effect then routes to results.
        if (a.config.timed && elapsed >= a.config.durationMinutes * 60) {
          return { ...a, elapsed: a.config.durationMinutes * 60, items, submittedAt: Date.now(), autoSubmitted: true };
        }
        return { ...a, elapsed, items };
      }, false);
    }, 1000);
    const flush = () => {
      const a = latest.current;
      if (a && !a.submittedAt) store.saveAttempt(a);
    };
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [running, mutate]);

  const remaining = attempt && attempt.config.timed ? attempt.config.durationMinutes * 60 - attempt.elapsed : null;

  const goTo = useCallback(
    (index: number) =>
      mutate((a) => {
        if (index < 0 || index >= a.items.length) return a;
        const items = a.items.slice();
        items[index] = { ...items[index], visited: true };
        return { ...a, current: index, items };
      }),
    [mutate],
  );

  const select = useCallback(
    (original: number) =>
      mutate((a) => {
        const item = a.items[a.current];
        if (item.locked) return a;
        const q = a.questions[item.questionId];
        const items = a.items.slice();
        items[a.current] = {
          ...item,
          selected: original,
          locked: a.config.instantFeedback && q.answer !== null,
        };
        return { ...a, items };
      }),
    [mutate],
  );

  const clear = () =>
    mutate((a) => {
      const items = a.items.slice();
      if (items[a.current].locked) return a;
      items[a.current] = { ...items[a.current], selected: null };
      return { ...a, items };
    });

  const toggleMark = (andNext: boolean) => {
    if (!attempt) return;
    mutate((a) => {
      const items = a.items.slice();
      items[a.current] = { ...items[a.current], markedForReview: !items[a.current].markedForReview };
      return { ...a, items };
    });
    if (andNext) goTo(attempt.current + 1);
  };

  // Keyboard shortcuts: A–F / 1–6 select, ←/→ navigate, M mark.
  useEffect(() => {
    if (!attempt) return;
    const onKey = (e: KeyboardEvent) => {
      if (confirmOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const item = attempt.items[attempt.current];
      const k = e.key.toLowerCase();
      let display = -1;
      if (/^[a-f]$/.test(k)) display = k.charCodeAt(0) - 97;
      else if (/^[1-6]$/.test(k)) display = Number(k) - 1;
      if (display >= 0 && display < item.optionOrder.length) select(item.optionOrder[display]);
      else if (e.key === "ArrowRight") goTo(attempt.current + 1);
      else if (e.key === "ArrowLeft") goTo(attempt.current - 1);
      else if (k === "m") toggleMark(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!attempt) {
    return (
      <main className="mx-auto max-w-3xl flex-1 p-8 text-center text-slate-500">
        Attempt not found. <Button onClick={() => go({ name: "home" })}>Back</Button>
      </main>
    );
  }

  const item = attempt.items[attempt.current];
  const q = attempt.questions[item.questionId];
  const isLast = attempt.current === attempt.items.length - 1;
  const counts = attempt.items.reduce(
    (acc, it) => {
      acc[statusOf(it)]++;
      return acc;
    },
    { notVisited: 0, notAnswered: 0, answered: 0, marked: 0, answeredMarked: 0 } as Record<QuestionStatus, number>,
  );
  const reveal = item.locked && attempt.config.instantFeedback;
  const { marking } = attempt.config;
  const lowTime = remaining !== null && remaining < 60;

  const palette = (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-slate-600">
        {(Object.keys(STATUS_LABEL) as QuestionStatus[]).map((s) => (
          <div key={s} className="flex items-center gap-1.5">
            <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded border px-1 text-[10px] font-semibold ${STATUS_STYLE[s]}`}>
              {counts[s]}
            </span>
            {STATUS_LABEL[s]}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-7 lg:grid-cols-5 xl:grid-cols-6">
        {attempt.items.map((it, i) => {
          let style = STATUS_STYLE[statusOf(it)];
          if (attempt.config.instantFeedback && it.locked) {
            const correct = it.selected === attempt.questions[it.questionId].answer;
            style = correct ? "bg-emerald-500 text-white border-emerald-500" : "bg-red-500 text-white border-red-500";
          }
          return (
            <button
              key={it.questionId}
              onClick={() => {
                goTo(i);
                setPaletteOpen(false);
              }}
              className={`h-9 rounded-md border text-xs font-semibold tabular-nums transition ${style} ${
                i === attempt.current ? "outline-2 outline-offset-2 outline-indigo-600" : ""
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <button
            onClick={() => {
              store.saveAttempt(attempt);
              go({ name: "home" });
            }}
            className="text-sm text-slate-500 hover:text-slate-800"
            title="Leave — you can resume later"
          >
            ←
          </button>
          <div className="min-w-0 flex-1 truncate font-semibold text-slate-900">{attempt.setTitle}</div>
          <div
            className={`rounded-lg px-3 py-1.5 font-mono text-sm font-semibold tabular-nums ${
              lowTime ? "animate-pulse bg-red-100 text-red-700" : "bg-slate-100 text-slate-800"
            }`}
            title={remaining !== null ? "Time remaining" : "Time elapsed"}
          >
            {remaining !== null ? `⏱ ${formatDuration(remaining)}` : `⏱ ${formatDuration(attempt.elapsed)}`}
          </div>
          <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => setPaletteOpen((o) => !o)}>
            ☰
          </Button>
          <Button size="sm" variant="success" onClick={() => setConfirmOpen(true)}>
            Submit
          </Button>
        </div>
        {remaining !== null && (
          <div className="h-1 bg-slate-100">
            <div
              className={`h-full transition-all ${lowTime ? "bg-red-500" : "bg-indigo-500"}`}
              style={{ width: `${Math.max(0, (remaining / (attempt.config.durationMinutes * 60)) * 100)}%` }}
            />
          </div>
        )}
      </header>

      {paletteOpen && <div className="border-b border-slate-200 bg-white p-4 lg:hidden">{palette}</div>}

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 py-6">
        <main className="min-w-0 flex-1">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-slate-900">
                Question {attempt.current + 1} <span className="font-normal text-slate-400">of {attempt.items.length}</span>
              </span>
              <span className="flex gap-2 text-xs">
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">+{marking.correct}</span>
                {marking.incorrect > 0 && <span className="rounded bg-red-50 px-2 py-0.5 text-red-700">−{marking.incorrect}</span>}
                {q.answer === null && <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-700">no key — ungraded</span>}
              </span>
            </div>

            <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-900">{q.text}</div>

            <div className="mt-6 grid gap-2.5">
              {item.optionOrder.map((orig, di) => {
                const chosen = item.selected === orig;
                let style = chosen ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50";
                let badge = chosen ? "bg-indigo-600 text-white border-indigo-600" : "border-slate-300 text-slate-600";
                if (reveal) {
                  if (orig === q.answer) {
                    style = "border-emerald-500 bg-emerald-50";
                    badge = "bg-emerald-600 text-white border-emerald-600";
                  } else if (chosen) {
                    style = "border-red-400 bg-red-50";
                    badge = "bg-red-500 text-white border-red-500";
                  } else style = "border-slate-200 opacity-70";
                }
                return (
                  <button
                    key={orig}
                    disabled={item.locked}
                    onClick={() => select(orig)}
                    className={`flex items-start gap-3 rounded-lg border p-3.5 text-left text-sm transition ${style} disabled:cursor-default`}
                  >
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${badge}`}>
                      {optionLabel(di)}
                    </span>
                    <span className="pt-0.5 text-slate-800">{q.options[orig]}</span>
                  </button>
                );
              })}
            </div>

            {reveal && (
              <div
                className={`mt-4 rounded-lg p-3 text-sm ${item.selected === q.answer ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}
              >
                <b>{item.selected === q.answer ? "Correct!" : `Incorrect — answer is ${optionLabel(item.optionOrder.indexOf(q.answer!))}.`}</b>
                {q.explanation && <div className="mt-1 whitespace-pre-wrap text-slate-700">{q.explanation}</div>}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button onClick={() => goTo(attempt.current - 1)} disabled={attempt.current === 0}>
              ← Previous
            </Button>
            <Button variant="ghost" onClick={clear} disabled={item.selected === null || item.locked}>
              Clear
            </Button>
            <Button onClick={() => toggleMark(!isLast)} className={item.markedForReview ? "border-violet-400 text-violet-700" : ""}>
              {item.markedForReview ? "Unmark" : "Mark for review"}
              {!isLast && " & next"}
            </Button>
            <div className="flex-1" />
            {isLast ? (
              <Button variant="success" onClick={() => setConfirmOpen(true)}>
                Finish test
              </Button>
            ) : (
              <Button variant="primary" onClick={() => goTo(attempt.current + 1)}>
                {item.selected !== null ? "Save & next →" : "Next →"}
              </Button>
            )}
          </div>
          <p className="mt-3 hidden text-xs text-slate-400 sm:block">Shortcuts: A–F or 1–6 to answer · ← → to move · M to mark for review</p>
        </main>

        <aside className="hidden w-72 shrink-0 lg:block">
          <div className="sticky top-24 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">{palette}</div>
        </aside>
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <h3 className="text-lg font-semibold text-slate-900">Submit test?</h3>
        <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <SummaryRow label="Answered" value={counts.answered + counts.answeredMarked} cls="text-emerald-600" />
          <SummaryRow label="Not answered" value={counts.notAnswered + counts.marked + counts.notVisited} cls="text-red-600" />
          <SummaryRow label="Marked for review" value={counts.marked + counts.answeredMarked} cls="text-violet-600" />
          <SummaryRow label="Not visited" value={counts.notVisited} cls="text-slate-500" />
        </div>
        {remaining !== null && <p className="mt-3 text-xs text-slate-500">{formatDuration(remaining)} still remaining.</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={() => setConfirmOpen(false)}>Keep going</Button>
          <Button variant="success" onClick={submit}>
            Submit
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function SummaryRow({ label, value, cls }: { label: string; value: number; cls: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-xl font-semibold tabular-nums ${cls}`}>{value}</div>
    </div>
  );
}
