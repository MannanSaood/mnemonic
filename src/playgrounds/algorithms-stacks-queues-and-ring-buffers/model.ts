// The last lines: an app writes log lines into eight slots, and a shipper takes them out.
//
// After this, the reader can answer: why does a queue in a ring never move an item, why can equal
// positions mean empty or full, and what has to give when a line arrives at a full ring?
//
// The state is the list of the reader's own writes and sends. Everything else is worked out by
// replaying that list, so switching the rule replays the same traffic under the other rule.
// Plain state + a pure step function, so it can be tested without a browser.

export const SIZE = 8;
export const MAX_OPS = 60;
export type Op = "write" | "send";
/** How the ring tells full from empty: slot numbers only, one slot kept free, or counts that never wrap. */
export type Tell = "slots" | "spare" | "count";
export type Policy = "oldest" | "newest"; // which line gives way at a full ring
export type Prediction = "zero" | "eight" | "unknown";
export interface State { ops: Op[]; tell: Tell; policy: Policy; prediction: Prediction | null; revealed: boolean }
export type Action =
  | { type: "op"; op: Op; times: number }
  | { type: "tell"; value: Tell }
  | { type: "policy"; value: Policy }
  | { type: "predict"; value: Prediction }
  | { type: "again" }
  | { type: "reset" };

export interface Ring {
  slots: (number | null)[]; // the line number in each slot, null when nothing unsent is there
  read: number; // slot of the next line to send
  write: number; // slot of the next line to write
  says: number; // how many lines the ring believes it holds
  capacity: number;
  written: number;
  sent: number;
  dropped: number; // given up on purpose, and counted
  vanished: number; // gone without anyone knowing
  wasFull: boolean; // the ring had no room at some point
  moves: number; // lines moved by a plain list that did the same work
  note: string;
}

const line = (n: number) => `Line ${n}`;

export function replay(s: Pick<State, "ops" | "tell" | "policy">): Ring {
  const { tell, policy } = s;
  const capacity = tell === "spare" ? SIZE - 1 : SIZE;
  const r: Ring = {
    slots: Array(SIZE).fill(null), read: 0, write: 0, says: 0, capacity, written: 0, sent: 0, dropped: 0, vanished: 0,
    wasFull: false, moves: 0, note: "Both positions stand at slot 0 and the ring is empty. Write a few lines.",
  };
  let list = 0; // length of the plain list
  for (const op of s.ops) {
    if (op === "write") {
      const n = ++r.written, full = tell !== "slots" && r.says === capacity;
      if (list === SIZE) { if (policy === "oldest") r.moves += SIZE - 1; } else list++;
      if (full && policy === "newest") {
        r.dropped++;
        r.note = `${line(n)} found the ring full and was refused. The ${capacity} older lines are safe.`;
        continue;
      }
      if (full) {
        r.dropped++;
        r.note = `The ring was full, so ${line(n).toLowerCase()} took the place of line ${r.slots[r.read]}. Both positions moved on one slot.`;
        r.slots[r.read] = null;
        r.read = (r.read + 1) % SIZE;
        r.says--;
      } else r.note = `${line(n)} went into slot ${r.write}. Nothing else moved.`;
      r.slots[r.write] = n;
      const wrapped = r.write === SIZE - 1;
      r.write = (r.write + 1) % SIZE;
      r.says++;
      if (wrapped && !full) r.note += " The next slot after 7 is 0.";
      if (tell === "slots" && r.write === r.read) {
        // The positions met. A ring that knows only slot numbers now takes itself for empty.
        r.vanished += SIZE;
        r.says = 0;
        r.wasFull = true;
        r.note = `${line(n)} filled the last free slot, and the positions met at slot ${r.write}. Equal positions mean empty here, so the ring now says it holds nothing. ${SIZE} unsent lines are gone.`;
      } else if (r.says === capacity) {
        if (!full) r.note = tell === "spare"
          ? `${line(n)} filled the seventh slot. Slot ${r.write} stays free, so the positions never meet when the ring is full.`
          : `${line(n)} filled the last slot. The positions met, and ${r.written - (policy === "newest" ? r.dropped : 0)} written minus ${r.sent + (policy === "oldest" ? r.dropped : 0)} taken out is ${SIZE}, so the ring knows it is full.`;
        r.wasFull = true;
      }
    } else {
      if (list > 0) { r.moves += list - 1; list--; }
      if (!r.says) {
        r.note = r.vanished && r.slots.some((x) => x !== null)
          ? "The ring says it is empty and sends nothing. The lines are still in the slots, and nobody will read them."
          : "The ring is empty. There is nothing to send.";
        continue;
      }
      const n = r.slots[r.read];
      r.slots[r.read] = null;
      r.note = `${line(n!)} was sent from slot ${r.read}. The others stayed where they are.`;
      r.read = (r.read + 1) % SIZE;
      r.says--;
      r.sent++;
    }
  }
  return r;
}

export const init = (): State => ({ ops: [], tell: "slots", policy: "oldest", prediction: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "op": {
      const ops = [...s.ops, ...Array<Op>(a.times).fill(a.op)].slice(0, MAX_OPS);
      return { ...s, ops, revealed: s.revealed || replay({ ...s, ops }).wasFull };
    }
    case "tell": return { ...s, tell: a.value };
    case "policy": return { ...s, policy: a.value };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "again": return { ...s, ops: [] };
    case "reset": return init();
  }
}

const n = (x: number, one = "line") => `${x} ${one}${x === 1 ? "" : "s"}`;

/** The last sentence, from the reader's own run. */
export function summary(s: State): string {
  const r = replay(s);
  const lost = r.vanished
    ? `${n(r.vanished)} vanished without a trace, because the ring took full for empty.`
    : r.dropped
      ? `${n(r.dropped)} gave way because the ring was full, and you chose which: ${s.policy === "oldest" ? "the oldest" : "the newest"}.`
      : "Nothing was lost.";
  return `You wrote ${n(r.written)} and sent ${r.sent}. The ring moved none of them from slot to slot. A plain list would have moved lines ${r.moves} times to close the gap at its front. ${lost} The two positions do all the work, as long as the ring can tell full from empty.`;
}
