// Purpose: after this, the reader can answer "why does this component break in a sidebar, and what should it ask?"
// Insight: the window width says little about the place a card has. A container query asks the place, and
// with em units it takes the reader's text size into account too.
//
// The page runs in a real iframe, so the media query sees the iframe's width. The model repeats the
// sums of that page's stylesheet, so that the outcome can be tested.

export type Way = "media" | "container";
export type Scale = 1 | 1.5 | 2;
export type Place = "main" | "sidebar";

export const MEDIA = 600;         // px, the card's media query
export const FRAME = 640;         // px, below this the sidebar goes under the main part
export const CONTAINER_EM = 24;   // em, the card's container query
export const PAD = 12, GAP = 12;
export const FIXED = 190;         // px, the fixed height of the break-it control
/** a line of text narrower than this many em is hard to read */
export const COMFORT = 8;

export interface State {
  way: Way; win: number; side: number; scale: Scale; fixed: boolean;
  prediction: "side" | "stack" | null;
  revealed: boolean;
  /** widest and narrowest text column in the sidebar that the reader has seen, in em */
  seen: { media: number | null; container: number | null };
}
export const init = (): State => ({ way: "media", win: 1000, side: 290, scale: 1, fixed: false, prediction: null, revealed: false, seen: { media: null, container: null } });

/** The width of a place in the page. */
export const place = (s: State, p: Place) => (s.win < FRAME ? s.win : p === "sidebar" ? s.side : s.win - s.side);
export interface Card { columns: 1 | 2; text: number; em: number; ok: boolean }
export function card(s: State, p: Place, way: Way = s.way): Card {
  const w = place(s, p);
  const two = way === "media" ? s.win >= MEDIA : w >= CONTAINER_EM * 16 * s.scale;
  const text = two ? (w - 2 * PAD - GAP) / 2 : w - 2 * PAD;
  const em = text / (16 * s.scale);
  return { columns: two ? 2 : 1, text, em, ok: em >= COMFORT };
}

export function why(s: State): string {
  const c = card(s, "sidebar"), w = place(s, "sidebar");
  if (s.way === "media") return `The card asked the window. It has ${s.win} px, which is ${s.win >= MEDIA ? "enough" : "too little"} for two columns, and the ${w} px of its place did not count.`;
  return `The card asked its place. ${w} px are ${(w / (16 * s.scale)).toFixed(1)} em at this text size, and it wants ${CONTAINER_EM} em for two columns, so it uses ${c.columns}.`;
}

export type Action =
  | { type: "way"; way: Way }
  | { type: "win"; win: number }
  | { type: "side"; side: number }
  | { type: "scale"; scale: Scale }
  | { type: "fixed" }
  | { type: "look" }
  | { type: "predict"; value: "side" | "stack" }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  const look = (n: State): State => ({ ...n, revealed: true, seen: { ...n.seen, [n.way]: Math.round(card(n, "sidebar").em * 10) / 10 } });
  switch (a.type) {
    case "way": return look({ ...look(s), way: a.way });
    case "win": return look({ ...s, win: Math.min(1200, Math.max(320, Math.round(a.win))) });
    case "side": return look({ ...s, side: Math.min(500, Math.max(180, Math.round(a.side))) });
    case "scale": return look({ ...s, scale: a.scale });
    case "fixed": return look({ ...s, fixed: !s.fixed });
    case "look": return look(s);
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** The stylesheet of the page in the frame. */
export const css = (s: State, colors: string) => `
:root { ${colors} font-size: ${s.scale * 100}%; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; line-height: 1.4; background: var(--bg); color: var(--ink); }
.page { display: grid; grid-template-columns: minmax(0, 1fr) ${s.side}px; }
.main, .side { container-type: inline-size; min-height: 60px; }
.side { background: var(--deep); }
@media (width < ${FRAME}px) { .page { grid-template-columns: minmax(0, 1fr); } }
.card { display: grid; gap: ${GAP}px; padding: ${PAD}px; align-content: start; ${s.fixed ? `height: ${FIXED}px; overflow: hidden;` : ""} }
.pic { height: 80px; background: var(--hl); border: 1px solid var(--accent); }
h2 { margin: 0 0 4px; font-size: 1.1rem; } p { margin: 0; font-size: 1rem; }
${s.way === "media" ? `@media (width >= ${MEDIA}px)` : `@container (width >= ${CONTAINER_EM}em)`} { .card { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
`;
