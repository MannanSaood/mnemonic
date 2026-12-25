// Purpose: after this, the reader can answer "what does a clean report of a checker not tell me?"
// Insight: a tool sees that a name is there. Only a person can tell if it says what to do. Two pages with
// 0 errors can differ in everything that matters to somebody who listens.
//
// The page in the view is made of real elements. This model works out what is announced for them.

export type Part = "photo" | "count" | "cart" | "more";
export const PARTS: Part[] = ["photo", "count", "cart", "more"];
export interface Option {
  /** what stands in the HTML */
  html: string;
  /** the name that results */
  name: string;
  /** what a simple checker reports, or null */
  error: string | null;
  /** can somebody who listens do the task with it */
  works: boolean;
}
export const ROLE: Record<Part, string> = { photo: "image", count: "edit field", cart: "button", more: "link" };
export const TASK: Record<Part, string> = { photo: "Know what the picture shows", count: "Order three packs", cart: "Put them into the cart", more: "Find the delivery times" };

export const OPTIONS: Record<Part, Option[]> = {
  photo: [
    { html: '<img src="IMG_4417.jpg">', name: "", error: "image without alt", works: false },
    { html: '<img src="IMG_4417.jpg" alt="IMG_4417.jpg">', name: "IMG_4417.jpg", error: null, works: false },
    { html: '<img src="IMG_4417.jpg" alt="Printer paper, pack of 500 sheets">', name: "Printer paper, pack of 500 sheets", error: null, works: true },
  ],
  count: [
    { html: '<input value="1">', name: "", error: "field without a label", works: false },
    { html: '<input value="1" aria-label="input">', name: "input", error: null, works: false },
    { html: '<label>Number of packs <input value="1"></label>', name: "Number of packs", error: null, works: true },
  ],
  cart: [
    { html: "<button><svg>...</svg></button>", name: "", error: "button without a name", works: false },
    { html: '<button aria-label="button"><svg>...</svg></button>', name: "button", error: null, works: false },
    { html: '<button aria-label="Add to cart"><svg>...</svg></button>', name: "Add to cart", error: null, works: true },
  ],
  more: [
    { html: '<a href="/delivery"><svg>...</svg></a>', name: "", error: "link without a text", works: false },
    { html: '<a href="/delivery">Read more</a>', name: "Read more", error: null, works: false },
    { html: '<a href="/delivery">Delivery times</a>', name: "Delivery times", error: null, works: true },
  ],
};

export interface State {
  pick: Record<Part, number>;
  open: boolean;
  runs: { errors: number; tasks: number }[];
  prediction: "error" | "none" | "guess" | null;
}
export type Action =
  | { type: "pick"; part: Part; at: number }
  | { type: "open" }
  | { type: "check" }
  | { type: "predict"; value: "error" | "none" | "guess" }
  | { type: "reset" };

export const init = (): State => ({ pick: { photo: 0, count: 0, cart: 0, more: 0 }, open: false, runs: [], prediction: null });
export const chosen = (s: State, p: Part) => OPTIONS[p][s.pick[p]];

/** What is read out, from top to bottom. */
export function lines(s: State): { role: string; name: string; part: Part | null }[] {
  return [
    { role: "heading", name: "Printer paper", part: null },
    ...PARTS.map((p) => ({ role: ROLE[p], name: chosen(s, p).name + (p === "count" ? `${chosen(s, p).name ? ", " : ""}1` : ""), part: p })),
  ];
}
export const errors = (s: State) => PARTS.flatMap((p) => chosen(s, p).error ?? []);
export const tasks = (s: State) => PARTS.filter((p) => chosen(s, p).works);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "pick": return { ...s, pick: { ...s.pick, [a.part]: a.at } };
    case "open": return { ...s, open: !s.open };
    case "check": {
      const run = { errors: errors(s).length, tasks: tasks(s).length };
      return { ...s, runs: [...s.runs, run] };
    }
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
