// After this, the reader can answer: which alerts deserve to wake someone, and what does every other
// page cost, in unfinished work and in a slower answer to the one that matters?
// One recorded week of pages. The reader sends each alert to the pager, to a ticket or to the bin.
// How attention and time react is an assumption, and the view states it.

export type Route = "page" | "ticket" | "delete";
export type Need = "now" | "later" | "never";
export type AlertId = "cpu" | "restart" | "lag" | "report" | "cert" | "disk" | "payouts" | "checkout";

/** Hours since Monday 00:00 at which each alert fired. */
const at = (day: number, h: number, m = 0) => day * 24 + h + m / 60;
export const ALERTS: { id: AlertId; name: string; did: string; need: Need; work: number; fired: number[]; missed: string }[] = [
  { id: "cpu", name: "CPU above 80%", did: "Looked. Checkout was as fast as always. Went back to bed or to work.", need: "never", work: 0, missed: "",
    fired: [at(0, 1, 30), at(0, 11), at(0, 14), at(1, 1, 30), at(1, 13), at(2, 1, 30), at(2, 16), at(3, 12), at(4, 1, 30), at(4, 15), at(5, 1, 30), at(6, 13)] },
  { id: "restart", name: "A worker restarted", did: "The cluster had already started a new one.", need: "never", work: 0, missed: "",
    fired: [at(0, 4), at(0, 17), at(1, 10), at(2, 5), at(2, 14), at(3, 9, 30), at(4, 11), at(5, 14), at(6, 4, 30)] },
  { id: "lag", name: "Replica 5 seconds behind", did: "Caught up before anyone had logged in.", need: "never", work: 0, missed: "",
    fired: [at(0, 10), at(1, 16), at(2, 11), at(3, 3), at(4, 16, 30), at(6, 11)] },
  { id: "report", name: "Nightly report failed", did: "The scheduled retry at 03:00 worked.", need: "never", work: 0, missed: "",
    fired: [at(0, 2, 30), at(1, 2, 30), at(2, 2, 30), at(3, 2, 30), at(4, 2, 30)] },
  { id: "cert", name: "Certificate expires in 3 weeks", did: "Renew it in working hours. An hour of work.", need: "later", work: 1, missed: "The certificate expires in three weeks and nobody has been told.",
    fired: [0, 1, 2, 3, 4, 5, 6].map((d) => at(d, 9)) },
  { id: "disk", name: "Database disk 75% full", did: "Full in about nine days. Add space and drop old partitions, three hours of work.", need: "later", work: 3, missed: "The database disk is full in nine days and nobody has been told.",
    fired: [at(1, 20), at(3, 21), at(5, 23)] },
  { id: "payouts", name: "Oldest payout waiting over 10 minutes", did: "A worker was stuck. Restarted it and payouts moved again.", need: "now", work: 0, missed: "",
    fired: [at(1, 15), at(3, 23, 30)] },
  { id: "checkout", name: "Checkout is failing for customers", did: "Rolled back a bad release.", need: "now", work: 0, missed: "",
    fired: [at(5, 3, 10)] },
];
export const TOTAL = ALERTS.reduce((n, a) => n + a.fired.length, 0);
export const NEEDED = ALERTS.filter((a) => a.need === "now").reduce((n, a) => n + a.fired.length, 0);

export const FREE_HOURS = 30; // working hours left after meetings and handover
export const PAGE_HOURS = 0.5; // look, find nothing, get back into the work
export const TICKET_HOURS = 0.25; // read and close a ticket that needed nothing
export const INCIDENT_HOURS = 6; // repair, find the cause, write it up, fix it (the SRE book's average)
export const QUICK = 3, NUMB = 40; // minutes to look: trusted pager, plus up to this much when pages are mostly noise
export const REPAIR = 20;
export const CUSTOMERS_TELL = 90; // minutes until customers get through to someone

export type Routes = Record<AlertId, Route>;
export const isNight = (t: number) => t % 24 >= 22 || t % 24 < 7;
/** The night a time belongs to: 23:30 on Monday and 02:00 on Tuesday are one night. */
const night = (t: number) => Math.floor((t + 2) / 24);

export interface Week {
  pages: number; quiet: number; nights: number;
  look: number | null; // minutes until someone looks at a real page, null if none is paged
  hurt: number; // minutes customers were affected
  needed: number; spare: number; // hours
  missed: string[];
}
export function live(routes: Routes): Week {
  const paged = ALERTS.filter((a) => routes[a.id] === "page");
  const times = paged.flatMap((a) => a.fired);
  const real = paged.filter((a) => a.need === "now").reduce((n, a) => n + a.fired.length, 0);
  const quiet = times.length - real;
  const wait = QUICK + Math.round((NUMB * quiet) / Math.max(1, times.length));
  let hurt = 0, needed = quiet * PAGE_HOURS + NEEDED * INCIDENT_HOURS;
  const missed: string[] = [];
  for (const a of ALERTS) {
    const r = routes[a.id];
    if (a.need === "now") hurt += a.fired.length * ((r === "page" ? wait : CUSTOMERS_TELL) + REPAIR);
    if (a.need === "never" && r === "ticket") needed += a.fired.length * TICKET_HOURS;
    if (a.need === "later") { if (r === "delete") missed.push(a.missed); else needed += a.work; }
  }
  return { pages: times.length, quiet, nights: new Set(times.filter(isNight).map(night)).size, look: real ? wait : null, hurt, needed, spare: FREE_HOURS - needed, missed };
}

export const RIGHT: Record<Need, Route> = { now: "page", later: "ticket", never: "delete" };
const all = (r: Route): Routes => Object.fromEntries(ALERTS.map((a) => [a.id, r])) as Routes;
export const BEFORE = live(all("page"));
export const misplaced = (routes: Routes) => ALERTS.filter((a) => routes[a.id] !== RIGHT[a.need]);

export interface State { routes: Routes; people: number; started: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "start" }
  | { type: "route"; id: AlertId; route: Route }
  | { type: "all"; route: Route }
  | { type: "people"; n: number }
  | { type: "reset" };
export const init = (): State => ({ routes: all("page"), people: 4, started: false, prediction: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "start": return { ...s, started: true };
    case "route": return { ...s, started: true, routes: { ...s.routes, [a.id]: a.route } };
    case "all": return { ...s, started: true, routes: all(a.route) };
    case "people": return { ...s, people: a.n };
    case "reset": return init();
  }
}
