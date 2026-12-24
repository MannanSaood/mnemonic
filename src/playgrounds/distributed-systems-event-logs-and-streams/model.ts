// Purpose. After this, the reader can answer: "A new reader arrives today, a reader crashes halfway,
// and two events of one order are handled the wrong way round. What did the log and the positions
// do in each case?" Order events sit in a log with two partitions. A mailer sends one email per
// event and keeps a committed position in each partition. The reader advances it, crashes it
// between its two steps, moves the commit before or after the work, and adds a second reader that
// starts at the beginning.
// Simplified: one mailer reads both partitions, it commits after every event, and nothing expires.

export type Stage = "placed" | "paid" | "shipped";
export type Goal = "past" | "twice" | "never" | "order" | "safe";
export interface Event { order: "A" | "B" | "C"; stage: Stage }
/** What the shop does, in this order. */
export const STORY: Event[] = [
  { order: "A", stage: "placed" }, { order: "A", stage: "paid" }, { order: "B", stage: "placed" },
  { order: "B", stage: "paid" }, { order: "A", stage: "shipped" }, { order: "C", stage: "placed" },
  { order: "B", stage: "shipped" }, { order: "C", stage: "paid" }, { order: "C", stage: "shipped" },
];
export const START = 6;
export const PARTITIONS = [0, 1] as const;
export type Part = 0 | 1;

export interface Mail { event: number; repeat: boolean; early: boolean }
export interface State {
  /** the key of each message: the order, or none */
  keyed: boolean;
  commitFirst: boolean;
  /** how much of the story has been published */
  published: number;
  /** the mailer's committed position in each partition: the offset it reads next */
  mailer: [number, number];
  mails: Mail[];
  crashes: number;
  /** the sales report's position, or null while it does not exist */
  report: [number, number] | null;
  /** events the mailer had already handled when the report last read from offset 0 */
  past: number;
  log: { id: number; ok: boolean; path: string[]; text: string }[];
  done: Goal[];
}
export type Action =
  | { type: "handle"; part: Part }
  | { type: "crash"; part: Part }
  | { type: "publish" }
  | { type: "report" }
  | { type: "rewind" }
  | { type: "keyed"; on: boolean }
  | { type: "commitFirst"; on: boolean }
  | { type: "reset" };

const HOME: Record<Event["order"], Part> = { A: 0, B: 1, C: 0 };
/** The partition of the i-th event. With a key it follows from the order; without one they take turns. */
export const partOf = (keyed: boolean, i: number): Part => (keyed ? HOME[STORY[i].order] : ((i % 2) as Part));
/** The events of a partition, as indexes into the story. The place in the list is the offset. */
export const lane = (s: Pick<State, "keyed" | "published">, p: Part) =>
  STORY.slice(0, s.published).flatMap((_, i) => (partOf(s.keyed, i) === p ? [i] : []));
export const label = (i: number) => `${STORY[i].order} ${STORY[i].stage}`;
export const waiting = (s: State) => PARTITIONS.reduce<number>((n, p) => n + lane(s, p).length - s.mailer[p], 0);
/** Events the mailer has moved past and never mailed. */
export const lost = (s: State) => PARTITIONS.flatMap((p) => lane(s, p).slice(0, s.mailer[p]).filter((i) => !s.mails.some((m) => m.event === i)));

export const init = (): State => ({ keyed: true, commitFirst: false, published: START, mailer: [0, 0], mails: [], crashes: 0, report: null, past: 0, log: [], done: [] });

const say = (s: State, ok: boolean, path: string[], text: string): State =>
  ({ ...s, log: [{ id: (s.log[0]?.id ?? 0) + 1, ok, path, text }, ...s.log].slice(0, 4) });

function mail(s: State, i: number): State {
  const e = STORY[i], unread = PARTITIONS.flatMap((p) => lane(s, p).slice(s.mailer[p]));
  const early = unread.some((j) => j < i && STORY[j].order === e.order);
  return { ...s, mails: [...s.mails, { event: i, repeat: s.mails.some((m) => m.event === i), early }] };
}
const move = (s: State, p: Part): State => ({ ...s, mailer: s.mailer.map((x, q) => (q === p ? x + 1 : x)) as [number, number] });

function goals(s: State): State {
  const done = [...s.done], add = (g: Goal) => { if (!done.includes(g)) done.push(g); };
  if (s.past >= 3) add("past");
  if (s.mails.some((m) => m.repeat)) add("twice");
  if (lost(s).length) add("never");
  if (s.mails.some((m) => m.early)) add("order");
  if (s.keyed && s.crashes > 0 && s.mails.length && waiting(s) === 0 && !lost(s).length && !s.mails.some((m) => m.early)) add("safe");
  return done.length === s.done.length ? s : { ...s, done };
}

function act(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    // another key means another topic: the log and the readers start over, the goals stay
    case "keyed": return a.on === s.keyed ? s : { ...init(), keyed: a.on, commitFirst: s.commitFirst, done: s.done };
    case "commitFirst": return { ...s, commitFirst: a.on };
    case "publish": {
      if (s.published === STORY.length) return s;
      const i = s.published, p = partOf(s.keyed, i), n = { ...s, published: i + 1 };
      return say(n, true, ["shop", `partition ${p}`, `offset ${lane(n, p).length - 1}`], `"${label(i)}" is added at the end of partition ${p}. ${s.keyed ? `Order ${STORY[i].order} always goes there.` : "It has no key, so it goes wherever the next one is due."}`);
    }
    case "handle": {
      const i = lane(s, a.part)[s.mailer[a.part]];
      if (i === undefined) return s;
      const n = move(mail(s, i), a.part), m = n.mails.at(-1)!;
      const text = m.repeat ? `The customer gets the "${label(i)}" email a second time. The log had no record that the first one was sent.`
        : m.early ? `The customer reads "${label(i)}" before the earlier news about order ${STORY[i].order}, which still waits in the other partition.`
        : `The email "${label(i)}" is sent, and the position in partition ${a.part} moves to ${n.mailer[a.part]}. The event stays in the log.`;
      return say(n, !m.repeat && !m.early, [`partition ${a.part}`, "mailer", s.commitFirst ? "commit, send" : "send, commit"], text);
    }
    case "crash": {
      const i = lane(s, a.part)[s.mailer[a.part]];
      if (i === undefined) return s;
      const c = { ...s, crashes: s.crashes + 1 };
      return s.commitFirst
        ? say(move(c, a.part), false, [`partition ${a.part}`, "commit", "crash"], `The position was saved, then the mailer died. It restarts at offset ${s.mailer[a.part] + 1}, after "${label(i)}". That email is never sent.`)
        : say(mail(c, i), false, [`partition ${a.part}`, "send", "crash"], `The email "${label(i)}" was sent, then the mailer died. It restarts at offset ${s.mailer[a.part]}, which is the same event.`);
    }
    case "report": {
      const from = s.report ?? [0, 0], to = PARTITIONS.map((p) => lane(s, p).length) as [number, number];
      const read = to[0] + to[1] - from[0] - from[1];
      if (read === 0) return s;
      const fresh = from[0] + from[1] === 0;
      const past = fresh ? PARTITIONS.reduce<number>((n, p) => n + s.mailer[p], 0) : s.past;
      return say({ ...s, report: to, past }, true, ["log", "sales report"], `The report reads ${read} event${read === 1 ? "" : "s"}${fresh && past ? `, and ${past} of them had already been handled by the mailer` : ""}. The mailer's position does not move.`);
    }
    case "rewind": return s.report ? say({ ...s, report: [0, 0] }, true, ["sales report", "offset 0"], "Only the report's own position changed. It can read everything again, for example after a bug fix.") : s;
  }
}
export const step = (s: State, a: Action): State => (a.type === "reset" ? init() : goals(act(s, a)));
