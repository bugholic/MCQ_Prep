"use client";

import { memo, useCallback, useMemo, useRef, useState } from "react";
import type { Go } from "./App";
import { Button, Card } from "./ui";
import type { Question, QuestionSet } from "@/lib/types";
import { applyAnswerKey, parseAnswerKey, parseQuestions } from "@/lib/parser";
import { extractPdfText } from "@/lib/pdf";
import { store, useStore } from "@/lib/store";
import { optionLabel, uid } from "@/lib/util";

type KeyReport = { matched: number; unmatched: number[]; extra: number[]; total: number };

export default function SetEditor({ go, setId }: { go: Go; setId?: string }) {
  const { sets } = useStore();
  const existing = setId ? sets.find((s) => s.id === setId) : undefined;

  const [title, setTitle] = useState(existing?.title ?? "");
  const [questions, setQuestions] = useState<Question[] | null>(existing ? structuredClone(existing.questions) : null);
  const [parseInfo, setParseInfo] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [filter, setFilter] = useState<"all" | "issues" | "nokey">("all");

  // Stable so the memoised QuestionEditor rows don't all re-render on each keystroke.
  const mutateQuestions = useCallback((fn: (qs: Question[]) => Question[]) => {
    setQuestions((qs) => (qs ? fn(qs) : qs));
    setDirty(true);
  }, []);

  if (setId && !existing) {
    return (
      <main className="mx-auto max-w-3xl flex-1 p-8 text-center text-slate-500">
        Question set not found. <Button onClick={() => go({ name: "home" })}>Back</Button>
      </main>
    );
  }

  if (!questions) {
    return (
      <ImportStep
        onCancel={() => go({ name: "home" })}
        onParsed={(qs, name, info) => {
          setQuestions(qs);
          setTitle((t) => t || name);
          setParseInfo(info);
          setDirty(true);
        }}
      />
    );
  }

  const save = () => {
    const now = Date.now();
    const set: QuestionSet = {
      id: existing?.id ?? uid(),
      title: title.trim() || "Untitled test",
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      questions,
    };
    store.saveSet(set);
    setDirty(false);
    return set;
  };

  return (
    <EditorBody
      title={title}
      setTitle={(t) => {
        setTitle(t);
        setDirty(true);
      }}
      questions={questions}
      setQuestions={mutateQuestions}
      parseInfo={parseInfo}
      filter={filter}
      setFilter={setFilter}
      dirty={dirty}
      onBack={() => (!dirty || confirm("Discard unsaved changes?")) && go({ name: "home" })}
      onSave={() => {
        const s = save();
        go({ name: "edit", id: s.id }, true);
      }}
      onSaveAndStart={() => {
        const s = save();
        go({ name: "config", id: s.id });
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Import step                                                         */
/* ------------------------------------------------------------------ */

function ImportStep({ onCancel, onParsed }: { onCancel: () => void; onParsed: (qs: Question[], name: string, info: string[]) => void }) {
  const [mode, setMode] = useState<"pdf" | "text">("pdf");
  const [qFile, setQFile] = useState<File | null>(null);
  const [qText, setQText] = useState("");
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [keyText, setKeyText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const run = async () => {
    setError(null);
    try {
      let text = qText;
      if (mode === "pdf") {
        if (!qFile) return setError("Choose a question PDF first.");
        setBusy("Reading question PDF…");
        text = await extractPdfText(qFile, (p, n) => setBusy(`Reading question PDF… page ${p}/${n}`));
      }
      if (!text.trim()) {
        setPreview(text);
        return setError(
          "No text found. If this is a scanned PDF (images only), run it through OCR first, or paste the text instead.",
        );
      }
      setBusy("Detecting questions…");
      const result = parseQuestions(text);
      if (!result.questions.length) {
        setPreview(text);
        return setError("Couldn't detect any numbered questions. Check the extracted text below, or paste and tidy it in text mode.");
      }

      const info: string[] = [`Detected ${result.questions.length} questions.`];
      if (result.explanationsAttached) info.push(`Attached ${result.explanationsAttached} explanations from the Explanations section.`);
      if (result.keyedFromDocument) info.push(`${result.keyedFromDocument} answers found inside the document${result.answerKeySectionFound ? " (incl. an Answer Key section)" : ""}.`);

      let key = keyText;
      if (keyFile) {
        setBusy("Reading answer key PDF…");
        key = (await extractPdfText(keyFile)) + "\n" + keyText;
      }
      if (key.trim()) {
        const r = applyAnswerKey(result.questions, parseAnswerKey(key));
        info.push(`Answer key: matched ${r.matched} of ${r.total} entries.`);
        if (r.unmatched.length) info.push(`Key entries that didn't fit the question's options: Q${r.unmatched.join(", Q")}.`);
        if (r.extra.length) info.push(`Key has entries for questions not found: Q${r.extra.slice(0, 20).join(", Q")}${r.extra.length > 20 ? "…" : ""}.`);
      }
      if (result.warnings.length) info.push(`${result.warnings.length} questions had no options detected; they're flagged below.`);

      onParsed(result.questions, (qFile?.name ?? "Pasted test").replace(/\.pdf$/i, ""), info);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
      <button onClick={onCancel} className="mb-4 text-sm text-slate-500 hover:text-slate-800">
        ← Back
      </button>
      <h1 className="text-2xl font-semibold text-slate-900">Import questions</h1>
      <p className="mt-1 text-sm text-slate-500">
        Questions should be numbered (<code>1.</code>, <code>Q1.</code>, <code>Q.1</code>) with options like <code>(a)</code>, <code>A.</code>,{" "}
        <code>(1)</code>. You&apos;ll be able to review and fix everything before saving.
      </p>

      <Card className="mt-6 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">1. Questions</h2>
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
            {(["pdf", "text"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-md px-3 py-1 font-medium ${mode === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
              >
                {m === "pdf" ? "Upload PDF" : "Paste text"}
              </button>
            ))}
          </div>
        </div>
        {mode === "pdf" ? (
          <FileDrop file={qFile} onFile={setQFile} label="Drop the question PDF here, or click to choose" />
        ) : (
          <textarea
            value={qText}
            onChange={(e) => setQText(e.target.value)}
            rows={12}
            placeholder={"1. What is 2 + 2?\n(a) 3 (b) 4 (c) 5 (d) 6\n\n2. ..."}
            className="w-full rounded-lg border border-slate-300 p-3 font-mono text-sm outline-none focus:border-indigo-500"
          />
        )}
      </Card>

      <Card className="mt-4 p-5">
        <h2 className="font-semibold text-slate-900">
          2. Answer key <span className="text-sm font-normal text-slate-400">(optional — can be added later)</span>
        </h2>
        <p className="mb-3 mt-1 text-xs text-slate-500">
          Formats like <code>1-B, 2-C</code>, <code>1. (b)</code>, <code>Q3: 4</code>, or a table row of numbers followed by a row of letters. Answers
          already in the question PDF (<code>Answer: B</code> or an &quot;Answer Key&quot; section) are picked up automatically.
        </p>
        <FileDrop file={keyFile} onFile={setKeyFile} label="Answer key PDF (optional)" compact />
        <textarea
          value={keyText}
          onChange={(e) => setKeyText(e.target.value)}
          rows={3}
          placeholder="…or paste the key: 1-B 2-A 3-D 4-C"
          className="mt-3 w-full rounded-lg border border-slate-300 p-3 font-mono text-sm outline-none focus:border-indigo-500"
        />
      </Card>

      {error && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {preview !== null && (
        <details className="mt-3" open>
          <summary className="cursor-pointer text-sm text-slate-600">Extracted text</summary>
          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{preview || "(empty)"}</pre>
        </details>
      )}

      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" onClick={run} disabled={!!busy}>
          {busy ?? "Extract questions →"}
        </Button>
      </div>
    </main>
  );
}

function FileDrop({ file, onFile, label, compact }: { file: File | null; onFile: (f: File | null) => void; label: string; compact?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onClick={() => ref.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed text-center transition-colors ${
        compact ? "p-4" : "p-10"
      } ${over ? "border-indigo-400 bg-indigo-50" : "border-slate-300 hover:border-slate-400 hover:bg-slate-50"}`}
    >
      <input ref={ref} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      {file ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="font-medium text-slate-800">📄 {file.name}</span>
          <span className="text-slate-400">({(file.size / 1024).toFixed(0)} KB)</span>
          <button
            className="ml-2 text-xs text-red-600 hover:underline"
            onClick={(e) => {
              e.stopPropagation();
              onFile(null);
              if (ref.current) ref.current.value = "";
            }}
          >
            remove
          </button>
        </div>
      ) : (
        <span className="text-sm text-slate-500">{label}</span>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

function issuesOf(q: Question): string[] {
  const out: string[] = [];
  if (!q.text.trim()) out.push("empty question");
  if (q.options.filter((o) => o.trim()).length < 2) out.push("fewer than 2 options");
  if (q.answer !== null && !q.options[q.answer]?.trim()) out.push("answer points to empty option");
  return out;
}

function EditorBody(props: {
  title: string;
  setTitle: (t: string) => void;
  questions: Question[];
  setQuestions: (fn: (qs: Question[]) => Question[]) => void;
  parseInfo: string[];
  filter: "all" | "issues" | "nokey";
  setFilter: (f: "all" | "issues" | "nokey") => void;
  dirty: boolean;
  onBack: () => void;
  onSave: () => void;
  onSaveAndStart: () => void;
}) {
  const { questions, setQuestions, filter } = props;
  const [keyText, setKeyText] = useState("");
  const [keyReport, setKeyReport] = useState<KeyReport | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const keyFileRef = useRef<HTMLInputElement>(null);

  const keyed = questions.filter((q) => q.answer !== null).length;
  const withIssues = questions.filter((q) => issuesOf(q).length).length;

  const visible = useMemo(
    () =>
      questions
        .map((q, i) => ({ q, i }))
        .filter(({ q }) => (filter === "issues" ? issuesOf(q).length > 0 : filter === "nokey" ? q.answer === null : true)),
    [questions, filter],
  );

  const update = useCallback(
    (id: string, patch: Partial<Question>) => setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q))),
    [setQuestions],
  );
  const remove = useCallback((id: string) => setQuestions((qs) => qs.filter((q) => q.id !== id)), [setQuestions]);

  const applyKey = () => {
    const key = parseAnswerKey(keyText);
    const next = structuredClone(questions);
    const r = applyAnswerKey(next, key);
    setQuestions(() => next);
    setKeyReport(r);
  };

  const loadKeyPdf = async (f: File) => {
    setKeyBusy(true);
    try {
      setKeyText(await extractPdfText(f));
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    } finally {
      setKeyBusy(false);
    }
  };

  const addQuestion = () =>
    setQuestions((qs) => [
      ...qs,
      { id: uid(), number: (qs.at(-1)?.number ?? 0) + 1, text: "", options: ["", "", "", ""], answer: null },
    ]);

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-28 pt-8 sm:px-6">
      <button onClick={props.onBack} className="mb-4 text-sm text-slate-500 hover:text-slate-800">
        ← Back
      </button>

      <input
        value={props.title}
        onChange={(e) => props.setTitle(e.target.value)}
        placeholder="Test title"
        className="w-full border-b border-transparent bg-transparent text-2xl font-semibold text-slate-900 outline-none focus:border-slate-300"
      />
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
        <span>{questions.length} questions</span>
        <span className={keyed === questions.length ? "text-emerald-600" : "text-amber-600"}>
          {keyed}/{questions.length} have a correct answer
        </span>
        {withIssues > 0 && <span className="text-red-600">{withIssues} need attention</span>}
      </div>

      {props.parseInfo.length > 0 && (
        <div className="mt-4 rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-900">
          {props.parseInfo.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
          <div className="mt-1 text-xs text-indigo-700">PDF parsing is heuristic — skim the questions below and fix anything that looks off.</div>
        </div>
      )}

      <Card className="mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Answer key</h2>
          <div className="flex gap-2">
            <input
              ref={keyFileRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) loadKeyPdf(f);
                e.target.value = "";
              }}
            />
            <Button size="sm" onClick={() => keyFileRef.current?.click()} disabled={keyBusy}>
              {keyBusy ? "Reading…" : "Load from PDF"}
            </Button>
            <Button size="sm" variant="primary" onClick={applyKey} disabled={!keyText.trim()}>
              Apply key
            </Button>
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Paste or load the key; entries are matched by question number and overwrite existing answers. You can also click an option below to mark it
          correct.
        </p>
        <textarea
          value={keyText}
          onChange={(e) => setKeyText(e.target.value)}
          rows={3}
          placeholder="1-B 2-A 3-(c) 4. D …"
          className="mt-3 w-full rounded-lg border border-slate-300 p-3 font-mono text-sm outline-none focus:border-indigo-500"
        />
        {keyReport && (
          <div className="mt-2 text-xs text-slate-600">
            Matched <b className="text-emerald-600">{keyReport.matched}</b> of {keyReport.total} key entries.
            {keyReport.unmatched.length > 0 && <span className="text-amber-700"> Didn&apos;t fit options: Q{keyReport.unmatched.join(", Q")}.</span>}
            {keyReport.extra.length > 0 && <span className="text-amber-700"> No such question: Q{keyReport.extra.slice(0, 20).join(", Q")}.</span>}
          </div>
        )}
      </Card>

      <div className="mt-8 flex items-center justify-between">
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
          {(
            [
              ["all", `All (${questions.length})`],
              ["nokey", `No answer (${questions.length - keyed})`],
              ["issues", `Issues (${withIssues})`],
            ] as const
          ).map(([f, label]) => (
            <button
              key={f}
              onClick={() => props.setFilter(f)}
              className={`rounded-md px-3 py-1 font-medium ${filter === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={addQuestion}>
          + Add question
        </Button>
      </div>

      <div className="mt-4 grid gap-4">
        {visible.map(({ q, i }) => (
          <QuestionEditor key={q.id} q={q} index={i} onChange={update} onRemove={remove} />
        ))}
        {visible.length === 0 && <div className="py-10 text-center text-sm text-slate-400">Nothing here.</div>}
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <span className="text-xs text-slate-500">{props.dirty ? "Unsaved changes" : "All changes saved"}</span>
          <div className="flex gap-2">
            <Button onClick={props.onSave} disabled={!props.dirty}>
              Save
            </Button>
            <Button variant="primary" onClick={props.onSaveAndStart} disabled={!questions.length}>
              Save & set up test →
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}

const QuestionEditor = memo(function QuestionEditor({
  q,
  index,
  onChange,
  onRemove,
}: {
  q: Question;
  index: number;
  onChange: (id: string, patch: Partial<Question>) => void;
  onRemove: (id: string) => void;
}) {
  const issues = issuesOf(q);
  const [showEx, setShowEx] = useState(!!q.explanation);

  return (
    <Card className={`p-4 ${issues.length ? "border-red-200" : ""}`}>
      <div className="mb-2 flex items-center gap-2">
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">#{index + 1}</span>
        <label className="flex items-center gap-1 text-xs text-slate-500">
          Q no.
          <input
            type="number"
            value={q.number}
            onChange={(e) => onChange(q.id, { number: Number(e.target.value) })}
            className="w-16 rounded border border-slate-200 px-1.5 py-0.5 text-xs"
          />
        </label>
        {issues.length > 0 && <span className="text-xs text-red-600">⚠ {issues.join(", ")}</span>}
        {q.answer === null && !issues.length && <span className="text-xs text-amber-600">no answer set</span>}
        <button onClick={() => onRemove(q.id)} className="ml-auto text-xs text-slate-400 hover:text-red-600">
          Delete
        </button>
      </div>
      <AutoTextarea value={q.text} onChange={(v) => onChange(q.id, { text: v })} placeholder="Question text" className="font-medium" />

      <div className="mt-3 grid gap-2">
        {q.options.map((opt, oi) => {
          const correct = q.answer === oi;
          return (
            <div key={oi} className="flex items-center gap-2">
              <button
                title={correct ? "Correct answer" : "Mark as correct"}
                onClick={() => onChange(q.id, { answer: correct ? null : oi })}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                  correct ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 text-slate-500 hover:border-emerald-400"
                }`}
              >
                {optionLabel(oi)}
              </button>
              <input
                value={opt}
                onChange={(e) => onChange(q.id, { options: q.options.map((o, j) => (j === oi ? e.target.value : o)) })}
                placeholder={`Option ${optionLabel(oi)}`}
                className={`w-full rounded-lg border px-3 py-1.5 text-sm outline-none focus:border-indigo-500 ${
                  correct ? "border-emerald-300 bg-emerald-50" : "border-slate-200"
                }`}
              />
              <button
                onClick={() => {
                  const options = q.options.filter((_, j) => j !== oi);
                  const answer = q.answer === null || q.answer === oi ? null : q.answer > oi ? q.answer - 1 : q.answer;
                  onChange(q.id, { options, answer });
                }}
                className="px-1 text-slate-300 hover:text-red-500"
                title="Remove option"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-3 text-xs">
        {q.options.length < 6 && (
          <button onClick={() => onChange(q.id, { options: [...q.options, ""] })} className="text-indigo-600 hover:underline">
            + option
          </button>
        )}
        <button onClick={() => setShowEx((s) => !s)} className="text-slate-500 hover:underline">
          {showEx ? "hide explanation" : "+ explanation"}
        </button>
      </div>
      {showEx && (
        <AutoTextarea
          value={q.explanation ?? ""}
          onChange={(v) => onChange(q.id, { explanation: v || undefined })}
          placeholder="Explanation shown in results"
          className="mt-2 text-sm text-slate-600"
        />
      )}
    </Card>
  );
});

function AutoTextarea({ value, onChange, placeholder, className = "" }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={Math.min(10, Math.max(2, value.split("\n").length + Math.floor(value.length / 90)))}
      className={`w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500 ${className}`}
    />
  );
}
