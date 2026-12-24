// Purpose: after this, the reader can answer "what does the kernel compare to find a segment's
// socket, and when does a client run out of ports?"
// Insight: the whole 5-tuple is the key. One server port serves any number of connections, and a
// client port is only used up for one destination at a time.
//
// The ephemeral range is cut to 6 ports so it can be filled by hand. The rules are Linux's:
// connect() needs a local port whose 4-tuple is free (TIME-WAIT counts as taken), and a segment
// goes to the exact match first, then to a listener if it is a SYN.

export const PORTS = [50000, 50001, 50002, 50003, 50004, 50005];
export const CLIENTS = [
  { ip: "10.0.0.5", name: "app-1" },
  { ip: "10.0.0.6", name: "app-2" },
];
export const SERVERS = [
  { ip: "10.0.9.20", name: "cache-1" },
  { ip: "10.0.9.21", name: "cache-2" },
];
export const SERVER_PORT = 6379;
export const TIME_WAIT_S = 60;
/** Linux default net.ipv4.ip_local_port_range, inclusive. */
export const REAL_RANGE = [32768, 60999] as const;
export const REAL_PORTS = REAL_RANGE[1] - REAL_RANGE[0] + 1;

export type ConnState = "open" | "wait";
export interface Conn { id: number; client: number; server: number; port: number; state: ConnState }
export interface Lookup { client: number; server: number; port: number; hit: number | null }
export type Prediction = "fail" | "works" | "queue";

export interface State {
  conns: Conn[];
  nextId: number;
  client: number;
  lookup: Lookup | null;
  note: string;
  failed: boolean;
  failures: number;
  /** The most sockets one server port held at once. */
  peak: number;
  /** The same client port was in use to both servers at once. */
  reused: boolean;
  prediction: Prediction | null;
  revealed: boolean;
  rate: number;
  servers: number;
}

export type Action =
  | { type: "client"; client: number }
  | { type: "connect"; server: number }
  | { type: "fill"; server: number }
  | { type: "cell"; server: number; port: number }
  | { type: "closeAll" }
  | { type: "wait" }
  | { type: "rate"; rate: number }
  | { type: "servers"; servers: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  conns: [], nextId: 1, client: 0, lookup: null, failed: false, failures: 0, peak: 0, reused: false,
  note: "Nothing is connected yet. Open a connection.", prediction: null, revealed: false, rate: 800, servers: 1,
});

export const find = (conns: Conn[], client: number, server: number, port: number) =>
  conns.find((c) => c.client === client && c.server === server && c.port === port) ?? null;

export const freePort = (conns: Conn[], client: number, server: number): number | null =>
  PORTS.find((p) => !find(conns, client, server, p)) ?? null;

export const onServer = (conns: Conn[], server: number) => conns.filter((c) => c.server === server && c.state === "open");

export const tuple = (client: number, server: number, port: number) =>
  `tcp ${CLIENTS[client].ip}:${port} → ${SERVERS[server].ip}:${SERVER_PORT}`;

/** Connections per second one client address can open and close, per destination, before it runs out. */
export const maxRate = (destinations: number) => Math.floor((REAL_PORTS * destinations) / TIME_WAIT_S);

export function forecast(rate: number, destinations: number) {
  const needed = rate * TIME_WAIT_S;
  const have = REAL_PORTS * destinations;
  return { needed, have, ok: needed <= have, failsAfter: needed <= have ? null : have / rate };
}

function connect(s: State, server: number): State {
  const port = freePort(s.conns, s.client, server);
  const other = 1 - server;
  if (port === null) {
    return {
      ...s, failed: true, failures: s.failures + 1, lookup: null,
      note: `connect() to ${SERVERS[server].name} failed with EADDRNOTAVAIL. All ${PORTS.length} local ports are taken for this destination.`,
    };
  }
  const conn: Conn = { id: s.nextId, client: s.client, server, port, state: "open" };
  const conns = [...s.conns, conn];
  const twin = find(s.conns, s.client, other, port);
  const otherFull = freePort(s.conns, s.client, other) === null;
  return {
    ...s, conns, nextId: s.nextId + 1, failed: false, lookup: null,
    peak: Math.max(s.peak, onServer(conns, server).length),
    reused: s.reused || twin !== null,
    revealed: s.revealed || otherFull,
    note: twin
      ? `Socket #${conn.id} uses port ${port}, which is also connected to ${SERVERS[other].name}. The destination differs, so the 5-tuple differs.`
      : `Socket #${conn.id}: ${tuple(s.client, server, port)}.`,
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "client":
      return { ...s, client: a.client, lookup: null, failed: false, note: `You are now on ${CLIENTS[a.client].name} (${CLIENTS[a.client].ip}). It has its own ports.` };
    case "connect":
      return connect(s, a.server);
    case "fill": {
      let n = s;
      while (freePort(n.conns, n.client, a.server) !== null) n = connect(n, a.server);
      return n === s ? connect(s, a.server) : { ...n, note: `${n.note} ${CLIENTS[n.client].name} now has no free port toward ${SERVERS[a.server].name}.` };
    }
    case "cell": {
      const c = find(s.conns, s.client, a.server, a.port);
      const lookup: Lookup = { client: s.client, server: a.server, port: a.port, hit: c?.id ?? null };
      const t = tuple(s.client, a.server, a.port);
      const note = !c
        ? `A data segment for ${t} matches no connection. It is not a SYN, so the listener does not take it and ${SERVERS[a.server].name} answers with a RST.`
        : c.state === "wait"
          ? `${t} is in TIME-WAIT. The entry holds the 5-tuple for up to ${TIME_WAIT_S} s, so connect() skips this port.`
          : `${SERVERS[a.server].name} looks up ${t} and finds socket #${c.id}, one of ${onServer(s.conns, a.server).length} on port ${SERVER_PORT}.`;
      return { ...s, lookup, failed: false, note };
    }
    case "closeAll": {
      const mine = s.conns.filter((c) => c.client === s.client && c.state === "open").length;
      return {
        ...s, lookup: null, failed: false,
        conns: s.conns.map((c) => (c.client === s.client ? { ...c, state: "wait" } : c)),
        note: mine ? `${CLIENTS[s.client].name} closed ${mine} ${mine === 1 ? "connection" : "connections"} first, so each one stays in TIME-WAIT and keeps its port busy for that destination.` : "Nothing is open on this machine.",
      };
    }
    case "wait":
      return { ...s, conns: s.conns.filter((c) => c.state === "open"), lookup: null, failed: false, note: `${TIME_WAIT_S} s later the TIME-WAIT entries are gone and their ports are free again.` };
    case "rate":
      return { ...s, rate: a.rate };
    case "servers":
      return { ...s, servers: a.servers };
    case "predict":
      return s.revealed ? s : { ...s, prediction: a.value };
    case "reset":
      return init();
  }
}
