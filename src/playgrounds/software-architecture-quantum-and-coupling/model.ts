// Purpose: after this, the reader can answer: "We have five services. How many parts of the system
// can really be released and fail on their own?"
// Core insight: count what stands or falls together. Services that use the same database, or that
// wait for each other's answers, form one unit however many repositories there are. The number of
// boxes says nothing about it.
//
// Five services of a shop. Each uses the main database or its own, and each call either waits for an
// answer or sends a message. Pure functions, so it can be tested without a browser.

export type Service = "checkout" | "payments" | "stock" | "mail" | "reports";
export const SERVICES: Service[] = ["checkout", "payments", "stock", "mail", "reports"];
export const NAME: Record<Service | "main", string> = { checkout: "Checkout", payments: "Payments", stock: "Stock", mail: "Mail", reports: "Reports", main: "Main database" };
export type LinkId = "payments" | "stock" | "mail" | "reports";
export interface Link { id: LinkId; from: Service; to: Service; what: string; cost: string }
export const LINKS: Link[] = [
  { id: "payments", from: "checkout", to: "payments", what: "charge the card", cost: "The customer sees \"order received\". Whether the payment worked comes later, by mail." },
  { id: "stock", from: "checkout", to: "stock", what: "reserve the items", cost: "Two customers can order the last item. Someone has to apologise to one of them." },
  { id: "mail", from: "checkout", to: "mail", what: "send the receipt", cost: "The receipt arrives a little later. Nobody waits for it." },
  { id: "reports", from: "reports", to: "checkout", what: "get the orders", cost: "The report is a few seconds behind." },
];
export interface Design { own: Service[]; message: LinkId[] }
export const START: Design = { own: [], message: [] };
export const onMain = (d: Design) => SERVICES.filter((s) => !d.own.includes(s));

/** Groups of services joined by the main database, or by calls that wait for an answer. */
export function units(d: Design, by: { data: boolean; calls: boolean } = { data: true, calls: true }): Service[][] {
  const group = Object.fromEntries(SERVICES.map((s) => [s, s])) as Record<Service, Service>;
  const join = (a: Service, b: Service) => { const from = group[a], to = group[b]; for (const s of SERVICES) if (group[s] === from) group[s] = to; };
  if (by.data) onMain(d).forEach((s, _, all) => join(all[0], s));
  if (by.calls) for (const l of LINKS) if (!d.message.includes(l.id)) join(l.from, l.to);
  return [...new Set(SERVICES.map((s) => group[s]))].map((g) => SERVICES.filter((s) => group[s] === g));
}
/** What stops working at once when one part is down. */
export function stops(d: Design, part: Service | "main"): Service[] {
  const down = new Set<Service>(part === "main" ? onMain(d) : [part]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const l of LINKS) if (!d.message.includes(l.id) && down.has(l.to) && !down.has(l.from)) { down.add(l.from); grew = true; }
  }
  return SERVICES.filter((s) => down.has(s));
}
/** Who has to be checked and perhaps released when a table in the main database changes. */
export const touchedByTable = (d: Design) => onMain(d);
export const changes = (d: Design) => d.own.length + d.message.length;

/* ---------------- state ---------------- */

export interface State { design: Design; down: Service | "main" | null; steps: number; ownButOne: boolean; mailAlone: boolean; three: boolean; predict: string | null; revealed: boolean }
export type Action = { type: "data"; service: Service } | { type: "link"; link: LinkId } | { type: "down"; part: Service | "main" } | { type: "predict"; value: string } | { type: "reset" };
export const PREDICT_ANSWER = "1";
export const init = (): State => ({ design: START, down: null, steps: 0, ownButOne: false, mailAlone: false, three: false, predict: null, revealed: false });
const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

function note(s: State): State {
  const d = s.design;
  return {
    ...s, steps: s.steps + 1,
    revealed: s.revealed || s.down === "main",
    ownButOne: s.ownButOne || (onMain(d).length <= 1 && units(d).length === 1),
    mailAlone: s.mailAlone || (s.down === "mail" && stops(d, "mail").length === 1),
    three: s.three || (units(d).length >= 3 && changes(d) <= 4),
  };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "data": return note({ ...s, design: { ...s.design, own: flip(s.design.own, a.service) } });
    case "link": return note({ ...s, design: { ...s.design, message: flip(s.design.message, a.link) } });
    case "down": return note({ ...s, down: s.down === a.part ? null : a.part });
  }
}
export const CHALLENGES = [
  { id: "mail", text: "Take Mail down without anyone else noticing." },
  { id: "own", text: "Give the services their own databases, and still have one unit." },
  { id: "three", text: "Reach three units with at most four changes." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) => (id === "mail" ? s.mailAlone : id === "own" ? s.ownButOne : s.three);
