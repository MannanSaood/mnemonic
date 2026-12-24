// An operator for a custom object: one safe step per pass, and a crash at the worst moment.
//
// After this, the reader can answer: my operator crashed between ordering a cloud database and
// writing that down, so what happens after the restart? (It depends on one thing: can the next pass
// find what the last one did? With a name derived from the object it finds the database. With a
// random name it orders, and pays for, a second one.) And: what if the object is deleted? (Without a
// finalizer nobody is left who knows about the database.)
//
// The custom object is ShopDatabase "acme". The operator has to order a database from a cloud
// provider, which Kubernetes knows nothing about, set its size, write a Secret with the password and
// report in the status. One pass takes at most one step that changes something.
// Simplified: the provider answers at once, and one pass is one click.
// Pure state + step, tested in tests/kubernetes-crds-and-operators.test.ts.

export interface CloudDb { name: string; size: number }
export interface Shop { uid: string; size: number; deleting: boolean; finalizer: boolean; dbName: string | null; ready: boolean }
export interface Settings {
  /** derive the cloud name from the object's UID, and look there first */ stable: boolean;
  /** hold up the deletion of the object until the cleanup is done */ finalizer: boolean;
}
export interface LogEntry { id: number; ok: boolean; text: string; path: string[] }
export interface Found { twice: boolean; survived: boolean; orphan: boolean; cleaned: boolean; quiet: boolean }
export interface State {
  settings: Settings; shop: Shop | null; cloud: CloudDb[]; secret: boolean;
  /** the next order, resize, drop or new Secret ends in a crash, before it is recorded */ armed: boolean;
  passes: number; steps: number; crashes: number; made: number;
  /** a crash happened right after ordering a database for the present object */ crashedOrder: boolean;
  last: Step["kind"] | "none"; found: Found; log: LogEntry[];
}
export type Action =
  | { type: "set"; patch: Partial<Settings> }
  | { type: "pass"; times?: number }
  | { type: "arm" }
  | { type: "resize" }
  | { type: "loseSecret" }
  | { type: "loseDb" }
  | { type: "delete" }
  | { type: "create" }
  | { type: "reset" };

export type Step =
  | { kind: "none"; why: string }
  | { kind: "finalizer" | "order" | "record" | "resize" | "secret" | "status" | "drop" | "release"; why: string };

const newShop = (uid: string): Shop => ({ uid, size: 20, deleting: false, finalizer: false, dbName: null, ready: false });
export const stableName = (uid: string) => `shop-${uid}`;
const UIDS = ["3f9a", "b71c", "58de", "e20b", "9c46"];
/** Names that a random generator might have produced. */
export const randomName = (n: number) => `db-${["k4tz", "w9mq", "p2xn", "h7vb", "r5jd", "c8lf"][n % 6]}${n >= 6 ? n : ""}`;

export function init(): State {
  return {
    settings: { stable: false, finalizer: false }, shop: newShop(UIDS[0]), cloud: [], secret: false, armed: false,
    passes: 0, steps: 0, crashes: 0, made: 0, crashedOrder: false, last: "none",
    found: { twice: false, survived: false, orphan: false, cleaned: false, quiet: false }, log: [],
  };
}

/** The cloud database that this pass can find for the object. */
export function findDb(s: State): CloudDb | undefined {
  if (!s.shop) return undefined;
  const name = s.settings.stable ? [stableName(s.shop.uid), s.shop.dbName] : [s.shop.dbName];
  return s.cloud.find((d) => name.includes(d.name));
}
/** Databases that are paid for and belong to no object, or that their object does not know. */
export const strays = (s: State) => s.cloud.filter((d) => d !== findDb(s));

/** Compare what is wanted with what exists, and name one step. This reads only present state. */
export function decide(s: State): Step {
  const { shop, settings } = s;
  if (!shop) return { kind: "none", why: "The object is gone, so there is nothing to compare." };
  const db = findDb(s);
  if (shop.deleting) {
    if (db) return { kind: "drop", why: `Deletion was asked for, and ${db.name} still exists. Delete it.` };
    return { kind: "release", why: "Nothing is left outside. Remove the finalizer, and Kubernetes removes the object." };
  }
  if (settings.finalizer && !shop.finalizer) return { kind: "finalizer", why: "Before touching the cloud, add the finalizer." };
  if (!db) return { kind: "order", why: "One database is wanted, and none is found. Order it." };
  if (shop.dbName !== db.name) return { kind: "record", why: `${db.name} exists already. Write its name into the status.` };
  if (db.size !== shop.size) return { kind: "resize", why: `Wanted ${shop.size} GB, found ${db.size} GB. Change the size.` };
  if (!s.secret) return { kind: "secret", why: "The Secret with the password is missing. Create it." };
  if (!shop.ready) return { kind: "status", why: "Everything is there. Report Ready." };
  return { kind: "none", why: "Wanted and found are the same. Do nothing." };
}

/** Steps that change something other than the object itself. */
const ACTS: Step["kind"][] = ["order", "resize", "secret", "drop"];

function say(s: State, ok: boolean, path: string[], text: string): State {
  return { ...s, log: [{ id: s.log.length, ok, path, text }, ...s.log].slice(0, 30) };
}

function pass(s0: State): State {
  const todo = decide(s0);
  let s: State = { ...s0, passes: s0.passes + 1, last: todo.kind };
  if (todo.kind === "none" || !s.shop) return judge(say(s, true, ["compare", "no difference"], todo.why));
  const shop = s.shop, crash = s.armed && ACTS.includes(todo.kind), db = findDb(s);
  s = { ...s, steps: s.steps + 1, armed: s.armed && !crash, crashes: s.crashes + (crash ? 1 : 0) };
  switch (todo.kind) {
    case "finalizer": s.shop = { ...shop, finalizer: true }; break;
    case "order": {
      const name = s.settings.stable ? stableName(shop.uid) : randomName(s.made);
      s.cloud = [...s.cloud, { name, size: shop.size }];
      s.made++;
      if (!crash) s.shop = { ...shop, dbName: name, ready: false };
      else s.crashedOrder = true;
      break;
    }
    case "record": s.shop = { ...shop, dbName: db!.name, ready: false }; break;
    case "resize": s.cloud = s.cloud.map((d) => (d === db ? { ...d, size: shop.size } : d)); break;
    case "secret": s.secret = true; break;
    case "status": s.shop = { ...shop, ready: true }; break;
    case "drop": s.cloud = s.cloud.filter((d) => d !== db); break;
    case "release": s.shop = null; s.secret = false; break;
  }
  s = say(s, !crash, ["compare", todo.kind], todo.why);
  if (crash) s = say(s, false, [todo.kind, "crash"], todo.kind === "order"
    ? "The provider made the database, and the operator died before it wrote the name down. It is restarting."
    : "The change went through, and the operator died right after. It is restarting.");
  return judge(s);
}

function judge(s: State): State {
  const f = s.found, stray = strays(s).length;
  return { ...s, found: {
    twice: f.twice || (s.crashedOrder && s.last === "order" && !!s.shop?.dbName && stray > 0),
    survived: f.survived || (s.crashedOrder && !!s.shop?.ready && s.cloud.length === 1),
    orphan: f.orphan || (!s.shop && stray > 0),
    cleaned: f.cleaned || (!s.shop && s.made > 0 && s.cloud.length === 0),
    quiet: f.quiet || (s.last === "none" && !!s.shop?.ready),
  } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "set": return { ...s, settings: { ...s.settings, ...a.patch } };
    case "arm": return { ...s, armed: !s.armed };
    case "pass": { let t = s; for (let i = 0; i < (a.times ?? 1); i++) { t = pass(t); if (t.last === "none" || t.crashes > s.crashes) break; } return t; }
    case "resize": {
      if (!s.shop || s.shop.deleting) return s;
      const size = s.shop.size >= 80 ? 20 : s.shop.size * 2;
      return say({ ...s, shop: { ...s.shop, size, ready: false } }, true, ["you", `size: ${size}`], `You changed the wanted size to ${size} GB. Nothing else happened yet.`);
    }
    case "loseSecret":
      return s.secret ? say({ ...s, secret: false }, false, ["someone", "deletes the Secret"], "Someone deleted the Secret. The operator was not told why.") : s;
    case "loseDb": {
      const db = findDb(s);
      return db ? say({ ...s, cloud: s.cloud.filter((d) => d !== db) }, false, ["someone", `deletes ${db.name}`], `Someone deleted ${db.name} at the provider. Kubernetes sees no event for that.`) : s;
    }
    case "delete": {
      if (!s.shop || s.shop.deleting) return s;
      if (s.shop.finalizer) return say({ ...s, shop: { ...s.shop, deleting: true, ready: false } }, true, ["you", "delete", "finalizer holds"], "The object is marked for deletion and stays until the finalizer is removed.");
      return judge(say({ ...s, shop: null, secret: false }, s.cloud.length === 0, ["you", "delete", "gone"], s.cloud.length ? "The object is gone at once, and with it the only note about the database." : "The object is gone at once."));
    }
    case "create": {
      if (s.shop) return s;
      const uid = UIDS[(UIDS.length + s.made) % UIDS.length];
      return say({ ...s, shop: newShop(uid === UIDS[0] ? "a7f1" : uid), crashedOrder: false }, true, ["you", "create"], "You created a new ShopDatabase acme. It has the same name and a new UID.");
    }
  }
}
