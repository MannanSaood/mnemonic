// After this, the reader can answer: which phase of a model call takes the time, what does
// streaming change, and why does sharing a machine make answers slower and cheaper?
// Plain arithmetic: prompt / reading speed, then answer tokens times the time of one step. The
// machine is invented: a step takes 19.5 ms plus 0.5 ms for each request that shares it.

export const BASE = 19.5, EACH = 0.5; // ms
export interface Setup { prompt: number; answer: number; readSpeed: number; share: number; stream: boolean }
export const START: Setup = { prompt: 2000, answer: 500, readSpeed: 5000, share: 1, stream: false };
export interface Times { read: number; write: number; total: number; /** when the user sees the first word */ seen: number; perUser: number; machine: number }
/** All times in seconds, speeds in tokens per second. */
export function times(s: Setup): Times {
  const stepMs = BASE + EACH * s.share, read = s.prompt / s.readSpeed, write = s.answer * stepMs / 1000, total = read + write;
  return { read, write, total, seen: s.stream ? read : total, perUser: 1000 / stepMs, machine: s.share * 1000 / stepMs };
}
export type Name = "prompt" | "answer" | "readSpeed" | "share";
export const RANGE: Record<Name, [number, number, number]> = { prompt: [100, 20000, 100], answer: [10, 2000, 10], readSpeed: [500, 50000, 500], share: [1, 128, 1] };

export interface State extends Setup { ran: boolean; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "try"; what: "prompt" | "answer" | "none" } | { type: "set"; name: Name; value: number } | { type: "stream"; on: boolean } | { type: "reset" };
export const init = (): State => ({ ...START, ran: false, prediction: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "try": return { ...s, ran: true, prompt: a.what === "prompt" ? START.prompt / 2 : START.prompt, answer: a.what === "answer" ? START.answer / 2 : START.answer };
    case "set": { const [lo, hi] = RANGE[a.name]; return { ...s, [a.name]: Number.isFinite(a.value) ? Math.min(hi, Math.max(lo, a.value)) : lo }; }
    case "stream": return { ...s, stream: a.on };
    case "reset": return init();
  }
}
