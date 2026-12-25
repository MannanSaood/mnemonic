// Images and layers: reorder a Dockerfile, commit, and see what is built and sent again.
//
// After this, the reader can answer: I changed one line of code, so why did 400 MB go to the
// registry? (A step is reused only if the step and everything before it are unchanged, so an early
// change drags every later layer along.) And: I deleted the key, so why is it still in the image?
//
// The reader moves steps, adds a commit, and chooses how the key and the package cache are handled.
//
// Rules: a step's cache key is its instruction, the version of the files it copies, and the key of
// the step before it. A step with a known key is reused. A rebuilt step counts as new bytes, which
// is usual because files get new times. The registry and the node skip layers they already have.
// Simplified: sizes and times are made up but plausible, nothing is compressed, and an edit to the
// Dockerfile runs a build at once.
// Pure state + step, tested in tests/kubernetes-images-and-layers.test.ts.

export type StepId = "tools" | "manifest" | "install" | "source" | "build";
export type KeyMode = "copied" | "mounted";
export type CacheMode = "keep" | "later" | "same";
export type What = "code" | "deps";

export interface Layer {
  id: string;
  text: string;
  /** MB this layer adds to the image */
  mb: number;
  /** MB that the merged view loses because this layer hides files below */
  hides: number;
  seconds: number;
  /** a step the reader can move */
  move: StepId | null;
  holdsKey: boolean;
}
export interface BuiltLayer extends Layer { key: string; reused: boolean }
export interface Build {
  why: What | "edit";
  ok: boolean;
  error: string | null;
  layers: BuiltLayer[];
  rebuilt: number;
  sent: number;
  seconds: number;
}
export interface Goals { dragged: boolean; light: boolean; hidden: boolean; clean: boolean }
export interface State {
  order: StepId[];
  key: KeyMode;
  cache: CacheMode;
  code: number;
  deps: number;
  known: string[];
  last: Build;
  /** the first and the latest build that came from a code commit */
  firstCommit: Build | null;
  lastCommit: Build | null;
  scanned: boolean;
  found: Goals;
}
export type Action =
  | { type: "move"; step: StepId; by: -1 | 1 }
  | { type: "split" }
  | { type: "key"; mode: KeyMode }
  | { type: "cache"; mode: CacheMode }
  | { type: "commit"; what: What }
  | { type: "scan" }
  | { type: "reset" };

const START: StepId[] = ["source", "tools", "install", "build"];
export const LIGHT = 60; // MB, the target for one code commit
const NPM_CACHE = 90;

export function layersOf(s: Pick<State, "order" | "key" | "cache">): Layer[] {
  const out: Layer[] = [{ id: "base", text: "FROM node:24-slim", mb: 80, hides: 0, seconds: 0, move: null, holdsKey: false }];
  const plain = (id: string, text: string, mb: number, seconds: number, move: StepId | null = null): Layer => ({ id, text, mb, hides: 0, seconds, move, holdsKey: false });
  for (const step of s.order) {
    if (step === "tools") out.push(plain("tools", "RUN apt-get install fonts, PDF tools", 70, 35, "tools"));
    if (step === "manifest") out.push(plain("manifest", "COPY package.json package-lock.json ./", 0.3, 1, "manifest"));
    if (step === "source") out.push(plain("source", "COPY . .", 8, 1, "source"));
    if (step === "build") out.push(plain("build", "RUN npm run build", 12, 25, "build"));
    if (step === "install") {
      if (s.key === "copied") out.push({ ...plain("key", "COPY .npmrc /root/.npmrc", 0, 1), holdsKey: true });
      const clean = s.cache === "same";
      const cmd = (s.key === "mounted" ? "RUN --mount=type=secret,… npm ci" : "RUN npm ci") + (clean ? " && npm cache clean --force" : "");
      out.push(plain("install", cmd, clean ? 240 : 240 + NPM_CACHE, 80, "install"));
      if (s.key === "copied") out.push(plain("rmkey", "RUN rm /root/.npmrc", 0, 1));
      if (s.cache === "later") out.push({ ...plain("rmcache", "RUN npm cache clean --force", 0, 2), hides: NPM_CACHE });
    }
  }
  return out;
}

/** What this step would miss, or null if it can run. */
function problem(order: StepId[], i: number): string | null {
  const before = order.slice(0, i), step = order[i];
  if (step === "install" && !before.includes("source") && !before.includes("manifest")) return "npm ci fails: package.json is not in the image yet.";
  if (step === "build" && (!before.includes("source") || !before.includes("install"))) return "npm run build fails: it needs the source and the installed packages.";
  return null;
}

function run(s: State, why: Build["why"]): Build {
  const layers: BuiltLayer[] = [];
  let parent = "", error: string | null = null, seconds = 0, rebuilt = 0, sent = 0;
  for (const l of layersOf(s)) {
    if (l.move) error = problem(s.order, s.order.indexOf(l.move));
    if (error) break;
    const input = l.id === "source" ? `code${s.code}deps${s.deps}` : l.id === "manifest" ? `deps${s.deps}` : "";
    const key = `${parent}>${l.text}${input}`;
    const reused = l.id === "base" || s.known.includes(key);
    layers.push({ ...l, key, reused });
    if (!reused) { rebuilt++; seconds += l.seconds; sent += l.mb; }
    parent = key;
  }
  return { why, ok: !error, error, layers, rebuilt, seconds, sent: error ? 0 : Math.round(sent) };
}

const remember = (known: string[], b: Build) => [...new Set([...known, ...b.layers.map((l) => l.key)])];
export const imageMb = (b: Build) => Math.round(b.layers.reduce((n, l) => n + l.mb, 0));
export const visibleMb = (b: Build) => Math.round(b.layers.reduce((n, l) => n + l.mb - l.hides, 0));
/** The layer that still contains the key, if any. */
export const leak = (b: Build) => b.layers.find((l) => l.holdsKey) ?? null;

export function init(): State {
  const s: State = {
    order: [...START], key: "copied", cache: "keep", code: 1, deps: 1, known: [], firstCommit: null, lastCommit: null, scanned: false,
    last: null as unknown as Build, found: { dragged: false, light: false, hidden: false, clean: false },
  };
  // the image that is live now was built from this Dockerfile
  s.known = remember([], run(s, "edit"));
  s.last = run(s, "edit");
  return s;
}

export function step(prev: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "scan") {
    const clean = prev.last.ok && !leak(prev.last);
    return { ...prev, scanned: true, found: { ...prev.found, clean: prev.found.clean || clean } };
  }
  const s: State = { ...prev, order: [...prev.order], found: { ...prev.found }, scanned: false };
  let why: Build["why"] = "edit";
  switch (a.type) {
    case "move": {
      const i = s.order.indexOf(a.step), j = i + a.by;
      if (i < 0 || j < 0 || j >= s.order.length) return prev;
      [s.order[i], s.order[j]] = [s.order[j], s.order[i]];
      break;
    }
    case "split":
      if (s.order.includes("manifest")) return prev;
      s.order.splice(s.order.indexOf("install"), 0, "manifest");
      break;
    case "key": if (a.mode === s.key) return prev; s.key = a.mode; break;
    case "cache": if (a.mode === s.cache) return prev; s.cache = a.mode; break;
    case "commit": why = a.what; s[a.what]++; break;
  }
  s.last = run(s, why);
  s.known = remember(s.known, s.last);
  if (why === "code" && s.last.ok) {
    s.firstCommit ??= s.last;
    s.lastCommit = s.last;
    s.found.dragged ||= s.last.sent > 300;
    s.found.light ||= s.last.sent < LIGHT;
  }
  s.found.hidden ||= s.cache === "later" && s.last.ok;
  return s;
}
