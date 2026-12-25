// Purpose: after this, the reader can answer "Why does my program hang when its child prints a lot,
// and why is the same rule good news for a slow reader?"
// Insight: a pipe holds 64 KiB. Then the writer waits. That slows a fast writer to the reader's
// speed for free, and it hangs a parent that waits for the child before it reads.
//
// The model: a pipe of 64 KiB, a child that writes `size` KiB and then exits, a parent with two
// moves. wait() returns only when the child has exited. read() empties the pipe until its end.
// The second half is arithmetic: a writer at 10 MB/s, a slower reader, and what lies between them.
// The third part compares what each kind of channel has to copy.

export const CAPACITY = 64;
export const SIZES = [2, 64, 65, 300] as const;
export type Guess = "all" | "cut" | "never";
export type Parent = "ready" | "waiting" | "reading" | "done";
export interface Run { size: number; written: number; inPipe: number; read: number; exited: boolean; parent: Parent; waited: boolean; killed: boolean }

export const fresh = (size: number): Run => {
  const written = Math.min(size, CAPACITY); // the child starts to write at once
  return { size, written, inPipe: written, read: 0, exited: written === size, parent: "ready", waited: false, killed: false };
};
export const childBlocked = (r: Run) => !r.exited && r.inPipe === CAPACITY;
export const stuck = (r: Run) => r.parent === "waiting" && !r.exited;

export type Move = "wait" | "read" | "kill";
export function act(r: Run, m: Move): Run {
  if (r.parent === "done") return r;
  if (m === "kill") return r.exited ? r : settle({ ...r, exited: true, killed: true });
  if (r.parent === "waiting") return r; // a thread inside wait() makes no other move
  if (m === "wait") return settle({ ...r, parent: "waiting" });
  // read: empties the pipe again and again until the child has closed its end
  const got = r.killed ? r.inPipe : r.size - r.read;
  if (got === 0) return r;
  return { ...r, written: r.killed ? r.written : r.size, inPipe: 0, read: r.read + got, exited: true, parent: r.waited ? "done" : "ready" };
}
/** wait() returns once the child has exited. The pipe keeps what is still in it. */
function settle(r: Run): Run {
  if (r.parent !== "waiting" || !r.exited) return r;
  return { ...r, waited: true, parent: r.inPipe === 0 ? "done" : "ready" };
}

export const WRITER = 10;
export const READERS = [2, 5, 10, 20] as const;
export interface Flow { writer: number; waiting: string; pipeKb: number; listMb: number; fullAfterMs: number | null }
/** Ten seconds of a writer that can do 10 MB/s, in front of a reader with this speed. */
export function flow(reader: number, seconds = 10): Flow {
  const slow = reader < WRITER;
  return {
    writer: Math.min(WRITER, reader),
    waiting: slow ? `${Math.round((1 - reader / WRITER) * 100)}%` : "0%",
    pipeKb: slow ? CAPACITY : 0,
    listMb: slow ? (WRITER - reader) * seconds : 0,
    fullAfterMs: slow ? Math.round((CAPACITY * 1024) / ((WRITER - reader) * 1000)) : null,
  };
}

export type Channel = "pipe" | "socket" | "shared";
export const CHANNELS: Record<Channel, string> = { pipe: "Pipe", socket: "Unix socket", shared: "Shared memory" };
export type JobId = "dump" | "auth" | "frames";
export const JOBS: Record<JobId, { text: string; best: Channel; mbPerSecond: number; why: Record<Channel, string> }> = {
  dump: {
    text: "A database dump goes through a compressor into a file.", best: "pipe", mbPerSecond: 200,
    why: {
      pipe: "One direction, one stream, and the dump slows down by itself when the compressor is busy. A shell gives you this with one character.",
      socket: "It works. You set up two directions and use one.",
      shared: "Now you must invent the waiting yourself, for a full buffer and for an empty one. A pipe has both.",
    },
  },
  auth: {
    text: "Many services on a host ask a local agent for a token and get an answer.", best: "socket", mbPerSecond: 0.1,
    why: {
      pipe: "A pipe goes one way. You need two for each client, and a way to hand them out.",
      socket: "Each client gets a connection of its own, both ways, by a name in the file system. The agent can ask the kernel which user is calling.",
      shared: "Next to nothing is copied here, so there is nothing to save. Every client could read the others' tokens.",
    },
  },
  frames: {
    text: "A page renderer hands 60 images of 8 MB a second to an encoder.", best: "shared", mbPerSecond: 480,
    why: {
      pipe: "Each image is copied into the pipe in pieces of 64 KiB, and out again. That is almost a gigabyte of copying a second.",
      socket: "The same two copies as with a pipe.",
      shared: "The encoder reads the image where the renderer drew it. Send a short message through a socket to say which image is ready.",
    },
  },
};
/** Megabytes copied per second: into the kernel and out again, or not at all. */
export const copied = (job: JobId, c: Channel) => (c === "shared" ? 0 : 2 * JOBS[job].mbPerSecond);

export interface State {
  prediction: Guess | null; run: Run; hung: boolean; finished: boolean;
  reader: number; picks: Partial<Record<JobId, Channel>>;
}
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "size"; value: number }
  | { type: "move"; value: Move }
  | { type: "restart" }
  | { type: "reader"; value: number }
  | { type: "pick"; job: JobId; value: Channel }
  | { type: "reset" };

export const init = (): State => ({ prediction: null, run: fresh(65), hung: false, finished: false, reader: 2, picks: {} });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.hung ? s : { ...s, prediction: a.value };
    case "size": return { ...s, run: fresh(a.value) };
    case "restart": return { ...s, run: fresh(s.run.size) };
    case "move": {
      const run = act(s.run, a.value);
      return { ...s, run, hung: s.hung || stuck(run), finished: s.finished || (run.parent === "done" && !run.killed && run.size > CAPACITY) };
    }
    case "reader": return { ...s, reader: a.value };
    case "pick": return { ...s, picks: { ...s.picks, [a.job]: a.value } };
  }
}
