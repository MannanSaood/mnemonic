// Call-stack playground: a small bundle to step through, and large ones to run to the end.
//
// Purpose. After this, the reader can answer: "What fills up a stack?" Calls that are open at the
// same time. The number of calls in total does not matter, so 100,000 parts side by side are
// harmless and 100,000 parts nested in each other are not.
//
// The small run is a real trace of a recursive total. For the large ones, depth is counted by
// walking the shape. Assumed sizes: a stack of 8 MiB, 96 bytes for each frame, 16 bytes for each
// entry of the loop's own list.

export interface Item { name: string; amount: number; parts: Item[] }
const it = (name: string, amount: number, ...parts: Item[]): Item => ({ name, amount, parts });
export const BUNDLE = it("office set", 5, it("desk", 200, it("top", 80), it("legs", 40)), it("lamp", 30, it("bulb", 6)), it("mat", 10));

export const FRAME = 96, STACK = 8 * 1024 * 1024, ENTRY = 16, LIMIT = 1000;
export const TOP = 0x7ffd1000;
export interface Frame { name: string; sum: number; at: number }
export interface Shot { frames: Frame[]; calls: number; text: string }

/** Every moment of the recursive total over the small bundle. */
export function trace(root: Item): Shot[] {
  const out: Shot[] = [{ frames: [], calls: 0, text: "Nothing has been called yet." }], frames: Frame[] = [];
  let calls = 0;
  const shot = (text: string) => out.push({ frames: frames.map((f) => ({ ...f })), calls, text });
  const total = (i: Item): number => {
    calls++;
    const f: Frame = { name: i.name, sum: i.amount, at: TOP - FRAME * (frames.length + 1) };
    frames.push(f);
    shot(`Total(${i.name}) is called. Its frame goes below the others, and its sum starts at ${i.amount}.`);
    for (const p of i.parts) f.sum += total(p);
    frames.pop();
    shot(`Total(${i.name}) returns ${f.sum}. Its frame is gone, and the caller adds the number.`);
    if (frames.length) out.at(-1)!.frames.at(-1)!.sum += f.sum;
    return f.sum;
  };
  total(root);
  return out;
}
export const SHOTS = trace(BUNDLE);

export type Shape = "side" | "nested";
export type Version = "recursive" | "loop";
export const COUNTS = [1000, 10000, 100000, 1000000] as const;
export type Count = (typeof COUNTS)[number];
export interface Setup { shape: Shape; count: Count; version: Version; limit: boolean }
export interface Result { calls: number; depth: number; stackBytes: number; heapBytes: number; end: "ok" | "overflow" | "refused"; at: number }

/** One root item with `count` parts below it, side by side or each inside the one before. */
export function run({ shape, count, version, limit }: Setup): Result {
  const levels = shape === "side" ? 2 : count + 1;
  const refused = limit && levels > LIMIT;
  const deepest = refused ? LIMIT + 1 : levels;
  if (version === "loop") {
    // Side by side, all parts wait on the list at once. Nested, one entry is taken and one put back.
    return { calls: 1, depth: 1, stackBytes: FRAME, heapBytes: (shape === "side" ? count : 1) * ENTRY, end: refused ? "refused" : "ok", at: deepest };
  }
  const room = Math.floor(STACK / FRAME), overflow = deepest > room;
  const depth = Math.min(deepest, room);
  return { calls: overflow || refused ? depth : count + 1, depth, stackBytes: depth * FRAME, heapBytes: 0, end: overflow ? "overflow" : refused ? "refused" : "ok", at: depth };
}

export type GoalId = "small" | "wide" | "crash" | "loop" | "refuse";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "small", text: "Step through the small bundle to the end." },
  { id: "wide", text: "Total 100,000 parts or more recursively without trouble." },
  { id: "crash", text: "Make the recursive version run out of stack." },
  { id: "loop", text: "Total that same bundle with the loop." },
  { id: "refuse", text: "Have a nested bundle refused with an error." },
];
export interface State extends Setup { shot: number; ran: Result | null; goals: Record<GoalId, boolean>; wideDepth: number | null; crashDepth: number | null }
export type Action =
  | { type: "next" } | { type: "back" } | { type: "shape"; shape: Shape } | { type: "count"; count: Count }
  | { type: "version"; version: Version } | { type: "limit" } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ shape: "side", count: 100000, version: "recursive", limit: false, shot: 0, ran: null, goals: { small: false, wide: false, crash: false, loop: false, refuse: false }, wideDepth: null, crashDepth: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "next": { const shot = Math.min(s.shot + 1, SHOTS.length - 1); return { ...s, shot, goals: { ...s.goals, small: s.goals.small || shot === SHOTS.length - 1 } }; }
    case "back": return { ...s, shot: Math.max(0, s.shot - 1) };
    case "shape": return { ...s, shape: a.shape, ran: null };
    case "count": return { ...s, count: a.count, ran: null };
    case "version": return { ...s, version: a.version, ran: null };
    case "limit": return { ...s, limit: !s.limit, ran: null };
    case "reset": return init();
    case "run": {
      const ran = run(s), goals = { ...s.goals };
      const wide = s.version === "recursive" && s.shape === "side" && s.count >= 100000 && ran.end === "ok";
      if (wide) goals.wide = true;
      if (ran.end === "overflow") goals.crash = true;
      if (s.version === "loop" && s.shape === "nested" && s.count >= 100000 && ran.end === "ok") goals.loop = true;
      if (ran.end === "refused") goals.refuse = true;
      return { ...s, ran, goals, wideDepth: wide ? ran.depth : s.wideDepth, crashDepth: ran.end === "overflow" ? ran.depth : s.crashDepth };
    }
  }
}
