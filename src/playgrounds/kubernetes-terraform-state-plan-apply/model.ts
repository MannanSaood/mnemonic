// Terraform: state, plan and apply. Three lists, and a plan made from comparing them.
//
// After this, the reader can answer: my configuration and my cloud match exactly, so why does the
// plan want to create everything? (Because the state is empty. The state is the only place that says
// which real object belongs to which block. What is not in it does not exist for Terraform.)
//
// The reader edits the configuration, changes the cloud by hand, loses the state or adopts objects,
// and reads the plan after each step. Apply carries the plan out, with the errors a cloud would give.
// Simplified: three resources with one attribute each, no dependencies, one user.
// Pure state + step, tested in tests/kubernetes-terraform-state-plan-apply.test.ts.

export const NAMES = ["worker", "https", "ledger"] as const;
export type Name = (typeof NAMES)[number];
export interface Kind {
  address: string; attr: string; values: [string, string]; /** set by the button "by hand" */ hand: string;
  /** the cloud refuses a second object with this name */ unique: boolean;
  /** a change of the attribute deletes the object and makes a new one */ replace: boolean;
}
export const KINDS: Record<Name, Kind> = {
  worker: { address: "aws_instance.worker", attr: "size", values: ["small", "large"], hand: "medium", unique: false, replace: false },
  https: { address: "aws_security_group.https", attr: "open to", values: ["office", "partners"], hand: "everybody", unique: true, replace: false },
  ledger: { address: "aws_db_instance.ledger", attr: "encrypted", values: ["no", "yes"], hand: "no", unique: true, replace: true },
};

export interface Real { id: string; name: string; value: string; /** the data in it, for the database */ data: boolean }
export type Verb = "create" | "update" | "replace" | "destroy" | "none";
export interface Change { name: Name; verb: Verb; why: string; from?: string; to?: string }
export interface Found { doubled: boolean; adopted: boolean; reverted: boolean; kept: boolean; silent: boolean }
export interface State {
  config: Record<Name, string | null>;
  /** block name to real id */ state: Record<Name, string | null>;
  cloud: Real[];
  next: number;
  plan: Change[] | null;
  /** what the last apply did, one line each */ log: { text: string; ok: boolean }[];
  handEdit: boolean;
  lost: boolean;
  dataLost: boolean;
  applies: number;
  found: Found;
}
export type Action =
  | { type: "config"; name: Name; value: string | null }
  | { type: "hand"; name: Name }
  | { type: "extra" }
  | { type: "lose" }
  | { type: "import"; name: Name }
  | { type: "plan" }
  | { type: "apply" }
  | { type: "loseAndPlan" }
  | { type: "reset" };

export function init(): State {
  return {
    config: { worker: "small", https: "office", ledger: "no" },
    state: { worker: "i-01", https: "sg-02", ledger: "db-03" },
    cloud: [
      { id: "i-01", name: "worker", value: "small", data: false },
      { id: "sg-02", name: "https", value: "office", data: false },
      { id: "db-03", name: "ledger", value: "no", data: true },
    ],
    next: 4, plan: null, log: [], handEdit: false, lost: false, dataLost: false, applies: 0,
    found: { doubled: false, adopted: false, reverted: false, kept: false, silent: false },
  };
}

const real = (s: State, name: Name) => (s.state[name] === null ? undefined : s.cloud.find((o) => o.id === s.state[name]));
/** Real objects that no block of the state points to. */
export const untracked = (s: State): Real[] => s.cloud.filter((o) => !NAMES.some((n) => s.state[n] === o.id));

/** The plan. It reads the cloud only through the ids in the state. */
export function makePlan(s: State): Change[] {
  return NAMES.flatMap((name): Change[] => {
    const want = s.config[name], obj = real(s, name), k = KINDS[name];
    if (want === null) return obj ? [{ name, verb: "destroy", why: "in the state, not in the configuration", from: obj.value }] : [];
    if (!obj) return [{ name, verb: "create", why: s.state[name] === null ? "not in the state" : "in the state, gone from the cloud", to: want }];
    if (obj.value === want) return [{ name, verb: "none", why: "matches" }];
    return [{ name, verb: k.replace ? "replace" : "update", why: k.replace ? "cannot be changed in place" : "differs from the configuration", from: obj.value, to: want }];
  });
}
export const changes = (p: Change[]) => p.filter((c) => c.verb !== "none");

const PREFIX: Record<Name, string> = { worker: "i", https: "sg", ledger: "db" };

function apply(s: State): State {
  const plan = makePlan(s);
  const n: State = { ...s, state: { ...s.state }, cloud: [...s.cloud], log: [], plan: null, applies: s.applies + 1, found: { ...s.found } };
  const add = (name: Name, value: string) => {
    const id = `${PREFIX[name]}-${String(n.next++).padStart(2, "0")}`;
    n.cloud.push({ id, name, value, data: false });
    n.state[name] = id;
    return id;
  };
  for (const c of changes(plan)) {
    const k = KINDS[c.name], obj = real(s, c.name);
    if (c.verb === "create") {
      if (k.unique && n.cloud.some((o) => o.name === c.name)) { n.log.push({ text: `${k.address}: error, the name is taken`, ok: false }); continue; }
      const twin = n.cloud.some((o) => o.name === c.name), id = add(c.name, c.to!);
      n.log.push({ text: `${k.address}: created ${id}${twin ? ", next to the old one" : ""}`, ok: !twin });
      if (twin) n.found.doubled = true;
    } else if (c.verb === "update") {
      n.cloud = n.cloud.map((o) => (o.id === obj!.id ? { ...o, value: c.to! } : o));
      n.log.push({ text: `${k.address}: changed in place, ${c.from} to ${c.to}`, ok: true });
      if (s.handEdit) n.found.reverted = true;
    } else {
      n.cloud = n.cloud.filter((o) => o.id !== obj!.id);
      if (obj!.data) n.dataLost = true;
      if (c.verb === "destroy") { n.state[c.name] = null; n.log.push({ text: `${k.address}: destroyed ${obj!.id}${obj!.data ? ", with its data" : ""}`, ok: !obj!.data }); }
      else n.log.push({ text: `${k.address}: destroyed ${obj!.id}${obj!.data ? " with its data" : ""}, created ${add(c.name, c.to!)}`, ok: !obj!.data });
    }
  }
  for (const name of NAMES) if (s.config[name] === null && !real(n, name)) n.state[name] = null;
  if (!n.log.length) n.log.push({ text: "no changes", ok: true });
  return { ...n, handEdit: false };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "config": return { ...s, config: { ...s.config, [a.name]: a.value }, plan: null };
    case "hand": {
      const obj = real(s, a.name) ?? s.cloud.find((o) => o.name === a.name);
      if (!obj) return s;
      return { ...s, cloud: s.cloud.map((o) => (o === obj ? { ...o, value: KINDS[a.name].hand } : o)), handEdit: true, plan: null };
    }
    case "extra": {
      if (s.cloud.some((o) => o.name === "reports")) return s;
      return { ...s, cloud: [...s.cloud, { id: `db-${String(s.next).padStart(2, "0")}`, name: "reports", value: "no", data: false }], next: s.next + 1, plan: null };
    }
    case "lose": return { ...s, state: { worker: null, https: null, ledger: null }, lost: true, plan: null };
    case "loseAndPlan": return step(step(s, { type: "lose" }), { type: "plan" });
    case "import": {
      if (s.state[a.name] !== null) return s;
      const obj = s.cloud.find((o) => o.name === a.name);
      return obj ? { ...s, state: { ...s.state, [a.name]: obj.id }, plan: null } : s;
    }
    case "plan": {
      const plan = makePlan(s), clean = changes(plan).length === 0, found = { ...s.found };
      if (clean && s.lost && NAMES.every((n) => s.state[n] !== null) && s.applies === 0) found.adopted = true;
      if (clean && s.handEdit && NAMES.some((n) => s.config[n] === KINDS[n].hand)) found.kept = true;
      if (clean && untracked(s).some((o) => o.name === "reports")) found.silent = true;
      return { ...s, plan, found };
    }
    case "apply": return apply(s);
  }
}
