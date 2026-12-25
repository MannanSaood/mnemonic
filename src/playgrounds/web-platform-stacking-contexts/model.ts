// Purpose: after this, the reader can answer "which element keeps this menu behind, and what do I change?"
// Insight: z-index is compared inside one stacking context. A parent with a transform or an opacity below 1
// starts one, so the child's number is never compared with the rest of the page.
//
// The scene is real CSS. The model builds the same tree, sorts it, and is compared with what the
// browser's hit test reports.

export interface Node { name: string; z: number | "auto"; why: string[]; children: Node[] }
export const isContext = (n: Node) => n.why.length > 0;

/** What is compared in this context, without looking into other contexts. */
const members = (n: Node): Node[] => n.children.flatMap((c) => (isContext(c) ? [c] : [c, ...members(c)]));
export function paint(n: Node): string[] {
  const level = (m: Node) => (m.z === "auto" ? 0 : m.z);
  return [n.name, ...members(n).sort((a, b) => level(a) - level(b)).flatMap((m) => (isContext(m) ? paint(m) : [m.name]))];
}

export const TOTAL_Z = 2;
export const MENU_LEVELS = [1, 10, 9999, 1000000] as const;
export type Way = "transform" | "raise" | "top";
export interface State {
  menuZ: number;
  transform: boolean;
  opacity: boolean;
  cardZ: "auto" | 1 | 3;
  top: boolean;
  prediction: "menu" | "total" | null;
  revealed: boolean;
  /** tries with a new number that did not help */
  numbers: number;
  /** different ways that brought the menu to the front */
  ways: Way[];
}
export const init = (): State => ({ menuZ: 10, transform: true, opacity: false, cardZ: "auto", top: false, prediction: null, revealed: false, numbers: 0, ways: [] });

export function tree(s: State): Node {
  const why = [s.transform && "transform", s.opacity && "opacity below 1", s.cardZ !== "auto" && "z-index"].filter((x): x is string => !!x);
  const menu: Node = { name: "menu", z: s.menuZ, why: ["z-index"], children: [] };
  const card: Node = { name: "card", z: s.cardZ, why, children: s.top ? [] : [menu] };
  return { name: "page", z: "auto", why: ["root"], children: [card, { name: "total", z: TOTAL_Z, why: ["z-index"], children: [] }] };
}
/** What lies in front where the menu and the total bar meet. */
export function front(s: State): "menu" | "total" {
  if (s.top) return "menu";
  const order = paint(tree(s));
  return order.indexOf("menu") > order.indexOf("total") ? "menu" : "total";
}
export function explain(s: State): string {
  if (s.top) return "The menu is in the top layer. It is drawn after the whole page, so no number is compared.";
  const why = tree(s).children[0].why;
  if (!why.length) return `The card starts no context, so the menu is compared with the total bar directly: ${s.menuZ.toLocaleString("en")} against ${TOTAL_Z}.`;
  const level = s.cardZ === "auto" ? 0 : s.cardZ;
  return `The card starts a context because of its ${why.join(" and its ")}. So the card is compared with the total bar, ${level} against ${TOTAL_Z}, and the menu's ${s.menuZ.toLocaleString("en")} stays inside the card.`;
}

export type Action =
  | { type: "menuZ"; z: number }
  | { type: "transform" }
  | { type: "opacity" }
  | { type: "cardZ"; z: State["cardZ"] }
  | { type: "top" }
  | { type: "look" }
  | { type: "predict"; value: "menu" | "total" }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  const won = (n: State, way: Way): State => {
    n = { ...n, revealed: true };
    return front(s) === "total" && front(n) === "menu" && !n.ways.includes(way) ? { ...n, ways: [...n.ways, way] } : n;
  };
  switch (a.type) {
    case "menuZ": {
      const n = { ...s, menuZ: a.z, revealed: true };
      return a.z !== s.menuZ && front(n) === "total" && front(s) === "total" ? { ...n, numbers: s.numbers + 1 } : n;
    }
    case "transform": return won({ ...s, transform: !s.transform }, "transform");
    case "opacity": return won({ ...s, opacity: !s.opacity }, "transform");
    case "cardZ": return won({ ...s, cardZ: a.z }, a.z === "auto" ? "transform" : "raise");
    case "top": return won({ ...s, top: !s.top }, "top");
    case "look": return { ...s, revealed: true };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
