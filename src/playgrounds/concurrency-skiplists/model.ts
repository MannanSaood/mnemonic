// A sorted list with express lanes above it. The reader searches it with more and with fewer lanes, and then
// stops an insert halfway and lets others search.
//
// Purpose. After this, the reader can answer: "Why can others read a skip list while somebody inserts into it?"
// The bottom list alone decides what is in it, and the lanes above are only short cuts. So link the new node at
// the bottom first. Every state in between is a correct list.

/** 32 keys, 10 to 320. Heights are like the ones that coin flips give: about half reach the next lane. */
export const HEIGHTS = [1, 2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 1, 5, 1, 2, 1, 3, 1, 1, 2, 1, 4, 1, 1, 2, 1, 3, 1, 1, 2, 1, 1];
export const KEYS = HEIGHTS.map((_, i) => (i + 1) * 10);
export const MAX = 5;
export const NEW_KEY = 165;
export const NEW_HEIGHT = 4;
export type Lanes = 1 | 2 | 3 | 5;
export const LANES: readonly Lanes[] = [1, 2, 3, 5];
/** Which lane an insert links first. */
export type Order = "bottom" | "top";

export interface Node { key: number; height: number; next: (Node | null)[] }
/** Builds the list, with the new key linked into `linked` of its lanes. */
export function build(lanes: Lanes, order: Order = "bottom", linked = 0): Node {
  const make = (key: number, height: number): Node => ({ key, height, next: Array(height).fill(null) });
  const head = make(0, lanes), last = Array<Node>(lanes).fill(head);
  KEYS.forEach((key, i) => {
    const n = make(key, Math.min(HEIGHTS[i], lanes));
    for (let l = 0; l < n.height; l++) { last[l].next[l] = n; last[l] = n; }
  });
  const height = Math.min(NEW_HEIGHT, lanes), fresh = make(NEW_KEY, height), before = path(head, NEW_KEY).before;
  const lanesInOrder = Array.from({ length: height }, (_, i) => (order === "bottom" ? i : height - 1 - i));
  for (const l of lanesInOrder.slice(0, linked)) { fresh.next[l] = before[l].next[l]; before[l].next[l] = fresh; }
  return head;
}

export interface Hop { key: number; lane: number }
/** Walks to the last node before `key`. Returns the nodes it stood on, and that node for each lane. */
export function path(head: Node, key: number): { hops: Hop[]; before: Node[]; found: boolean; looks: number } {
  let at = head, looks = 0;
  const hops: Hop[] = [{ key: 0, lane: head.height - 1 }], before = Array<Node>(head.height).fill(head);
  for (let l = head.height - 1; l >= 0; l--) {
    if (l < head.height - 1) hops.push({ key: at.key, lane: l });
    for (;;) {
      looks++; // one comparison with the next node in this lane
      const next = at.next[l];
      if (!next || next.key >= key) break;
      at = next;
      hops.push({ key: at.key, lane: l });
    }
    before[l] = at;
  }
  return { hops, before, found: at.next[0]?.key === key, looks };
}
/** Average number of comparisons over all keys. */
export const average = (lanes: Lanes) => { const h = build(lanes); return KEYS.reduce((n, k) => n + path(h, k).looks, 0) / KEYS.length; };
/** Old keys that a search cannot find while the insert is stopped. */
export const lost = (order: Order, linked: number) => { const h = build(5, order, linked); return KEYS.filter((k) => !path(h, k).found); };

export type Guess = "found" | "missed" | "broken";
export const ANSWER: Guess = "found";
export interface State { lanes: Lanes; target: number; seen: Lanes[]; order: Order; linked: number; checked: string[]; guess: Guess | null }
export type Action = { type: "guess"; guess: Guess } | { type: "lanes"; lanes: Lanes } | { type: "target"; target: number } | { type: "order"; order: Order } | { type: "link" } | { type: "reset" };
export const TARGETS = [70, 200, 310] as const;
export const init = (): State => ({ lanes: 1, target: 310, seen: [1], order: "bottom", linked: 0, checked: [], guess: null });
export const revealed = (s: State) => s.checked.includes("bottom1");
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "lanes": return { ...s, lanes: a.lanes, seen: s.seen.includes(a.lanes) ? s.seen : [...s.seen, a.lanes] };
    case "target": return { ...s, target: a.target };
    case "order": return { ...s, order: a.order, linked: 0 };
    case "link": {
      if (s.linked >= NEW_HEIGHT) return s;
      const linked = s.linked + 1, id = s.order + linked;
      return { ...s, linked, checked: s.checked.includes(id) ? s.checked : [...s.checked, id] };
    }
    case "reset": return init();
  }
}
