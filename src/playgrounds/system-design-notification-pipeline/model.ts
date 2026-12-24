// Notification pipeline playground: the same messages go through one shared queue and through a
// queue per channel, at the same moment.
//
// After this, the reader can answer: "Why is a push late when only the SMS provider is slow, and
// what stops a customer from getting the same text twice?"
// Core insight: a worker that waits for a slow provider cannot do anything else, so a shared pool
// fills up with one channel and all channels stop. Workers that stop in the middle of a call leave
// a question nobody on our side can answer: did the text go out? Noting it down before or after the
// call only picks the mistake. A key that the provider checks is what removes it.
//
// Assumed, not measured: 10 messages a second on each of three channels, 12 workers, 0.2 s for a
// normal call and 4 to 6 s for a slow one. The provider sends the text halfway through the call.
// Time moves in ticks of 0.1 s. Pure and deterministic: the state is a list of what the reader did,
// and every number comes from replaying it.

export type Channel = "push" | "email" | "sms";
export const CHANNELS: Channel[] = ["push", "email", "sms"];
export type Design = "shared" | "split";
/** when our own table says "sent", or whether the provider checks a key instead */
export type Guard = "after" | "before" | "key";

export const WORKERS = 12;
export const LANE_WORKERS = WORKERS / CHANNELS.length;
export const TICKS_PER_S = 10;
export const FAST_TICKS = 2;
export const REVEAL_S = 30;
export const MAX_S = 180;

export interface Job { id: number; channel: Channel; at: number }
export interface Call { job: Job; start: number; ticks: number }
export interface Lane {
  /** one queue for the shared design, one per channel for the split one */
  queues: Record<Channel | "all", Job[]>;
  workers: (Call | null)[];
  /** copies the customers got, per message that was cut off by a stop */
  copies: Map<number, number>;
  cut: Set<number>;
  sent: Record<Channel, number>;
}
export type Did = { type: "run"; seconds: number } | { type: "sms"; slow: boolean } | { type: "kill" };
export interface State {
  t: number;
  slow: boolean;
  guard: Guard;
  did: Did[];
  lanes: Record<Design, Lane>;
  /** seconds of running with a slow SMS provider */
  slowFor: number;
  kills: number;
  prediction: string | null;
  revealed: boolean;
}
export type Action = Did | { type: "guard"; guard: Guard } | { type: "predict"; value: string } | { type: "reset" };

const zero = (): Record<Channel, number> => ({ push: 0, email: 0, sms: 0 });
const lane = (): Lane => ({
  queues: { all: [], push: [], email: [], sms: [] }, workers: Array(WORKERS).fill(null),
  copies: new Map(), cut: new Set(), sent: zero(),
});
export const init = (): State => ({
  t: 0, slow: false, guard: "after", did: [], lanes: { shared: lane(), split: lane() },
  slowFor: 0, kills: 0, prediction: null, revealed: false,
});

const copyLane = (l: Lane): Lane => ({
  queues: { all: [...l.queues.all], push: [...l.queues.push], email: [...l.queues.email], sms: [...l.queues.sms] },
  workers: [...l.workers], copies: new Map(l.copies), cut: new Set(l.cut), sent: { ...l.sent },
});

/** Which queue a worker takes from. In the split design workers 0-3 do push, 4-7 email, 8-11 SMS. */
export const queueOf = (d: Design, worker: number): Channel | "all" =>
  d === "shared" ? "all" : CHANNELS[Math.floor(worker / LANE_WORKERS)];

const callTicks = (j: Job, slow: boolean) => (j.channel === "sms" && slow ? 40 + ((j.id * 7) % 21) : FAST_TICKS);
/** the provider has sent the text once half the call is over */
const accepted = (c: Call, t: number) => t - c.start >= c.ticks / 2;
const bump = (l: Lane, id: number) => l.copies.set(id, (l.copies.get(id) ?? 0) + 1);

function tick(l: Lane, d: Design, t: number, slow: boolean, guard: Guard) {
  // calls that are done
  l.workers.forEach((c, i) => {
    if (!c || t - c.start < c.ticks) return;
    const { id, channel } = c.job;
    // a message that was cut off earlier is sent again, unless the provider recognises its key
    if (l.cut.has(id) && !(guard === "key" && (l.copies.get(id) ?? 0) > 0)) bump(l, id);
    l.sent[channel]++;
    l.workers[i] = null;
  });
  // one new message per channel in every tick
  CHANNELS.forEach((channel, k) => l.queues[d === "shared" ? "all" : channel].push({ id: t * 3 + k, channel, at: t }));
  // free workers take the next one
  l.workers.forEach((c, i) => {
    if (c) return;
    const job = l.queues[queueOf(d, i)].shift();
    if (job) l.workers[i] = { job, start: t, ticks: callTicks(job, slow) };
  });
}

/** Every worker stops. The queue hands its message out again. */
function kill(l: Lane, d: Design, t: number, guard: Guard) {
  const back: Job[] = [];
  l.workers.forEach((c, i) => {
    if (!c) return;
    const { job } = c;
    l.cut.add(job.id);
    if (!l.copies.has(job.id)) l.copies.set(job.id, 0);
    if (accepted(c, t) && !(guard === "key" && l.copies.get(job.id)! > 0)) bump(l, job.id);
    // marked as sent before the call: the next worker sees the mark and skips it
    if (guard !== "before") back.push(job);
    l.workers[i] = null;
  });
  for (const job of back.sort((a, b) => b.id - a.id)) l.queues[d === "shared" ? "all" : job.channel].unshift(job);
}

function apply(s: State, a: Did): State {
  if (a.type === "sms") return { ...s, slow: a.slow, did: [...s.did, a] };
  const lanes = { shared: copyLane(s.lanes.shared), split: copyLane(s.lanes.split) };
  if (a.type === "kill") {
    kill(lanes.shared, "shared", s.t, s.guard);
    kill(lanes.split, "split", s.t, s.guard);
    return { ...s, lanes, kills: s.kills + 1, did: [...s.did, a] };
  }
  const seconds = Math.min(a.seconds, MAX_S - s.t / TICKS_PER_S);
  if (seconds <= 0) return s;
  const end = s.t + seconds * TICKS_PER_S;
  for (let t = s.t + 1; t <= end; t++) for (const d of ["shared", "split"] as const) tick(lanes[d], d, t, s.slow, s.guard);
  const slowFor = s.slowFor + (s.slow ? seconds : 0);
  return { ...s, t: end, lanes, slowFor, revealed: s.revealed || slowFor >= REVEAL_S, did: [...s.did, a] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "guard": // another way to guard the same run: replay it
      return s.did.reduce(apply, { ...init(), guard: a.guard, prediction: s.prediction, revealed: s.revealed });
    default: return apply(s, a);
  }
}

const jobsOf = (l: Lane, d: Design, c: Channel) => (d === "shared" ? l.queues.all.filter((j) => j.channel === c) : l.queues[c]);
/** Messages of a channel that wait for a worker, and for how many seconds the oldest has waited. */
export function waiting(s: State, d: Design, c: Channel) {
  const jobs = jobsOf(s.lanes[d], d, c);
  return { count: jobs.length, oldest: jobs.length ? (s.t - jobs[0].at) / TICKS_PER_S : 0 };
}
export const busyWith = (s: State, d: Design, c: Channel) => s.lanes[d].workers.filter((w) => w?.job.channel === c).length;

/** What the stopped calls meant for customers. "open" ones are still waiting for their second try. */
export function harm(s: State, d: Design) {
  const l = s.lanes[d];
  const again = new Set([...l.queues.all, ...l.queues.push, ...l.queues.email, ...l.queues.sms, ...l.workers.flatMap((w) => (w ? [w.job] : []))]
    .filter((j) => l.cut.has(j.id)).map((j) => j.id));
  let twice = 0, never = 0;
  for (const [id, n] of l.copies) {
    if (n > 1) twice++;
    if (n === 0 && !again.has(id)) never++;
  }
  return { cut: l.cut.size, twice, never, open: again.size };
}
