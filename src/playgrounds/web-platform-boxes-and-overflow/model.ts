// Purpose: after this, the reader can answer "why does this page scroll sideways, and which setting cures it?"
// Insight: there are two separate causes. Padding and border are added to the width, and a flex item does
// not shrink below its longest word. Hiding the overflow cures neither.
//
// The view lays out a real card and measures it. The model does the same sums for the parts that the
// browser cannot explain by itself, and judges the measurements.

export const PAD = 16, BORDER = 1;
/** picture 40, button 72, two gaps of 8 */
export const FIXED = 128;

export type Text = "normal" | "break" | "dots";
export interface State {
  frame: number;
  email: string;
  borderBox: boolean;
  minZero: boolean;
  text: Text;
  hide: boolean;
  measured: boolean;
  prediction: "same" | "more" | "less" | null;
  /** settings that worked, on the reader's own text */
  solved: { frame: number; letters: number; changes: number } | null;
  changes: number;
}
export const EMAIL = "maximiliane.oberhauser@accounts.example";
export const init = (): State => ({
  frame: 290, email: EMAIL, borderBox: false, minZero: false, text: "normal", hide: false,
  measured: false, prediction: null, solved: null, changes: 0,
});

/** Outer width of a card with width: 100%. */
export const outer = (s: Pick<State, "borderBox">, frame: number) => (s.borderBox ? frame : frame + 2 * (PAD + BORDER));

/** Width of the email item. `longest` is its widest unbreakable piece, `full` the text on one line. */
export function itemWidth(s: Pick<State, "borderBox" | "minZero" | "text">, frame: number, longest: number, full: number) {
  const space = outer(s, frame) - 2 * (PAD + BORDER) - FIXED;
  return s.minZero ? space : Math.max(space, s.text === "dots" ? full : longest);
}

/** What the browser reports, in px. */
export interface Measure { frame: number; card: number; item: number; scroll: number; textRight: number; itemRight: number; buttonRight: number; cut: boolean }
export interface Verdict { ok: boolean; sideways: number; readable: boolean; button: boolean; why: string }

export function judge(s: State, m: Measure): Verdict {
  const extra = Math.max(0, Math.round(m.scroll - m.frame));
  const sideways = s.hide ? 0 : extra;
  const covered = m.textRight > m.itemRight + 1;
  const readable = !m.cut && !covered && !(s.hide && m.textRight > m.frame + 1);
  const button = !(s.hide && m.buttonRight > m.frame + 1);
  const why = s.hide && extra > 0 ? "The part that sticks out is still there. It is hidden now, and nobody can scroll to it."
    : !s.borderBox && extra > 0 ? `The card is ${Math.round(m.card - m.frame)} px wider than its frame, because padding and border were added to its 100%.`
    : covered && s.minZero ? "The item is narrow enough now, but its text has no permission to break and runs over the button."
    : extra > 0 ? "The email stays as wide as its longest piece and pushes the button out. Its minimum width is still auto."
    : m.cut ? "Everything fits, and the end of the address is hidden behind the dots."
    : "Everything fits, and the whole address can be read.";
  return { ok: sideways === 0 && readable && button, sideways, readable, button, why };
}

export type Action =
  | { type: "measure" }
  | { type: "frame"; frame: number }
  | { type: "email"; email: string }
  | { type: "borderBox"; on: boolean }
  | { type: "minZero"; on: boolean }
  | { type: "text"; text: Text }
  | { type: "hide" }
  | { type: "seen"; ok: boolean; frame: number }
  | { type: "predict"; value: "same" | "more" | "less" }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  const set = (p: Partial<State>): State => ({ ...s, ...p, measured: true, changes: s.changes + 1 });
  switch (a.type) {
    case "measure": return { ...s, measured: true };
    case "frame": return { ...s, frame: Math.min(460, Math.max(220, Math.round(a.frame))) };
    case "email": return { ...s, email: a.email.slice(0, 120) };
    case "borderBox": return set({ borderBox: a.on });
    case "minZero": return set({ minZero: a.on });
    case "text": return set({ text: a.text });
    case "hide": return set({ hide: !s.hide });
    case "seen": return a.ok && s.measured && !s.solved ? { ...s, solved: { frame: a.frame, letters: s.email.length, changes: s.changes } } : s;
    case "predict": return s.measured ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
