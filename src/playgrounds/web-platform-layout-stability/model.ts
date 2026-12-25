// Purpose: after this, the reader can answer "why does this page jump, and how do I hold the space?"
// Insight: the browser gives a thing without a known size no space. Everything below moves when it arrives, and
// people press the wrong thing. Naming the size first costs nothing and stops the jump.
//
// A small simulation of one page in a window of 360 by 640 pixels. The shift score is calculated as web.dev
// describes it: share of the window that is touched, times the distance divided by the longer side.

export const W = 360, H = 640;
export type Late = "font" | "photo" | "ad" | "banner";
export const LATE: Late[] = ["font", "photo", "ad", "banner"];
/** When each late thing arrives, in ms. */
export const AT: Record<Late, number> = { font: 500, photo: 900, ad: 1600, banner: 2400 };

export interface Box { id: string; y: number; h: number }
export type Held = Record<Late, boolean>;

/** The page from top to bottom, when `here` has arrived. `held` things have their space from the start. */
export function layout(here: Late[], held: Held): Box[] {
  const in_ = (l: Late) => here.includes(l);
  const rows: [string, number][] = [
    ["banner", in_("banner") && !held.banner ? 80 : 0], // held: it lies over the lower edge, outside the flow
    ["title", 48],
    ["headline", in_("font") || held.font ? 72 : 96],
    ["photo", in_("photo") || held.photo ? 200 : 0],
    ["ad", in_("ad") || held.ad ? 100 : 0],
    ["button", 48],
    ["text", 300],
  ];
  let y = 0;
  return rows.map(([id, h]) => { const b = { id, y, h }; y += h; return b; });
}

const seen = (b: Box): [number, number] => [Math.min(b.y, H), Math.min(b.y + b.h, H)];

/** Score of the change from one layout to the next. Things that only appear do not count. */
export function shift(a: Box[], b: Box[]): number {
  let from = H, to = 0, far = 0;
  a.forEach((x, i) => {
    const y = b[i];
    if (!x.h || !y.h || x.y === y.y || x.y >= H) return;
    const [p, q] = seen(x), [r, s] = seen(y);
    from = Math.min(from, p, r); to = Math.max(to, q, s); far = Math.max(far, Math.abs(x.y - y.y));
  });
  return far ? ((to - from) / H) * (Math.min(far, H) / H) : 0;
}

export interface Move { late: Late; score: number; px: number }
export function load(held: Held): { moves: Move[]; score: number; wrong: number } {
  const moves = LATE.map((late, i) => {
    const a = layout(LATE.slice(0, i), held), b = layout(LATE.slice(0, i + 1), held);
    const at = (l: Box[]) => l.find((x) => x.id === "button")!.y;
    return { late, score: shift(a, b), px: at(b) - at(a) };
  });
  // 100 people press the button, one every 30 ms from 0.3 s on. The finger needs 300 ms, so it lands where the
  // button was. More than half its height away, they press something else.
  let wrong = 0;
  for (let i = 0; i < 100; i++) {
    const t = 300 + i * 30;
    const moved = moves.filter((m) => AT[m.late] <= t && AT[m.late] > t - 300).reduce((n, m) => n + m.px, 0);
    if (Math.abs(moved) > 24) wrong++;
  }
  return { moves, score: moves.reduce((n, m) => n + m.score, 0), wrong };
}

export const none: Held = { font: false, photo: false, ad: false, banner: false };
export interface Run { held: Held; score: number; wrong: number }
export interface State { held: Held; here: number; runs: Run[]; prediction: Late | null }
export type Action = { type: "hold"; late: Late } | { type: "next" } | { type: "predict"; value: Late } | { type: "reset" };
export const init = (): State => ({ held: none, here: 0, runs: [], prediction: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "hold": return { ...s, held: { ...s.held, [a.late]: !s.held[a.late] }, here: 0 };
    case "next": {
      if (s.here === LATE.length) return { ...s, here: 0 };
      const here = s.here + 1;
      if (here < LATE.length) return { ...s, here };
      const { score, wrong } = load(s.held);
      return { ...s, here, runs: [...s.runs.filter((r) => LATE.some((l) => r.held[l] !== s.held[l])), { held: s.held, score, wrong }] };
    }
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
