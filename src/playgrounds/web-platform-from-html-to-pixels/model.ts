// Purpose: after this, the reader can answer "what is the first text on this page waiting for?"
// Insight: a plain script stops the parser and a stylesheet stops the paint, so where a tag stands
// and how it loads matter more than how large the file is.
//
// A small simulation. The connection is open. The HTML arrives after one round trip, the browser
// then sees all tags and requests the files together, and each file takes another round trip plus
// its size at 1 kB per millisecond. One thread parses, runs scripts and paints.

export type Id = "site" | "fonts" | "analytics" | "vendor" | "app" | "text" | "hero";
export type Mode = "plain" | "defer" | "async";
export type ScriptId = "analytics" | "vendor" | "app";
export interface Tag { id: Id; kind: "css" | "js" | "img" | "text"; name: string; kb: number; run: number }

export const TAGS: Record<Id, Tag> = {
  site: { id: "site", kind: "css", name: "site.css", kb: 30, run: 0 },
  fonts: { id: "fonts", kind: "css", name: "fonts.css", kb: 60, run: 0 },
  analytics: { id: "analytics", kind: "js", name: "analytics.js", kb: 40, run: 20 },
  vendor: { id: "vendor", kind: "js", name: "vendor.js", kb: 200, run: 80 },
  app: { id: "app", kind: "js", name: "app.js", kb: 60, run: 40 },
  text: { id: "text", kind: "text", name: "Order 4182", kb: 0, run: 0 },
  hero: { id: "hero", kind: "img", name: "parcel.jpg", kb: 90, run: 0 },
};
export const START: Id[] = ["site", "fonts", "analytics", "vendor", "app", "text", "hero"];
export const SCRIPTS: ScriptId[] = ["analytics", "vendor", "app"];

export interface Bar { id: Id; from: number; loaded: number; runFrom: number | null; runTo: number | null; failed: boolean }
export interface Run { html: number; bars: Record<Id, Bar>; stops: { id: Id; from: number; to: number }[]; parsed: number; paint: number; waits: Id[]; ready: number; end: number }

export function simulate(s: Pick<State, "order" | "modes" | "rtt" | "half">): Run {
  const html = s.rtt;
  const factor = (id: Id) => (id === "vendor" && s.half ? 0.5 : 1);
  const bars = {} as Record<Id, Bar>;
  for (const id of s.order) {
    const t = TAGS[id];
    bars[id] = { id, from: html, loaded: t.kind === "text" ? html : html + s.rtt + t.kb * factor(id), runFrom: null, runTo: null, failed: false };
  }
  const isJs = (id: Id): id is ScriptId => TAGS[id].kind === "js";
  const cssBefore = (i: number) => Math.max(html, ...s.order.slice(0, i).filter((id) => TAGS[id].kind === "css").map((id) => bars[id].loaded));

  const busy: [number, number][] = [];
  let vendorDone = Infinity;
  const exec = (id: ScriptId, at: number) => {
    const b = bars[id], to = at + TAGS[id].run * factor(id);
    b.runFrom = at; b.runTo = to;
    if (id === "vendor") vendorDone = to;
    if (id === "app") b.failed = vendorDone > at;
    busy.push([at, to]);
    return to;
  };

  let now = html;
  const stops: Run["stops"] = [];
  const waiting = s.order.filter((id): id is ScriptId => isJs(id) && s.modes[id] === "async").sort((a, b) => bars[a].loaded - bars[b].loaded);
  let reached = Infinity;
  const stoppers: Id[] = [];
  s.order.forEach((id, i) => {
    if (id === "text") reached = now;
    if (!isJs(id) || s.modes[id] !== "plain") return;
    const start = now;
    let free = Math.max(now, bars[id].loaded, cssBefore(i));
    // while the parser stands still, async scripts that arrive may run
    while (waiting.length && bars[waiting[0]].loaded < free) { const a = waiting.shift()!; free = Math.max(free, exec(a, Math.max(now, bars[a].loaded))); now = Math.max(now, bars[a].runTo!); }
    now = exec(id, Math.max(free, now));
    stops.push({ id, from: start, to: now });
    if (reached === Infinity) stoppers.push(id);
  });
  const parsed = now;
  // after the HTML: deferred scripts in order, async ones when they arrive
  const allCss = cssBefore(s.order.length);
  const deferred = s.order.filter((id): id is ScriptId => isJs(id) && s.modes[id] === "defer");
  let free = parsed;
  while (deferred.length || waiting.length) {
    const d = deferred.length ? Math.max(free, bars[deferred[0]].loaded, allCss) : Infinity;
    const a = waiting.length ? Math.max(free, bars[waiting[0]].loaded) : Infinity;
    free = a <= d ? exec(waiting.shift()!, a) : exec(deferred.shift()!, d);
  }

  // the first text: the parser has reached it, the styles above it are there, and the thread is free
  const styles = s.order.slice(0, s.order.indexOf("text")).filter((id) => TAGS[id].kind === "css");
  const css = Math.max(html, ...styles.map((id) => bars[id].loaded));
  let paint = Math.max(reached, css);
  for (const [a, b] of [...busy].sort((x, y) => x[0] - y[0])) if (paint > a && paint < b) paint = b;
  const waits: Id[] = reached >= css ? [...stoppers] : styles.filter((id) => bars[id].loaded === css);
  const ready = Math.max(parsed, free);
  return { html, bars, stops, parsed, paint, waits, ready, end: Math.max(ready, paint, ...s.order.map((id) => bars[id].loaded)) };
}

export type Prediction = "smaller" | "defer" | "same";
export interface State {
  order: Id[];
  modes: Record<ScriptId, Mode>;
  rtt: number;
  half: boolean;
  tried: { smaller: number | null; moved: number | null };
  prediction: Prediction | null;
}
export type Action =
  | { type: "move"; id: Id; by: -1 | 1 }
  | { type: "mode"; id: ScriptId; mode: Mode }
  | { type: "allDefer" }
  | { type: "half" }
  | { type: "rtt"; rtt: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  order: [...START], modes: { analytics: "plain", vendor: "plain", app: "plain" }, rtt: 100, half: false,
  tried: { smaller: null, moved: null }, prediction: null,
});
/** The page as it was delivered, on the reader's own network. */
export const original = (rtt: number) => simulate({ ...init(), rtt });
export const touched = (s: State) => s.order.some((id, i) => id !== START[i]) || SCRIPTS.some((id) => s.modes[id] !== "plain");
export const revealed = (s: State) => s.tried.smaller !== null && s.tried.moved !== null;

/** Remember what each kind of change brought, in ms saved on the reader's own network. */
function note(s: State): State {
  const won = original(s.rtt).paint - simulate(s).paint;
  const tried = { ...s.tried };
  if (s.half && !touched(s)) tried.smaller = won;
  if (!s.half && touched(s)) tried.moved = Math.max(won, tried.moved ?? -Infinity);
  return { ...s, tried };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "move": {
      const i = s.order.indexOf(a.id), j = i + a.by;
      if (j < 0 || j >= s.order.length) return s;
      const order = [...s.order];
      [order[i], order[j]] = [order[j], order[i]];
      return note({ ...s, order });
    }
    case "mode": return note({ ...s, modes: { ...s.modes, [a.id]: a.mode } });
    case "allDefer": return note({ ...s, modes: { analytics: "defer", vendor: "defer", app: "defer" } });
    case "half": return note({ ...s, half: !s.half });
    case "rtt": return note({ ...s, rtt: Math.min(400, Math.max(10, Math.round(a.rtt))), tried: { smaller: null, moved: null } });
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
