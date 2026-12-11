"use client";

import { useSyncExternalStore } from "react";
import type { Attempt, QuestionSet, TestConfig } from "./types";

/**
 * Tiny localStorage-backed store consumed through useSyncExternalStore.
 * Everything lives in the browser; there is no backend.
 */

const SETS_KEY = "mcq.sets.v1";
const ATTEMPTS_KEY = "mcq.attempts.v1";
const CONFIG_KEY = "mcq.lastConfig.v1";

type State = { sets: QuestionSet[]; attempts: Attempt[] };
const EMPTY: State = { sets: [], attempts: [] };

let state: State | null = null;
const listeners = new Set<() => void>();

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function load(): State {
  if (state) return state;
  state = { sets: read(SETS_KEY, []), attempts: read(ATTEMPTS_KEY, []) };
  return state;
}

function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(SETS_KEY, JSON.stringify(next.sets));
    localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(next.attempts));
  } catch (e) {
    console.error(e);
    alert("Could not save to browser storage (it may be full). Delete old tests or attempts.");
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SETS_KEY || e.key === ATTEMPTS_KEY) {
      state = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useStore(): State & { hydrated: boolean } {
  const s = useSyncExternalStore(subscribe, load, () => EMPTY);
  return { ...s, hydrated: s !== EMPTY };
}

export const store = {
  saveSet(set: QuestionSet) {
    const s = load();
    const exists = s.sets.some((x) => x.id === set.id);
    const sets = exists ? s.sets.map((x) => (x.id === set.id ? set : x)) : [set, ...s.sets];
    commit({ ...s, sets });
  },
  deleteSet(id: string) {
    const s = load();
    commit({ sets: s.sets.filter((x) => x.id !== id), attempts: s.attempts.filter((a) => a.setId !== id) });
  },
  saveAttempt(attempt: Attempt) {
    const s = load();
    const exists = s.attempts.some((x) => x.id === attempt.id);
    const attempts = exists ? s.attempts.map((x) => (x.id === attempt.id ? attempt : x)) : [attempt, ...s.attempts];
    commit({ ...s, attempts });
  },
  deleteAttempt(id: string) {
    const s = load();
    commit({ ...s, attempts: s.attempts.filter((a) => a.id !== id) });
  },
  getLastConfig(): TestConfig | null {
    return read<TestConfig | null>(CONFIG_KEY, null);
  },
  setLastConfig(c: TestConfig) {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
  },
};
