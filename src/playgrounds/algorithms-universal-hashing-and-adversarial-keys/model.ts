// After this, the reader can answer: why does a public hash function let somebody choose who
// shares a queue, and where does a secret have to go to stop that? The reader finds ids that
// collide, then tries a secret added to the result (they stay together) and a secret multiplied
// in before the worker is picked (they scatter, differently after every restart).

export const WORKERS = 10;
export const PRIME = 10007;
export const PICKS = 8;
export const MANY = 500;

/** 40 account ids. Eight of them end in 7, eight in 2, and the rest are spread over the other digits. */
export const IDS = [
  1027, 1132, 1204, 1357, 1469, 1583, 1642, 1690, 2087, 2115, 2202, 2348, 2431, 2577, 2606, 2759,
  3012, 3148, 3267, 3373, 3482, 3564, 3695, 3801, 4129, 4217, 4336, 4452, 4570, 4703, 4888, 4937,
  5072, 5191, 5245, 5386, 5477, 5612, 5734, 5859,
];

export type Defence = "none" | "add" | "multiply";
export type Prediction = "spread" | "together" | "stay";
export interface Secret { a: number; b: number }
export interface State {
  picked: number[]; defence: Defence; secret: Secret; rng: number; starts: number[];
  many: { mean: number; worst: number } | null; prediction: Prediction | null; revealed: boolean;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "toggle"; id: number }
  | { type: "attack" }
  | { type: "defence"; defence: Defence }
  | { type: "restart" }
  | { type: "many" }
  | { type: "reset" };

/** The worker for an id. "none" is the last digit, so anybody can work it out. */
export function worker(id: number, d: Defence, { a, b }: Secret): number {
  if (d === "none") return id % WORKERS;
  if (d === "add") return ((id % WORKERS) + b) % WORKERS;
  return ((a * id + b) % PRIME) % WORKERS;
}

export function load(ids: number[], d: Defence, s: Secret): number[][] {
  const queues: number[][] = Array.from({ length: WORKERS }, () => []);
  for (const id of ids) queues[worker(id, d, s)].push(id);
  return queues;
}
export const longest = (queues: number[][]) => Math.max(...queues.map((q) => q.length));

const next = (x: number) => (x * 48271) % 2147483647;
/** A new secret. The last digit of b is never 0, so that adding it always moves the keys. */
function draw(rng: number, d: Defence): { secret: Secret; rng: number } {
  const r1 = next(rng), r2 = next(r1);
  return { rng: r2, secret: d === "add" ? { a: 1, b: 1 + (r2 % 9) } : { a: 1 + (r1 % (PRIME - 1)), b: r2 % PRIME } };
}

export const init = (): State => ({ picked: [], defence: "none", secret: { a: 1, b: 0 }, rng: 20261, starts: [], many: null, prediction: null, revealed: false });

const inOneQueue = (s: State) => s.picked.length >= 5 && longest(load(s.picked, "none", s.secret)) === s.picked.length;
export const canDefend = inOneQueue;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "toggle": {
      if (s.defence !== "none") return s;
      const has = s.picked.includes(a.id);
      if (!has && s.picked.length >= PICKS) return s;
      return { ...s, picked: has ? s.picked.filter((i) => i !== a.id) : [...s.picked, a.id] };
    }
    case "attack": return s.defence === "none" ? { ...s, picked: IDS.filter((i) => i % WORKERS === 7) } : s;
    case "defence": {
      if (a.defence === "none") return { ...s, defence: "none", secret: { a: 1, b: 0 }, starts: [], many: null };
      if (!inOneQueue(s)) return s;
      const d = draw(s.rng, a.defence);
      return { ...s, ...d, defence: a.defence, starts: [longest(load(s.picked, a.defence, d.secret))], many: null, revealed: s.revealed || a.defence === "add" };
    }
    case "restart": {
      if (s.defence === "none") return s;
      const d = draw(s.rng, s.defence);
      return { ...s, ...d, starts: [...s.starts, longest(load(s.picked, s.defence, d.secret))].slice(-12) };
    }
    case "many": {
      if (s.defence === "none") return s;
      let rng = s.rng, sum = 0, worst = 0;
      for (let i = 0; i < MANY; i++) {
        const d = draw(rng, s.defence); rng = d.rng;
        const l = longest(load(s.picked, s.defence, d.secret));
        sum += l; worst = Math.max(worst, l);
      }
      return { ...s, rng, many: { mean: sum / MANY, worst } };
    }
    case "reset": return init();
  }
}

export function summary(s: State): string {
  const n = s.picked.length, now = longest(load(s.picked, s.defence, s.secret));
  if (s.defence === "none") {
    if (!n) return "Pick ids that will share a worker. The rule is the last digit.";
    return now === n && n >= 5
      ? `All ${n} of your ids wait at worker ${worker(s.picked[0], "none", s.secret)}, and nine workers are idle. Your list works again tomorrow, because the rule is the same tomorrow.`
      : `Your ${n} ${n === 1 ? "id is" : "ids are"} in queues of at most ${now}. Pick ids with the same last digit, ${Math.max(5, n)} or more.`;
  }
  if (s.defence === "add") return `The secret moved your ${n} ids to worker ${worker(s.picked[0], "add", s.secret)}, and all ${n} moved together. They had already collided when the secret came in. Restart as often as you like.`;
  const avg = s.many ? ` Over ${MANY} restarts the longest queue held ${s.many.mean.toFixed(1)} of them on average.` : "";
  return `Your ${n} ids collided under the public rule, and now the longest queue holds ${now}.${avg} Your list was made before the secret was drawn, so it is as good as any other list.`;
}
