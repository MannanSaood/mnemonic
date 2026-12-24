// Purpose: after this, the reader can answer "why does a connection that both ends call open stop
// working behind a NAT, how do I keep it alive, and what happens when the table is full?"
// Insight: a connection through a NAT lives as long as its row in the table. Quiet connections lose
// the row in silence, so keepalives must come sooner than the timeout. A long timeout alone keeps
// dead rows, and a full table turns new connections away.

export const CAPACITY = 8;
export const BURST = 3;
export const TIMEOUTS = [350, 3600, 432_000] as const;
export type Timeout = (typeof TIMEOUTS)[number];
/** Idle time before the client's kernel sends a probe. 0 is off, 7200 is the Linux default. */
export const KEEPALIVES = [0, 7200, 60] as const;
export type Keepalive = (typeof KEEPALIVES)[number];

export interface Row { id: number; kind: "feed" | "worker"; inside: string; outside: string; last: number }
export interface Event { id: number; t: number; ok: boolean; text: string; path: string[] }
export type Prediction = "late" | "error" | "nothing";

export interface State {
  timeout: Timeout;
  keepalive: Keepalive;
  t: number;
  rows: Row[];
  /** What the client process believes about the feed. The server always believes it is open. */
  client: "open" | "reset";
  /** Last time the client saw traffic on the feed. Its keepalive timer starts here. */
  seen: number;
  /** Rows that expired while the client still called the connection open. */
  expiredAt: number | null;
  probes: number;
  delivered: number;
  lost: number;
  opened: number;
  refused: number;
  nextPort: number;
  events: Event[];
  acted: boolean;
  prediction: Prediction | null;
  revealed: boolean;
}

export type Action =
  | { type: "wait"; seconds: number }
  | { type: "server" }
  | { type: "client" }
  | { type: "reconnect" }
  | { type: "burst" }
  | { type: "timeout"; value: Timeout }
  | { type: "keepalive"; value: Keepalive }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const FIRST_PORT = 50312;
const feedRow = (port: number, t: number): Row => ({ id: port, kind: "feed", inside: "10.0.1.5:41000", outside: `198.51.100.7:${port}`, last: t });

export function start(timeout: Timeout, keepalive: Keepalive): State {
  return {
    timeout, keepalive, t: 0, rows: [feedRow(FIRST_PORT, 0)], client: "open", seen: 0, expiredAt: null,
    probes: 0, delivered: 0, lost: 0, opened: 0, refused: 0, nextPort: FIRST_PORT + 1, events: [], acted: false,
    prediction: null, revealed: false,
  };
}
export const init = (): State => start(350, 7200);

export const feed = (s: State) => s.rows.find((r) => r.kind === "feed");
export const left = (s: State, r: Row) => r.last + s.timeout - s.t;

const log = (s: State, ok: boolean, text: string, path: string[]): State =>
  ({ ...s, events: [{ id: (s.events[0]?.id ?? 0) + 1, t: s.t, ok, text, path }, ...s.events].slice(0, 6) });
const touch = (s: State): State => ({ ...s, seen: s.t, rows: s.rows.map((r) => (r.kind === "feed" ? { ...r, last: s.t } : r)) });

/** Let time pass: rows expire when idle for the timeout, probes go out when the client is idle. */
export function wait(s: State, seconds: number): State {
  const end = s.t + seconds;
  let cur = s;
  for (;;) {
    const expiry = Math.min(Infinity, ...cur.rows.map((r) => r.last + cur.timeout));
    const probe = cur.keepalive && cur.client === "open" ? cur.seen + cur.keepalive : Infinity;
    const next = Math.min(expiry, probe);
    if (next > end) return { ...cur, t: end };
    cur = { ...cur, t: next };
    if (expiry <= probe) {
      const gone = cur.rows.filter((r) => r.last + cur.timeout <= next);
      cur = { ...cur, rows: cur.rows.filter((r) => !gone.includes(r)) };
      if (gone.some((r) => r.kind === "feed")) {
        cur = { ...cur, expiredAt: cur.client === "open" ? next : cur.expiredAt };
        if (cur.client === "open") cur = log(cur, false, `The NAT removed the feed's row after ${clock(cur.timeout)} without a packet. It told nobody.`, ["NAT table"]);
      }
    } else if (feed(cur)) {
      cur = touch({ ...cur, probes: cur.probes + 1 });
    } else {
      cur = log({ ...cur, client: "reset" }, false, "A keepalive probe reached the NAT, found no row and got a reset. Only now does the client learn that the connection is gone.", ["client", "NAT", "reset"]);
    }
  }
}

export function clock(sec: number): string {
  if (sec < 60) return `${sec} s`;
  if (sec === 350) return "350 s";
  if (sec >= 86_400) return `${Math.round(sec / 8640) / 10} days`;
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ");
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "wait": return wait(s, a.seconds);
    case "server": {
      const n = { ...s, acted: true };
      if (feed(s)) return log(touch({ ...n, delivered: s.delivered + 1 }), true, "The settlement message matched a row and reached the client.", ["server", "NAT: row found", "client"]);
      return log({ ...n, lost: s.lost + 1, revealed: true }, false,
        s.client === "open" ? "No row matches this packet, so the NAT dropped it. The client still waits on a connection it calls open." : "No row matches this packet, so the NAT dropped it. The server does not know that the client is gone.",
        ["server", "NAT: no row", "dropped"]);
    }
    case "client": {
      if (s.client !== "open") return s;
      const n = { ...s, acted: true };
      if (feed(s)) return log(touch(n), true, "The client's packet matched its row and reached the server.", ["client", "NAT: row found", "server"]);
      return log({ ...n, client: "reset" }, false, "The client's packet found no row and got a reset. The connection was already gone; writing only revealed it.", ["client", "NAT: no row", "reset"]);
    }
    case "reconnect": {
      if (s.client === "open") return s;
      if (s.rows.length >= CAPACITY) return log({ ...s, acted: true, refused: s.refused + 1 }, false, "The table is full. The first packet of the new connection was dropped, and connect() waits.", ["client", "NAT: table full", "dropped"]);
      const row = feedRow(s.nextPort, s.t);
      return log({ ...s, acted: true, client: "open", seen: s.t, expiredAt: null, nextPort: s.nextPort + 1, rows: [row, ...s.rows] }, true, `A new connection and a new row: ${row.outside}.`, ["client", "NAT: new row", "server"]);
    }
    case "burst": {
      const room = Math.min(BURST, CAPACITY - s.rows.length), no = BURST - room;
      const rows: Row[] = Array.from({ length: room }, (_, i) => ({
        id: s.nextPort + i, kind: "worker", inside: `10.0.1.${20 + ((s.nextPort + i) % 60)}:41000`, outside: `198.51.100.7:${s.nextPort + i}`, last: s.t,
      }));
      const n = { ...s, acted: true, rows: [...s.rows, ...rows], nextPort: s.nextPort + room, opened: s.opened + room, refused: s.refused + no };
      return log(n, no === 0, no === 0
        ? `${BURST} workers connected, then crashed without closing. Their rows stay until they time out.`
        : `${room} of ${BURST} workers got a row. The table is full, so the other ${no} could not connect. Rows that exist still work.`,
        ["workers", no ? "NAT: table full" : "NAT: new rows", no ? "dropped" : "server"]);
    }
    case "timeout": return { ...start(a.value, s.keepalive), prediction: s.prediction, revealed: s.revealed };
    case "keepalive": return { ...start(s.timeout, a.value), prediction: s.prediction, revealed: s.revealed };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
