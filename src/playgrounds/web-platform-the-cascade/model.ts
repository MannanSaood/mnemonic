// Purpose: after this, the reader can answer "why does this rule win, and at which step was it decided?"
// Insight: the cascade is a list of questions. Layers are asked before specificity, so a weak rule in a
// later layer beats a strong rule in an earlier one.
//
// The view writes these rules into a real stylesheet and reads the winner from the browser. The model
// makes the same comparison, so that each step can be shown and tested.

export type Id = "A" | "B" | "C" | "D" | "E";
export type Layer = "library" | "app" | "none";
export type Spec = [number, number, number];
export interface Rule { id: Id; from: "library" | "ours"; selector: string; spec: Spec; color: string; colorName: string }

export const RULES: Rule[] = [
  { id: "A", from: "library", selector: ".btn", spec: [0, 1, 0], color: "#4A5F70", colorName: "grey" },
  { id: "B", from: "library", selector: "#shop .card .btn", spec: [1, 2, 0], color: "#0F7558", colorName: "green" },
  { id: "C", from: "ours", selector: "button", spec: [0, 0, 1], color: "#8C3B00", colorName: "brown" },
  { id: "D", from: "ours", selector: ".btn.buy", spec: [0, 2, 0], color: "#5B3B9E", colorName: "purple" },
  { id: "E", from: "ours", selector: ".buy", spec: [0, 1, 0], color: "#0B6E8A", colorName: "teal" },
];
export const ruleOf = (id: Id) => RULES.find((r) => r.id === id)!;

export type StepName = "importance" | "layer" | "specificity" | "order";
export interface Step { name: StepName; left: Id[] }
export interface Outcome { winner: Id; steps: Step[]; decidedBy: StepName }

const compareSpec = (a: Spec, b: Spec) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

export interface State {
  layers: Record<Id, Layer>;
  important: Id[];
  /** the order of the names in the @layer line */
  names: ("library" | "app")[];
  /** the order of the rules in the files */
  order: Id[];
  started: boolean;
  /** a rule of ours has won, and nothing was marked !important */
  solved: { id: Id; over: Id; by: StepName } | null;
  prediction: Id | null;
  changes: number;
}

export const init = (): State => ({
  layers: { A: "none", B: "none", C: "none", D: "none", E: "none" }, important: [], names: ["library", "app"],
  order: ["A", "B", "C", "D", "E"], started: false, solved: null, prediction: null, changes: 0,
});

/** Position of a layer: higher wins. Important rules turn it around, and no layer is then the weakest. */
export function layerRank(s: State, id: Id): number {
  const l = s.layers[id], n = l === "none" ? s.names.length : s.names.indexOf(l);
  return s.important.includes(id) ? -n : n;
}

export function decide(s: State): Outcome {
  let left = [...s.order];
  const steps: Step[] = [];
  let decidedBy: StepName = "order";
  const keep = (name: StepName, score: (id: Id) => number) => {
    if (left.length === 1) return;
    const top = Math.max(...left.map(score));
    left = left.filter((id) => score(id) === top);
    steps.push({ name, left });
    if (left.length === 1) decidedBy = name;
  };
  keep("importance", (id) => (s.important.includes(id) ? 1 : 0));
  keep("layer", (id) => layerRank(s, id));
  if (left.length > 1) {
    const top = left.map((id) => ruleOf(id).spec).sort(compareSpec).at(-1)!;
    keep("specificity", (id) => (compareSpec(ruleOf(id).spec, top) === 0 ? 1 : 0));
  }
  keep("order", (id) => s.order.indexOf(id));
  return { winner: left[0], steps, decidedBy };
}

/** The stylesheet of the state, as the browser gets it. */
export function css(s: State): string {
  const text = (id: Id) => {
    const r = ruleOf(id), bang = s.important.includes(id) ? " !important" : "";
    const rule = `${r.selector} { background: ${r.color}${bang}; --won: ${id}${bang}; }`;
    return s.layers[id] === "none" ? rule : `@layer ${s.layers[id]} { ${rule} }`;
  };
  return [`@layer ${s.names.join(", ")};`, ...s.order.map(text)].join("\n");
}

export type Action =
  | { type: "start" }
  | { type: "layer"; id: Id; layer: Layer }
  | { type: "libraryLayer" }
  | { type: "important"; id: Id }
  | { type: "swapNames" }
  | { type: "move"; id: Id; by: -1 | 1 }
  | { type: "predict"; value: Id }
  | { type: "reset" };

function check(s: State): State {
  const next = { ...s, started: true, changes: s.changes + 1 };
  const o = decide(next);
  if (next.important.length === 0 && ruleOf(o.winner).from === "ours") next.solved = { id: o.winner, over: "B", by: o.decidedBy };
  return next;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "start": return { ...s, started: true };
    case "layer": return check({ ...s, layers: { ...s.layers, [a.id]: a.layer } });
    case "libraryLayer": return check({ ...s, layers: { ...s.layers, A: "library", B: "library" } });
    case "important": return check({ ...s, important: s.important.includes(a.id) ? s.important.filter((x) => x !== a.id) : [...s.important, a.id] });
    case "swapNames": return check({ ...s, names: [s.names[1], s.names[0]] });
    case "move": {
      const i = s.order.indexOf(a.id), j = i + a.by;
      if (j < 0 || j >= s.order.length) return s;
      const order = [...s.order];
      [order[i], order[j]] = [order[j], order[i]];
      return check({ ...s, order });
    }
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
