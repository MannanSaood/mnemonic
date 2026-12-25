// Network policy: switch policies on and off and see which pods can still talk.
//
// After this, the reader can answer: we added a policy that lets only the api into the vault, so
// why can the resizer still get in? (Policies only add up. A pod that no policy selects accepts
// everything, a selected pod accepts whatever any of its policies allows, and no policy can take
// something back.)
//
// The reader toggles seven policies and one property of the cluster, the plugin's support for
// policies. Seven connections are judged again after each click: three the business needs and four
// that a break-in would use.
//
// Rules, from the Kubernetes documentation: direction by direction, a pod is open until a policy
// selects it for that direction. Then the union of its policies is allowed. A connection needs both
// the way out of the sender and the way in at the receiver. The api finds the vault by name, so
// it also needs the DNS lookup.
// Simplified: one port per pod, rules act at once, and traffic from a pod's own node is left out.
// Pure state + step, tested in tests/kubernetes-pod-networking-and-network-policy.test.ts.

export type Pod = "api" | "vault" | "resizer" | "reports" | "dns" | "internet";
export type PolicyId = "same" | "vaultApi" | "apiReports" | "denyIn" | "denyOut" | "apiOut" | "dnsOut";
const TEAM: Pod[] = ["api", "vault", "resizer"]; // the payments namespace

export interface Policy { id: PolicyId; name: string; says: string; selects: Pod[]; dir: "in" | "out"; peers: Pod[] }
export const POLICIES: Policy[] = [
  { id: "same", name: "same-namespace", says: "Selects every payments pod. In: from any payments pod.", selects: TEAM, dir: "in", peers: TEAM },
  { id: "vaultApi", name: "vault-from-api", says: "Selects the vault. In: from the api.", selects: ["vault"], dir: "in", peers: ["api"] },
  { id: "apiReports", name: "api-from-reports", says: "Selects the api. In: from the reports namespace.", selects: ["api"], dir: "in", peers: ["reports"] },
  { id: "denyIn", name: "deny-in", says: "Selects every payments pod. In: nothing listed.", selects: TEAM, dir: "in", peers: [] },
  { id: "denyOut", name: "deny-out", says: "Selects every payments pod. Out: nothing listed.", selects: TEAM, dir: "out", peers: [] },
  { id: "apiOut", name: "api-to-vault", says: "Selects the api. Out: to the vault.", selects: ["api"], dir: "out", peers: ["vault"] },
  { id: "dnsOut", name: "dns", says: "Selects every payments pod. Out: to the DNS pods, port 53.", selects: TEAM, dir: "out", peers: ["dns"] },
];
export const policy = (id: PolicyId) => POLICIES.find((p) => p.id === id)!;

export interface Conn { from: Pod; to: Pod; need: boolean; what: string; byName: boolean }
export const CONNS: Conn[] = [
  { from: "api", to: "vault", need: true, what: "reads a card", byName: true },
  { from: "api", to: "dns", need: true, what: "looks up a name", byName: false },
  { from: "reports", to: "api", need: true, what: "fetches totals", byName: false },
  { from: "resizer", to: "vault", need: false, what: "tries the card data", byName: false },
  { from: "resizer", to: "api", need: false, what: "scans the api", byName: false },
  { from: "resizer", to: "internet", need: false, what: "sends data out", byName: false },
  { from: "reports", to: "vault", need: false, what: "tries the card data", byName: false },
];

export interface Verdict { open: boolean; why: string }
export interface Goals { union: boolean; dns: boolean; ignored: boolean; solved: boolean }
export interface State {
  on: PolicyId[];
  enforced: boolean;
  /** what the last click did */
  last: { text: string; opened: number; closed: number } | null;
  clicks: number;
  found: Goals;
}
export type Action = { type: "toggle"; id: PolicyId } | { type: "plugin" } | { type: "reset" };

/** One direction at one pod: is the peer allowed, and by what? */
function side(on: PolicyId[], pod: Pod, dir: "in" | "out", peer: Pod): Verdict {
  const mine = POLICIES.filter((p) => on.includes(p.id) && p.dir === dir && p.selects.includes(pod));
  const way = dir === "in" ? "into" : "out of";
  if (mine.length === 0) return { open: true, why: `no policy selects ${pod} for traffic ${way} it` };
  const yes = mine.find((p) => p.peers.includes(peer));
  if (yes) return { open: true, why: `${yes.name} allows it` };
  return { open: false, why: `${mine.map((p) => p.name).join(" and ")} select${mine.length === 1 ? "s" : ""} ${pod}, and nothing lists ${peer}` };
}

export function judge(s: Pick<State, "on" | "enforced">, c: Conn): Verdict {
  if (!s.enforced) return { open: true, why: "The plugin does not enforce policies." };
  const out = side(s.on, c.from, "out", c.to), into = side(s.on, c.to, "in", c.from);
  const say = (t: string) => t[0].toUpperCase() + t.slice(1) + ".";
  if (!out.open) return { open: false, why: `Stopped on the way out: ${out.why}.` };
  if (!into.open) return { open: false, why: `Stopped on the way in: ${into.why}.` };
  if (c.byName && !side(s.on, c.from, "out", "dns").open) return { open: false, why: "The path is open, but the api cannot look up the vault's name. DNS is blocked." };
  return { open: true, why: say(into.why) };
}

export const verdicts = (s: Pick<State, "on" | "enforced">) => CONNS.map((c) => judge(s, c));
export function score(s: Pick<State, "on" | "enforced">) {
  const v = verdicts(s);
  const count = (need: boolean, open: boolean) => CONNS.filter((c, i) => c.need === need && v[i].open === open).length;
  return { works: count(true, true), needed: 3, exposed: count(false, true), attacks: 4 };
}

export const init = (): State => ({ on: ["same"], enforced: true, last: null, clicks: 0, found: { union: false, dns: false, ignored: false, solved: false } });

export function step(prev: State, a: Action): State {
  if (a.type === "reset") return init();
  const s: State = { ...prev, clicks: prev.clicks + 1, found: { ...prev.found } };
  let did: string;
  if (a.type === "plugin") {
    s.enforced = !s.enforced;
    did = s.enforced ? "The plugin enforces policies" : "The plugin ignores policies, and the API server still accepts them";
  } else {
    const had = s.on.includes(a.id);
    s.on = had ? s.on.filter((x) => x !== a.id) : [...s.on, a.id];
    did = `${had ? "Removed" : "Added"} ${policy(a.id).name}`;
  }
  const before = verdicts(prev), after = verdicts(s);
  s.last = { text: did, opened: after.filter((v, i) => v.open && !before[i].open).length, closed: after.filter((v, i) => !v.open && before[i].open).length };
  const open = (from: Pod, to: Pod) => after[CONNS.findIndex((c) => c.from === from && c.to === to)].open;
  const { works, needed, exposed } = score(s);
  if (s.enforced) {
    s.found.union ||= s.on.includes("same") && s.on.includes("vaultApi") && open("resizer", "vault");
    s.found.dns ||= s.on.includes("apiOut") && s.on.includes("denyOut") && !s.on.includes("dnsOut") && !open("api", "vault");
    s.found.solved ||= works === needed && exposed === 0;
  } else s.found.ignored ||= s.on.length >= 3;
  return s;
}
