// After this, the reader can answer: when is polling good enough, and what makes a stream lose
// nothing when the connection drops?
export const USERS = [100, 2000, 20000];
/** Changes for one viewer in an hour: a parcel, an auction, a price. */
export const RATES = [6, 60, 1800];
export const PAUSES = [1, 5, 30];
/** Minutes between two breaks of one connection. 0 means that it never breaks. */
export const BREAKS = [0, 60, 5];
/** Seconds until the client is back. */
export const GAP = 5;

export interface State { users: number; rate: number; pause: number; breaks: number; ids: boolean; both: boolean; touched: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "users" | "rate" | "pause" | "breaks"; value: number }
  | { type: "ids" }
  | { type: "both" }
  | { type: "reset" };
export const init = (): State => ({ users: 20000, rate: 6, pause: 30, breaks: 5, ids: false, both: false, touched: false, prediction: null });

export interface Way { requests: number; messages: number; open: number; delay: number; missed: number }
export interface Result { poll: Way & { empty: number }; stream: Way; socket: Way; news: number; best: "poll" | "stream" | "socket"; reason: string }
export function result(s: State): Result {
  const news = (s.users * s.rate) / 3600; // changes in a second, for all viewers
  const asks = s.users / s.pause;
  // a poll finds something new at most once for each pause, and the changes are spread evenly
  const full = Math.min(1, (s.rate * s.pause) / 3600);
  const back = s.breaks ? s.users / (s.breaks * 60) : 0;
  const lost = s.breaks && !s.ids ? s.rate * (GAP / (s.breaks * 60)) : 0;
  const line = { requests: back, messages: news, open: s.users, delay: 0.1, missed: lost };
  const best = s.both ? "socket" : asks <= 100 && s.pause >= 5 ? "poll" : "stream";
  const reason = s.both ? "Both sides talk all the time, so one connection for both directions pays for the extra work."
    : best === "poll" ? `${Math.round(asks)} requests a second are nothing special, and the server stays as it is.`
      : "News goes one way, and the browser does the reconnecting.";
  return { poll: { requests: asks, messages: 0, open: 0, delay: s.pause / 2, missed: 0, empty: 1 - full }, stream: line, socket: line, news, best, reason };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "ids": return { ...s, ids: !s.ids };
    case "both": return { ...s, both: !s.both };
    case "reset": return init();
    default: {
      const allowed = { users: USERS, rate: RATES, pause: PAUSES, breaks: BREAKS }[a.type];
      return allowed.includes(a.value) ? { ...s, [a.type]: a.value, touched: s.touched || (a.type === "pause" && a.value === 1) } : s;
    }
  }
}
