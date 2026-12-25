// After this, the reader can answer: a job crashes between two steps, so what is lost and what
// happens twice? (It depends on whether the result and the place are saved together. A mail needs a
// number that its receiver remembers.)
//
// The run below is executed, step by step, from the saved values. Nothing is looked up in a table.

export type Order = "result" | "place" | "both";
export type Mail = "direct" | "numbered";
export const EVENTS = 5, EUROS = 10, CRASH_IN = 2;

/** One step of the work for one event. The names are what the reader clicks between. */
export type Op = "read" | "points" | "place" | "both" | "mail" | "tick";
export function steps(order: Order, mail: Mail): Op[] {
  const out: Op[] = order === "result" ? ["read", "points", "place"] : order === "place" ? ["read", "place", "points"] : ["read", "both"];
  if (mail === "direct") return order === "both" ? ["read", "mail", "both"] : [...out.slice(0, 2), "mail", ...out.slice(2)];
  return [...out, "mail", "tick"];
}
export const NAME: Record<Op, string> = { read: "read the purchase", points: "save the points", place: "save the place", both: "save points and place together", mail: "send the mail", tick: "tick the mail off" };
/** With a numbered mail, the wish to send it is saved in the same step as the points. */
export const opName = (op: Op, mail: Mail) => (mail === "numbered" && op === "both" ? "save points, place and mail together" : mail === "numbered" && op === "points" ? "save points and mail" : NAME[op]);

export interface Run { points: number; mails: number; requests: number; twice: boolean; redone: boolean }
/** Runs all events. The process stops in event CRASH_IN after `crash` steps, once, and starts again. */
export function play(order: Order, mail: Mail, crash: number | null): Run {
  const ops = steps(order, mail);
  let place = 0, points = 0, crashed = crash === null, redone = false;
  const waiting = new Set<number>(), sent = new Set<number>();
  let mails = 0, requests = 0;
  const send = (n: number) => { requests++; if (mail === "direct") mails++; else if (!sent.has(n)) { sent.add(n); mails++; } };
  while (place < EVENTS) {
    // A start: numbered mails that are still waiting go out first.
    for (const n of [...waiting]) { send(n); waiting.delete(n); }
    let n = place;
    for (; n < EVENTS; n++) {
      let stop = false;
      for (let i = 0; i <= ops.length; i++) {
        if (!crashed && n === CRASH_IN && i === crash) { crashed = true; stop = true; redone = place === n && i > 0; break; }
        const op = ops[i];
        if (op === "points" || op === "both") { points += EUROS; if (mail === "numbered") waiting.add(n); }
        if (op === "place" || op === "both") place = n + 1;
        if (op === "mail") send(n);
        if (op === "tick") waiting.delete(n);
      }
      if (stop) break;
    }
  }
  return { points, mails, requests, twice: requests > mails, redone };
}
export const good = (r: Run) => ({ points: r.points === EVENTS * EUROS, mails: r.mails === EVENTS });

export interface State { order: Order; mail: Mail; crash: number | null; guess: string | null; seen: number[] }
export type Action = { type: "guess"; value: string } | { type: "order"; value: Order } | { type: "mail"; value: Mail } | { type: "crash"; at: number } | { type: "all" } | { type: "reset" };
export const init = (): State => ({ order: "result", mail: "direct", crash: null, guess: null, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.crash !== null ? s : { ...s, guess: a.value };
    case "order": return { ...s, order: a.value, crash: null, seen: [] };
    case "mail": return { ...s, mail: a.value, crash: null, seen: [] };
    case "crash": return a.at < 0 || a.at > steps(s.order, s.mail).length ? s : { ...s, crash: a.at, seen: [...new Set([...s.seen, a.at])].sort((x, y) => x - y) };
    case "all": { const n = steps(s.order, s.mail).length; return { ...s, crash: s.crash ?? n, seen: Array.from({ length: n + 1 }, (_, i) => i) }; }
    case "reset": return init();
  }
}
