// eBPF fundamentals: build the program.
//
// After this, the reader can answer: where must a program sit to see a failure, why does the kernel
// refuse an unchecked pointer, and what does a map save compared with a line for each event?
//
// Three programs open files at a fixed rate. The hook decides what can be known, the check decides
// whether the program loads, and the way out decides what has to be read.

export interface Opener { name: string; ok: number; missing: number } // per second
export const OPENERS: Opener[] = [
  { name: "nginx", ok: 9_000, missing: 0 },
  { name: "cron-sync", ok: 40, missing: 3_000 },
  { name: "php-fpm", ok: 2_600, missing: 1_300 },
];
export const CULPRIT = "cron-sync";
export const SECONDS = 10;

export type Hook = "enter" | "exit";
export type Out = "map" | "lines";
export interface Setup { hook: Hook; check: boolean; out: Out }
export const START: Setup = { hook: "enter", check: true, out: "map" };

export interface Result {
  /** the verifier lets it in */ loads: boolean;
  /** what is counted for each program, in SECONDS */ rows: { name: string; n: number }[];
  /** what your process has to read */ read: number;
  /** the culprit is on top, and what is counted are failures */ found: boolean;
}
export function run(s: Setup): Result {
  // Without a lookup there is no pointer to check, so lines always load.
  const loads = s.out === "lines" || s.check;
  if (!loads) return { loads, rows: [], read: 0, found: false };
  const rows = OPENERS.map((o) => ({ name: o.name, n: (s.hook === "enter" ? o.ok + o.missing : o.missing) * SECONDS }))
    .filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const events = rows.reduce((a, r) => a + r.n, 0);
  return { loads, rows, read: s.out === "map" ? rows.length : events, found: s.hook === "exit" && rows[0].name === CULPRIT };
}
export const best = (s: Setup) => { const r = run(s); return r.found && s.out === "map"; };

export function say(s: Setup): string {
  const r = run(s), n = r.read.toLocaleString("en-US");
  if (!r.loads) return "The kernel refuses the program: the lookup may return no pointer, and you use it without a check. Nothing has run, and nothing is broken.";
  if (s.hook === "enter") return `You see every open, and nginx is on top. At the start of the call nobody knows yet whether the file exists.${s.out === "lines" ? ` You also had to read ${n} lines.` : ""}`;
  if (s.out === "lines") return `It is ${CULPRIT}. To find that out, your process had to read and count ${n} lines.`;
  return `It is ${CULPRIT}, with 3,000 failures a second. Your process read ${n} numbers.`;
}

export type Guess = "enter" | "exit" | "either";
export interface State { guess: Guess | null; setup: Setup; ran: boolean; tried: number }
export type Action = { type: "guess"; value: Guess } | { type: "set"; value: Partial<Setup> } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ guess: null, setup: START, ran: false, tried: 0 });
export const revealed = (s: State) => s.tried > 0;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "set": return { ...s, setup: { ...s.setup, ...a.value }, ran: false };
    case "run": return { ...s, ran: true, tried: s.tried + 1 };
    case "reset": return init();
  }
}
