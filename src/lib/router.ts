import { useSyncExternalStore } from "react";
import { transition } from "./motion";

export type Route =
  | { page: "today" }
  | { page: "personal" }
  | { page: "atlas"; topic?: string; level?: string; q?: string; view?: string }
  | { page: "reading-preview"; unit?: string }
  | { page: "ngsl"; sensePos?: string }
  | { page: "scenes" }
  | { page: "course-preview"; library?: string }
  | { page: "ethan-lesson"; library?: string; vocabulary?: string }
  | { page: "learn" }
  | { page: "practice" }
  | { page: "me" }
  | { page: "about" };

export interface Location {
  route: Route;
  /** Word sheet open on top of the route. */
  word: string | null;
  wordTrail?: string[];
}

function parse(hash: string): Location {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  const word = params.get("w");
  const seg = path.split("/").filter(Boolean);
  let route: Route = { page: "today" };
  if (seg[0] === "atlas")
    route = { page: "atlas", topic: params.get("topic") || undefined, level: params.get("level") || undefined, q: params.get("q") || undefined, view: params.get("view") || undefined };
  else if (seg[0] === "ethan-lesson" || seg[0] === "course-preview") route = { page: seg[0], library: params.get("library") || undefined, ...(seg[0] === "ethan-lesson" && params.get("vocabulary") ? { vocabulary: params.get("vocabulary")! } : {}) };
  else if (seg[0] === "scenes") route = { page: "scenes" };
  else if (seg[0] === "reading-preview") route = { page: "reading-preview", unit: params.get("unit") || undefined };
  else if (seg[0] === "ngsl") route = { page: "ngsl", sensePos: word ? params.get("pos") || undefined : undefined };
  else if (seg[0] === "learn") route = { page: "learn" };
  else if (seg[0] === "personal") route = { page: "personal" };
  else if (seg[0] === "practice") route = { page: "practice" };
  else if (seg[0] === "me") route = { page: "me" };
  else if (seg[0] === "about") route = { page: "about" };
  else if (seg[0] === "w" && seg[1]) return { route: { page: "atlas" }, word: decodeURIComponent(seg[1]) };
  return { route, word, wordTrail: word ? params.getAll("from").slice(-20) : [] };
}

export function href(route: Route, word?: string | null, wordTrail: readonly string[] = []) {
  const params = new URLSearchParams();
  if ((route.page === "ethan-lesson" || route.page === "course-preview") && route.library) params.set("library", route.library);
  if (route.page === "ethan-lesson" && route.vocabulary) params.set("vocabulary", route.vocabulary);
  if (route.page === "reading-preview" && route.unit) params.set("unit", route.unit);
  if (route.page === "atlas") {
    if (route.topic) params.set("topic", route.topic);
    if (route.level) params.set("level", route.level);
    if (route.q) params.set("q", route.q);
    if (route.view) params.set("view", route.view);
  }
  if (word) {
    params.set("w", word);
    wordTrail.forEach((id) => params.append("from", id));
    if (route.page === "ngsl" && route.sensePos) params.set("pos", route.sensePos);
  }
  const q = params.toString();
  return `#/${route.page === "today" ? "" : route.page}${q ? `?${q}` : ""}`;
}

let loc = parse(globalThis.location?.hash ?? "");
const subs = new Set<() => void>();
globalThis.window?.addEventListener("hashchange", () => {
  const next = parse(location.hash);
  const pageChange = next.route.page !== loc.route.page;
  const update = () => {
    loc = next;
    subs.forEach((f) => f());
  };
  // Crossfade between pages; the word sheet animates on its own.
  if (pageChange && !next.word) transition(update);
  else update();
});

export const useLocation = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => loc,
  );

export function go(route: Route, word?: string | null, replace = false) {
  const h = href(route, word);
  if (replace) history.replaceState(null, "", h);
  else history.pushState(null, "", h);
  const next = parse(h);
  const pageChange = next.route.page !== loc.route.page;
  const update = () => {
    loc = next;
    subs.forEach((f) => f());
  };
  if (pageChange && !replace) transition(update);
  else update();
}

export const openWord = (id: string) => go(loc.route, id);
export const closeWord = () => go(loc.route, null);
export function openExampleWord(id: string) {
  if (!loc.word || loc.word === id) return;
  const trail = [...(loc.wordTrail ?? []), loc.word].slice(-20);
  const hash = href(loc.route, id, trail);
  history.pushState({ exampleLookup: true }, "", hash);
  loc = parse(hash);
  subs.forEach((listener) => listener());
}

export function returnToExample() {
  const trail = loc.wordTrail ?? [];
  const id = trail.at(-1);
  if (!id) return;
  if (history.state?.exampleLookup) {
    history.back();
    return;
  }
  const hash = href(loc.route, id, trail.slice(0, -1));
  history.replaceState(null, "", hash);
  loc = parse(hash);
  subs.forEach((listener) => listener());
}
export const currentLocation = () => loc;
