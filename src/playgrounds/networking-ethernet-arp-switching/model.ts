// Purpose: after this, the reader can answer "which MAC is on a packet for a far machine, how does a
// switch know where to send a frame, and why does traffic vanish after an address has moved?"
// Insight: the MAC names the next machine on this link and the IP address names the end of the
// journey. ARP caches and the switch's table are memories, and they are wrong after a change until
// a frame corrects them.
//
// One switch with four ports: app, db, gw-a, gw-b. One gateway at a time holds 10.0.1.1 on this
// side and 10.0.2.1 on the other, where the ledger is. Entries stay until something changes them;
// real ones also expire.

export type Dev = "app" | "db" | "gwa" | "gwb" | "ledger";
export type Lan = Exclude<Dev, "ledger">;
export const PORTS: Lan[] = ["app", "db", "gwa", "gwb"];
export const NAME: Record<Dev, string> = { app: "app", db: "database", gwa: "gw-a", gwb: "gw-b", ledger: "ledger" };
/** Last byte of each MAC address. The gateways have a second card for the far side. */
export const MAC: Record<Dev, string> = { app: "…:0a", db: "…:0d", gwa: "…:a1", gwb: "…:b1", ledger: "…:1e" };
export const FAR_MAC = { gwa: "…:a2", gwb: "…:b2" } as const;
export const IP = { app: "10.0.1.10", db: "10.0.1.20", gateway: "10.0.1.1", farGateway: "10.0.2.1", ledger: "10.0.2.30" } as const;
export const ALL = "everybody";

export type Gateway = "gwa" | "gwb";
export type Target = "db" | "ledger";
export interface Frame {
  link: "lan" | "far";
  kind: "ask" | "answer" | "packet" | "announce";
  src: string; // MAC
  dst: string; // MAC, or everybody
  text: string;
  /** Who gets a copy. */
  copies: Dev[];
  /** The switch did not know the port of dst. */
  flooded: boolean;
  /** Nobody took it. */
  lost: boolean;
}
export type Cache = Record<string, string>; // IP address -> MAC
export interface Trip { what: Target | "move"; frames: Frame[]; ok: boolean }
export type Prediction = "ledger" | "gateway" | "switch";
export interface State {
  caches: Record<Dev, Cache>;
  table: Record<string, Lan>; // MAC -> port
  active: Gateway;
  announce: boolean;
  trip: Trip | null;
  frames: number;
  lost: number;
  floods: number;
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "send"; to: Target }
  | { type: "forgetSwitch" }
  | { type: "forgetApp" }
  | { type: "announce"; on: boolean }
  | { type: "move" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  caches: { app: {}, db: {}, gwa: {}, gwb: {}, ledger: {} }, table: {}, active: "gwa", announce: false,
  trip: null, frames: 0, lost: 0, floods: 0, prediction: null, revealed: false,
});

const other = (g: Gateway): Gateway => (g === "gwa" ? "gwb" : "gwa");
const isGateway = (d: Dev): d is Gateway => d === "gwa" || d === "gwb";

/** A working copy of the network. Every frame goes through `put`, which is where the learning happens. */
class Net {
  frames: Frame[] = [];
  s: State;
  constructor(s: State) { this.s = structuredClone(s); }

  macOf(d: Dev, link: "lan" | "far") { return link === "far" && isGateway(d) ? FAR_MAC[d] : MAC[d]; }
  ipOf(d: Dev, link: "lan" | "far"): string {
    if (isGateway(d)) return link === "lan" ? IP.gateway : IP.farGateway;
    return IP[d];
  }
  /** Machines on a link that are switched on. The gateway without the address is off. */
  alive(link: "lan" | "far"): Dev[] {
    return link === "lan" ? ["app", "db", this.s.active] : [this.s.active, "ledger"];
  }

  put(link: "lan" | "far", kind: Frame["kind"], from: Dev, dst: string, text: string): Dev | null {
    const src = this.macOf(from, link);
    let copies: Dev[];
    let flooded = false;
    if (link === "far") copies = [from === "ledger" ? this.s.active : "ledger"];
    else {
      const port = this.s.table[dst];
      this.s.table[src] = from as Lan; // learn from the sender, always
      flooded = dst !== ALL && !port;
      copies = port ? [port] : PORTS.filter((p) => p !== from);
    }
    const taker = this.alive(link).find((d) => copies.includes(d) && this.macOf(d, link) === dst) ?? null;
    this.frames.push({ link, kind, src, dst, text, copies, flooded, lost: dst !== ALL && !taker });
    return taker;
  }

  /** The MAC for a neighbour's IP address: from the cache, or by asking everybody. */
  resolve(link: "lan" | "far", from: Dev, ip: string): string {
    const known = this.s.caches[from][ip];
    if (known) return known;
    const mine = this.ipOf(from, link), mac = this.macOf(from, link);
    this.put(link, "ask", from, ALL, `Who has ${ip}? Tell ${mine}`);
    this.correct(link, from, mine, mac);
    const owner = this.alive(link).find((d) => d !== from && this.ipOf(d, link) === ip)!;
    this.s.caches[owner][mine] = mac; // the one that is asked also notes who asked
    const answer = this.macOf(owner, link);
    this.put(link, "answer", owner, mac, `${ip} is at ${answer}`);
    this.s.caches[from][ip] = answer;
    return answer;
  }
  /** Everybody who already has an entry for the sender corrects it. */
  correct(link: "lan" | "far", from: Dev, ip: string, mac: string) {
    for (const d of this.alive(link)) if (d !== from && this.s.caches[d][ip]) this.s.caches[d][ip] = mac;
  }

  /** One packet over one link. */
  hop(link: "lan" | "far", from: Dev, nextIp: string, text: string): boolean {
    return this.put(link, "packet", from, this.resolve(link, from, nextIp), text) !== null;
  }
}

function send(s: State, to: Target): State {
  const net = new Net(s);
  const there = `${IP.app} → ${IP[to]}`, back = `${IP[to]} → ${IP.app}`;
  const gw = s.active;
  const ok = to === "db"
    ? net.hop("lan", "app", IP.db, there) && net.hop("lan", "db", IP.app, back)
    : net.hop("lan", "app", IP.gateway, there) && net.hop("far", gw, IP.ledger, there)
      && net.hop("far", "ledger", IP.farGateway, back) && net.hop("lan", gw, IP.app, back);
  return finish(net, { what: to, frames: net.frames, ok });
}

function move(s: State): State {
  const net = new Net(s);
  const gw = other(s.active);
  net.s.active = gw;
  net.s.caches[gw] = {}; // it starts fresh
  if (s.announce) for (const link of ["lan", "far"] as const) {
    const ip = net.ipOf(gw, link), mac = net.macOf(gw, link);
    net.put(link, "announce", gw, ALL, `${ip} is at ${mac} now`);
    net.correct(link, gw, ip, mac);
  }
  return finish(net, { what: "move", frames: net.frames, ok: true });
}

const finish = (net: Net, trip: Trip): State => ({
  ...net.s, trip,
  frames: net.s.frames + trip.frames.length,
  lost: net.s.lost + (trip.ok ? 0 : 1),
  floods: net.s.floods + trip.frames.filter((f) => f.flooded).length,
  revealed: net.s.revealed || trip.what === "ledger",
});

/** Does the app's entry for the gateway point to a machine that is off? */
export const stale = (s: State) => {
  const mac = s.caches.app[IP.gateway];
  return mac !== undefined && mac !== MAC[s.active];
};
/** The frames that carried the packet to its destination, without the reply. */
export const outward = (t: Trip) => t.what === "move" ? [] : t.frames.filter((f) => f.kind === "packet" && f.text.startsWith(IP.app));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "send": return send(s, a.to);
    case "move": return move(s);
    case "forgetSwitch": return { ...s, table: {}, trip: null };
    case "forgetApp": return { ...s, caches: { ...s.caches, app: {} }, trip: null };
    case "announce": return { ...s, announce: a.on };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
