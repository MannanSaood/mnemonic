// Purpose: after this, the reader can answer "the network between two racks has 40 Gbit/s, so why
// does my copy get 10, and what does it take to use the rest?"
// Insight: the fabric has many equal paths, but each connection stays on one, picked by a hash of
// its header. More connections spread by chance. If a tunnel hides the ports, nothing spreads.
//
// One host copies 400 GB to another rack through a leaf switch with four uplinks of 10 Gbit/s.
// Connections on one uplink share it equally. The uplinks are the only limit.

export const UPLINKS = 4;
export const SPEED = 10; // Gbit/s per uplink
export const SIZE = 3200; // Gbit, 400 GB
export const COUNTS = [1, 2, 4, 8, 16, 32];
export const BEST = SIZE / (SPEED * UPLINKS); // 80 s

/** What the switch can read: the ports, a VXLAN packet, or a tunnel that shows only two addresses. */
export type Header = "plain" | "vxlan" | "hidden";
/** Every connection gets an equal part, or takes the next chunk when it is ready. */
export type Work = "parts" | "chunks";

/** Mixes the bits of a number, as a switch does with the header fields. */
export function hash(n: number): number {
  let h = Math.imul(n ^ (n >>> 15), 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 13), 0x85ebca6b);
  return (h ^ (h >>> 16)) >>> 0;
}

export function uplinkOf(port: number, header: Header): number {
  if (header === "hidden") return hash(4789) % UPLINKS; // the same outer header for all of them
  if (header === "vxlan") return hash(49152 + (hash(port) % 16384)) % UPLINKS; // RFC 7348: the outer source port is a hash of the inner packet
  return hash(port) % UPLINKS;
}

export interface Copy {
  /** The connections on each uplink, by index. */
  links: number[][];
  used: number;
  /** Seconds until the last byte arrives. */
  seconds: number;
  /** Seconds that each uplink is busy. */
  busy: number[];
  /** Gbit/s, on average over the whole copy. */
  rate: number;
}

export function copy(ports: number[], header: Header, work: Work): Copy {
  const links: number[][] = Array.from({ length: UPLINKS }, () => []);
  ports.forEach((p, i) => links[uplinkOf(p, header)].push(i));
  const used = links.filter((l) => l.length > 0).length;
  const part = SIZE / ports.length;
  const busy = links.map((l) => (l.length === 0 ? 0 : work === "chunks" ? SIZE / (SPEED * used) : (l.length * part) / SPEED));
  const seconds = Math.max(...busy);
  return { links, used, busy, seconds, rate: SIZE / seconds };
}

export type Prediction = "ten" | "forty" | "share";
export interface State {
  ports: number[];
  header: Header;
  work: Work;
  /** The next local port that the kernel hands out. */
  next: number;
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "count"; value: number }
  | { type: "redial"; index: number }
  | { type: "header"; value: Header }
  | { type: "work"; value: Work }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const FIRST = 40112;
export const init = (): State => ({ ports: [FIRST], header: "plain", work: "parts", next: FIRST + 2, prediction: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "count": {
      if (!COUNTS.includes(a.value) || a.value === s.ports.length) return s;
      const more = Math.max(0, a.value - s.ports.length);
      const fresh = Array.from({ length: more }, (_, i) => s.next + i * 2);
      return { ...s, ports: [...s.ports, ...fresh].slice(0, a.value), next: s.next + more * 2, revealed: true };
    }
    case "redial": {
      if (s.ports[a.index] === undefined) return s;
      return { ...s, ports: s.ports.map((p, i) => (i === a.index ? s.next : p)), next: s.next + 2, revealed: true };
    }
    case "header": return { ...s, header: a.value };
    case "work": return { ...s, work: a.value };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
