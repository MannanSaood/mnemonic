// After this, the reader can answer: how likely is it that many independent parts add up to more than the limit?
// Insight: write each part as a list, with the chance of size k at place k. Multiplying two lists as if they
// were polynomials gives the list for the sum. So 3^24 cases become 24 short multiplications.

export type Poly = number[];
export type Kind = "small" | "mixed";
export type Prediction = "average" | "little" | "hundred" | "worst";
/** Place k: the chance that a container needs k GB. */
export const KINDS: Record<Kind, Poly> = { mixed: [0, 0.7, 0.2, 0, 0, 0, 0.1], small: [0, 0.5, 0.3, 0.2] };
export const COINS = [1, 2, 5, 10, 20, 50];

export function multiply(a: Poly, b: Poly, limit = Infinity): Poly {
  const out = new Array<number>(Math.min(a.length + b.length - 1, limit + 1)).fill(0);
  a.forEach((x, i) => { if (x) b.forEach((y, j) => { if (i + j < out.length) out[i + j] += x * y; }); });
  return out;
}
export function total(kind: Kind, containers: number): Poly {
  let list: Poly = [1];
  for (let i = 0; i < containers; i++) list = multiply(list, KINDS[kind]);
  return list;
}
export const risk = (list: Poly, host: number) => list.reduce((sum, p, k) => (k > host ? sum + p : sum), 0);
export const average = (list: Poly) => list.reduce((sum, p, k) => sum + k * p, 0);
/** The smallest host that is too small at most this often. */
export function smallestHost(list: Poly, allowed: number): number {
  let host = list.length - 1, sum = 0;
  while (host > 0 && sum + list[host] <= allowed) sum += list[host--];
  return host;
}
/** The products that go into place k. */
export const pairs = (a: Poly, b: Poly, k: number) => a.map((x, i) => ({ i, j: k - i, x, y: b[k - i] ?? 0 })).filter((p) => p.j >= 0 && p.x > 0 && p.y > 0);

/** A list with a 1 at each multiple of the coin: 1 + x^c + x^2c + … */
export const coinList = (coin: number, amount: number): Poly => Array.from({ length: amount + 1 }, (_, k) => (k % coin === 0 ? 1 : 0));
export const ways = (coins: number[], amount: number) => coins.reduce<Poly>((list, c) => multiply(list, coinList(c, amount), amount), [1])[amount] ?? 0;

export interface State { kind: Kind; containers: number; host: number; place: number; coins: number[]; amount: number; prediction: Prediction | null; revealed: boolean }
export type Action = { type: "predict"; value: Prediction } | { type: "kind"; value: Kind } | { type: "containers"; value: number } | { type: "host"; value: number } | { type: "place"; value: number } | { type: "coin"; value: number } | { type: "amount"; value: number } | { type: "reset" };
export const init = (): State => ({ kind: "mixed", containers: 2, host: 64, place: 3, coins: [1, 2, 5], amount: 10, prediction: null, revealed: false });
export function step(s: State, a: Action): State {
  const open = (n: State): State => ({ ...n, revealed: n.revealed || (n.kind === "mixed" && n.containers === 24 && n.host !== s.host) });
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "kind": return { ...s, kind: a.value };
    case "containers": return { ...s, containers: a.value };
    case "host": return open({ ...s, host: a.value });
    case "place": return { ...s, place: a.value };
    case "coin": return { ...s, coins: s.coins.includes(a.value) ? s.coins.filter((c) => c !== a.value) : [...s.coins, a.value].sort((x, y) => x - y) };
    case "amount": return { ...s, amount: a.value };
    case "reset": return init();
  }
}
