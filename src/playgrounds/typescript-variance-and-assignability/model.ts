// Purpose: after this, the reader can answer: "When may a list, a function or an object made for
// card payments stand in for one made for all payments, and when does the compiler let a bad swap
// through?"
//
// One insight: follow the values. Where values only come out, the more specific type may stand in.
// Where values go in, the more general one may. A list does both, so neither is safe, and
// TypeScript accepts one of them anyway. The reader swaps parts, reads the verdict, runs the
// program and hunts for the swaps that compile and then crash.
//
// The tests compile every case with strictFunctionTypes on and off, and run the emitted code.

export type Slot = "list" | "readonly" | "source" | "property" | "method";
export type Swap = "cardsForAll" | "allForCards";

export const SLOTS: Slot[] = ["list", "readonly", "source", "property", "method"];
export const SWAPS: Swap[] = ["cardsForAll", "allForCards"];

type Of = "Payment" | "CardPayment";
export interface Case { slot: Slot; swap: Swap; strict: boolean }

/** What the swap offers and what the other side asked for. */
export const have = (c: Pick<Case, "swap">): Of => (c.swap === "cardsForAll" ? "CardPayment" : "Payment");
export const want = (c: Pick<Case, "swap">): Of => (c.swap === "cardsForAll" ? "Payment" : "CardPayment");

export const SLOT: Record<Slot, { title: string; flow: "out" | "in" | "both"; type: (of: string) => string }> = {
  list: { title: "List", flow: "both", type: (of) => `${of}[]` },
  readonly: { title: "Read-only list", flow: "out", type: (of) => `readonly ${of}[]` },
  source: { title: "Function that returns", flow: "out", type: (of) => `() => ${of}` },
  property: { title: "Callback, as a property", flow: "in", type: (of) => `{ on: (p: ${of}) => void }` },
  method: { title: "Callback, as a method", flow: "in", type: (of) => `{ on(p: ${of}): void }` },
};

/** What the TypeScript compiler says about the swap. */
export function accepts(c: Case): boolean {
  const cards = c.swap === "cardsForAll";
  switch (c.slot) {
    case "list": case "readonly": case "source": return cards; // compared by what comes out
    case "property": return c.strict ? !cards : true; // compared by what goes in, only with the flag
    case "method": return true; // either direction will do
  }
}

/** The declarations every case shares. */
export const PRELUDE = [
  "type Payment = { id: string; cents: number };",
  "type CardPayment = Payment & { last4: string };",
  'const card: CardPayment = { id: "p1", cents: 4900, last4: "4242" };',
  'const transfer: Payment = { id: "p2", cents: 1200 };',
  'const label = (p: CardPayment) => "card " + p.last4.padStart(8, "*");',
];

export interface Program { offer: string; user: string; swap: string; after: string }

/** Three steps: what you have, who asked for the other type, and what happens after the swap. */
export function program(c: Case): Program {
  const cards = c.swap === "cardsForAll";
  const T = SLOT[c.slot].type(want(c));
  switch (c.slot) {
    case "list": return cards ? {
      offer: "const cards: CardPayment[] = [card];",
      user: "function addTransfer(all: Payment[]) { all.push(transfer); }",
      swap: "addTransfer(cards);", after: "cards.map(label);",
    } : {
      offer: "const all: Payment[] = [card, transfer];",
      user: "function print(cards: CardPayment[]) { cards.map(label); }",
      swap: "print(all);", after: "",
    };
    case "readonly": return cards ? {
      offer: "const cards: readonly CardPayment[] = [card];",
      user: "function sum(all: readonly Payment[]) { return all.reduce((s, p) => s + p.cents, 0); }",
      swap: "sum(cards);", after: "cards.map(label);",
    } : {
      offer: "const all: readonly Payment[] = [card, transfer];",
      user: "function print(cards: readonly CardPayment[]) { cards.map(label); }",
      swap: "print(all);", after: "",
    };
    case "source": return cards ? {
      offer: "const next = (): CardPayment => card;",
      user: `function total(read: ${T}) { return read().cents; }`,
      swap: "total(next);", after: "",
    } : {
      offer: "const next = (): Payment => transfer;",
      user: `function print(read: ${T}) { return label(read()); }`,
      swap: "print(next);", after: "",
    };
    default: {
      const offered = c.slot === "property" ? (of: Of, body: string) => `{ on: (p: ${of}) => ${body} }` : (of: Of, body: string) => `{ on(p: ${of}) { ${body}; } }`;
      return cards ? {
        offer: `const printer = ${offered("CardPayment", "label(p)")};`,
        user: `function publish(listener: ${T}) { listener.on(transfer); }`,
        swap: "publish(printer);", after: "",
      } : {
        offer: `const logger = ${offered("Payment", "p.cents")};`,
        user: `function publishCard(listener: ${T}) { listener.on(card); }`,
        swap: "publishCard(logger);", after: "",
      };
    }
  }
}

/** Whole program as real TypeScript; the swap stands on line SWAP_LINE. */
export const source = (c: Case): string => {
  const p = program(c);
  return [...PRELUDE, p.offer, p.user, p.swap, p.after, "export {};"].join("\n");
};
export const SWAP_LINE = PRELUDE.length + 3;

export const CRASH = "Cannot read properties of undefined (reading 'padStart')";

/** Does a value without last4 reach code that reads last4? The flag cannot change this. */
export function crashes(c: Pick<Case, "slot" | "swap">): boolean {
  const cards = c.swap === "cardsForAll";
  const flow = SLOT[c.slot].flow;
  if (flow === "both") return true;
  return flow === "out" ? !cards : cards;
}

export type Verdict = "good" | "caught" | "hole" | "overcautious";
export function verdict(c: Case): Verdict {
  if (accepts(c)) return crashes(c) ? "hole" : "good";
  return crashes(c) ? "caught" : "overcautious";
}

export const why = (c: Case): string => {
  const cards = c.swap === "cardsForAll";
  switch (c.slot) {
    case "list": return cards
      ? "The function writes into the list, and the list still belongs to somebody who expects cards only."
      : "The function reads every element as a card, and one of them is a bank transfer.";
    case "readonly": return cards
      ? "Nobody can write through this parameter, so the list still holds only cards afterwards."
      : "Reading is enough to go wrong: one element is a bank transfer.";
    case "source": return cards
      ? "Values only come out, and every card is a payment."
      : "The caller expects a card from each call and gets a bank transfer.";
    default: return cards
      ? "Values go in. The publisher may send any payment, and this callback can handle only cards."
      : "Values go in. The publisher sends cards, and a callback for all payments handles those too.";
  }
};

/** Swaps that compile and then crash, for one setting of the flag. */
export const holes = (strict: boolean): Case[] =>
  SLOTS.flatMap((slot) => SWAPS.map((swap): Case => ({ slot, swap, strict }))).filter((c) => verdict(c) === "hole");

/* ---------------- playground state ---------------- */

export type Predict = "refused" | "fine" | "crash";
export const PREDICT_ANSWER: Predict = "crash";
export type ChallengeId = "holes" | "flag" | "safe" | "wide";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "holes", text: "With the flag on, find both swaps that compile and crash." },
  { id: "flag", text: "Find the third hole, which exists only with the flag off." },
  { id: "safe", text: "Keep the cards-for-payments list and make it safe by choosing another part." },
  { id: "wide", text: "Find a place where the part for all payments may stand in for the card one." },
];

export interface State extends Case { ran: string[]; predict: Predict | null; done: ChallengeId[] }
export type Action =
  | { type: "slot"; value: Slot }
  | { type: "swap"; value: Swap }
  | { type: "strict"; value: boolean }
  | { type: "run" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const keyOf = (c: Case) => `${c.slot}/${c.swap}/${c.strict ? "on" : "off"}`;
export const hasRun = (s: State) => s.ran.includes(keyOf(s));
export const foundHoles = (s: State, strict: boolean) => holes(strict).filter((c) => s.ran.includes(keyOf(c)));

export const init = (): State => ({ slot: "list", swap: "cardsForAll", strict: true, ran: [], predict: null, done: [] });
export const revealed = (s: State) => s.ran.some((k) => k.startsWith("list/cardsForAll/"));

function reached(s: State): ChallengeId[] {
  const out: ChallengeId[] = [];
  if (foundHoles(s, true).length === holes(true).length) out.push("holes");
  if (s.ran.includes("property/cardsForAll/off")) out.push("flag");
  if (s.ran.some((k) => k.startsWith("readonly/cardsForAll"))) out.push("safe");
  if (s.ran.some((k) => /^(property|method)\/allForCards/.test(k))) out.push("wide");
  return out;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "run": {
      if (hasRun(s)) return s;
      const n = { ...s, ran: [...s.ran, keyOf(s)] };
      return { ...n, done: [...new Set([...s.done, ...reached(n)])] };
    }
    case "slot": return { ...s, slot: a.value };
    case "swap": return { ...s, swap: a.value };
    case "strict": return { ...s, strict: a.value };
  }
}
