"use client";

import { useMemo } from "react";
import type { Go } from "./App";
import { Button, Card } from "./ui";
import { store, useStore } from "@/lib/store";
import { evaluate } from "@/lib/exam";
import { formatDuration } from "@/lib/util";

export default function Home({ go }: { go: Go }) {
  const { sets, attempts } = useStore();

  const inProgress = attempts.filter((a) => a.submittedAt === null);
  const finished = useMemo(
    () => attempts.filter((a) => a.submittedAt !== null).sort((a, b) => (b.submittedAt ?? 0) - (a.submittedAt ?? 0)),
    [attempts],
  );

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">MCQ Test Builder</h1>
          <p className="mt-1 text-sm text-slate-500">Turn a question PDF into a timed, auto-graded test. Everything stays in this browser.</p>
        </div>
        <Button variant="primary" onClick={() => go({ name: "import" })}>
          + Import PDF
        </Button>
      </header>

      {inProgress.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">In progress</h2>
          <div className="grid gap-3">
            {inProgress.map((a) => {
              const answered = a.items.filter((i) => i.selected !== null).length;
              return (
                <Card key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50/50 p-4">
                  <div>
                    <div className="font-medium text-slate-900">{a.setTitle}</div>
                    <div className="text-xs text-slate-500">
                      {answered}/{a.items.length} answered · {formatDuration(a.elapsed)} elapsed
                      {a.config.timed && ` of ${a.config.durationMinutes} min`}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => confirm("Discard this attempt?") && store.deleteAttempt(a.id)}>
                      Discard
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => go({ name: "test", id: a.id })}>
                      Resume
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <section className="mb-10">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Question sets</h2>
        {sets.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 border-dashed p-12 text-center">
            <div className="text-4xl">📄</div>
            <div className="font-medium text-slate-800">No question sets yet</div>
            <p className="max-w-sm text-sm text-slate-500">
              Upload a PDF with numbered questions and options (A/B/C/D, (a)…(d) or (1)…(4)). Add the answer key from the same PDF, a separate
              PDF, or pasted text.
            </p>
            <Button variant="primary" onClick={() => go({ name: "import" })}>
              Import your first PDF
            </Button>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {sets.map((s) => {
              const keyed = s.questions.filter((q) => q.answer !== null).length;
              const setAttempts = finished.filter((a) => a.setId === s.id);
              const best = setAttempts.length ? Math.max(...setAttempts.map((a) => evaluate(a).percentage)) : null;
              return (
                <Card key={s.id} className="flex flex-col p-5">
                  <div className="flex-1">
                    <div className="font-semibold text-slate-900">{s.title}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>{s.questions.length} questions</span>
                      <span className={keyed < s.questions.length ? "text-amber-600" : "text-emerald-600"}>
                        {keyed}/{s.questions.length} with answer key
                      </span>
                      <span>{setAttempts.length} attempts</span>
                      {best !== null && <span>best {best}%</span>}
                    </div>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <Button variant="primary" size="sm" onClick={() => go({ name: "config", id: s.id })} disabled={!s.questions.length}>
                      Start test
                    </Button>
                    <Button size="sm" onClick={() => go({ name: "edit", id: s.id })}>
                      Edit / answer key
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      onClick={() => confirm(`Delete "${s.title}" and all its attempts?`) && store.deleteSet(s.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {finished.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Recent results</h2>
          <Card className="divide-y divide-slate-100">
            {finished.slice(0, 15).map((a) => {
              const r = evaluate(a);
              return (
                <button
                  key={a.id}
                  onClick={() => go({ name: "result", id: a.id })}
                  className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-slate-50"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900">{a.setTitle}</div>
                    <div className="text-xs text-slate-500">{new Date(a.submittedAt!).toLocaleString()}</div>
                  </div>
                  <div className="flex items-center gap-4 text-xs tabular-nums">
                    <span className="text-emerald-600">✓ {r.correct}</span>
                    <span className="text-red-600">✗ {r.incorrect}</span>
                    <span className="text-slate-400">– {r.unattempted}</span>
                    <span className="w-24 text-right text-sm font-semibold text-slate-900">
                      {r.score}/{r.maxScore}
                    </span>
                  </div>
                </button>
              );
            })}
          </Card>
        </section>
      )}
    </main>
  );
}
