// Purpose: after this, the reader can answer: "The same eight small calls take no time on the
// server and a second on a phone. What do I change, the data or the number of calls?"
// Core insight: across a network a call costs a round trip whatever it carries, and each one can
// fail. So offer one call for each screen. Give its answer a shape of its own, and the tables behind
// it can change without breaking apps that are already installed.
//
// Eight calls build an order screen. The times follow from the distance, with no randomness.
// Plain state + pure functions, so it can be tested without a browser.

export type Place = "process" | "datacentre" | "phone";
export type Style = "series" | "parallel" | "facade";
export type Shape = "rows" | "own";
export const PLACES: Place[] = ["process", "datacentre", "phone"];
export const STYLES: Style[] = ["series", "parallel", "facade"];
/** Milliseconds for one round trip, and how many of 1,000 calls fail. */
export const PLACE: Record<Place, { label: string; rtt: number; failsPer1000: number }> = {
  process: { label: "Same process", rtt: 0.001, failsPer1000: 0 },
  datacentre: { label: "Same data centre", rtt: 1, failsPer1000: 0.1 },
  phone: { label: "Phone, 120 ms away", rtt: 120, failsPer1000: 10 },
};
export const STYLE_LABEL: Record<Style, string> = { series: "8 calls, one by one", parallel: "8 calls, as parallel as possible", facade: "1 call for the screen" };

export interface Call { name: string; needs?: string; bytes: number }
/** A call can start once the answer it needs is there. */
export const CALLS: Call[] = [
  { name: "order", bytes: 220 },
  { name: "customer", needs: "order", bytes: 310 },
  { name: "lines", needs: "order", bytes: 260 },
  { name: "shipment", needs: "order", bytes: 180 },
  { name: "points", needs: "customer", bytes: 40 },
  { name: "product 1", needs: "lines", bytes: 420 },
  { name: "product 2", needs: "lines", bytes: 420 },
  { name: "product 3", needs: "lines", bytes: 420 },
];
/** The server asks its own services in the same data centre before it answers. */
export const INSIDE = PLACE.datacentre.rtt;

export interface Bar { name: string; start: number; end: number }
export interface Run { bars: Bar[]; total: number; trips: number; complete: number }
/** Runs the calls one by one or as soon as each can start. */
function schedule(rtt: number, parallel: boolean): Bar[] {
  const bars: Bar[] = [];
  let clock = 0;
  for (const c of CALLS) {
    const start = parallel ? (bars.find((b) => b.name === c.needs)?.end ?? 0) : clock;
    clock = start + rtt;
    bars.push({ name: c.name, start, end: clock });
  }
  return bars;
}
export function simulate(place: Place, style: Style): Run {
  const { rtt, failsPer1000 } = PLACE[place];
  const trips = style === "facade" ? 1 : CALLS.length;
  const inside = place === "process" ? 0 : Math.max(...schedule(INSIDE, true).map((b) => b.end));
  const bars = style === "facade" ? [{ name: "order screen", start: 0, end: rtt + inside }] : schedule(rtt, style === "parallel");
  return { bars, trips, total: Math.max(...bars.map((b) => b.end)), complete: (1 - failsPer1000 / 1000) ** trips };
}
export const DATA_BYTES = CALLS.reduce((n, c) => n + c.bytes, 0);

/* ---------------- the shape of the answer ---------------- */

export interface Field { name: string; value: string; note?: "leak" | "new" }
/** What the server sends about the delivery, before and after the address column was split. */
export function answer(shape: Shape, split: boolean): Field[] {
  if (shape === "own") return [{ name: "deliverTo", value: "14 Canal St, Ghent" }, { name: "total", value: "49.90" }];
  return [
    ...(split ? [{ name: "street", value: "14 Canal St", note: "new" as const }, { name: "city", value: "Ghent", note: "new" as const }] : [{ name: "address", value: "14 Canal St, Ghent" }]),
    { name: "total", value: "49.90" }, { name: "purchase_cost", value: "31.20", note: "leak" }, { name: "fraud_note", value: "checked by hand", note: "leak" },
  ];
}
/** What an app shows that was installed before the split and reads one field for the address. */
export function installedApp(shape: Shape, split: boolean): { address: string | null } {
  const wanted = shape === "own" ? "deliverTo" : "address";
  return { address: answer(shape, split).find((f) => f.name === wanted)?.value ?? null };
}

/* ---------------- state ---------------- */

export interface State { place: Place; style: Style; shape: Shape; split: boolean; best: number | null; worst: number | null; broke: boolean; survived: boolean; parallelTried: boolean; predict: string | null; revealed: boolean }
export type Action = { type: "place"; place: Place } | { type: "style"; style: Style } | { type: "shape"; shape: Shape } | { type: "split" } | { type: "predict"; value: string } | { type: "reset" };
export const PREDICT_ANSWER = "eight";
export const init = (): State => ({ place: "process", style: "series", shape: "rows", split: false, best: null, worst: null, broke: false, survived: false, parallelTried: false, predict: null, revealed: false });

function note(s: State): State {
  const phone = s.place === "phone", t = simulate(s.place, s.style).total, gone = installedApp(s.shape, s.split).address === null;
  return {
    ...s,
    best: phone ? Math.min(s.best ?? Infinity, t) : s.best, worst: phone ? Math.max(s.worst ?? 0, t) : s.worst,
    revealed: s.revealed || (phone && s.style === "facade"), parallelTried: s.parallelTried || (phone && s.style === "parallel"),
    broke: s.broke || gone, survived: s.survived || (s.split && !gone),
  };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "place": return note({ ...s, place: a.place });
    case "style": return note({ ...s, style: a.style });
    case "shape": return note({ ...s, shape: a.shape });
    case "split": return note({ ...s, split: !s.split });
  }
}
export const CHALLENGES = [
  { id: "fast", text: "Show the screen on the phone in under 150 ms." },
  { id: "break", text: "Break the app on people's phones without touching the app." },
  { id: "survive", text: "Split the column, and let the installed app go on working." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) => (id === "fast" ? s.best !== null && s.best < 150 : id === "break" ? s.broke : s.survived);
