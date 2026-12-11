"use client";

import { useCallback, useEffect, useState } from "react";
import Home from "./Home";
import SetEditor from "./SetEditor";
import ConfigScreen from "./ConfigScreen";
import TestRunner from "./TestRunner";
import ResultView from "./ResultView";
import { useStore } from "@/lib/store";

/**
 * Hash-based view routing (#/edit/<id>, #/test/<id> …). All data lives in
 * localStorage, so client-side routing keeps every screen refresh-safe without
 * dynamic Next.js segments.
 */
export type Route =
  | { name: "home" }
  | { name: "import" }
  | { name: "edit"; id: string }
  | { name: "config"; id: string }
  | { name: "test"; id: string }
  | { name: "result"; id: string };

function parseHash(hash: string): Route {
  const [, name, id] = hash.replace(/^#/, "").split("/");
  if (name === "import") return { name };
  if ((name === "edit" || name === "config" || name === "test" || name === "result") && id) return { name, id };
  return { name: "home" };
}

export function routeHref(r: Route) {
  return r.name === "home" ? "#/" : "id" in r ? `#/${r.name}/${r.id}` : `#/${r.name}`;
}

export default function App() {
  const [route, setRoute] = useState<Route | null>(null);
  const { hydrated } = useStore();

  useEffect(() => {
    const sync = () => setRoute(parseHash(window.location.hash));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const go = useCallback((r: Route, replace = false) => {
    const href = routeHref(r);
    if (replace) window.history.replaceState(null, "", href);
    else window.history.pushState(null, "", href);
    setRoute(r);
    window.scrollTo(0, 0);
  }, []);

  if (!route || !hydrated) return <div className="flex flex-1 items-center justify-center text-sm text-slate-400">Loading…</div>;

  switch (route.name) {
    case "home":
      return <Home go={go} />;
    case "import":
      return <SetEditor go={go} />;
    case "edit":
      return <SetEditor go={go} setId={route.id} key={route.id} />;
    case "config":
      return <ConfigScreen go={go} setId={route.id} />;
    case "test":
      return <TestRunner go={go} attemptId={route.id} key={route.id} />;
    case "result":
      return <ResultView go={go} attemptId={route.id} />;
  }
}

export type Go = (r: Route, replace?: boolean) => void;
