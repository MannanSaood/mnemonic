// Secrets: where are the copies, how long do they live, and what does one of them open?
//
// After this, the reader can answer: one place leaks, and we notice days later. How much is
// lost, and what is the clean-up? (As much as the copies there can open, for as long as they
// work. An access credential that lasts an hour limits the time. A key per document, locked by
// a main key that never leaves the key service, limits what is worth copying. You need both.)
//
// A document service with 40,000 encrypted documents. The thief already has a copy of the
// encrypted files, because backups travel. Everything below is computed from what the leaked
// place holds. Simplified: the key service lets one credential unlock 1,000 documents per hour.
// Pure state + step, tested in tests/security-secrets-and-key-management.test.ts.

export const DOCS = 40_000, PER_HOUR = 1_000, DOC_MB = 5, WRAPPED_BYTES = 200;
/** Document keys that a running server happens to have in memory. */
export const IN_MEMORY = 3;

export type Place = "repo" | "ci" | "laptop" | "server" | "backup";
export const PLACES: { id: Place; name: string; leak: string }[] = [
  { id: "repo", name: "Repository history", leak: "The repository is made public" },
  { id: "ci", name: "Build log", leak: "A build log is shared" },
  { id: "laptop", name: "Settings file on a laptop", leak: "The laptop is stolen" },
  { id: "server", name: "Running server", leak: "A bug lets someone read its memory" },
  { id: "backup", name: "Backup of the server's disk", leak: "The backup is copied" },
];
export const nameOf = (p: Place) => PLACES.find((x) => x.id === p)!.name;

export interface Settings {
  /** the credential the service uses to reach the key service and the storage */
  cred: "static" | "short";
  /** how long a short credential lasts, in hours */
  life: number;
  /** one key for all documents, or one per document, locked by a main key */
  keys: "one" | "envelope";
  /** hours until somebody notices the leak and shuts the credential off */
  notice: number;
}
export type Item = "docKey" | "staticCred" | "shortCred" | "inMemory";
export interface Leak { n: number; place: Place; settings: Settings; items: Item[]; hours: number; opened: number; update: number; rewrite: number }
export interface Rotation { n: number; keys: Settings["keys"]; megabytes: number; places: number }
export interface State { settings: Settings; copies: Place[]; leaks: Leak[]; rotations: Rotation[] }
export type Action =
  | { type: "set"; patch: Partial<Settings> }
  | { type: "copy"; place: Place }
  | { type: "leak"; place: Place }
  | { type: "rotate" }
  | { type: "reset" };

export const init = (): State => ({
  settings: { cred: "static", life: 1, keys: "one", notice: 72 },
  copies: PLACES.map((p) => p.id),
  leaks: [], rotations: [],
});

/** Is there anything long-lived that people copy around? */
export const hasCopies = (s: Settings) => s.cred === "static" || s.keys === "one";

/** What somebody finds in this place. */
export function holds(s: State, place: Place): Item[] {
  const out: Item[] = [];
  if (s.copies.includes(place)) {
    if (s.settings.keys === "one") out.push("docKey");
    if (s.settings.cred === "static") out.push("staticCred");
  }
  // Short credentials are handed to a program while it runs, and to nothing else.
  if (s.settings.cred === "short" && (place === "server" || place === "ci")) out.push("shortCred");
  if (s.settings.keys === "envelope" && place === "server") out.push("inMemory");
  return out;
}

export function leakAt(s: State, place: Place): Omit<Leak, "n"> {
  const { settings } = s, items = holds(s, place);
  const hours = items.includes("staticCred") ? settings.notice : items.includes("shortCred") ? Math.min(settings.life, settings.notice) : 0;
  const viaService = settings.keys === "envelope" ? hours * PER_HOUR + (items.includes("inMemory") ? IN_MEMORY : 0) : 0;
  // With one key and no copy of it in this place, the credential still fetches files, but they stay locked.
  const opened = items.includes("docKey") ? DOCS : Math.min(DOCS, Math.round(viaService));
  const replaced = items.includes("docKey") || items.includes("staticCred");
  return { place, settings, items, hours, opened, update: replaced ? s.copies.length : 0, rewrite: opened };
}

/** Replacing the top key when nothing is wrong. */
export function rotation(s: State): Omit<Rotation, "n"> {
  return s.settings.keys === "one"
    ? { keys: "one", megabytes: DOCS * DOC_MB, places: s.copies.length }
    : { keys: "envelope", megabytes: (DOCS * WRAPPED_BYTES) / 1e6, places: 0 };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": return { ...s, settings: { ...s.settings, ...a.patch } };
    case "copy": {
      // The running server needs its settings, so that copy stays.
      if (a.place === "server") return s;
      const on = s.copies.includes(a.place);
      return { ...s, copies: PLACES.map((p) => p.id).filter((p) => (p === a.place ? !on : s.copies.includes(p))) };
    }
    case "leak": return { ...s, leaks: [...s.leaks, { n: s.leaks.length + 1, ...leakAt(s, a.place) }] };
    case "rotate": return { ...s, rotations: [...s.rotations, { n: s.rotations.length + 1, ...rotation(s) }] };
    case "reset": return init();
  }
}

export function goals(s: State) {
  const any = (f: (l: Leak) => boolean) => s.leaks.some(f);
  return {
    all: any((l) => l.opened === DOCS),
    half: any((l) => l.opened === DOCS && (l.settings.cred === "short") !== (l.settings.keys === "envelope")),
    none: any((l) => l.items.length === 0),
    small: any((l) => l.place === "server" && l.opened <= DOCS / 20),
    rotate: s.rotations.some((r) => r.keys === "one") && s.rotations.some((r) => r.keys === "envelope"),
  };
}

export const ITEM: Record<Item, { name: string; why: string }> = {
  docKey: { name: "the document key", why: "It opens every document, and it never expires" },
  staticCred: { name: "a permanent credential", why: "It works until somebody shuts it off" },
  shortCred: { name: "a credential that expires", why: "It works until its time is up" },
  inMemory: { name: `${IN_MEMORY} keys in use`, why: `They open the ${IN_MEMORY} documents being served` },
};
