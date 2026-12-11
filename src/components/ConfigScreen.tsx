"use client";

import { useState } from "react";
import type { Go } from "./App";
import { Button, Card, NumberField, Toggle } from "./ui";
import type { TestConfig } from "@/lib/types";
import { DEFAULT_CONFIG, MARKING_PRESETS, createAttempt } from "@/lib/exam";
import { store, useStore } from "@/lib/store";

const DURATION_PRESETS = [10, 15, 30, 45, 60, 90, 120, 180];

export default function ConfigScreen({ go, setId }: { go: Go; setId: string }) {
  const { sets } = useStore();
  const set = sets.find((s) => s.id === setId);
  const [cfg, setCfg] = useState<TestConfig>(() => ({ ...DEFAULT_CONFIG, ...store.getLastConfig(), questionLimit: null }));

  if (!set) {
    return (
      <main className="mx-auto max-w-3xl flex-1 p-8 text-center text-slate-500">
        Question set not found. <Button onClick={() => go({ name: "home" })}>Back</Button>
      </main>
    );
  }

  const usable = set.questions.filter((q) => q.options.some((o) => o.trim()));
  const keyed = usable.filter((q) => q.answer !== null).length;
  const pool = cfg.onlyKeyed ? keyed : usable.length;
  const count = cfg.questionLimit ? Math.min(cfg.questionLimit, pool) : pool;
  const patch = (p: Partial<TestConfig>) => setCfg((c) => ({ ...c, ...p }));
  const m = cfg.marking;
  const valid = count > 0 && (!cfg.timed || cfg.durationMinutes > 0) && [m.correct, m.incorrect, m.unattempted].every(Number.isFinite);

  const start = () => {
    store.setLastConfig(cfg);
    const attempt = createAttempt(set, cfg);
    store.saveAttempt(attempt);
    go({ name: "test", id: attempt.id }, true);
  };

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
      <button onClick={() => go({ name: "home" })} className="mb-4 text-sm text-slate-500 hover:text-slate-800">
        ← Back
      </button>
      <h1 className="text-2xl font-semibold text-slate-900">{set.title}</h1>
      <p className="mt-1 text-sm text-slate-500">
        {usable.length} questions · {keyed} with answer key
      </p>
      {keyed < usable.length && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {usable.length - keyed} questions have no correct answer set. They can be attempted but won&apos;t be graded.{" "}
          <button className="font-medium underline" onClick={() => go({ name: "edit", id: set.id })}>
            Add answer key
          </button>
        </div>
      )}

      <Card className="mt-6 p-5">
        <h2 className="font-semibold text-slate-900">Timing</h2>
        <Toggle checked={cfg.timed} onChange={(timed) => patch({ timed })} label="Timed test" hint="Auto-submits when time runs out. Off = stopwatch only." />
        {cfg.timed && (
          <div className="mt-2">
            <div className="flex flex-wrap gap-2">
              {DURATION_PRESETS.map((d) => (
                <button
                  key={d}
                  onClick={() => patch({ durationMinutes: d })}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${
                    cfg.durationMinutes === d ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {d} min
                </button>
              ))}
            </div>
            <div className="mt-3 grid max-w-xs grid-cols-2 gap-3">
              <NumberField label="Custom minutes" value={cfg.durationMinutes} min={1} onChange={(v) => patch({ durationMinutes: v })} />
              <div className="flex items-end pb-2 text-xs text-slate-500">
                {count > 0 && cfg.durationMinutes > 0 && `≈ ${Math.round((cfg.durationMinutes * 60) / count)} s / question`}
              </div>
            </div>
            <button
              onClick={() => patch({ durationMinutes: Math.max(1, Math.round(count * 1)) })}
              className="mt-2 text-xs text-indigo-600 hover:underline"
            >
              Use 1 min per question ({count} min)
            </button>
          </div>
        )}
      </Card>

      <Card className="mt-4 p-5">
        <h2 className="font-semibold text-slate-900">Marking scheme</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {MARKING_PRESETS.map((p) => {
            const active = p.marking.correct === m.correct && p.marking.incorrect === m.incorrect && p.marking.unattempted === m.unattempted;
            return (
              <button
                key={p.label}
                onClick={() => patch({ marking: { ...p.marking } })}
                className={`rounded-lg border px-3 py-1.5 text-sm ${
                  active ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <NumberField label="Correct" prefix="+" step={0.25} value={m.correct} onChange={(v) => patch({ marking: { ...m, correct: v } })} />
          <NumberField label="Incorrect" prefix="−" step={0.25} min={0} value={m.incorrect} onChange={(v) => patch({ marking: { ...m, incorrect: v } })} />
          <NumberField label="Not attempted" step={0.25} value={m.unattempted} onChange={(v) => patch({ marking: { ...m, unattempted: v } })} />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {cfg.onlyKeyed || cfg.questionLimit === null
            ? `Max score: ${(cfg.onlyKeyed ? count : keyed) * (Number.isFinite(m.correct) ? m.correct : 0)}`
            : `Max score: up to ${Math.min(count, keyed) * (Number.isFinite(m.correct) ? m.correct : 0)}`}{" "}
          (only questions with an answer key are graded).
        </p>
      </Card>

      <Card className="mt-4 p-5">
        <h2 className="font-semibold text-slate-900">Questions</h2>
        <div className="mt-3 grid max-w-sm grid-cols-2 gap-3">
          <NumberField
            label={`How many (max ${pool})`}
            value={cfg.questionLimit ?? pool}
            min={1}
            onChange={(v) => patch({ questionLimit: !Number.isFinite(v) || v >= pool ? null : Math.max(1, Math.floor(v)) })}
          />
        </div>
        {cfg.questionLimit !== null && (
          <Toggle
            checked={cfg.randomSubset}
            onChange={(randomSubset) => patch({ randomSubset })}
            label="Pick randomly"
            hint={`Random ${count} instead of the first ${count}.`}
          />
        )}
        <Toggle checked={cfg.onlyKeyed} onChange={(onlyKeyed) => patch({ onlyKeyed })} label="Only questions with an answer key" />
        <Toggle checked={cfg.shuffleQuestions} onChange={(shuffleQuestions) => patch({ shuffleQuestions })} label="Shuffle question order" />
        <Toggle checked={cfg.shuffleOptions} onChange={(shuffleOptions) => patch({ shuffleOptions })} label="Shuffle options" />
        <Toggle
          checked={cfg.instantFeedback}
          onChange={(instantFeedback) => patch({ instantFeedback })}
          label="Practice mode (instant feedback)"
          hint="Reveal right/wrong as soon as you answer. Answers lock once revealed."
        />
      </Card>

      <div className="mt-6 flex items-center justify-between">
        <span className="text-sm text-slate-500">
          {count} questions{cfg.timed ? ` · ${cfg.durationMinutes || 0} min` : " · untimed"}
        </span>
        <Button variant="primary" onClick={start} disabled={!valid}>
          Start test →
        </Button>
      </div>
    </main>
  );
}
