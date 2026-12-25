// Autocomplete playground: type in a shop's search box and see what each letter costs the server.
//
// After this, the reader can answer: "Why is the first letter the expensive one, and what do I give
// up when I prepare the answers in advance?"
// Core insight: the shorter the start, the more phrases match it, so ranking on every key does most
// work for the letters that everybody types. The best five for each start can be worked out before
// anybody asks, and then a key costs one read. The price is that a new phrase appears only after
// the next build, or in a small extra list that is kept up to date.
//
// The catalogue is made from three word lists, 6,000 phrases with invented search counts. The
// counting and ranking are real. Pure and deterministic.

export const SHOW = 5;
const KINDS = [
  "wireless", "usb", "bluetooth", "leather", "steel", "wall", "portable", "waterproof", "cotton", "black",
  "wooden", "small", "led", "folding", "white", "glass", "paper", "silicone", "magnetic", "winter",
  "water", "rechargeable", "large", "ceramic", "plastic", "travel", "office", "garden", "kitchen", "desk",
  "summer", "heavy duty", "mini", "smart", "thermal", "blue", "green", "red", "grey", "foldable",
];
const THINGS = [
  "headphones", "charger", "bottle", "bag", "lamp", "keyboard", "phone case", "mouse", "gloves", "speaker",
  "jacket", "notebook", "stand", "cable", "box", "mug", "clock", "umbrella", "blanket", "organiser",
  "backpack", "tray", "mat", "holder", "cover",
];
const EXTRAS = ["", " sale", " black", " 2 pack", " large", " for travel"];

export interface Phrase { text: string; times: number }
/** Every phrase with how often it was searched, most searched first. */
export const CATALOGUE: Phrase[] = KINDS.flatMap((k, i) => THINGS.flatMap((t, j) => EXTRAS.map((e, x) => ({
  text: `${k} ${t}${e}`,
  // A few phrases are searched often and most hardly ever.
  times: 5 + Math.round(48_000 / ((1 + 0.6 * i) * (1 + 0.5 * ((j + 7 * i) % THINGS.length)) * (1 + 1.8 * x))),
})))).sort(order);
function order(a: Phrase, b: Phrase) { return b.times - a.times || (a.text < b.text ? -1 : 1); }

export const EXAMPLE = "waterproof";
export const NEW_PHRASE: Phrase = { text: "waterproof phone pouch", times: 90_000 };

/** The best phrases for a start, and how many had to be looked at to find them. */
export function rank(start: string, rain: boolean): { best: string[]; looked: number } {
  const all = rain ? [NEW_PHRASE, ...CATALOGUE] : CATALOGUE;
  const match = all.filter((p) => p.text.startsWith(start));
  return { best: match.slice(0, SHOW).map((p) => p.text), looked: match.length };
}

export interface State {
  typed: string;
  /** a new phrase became the most searched one */
  rain: boolean;
  /** and the lists were built again after that */
  built: boolean;
  rising: boolean;
  revealed: boolean;
  prediction: string | null;
}
export type Action =
  | { type: "type"; text: string }
  | { type: "next" }
  | { type: "rain" }
  | { type: "build" }
  | { type: "rising"; on: boolean }
  | { type: "predict"; value: string }
  | { type: "reset" };
export const init = (): State => ({ typed: "", rain: false, built: false, rising: false, revealed: false, prediction: null });

export const clean = (text: string) => text.toLowerCase().replace(/^\s+/, "").slice(0, 24);

/** What the prepared lists answer, with the short list of rising searches put on top if it is on. */
export function prepared(s: State): string[] {
  const list = rank(s.typed, s.rain && s.built).best;
  return s.rising && s.rain && NEW_PHRASE.text.startsWith(s.typed) && !list.includes(NEW_PHRASE.text) ? [NEW_PHRASE.text, ...list].slice(0, SHOW) : list;
}
/** Phrases looked at for each letter typed so far, when ranking on every key. */
export const perKey = (s: State) => Array.from(s.typed, (_, i) => ({ start: s.typed.slice(0, i + 1), looked: rank(s.typed.slice(0, i + 1), s.rain).looked }));
/** Reads for the same letters with prepared lists: one a key, and one more for the rising searches. */
export const reads = (s: State) => s.typed.length * (s.rising ? 2 : 1);
export const missing = (s: State) => s.typed !== "" && rank(s.typed, s.rain).best.includes(NEW_PHRASE.text) && !prepared(s).includes(NEW_PHRASE.text);

const typing = (s: State, text: string): State => ({ ...s, typed: text, revealed: s.revealed || text.length >= 3 });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "type": return typing(s, clean(a.text));
    case "next": return typing(s, EXAMPLE.startsWith(s.typed) ? EXAMPLE.slice(0, s.typed.length + 1) : EXAMPLE[0]);
    case "rain": return { ...s, rain: true, built: false };
    case "build": return { ...s, built: s.rain };
    case "rising": return { ...s, rising: a.on };
  }
}
