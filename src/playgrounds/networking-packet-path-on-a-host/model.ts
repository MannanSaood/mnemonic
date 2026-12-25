// After this, the reader can answer: at which station did my packet stop, and what tells me so?
// Insight: a host handles every packet at the same stations in the same order. tcpdump sits at the edge,
// behind the firewall on the way out and in front of it on the way in. Two dumps cut the path in three.

export type Station = "route" | "output" | "neighbour" | "tapA" | "wire" | "tapB" | "input" | "socket";
export type Fault = "none" | Exclude<Station, "tapA" | "tapB">;
export type Prediction = "syn" | "nothing" | "reject";
export type Side = "client" | "wire" | "server";

export const STATIONS: { id: Station; side: Side; name: string; job: string; broken: string }[] = [
  { id: "route", side: "client", name: "Route lookup", job: "picks the card and the next hop", broken: "no route" },
  { id: "output", side: "client", name: "Output filter", job: "may drop what this host sends", broken: "rule drops port 9000" },
  { id: "neighbour", side: "client", name: "Neighbour table", job: "finds the MAC of the next hop", broken: "next hop does not answer" },
  { id: "tapA", side: "client", name: "tcpdump", job: "sees what goes to the card", broken: "" },
  { id: "wire", side: "wire", name: "Switches and routers", job: "carry the frame", broken: "a device drops it" },
  { id: "tapB", side: "server", name: "tcpdump", job: "sees what the card delivers", broken: "" },
  { id: "input", side: "server", name: "Input filter", job: "may drop what this host receives", broken: "rule drops port 9000" },
  { id: "socket", side: "server", name: "Socket lookup", job: "finds who listens on the port", broken: "nobody listens" },
];
const ORDER = STATIONS.map((s) => s.id);

export const ERRORS: Record<Fault, { code: string; when: string }> = {
  none: { code: "connected", when: "at once" },
  route: { code: "ENETUNREACH", when: "at once" },
  output: { code: "ETIMEDOUT", when: "after many retries" },
  neighbour: { code: "EHOSTUNREACH", when: "after a few seconds" },
  wire: { code: "ETIMEDOUT", when: "after many retries" },
  input: { code: "ETIMEDOUT", when: "after many retries" },
  socket: { code: "ECONNREFUSED", when: "at once" },
};

/** Which stations the first packet passes, and where it ends. */
export function travel(fault: Fault): { passed: Station[]; stop: Station | null } {
  if (fault === "none") return { passed: ORDER, stop: null };
  return { passed: ORDER.slice(0, ORDER.indexOf(fault)), stop: fault };
}

export function dump(tap: "tapA" | "tapB", fault: Fault): string {
  const seen = travel(fault).passed.includes(tap);
  if (tap === "tapA" && fault === "neighbour") return "ARP who-has the gateway, no answer. No SYN";
  if (!seen) return "nothing";
  if (fault === "none") return "SYN, SYN-ACK, ACK";
  if (fault === "socket") return "SYN, then RST";
  return "SYN, again and again";
}

/** The faults that still fit what the reader has seen so far. */
export function suspects(fault: Fault, looked: ("tapA" | "tapB")[]): Fault[] {
  return (Object.keys(ERRORS) as Fault[]).filter((f) => f !== "none" && ERRORS[f].code === ERRORS[fault].code
    && looked.every((t) => dump(t, f) === dump(t, fault)));
}

export const CASES: Fault[] = ["input", "output", "wire"];

export interface State {
  fault: Fault; prediction: Prediction | null; revealed: boolean;
  caseNo: number | null; looked: ("tapA" | "tapB")[]; guess: Fault | null; solved: { looks: number; right: boolean }[];
}
export type Action =
  | { type: "predict"; value: Prediction } | { type: "fault"; value: Fault } | { type: "case" }
  | { type: "look"; tap: "tapA" | "tapB" } | { type: "guess"; value: Fault } | { type: "open" } | { type: "reset" };

export const init = (): State => ({ fault: "none", prediction: null, revealed: false, caseNo: null, looked: [], guess: null, solved: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "fault": return s.caseNo !== null ? s : { ...s, fault: a.value, revealed: s.revealed || a.value === "input" };
    case "case": {
      const caseNo = s.caseNo === null ? 0 : s.caseNo + 1;
      if (caseNo >= CASES.length) return s;
      return { ...s, caseNo, fault: CASES[caseNo], looked: [], guess: null, solved: caseNo === 0 ? [] : s.solved };
    }
    case "look": return s.caseNo === null || s.guess || s.looked.includes(a.tap) ? s : { ...s, looked: [...s.looked, a.tap] };
    case "guess": return s.caseNo === null || s.guess ? s
      : { ...s, guess: a.value, solved: [...s.solved, { looks: s.looked.length, right: a.value === s.fault }] };
    case "open": return { ...s, caseNo: null, looked: [], guess: null, fault: "none" };
    case "reset": return init();
  }
}
