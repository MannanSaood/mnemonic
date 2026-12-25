// Linker playground: one object file, two libraries, a command line and a real two-pass link.
//
// Purpose. After this, the reader can answer: "Why does the linker say that?" It takes from a
// library only the files that define a name open at that moment, it takes them whole, and it
// refuses two full definitions of one name. Afterwards it writes distances into the holes.
//
// The rules are those of a classic Unix linker that reads the command line once, from left to right.

export type Kind = "strong" | "weak" | "static";
export interface Def { name: string; kind: Kind }
export interface Hole { at: number; name: string }
export interface Obj { file: string; size: number; defs: Def[]; holes: Hole[] }
export type Part = "main" | "reader" | "log";
const s = (name: string): Def => ({ name, kind: "strong" });
export const MAIN: Obj = { file: "main.o", size: 0x40, defs: [s("main"), s("checksum")], holes: [{ at: 0x12, name: "reader_open" }] };
export const parts = (vendor: Kind): Record<Part, { archive: boolean; objs: Obj[] }> => ({
  main: { archive: false, objs: [MAIN] },
  reader: { archive: true, objs: [
    { file: "stripe.o", size: 0x90, defs: [s("stripe_read")], holes: [] },
    { file: "reader.o", size: 0x60, defs: [s("reader_open")], holes: [{ at: 0x21, name: "log_write" }] },
  ] },
  log: { archive: true, objs: [{ file: "log.o", size: 0x30, defs: [s("log_write"), { name: "checksum", kind: vendor }], holes: [] }] },
});
export const LABEL: Record<Part, string> = { main: "main.o", reader: "libreader.a", log: "liblog.a" };
export const BASE = 0x401000;

export type Outcome = "ok" | "undefined" | "duplicate";
export interface Patch { file: string; at: number; name: string; target: number; next: number; value: number; bytes: string }
export interface Link { outcome: Outcome; lines: string[]; message: string; taken: string[]; checksum: string | null; addr: Record<string, number>; patches: Patch[] }

export const hex = (n: number) => "0x" + n.toString(16);
export function littleEndian(v: number): string {
  return [0, 8, 16, 24].map((k) => ((v >> k) & 255).toString(16).padStart(2, "0")).join(" ");
}

export function link(order: Part[], vendor: Kind): Link {
  const all = parts(vendor), table = new Map<string, { file: string; weak: boolean }>(), open = new Set<string>(), taken: Obj[] = [], lines: string[] = [];
  const result = (outcome: Outcome, message: string, extra: Partial<Link> = {}): Link => ({ outcome, lines, message, taken: taken.map((o) => o.file), checksum: table.get("checksum")?.file ?? null, addr: {}, patches: [], ...extra });
  const add = (o: Obj): string | null => {
    taken.push(o);
    for (const d of o.defs) {
      if (d.kind === "static") continue;
      const old = table.get(d.name), weak = d.kind === "weak";
      if (old && !old.weak && !weak) return `multiple definition of ${d.name}: first in ${old.file}, again in ${o.file}`;
      if (!old || (old.weak && !weak)) table.set(d.name, { file: o.file, weak });
      open.delete(d.name);
    }
    for (const h of o.holes) if (!table.has(h.name)) open.add(h.name);
    return null;
  };
  for (const p of order) {
    const { archive, objs } = all[p], rest = [...objs];
    let took = 0;
    while (rest.length) {
      const i = archive ? rest.findIndex((o) => o.defs.some((d) => d.kind !== "static" && open.has(d.name))) : 0;
      if (i < 0) break;
      const [o] = rest.splice(i, 1), wanted = o.defs.filter((d) => open.has(d.name)).map((d) => d.name);
      const err = add(o);
      took++;
      lines.push(archive ? `${LABEL[p]}: takes ${o.file}, because ${wanted.join(", ")} is open` : `${o.file}: taken whole`);
      if (err) return result("duplicate", err);
    }
    if (archive && !took) lines.push(`${LABEL[p]}: takes nothing, no open name is defined here`);
  }
  if (open.size) return result("undefined", `undefined reference to ${[...open].join(", ")}`);
  const start = new Map<string, number>();
  let at = BASE;
  for (const o of taken) { start.set(o.file, at); at += o.size; }
  const addr: Record<string, number> = {};
  for (const [name, d] of table) addr[name] = start.get(d.file)! + taken.find((o) => o.file === d.file)!.defs.findIndex((x) => x.name === name) * 0x20;
  const patches = taken.flatMap((o) => o.holes.map((h) => {
    const next = start.get(o.file)! + h.at + 4, value = addr[h.name] - next;
    return { file: o.file, at: h.at, name: h.name, target: addr[h.name], next, value, bytes: littleEndian(value) };
  }));
  return result("ok", "Linked.", { addr, patches });
}

export const ORDERS: Part[][] = [["main", "log", "reader"], ["reader", "log", "main"], ["main", "reader", "log"]];
export type GoalId = "order" | "twice" | "ok" | "both";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "order", text: "Get an undefined reference to log_write, though the library is there." },
  { id: "twice", text: "Make the link fail because of a second checksum." },
  { id: "ok", text: "Get a program that links and uses your checksum." },
  { id: "both", text: "Link it in the two ways that work, weak and static." },
];
export interface State { order: Part[]; vendor: Kind; ran: Link | null; ways: Kind[]; goals: Record<GoalId, boolean> }
export type Action = { type: "order"; order: Part[] } | { type: "vendor"; vendor: Kind } | { type: "link" } | { type: "reset" };
export const init = (): State => ({ order: ORDERS[0], vendor: "strong", ran: null, ways: [], goals: { order: false, twice: false, ok: false, both: false } });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "order": return { ...s, order: a.order, ran: null };
    case "vendor": return { ...s, vendor: a.vendor, ran: null };
    case "reset": return init();
    case "link": {
      const ran = link(s.order, s.vendor), goals = { ...s.goals };
      const ways = ran.outcome === "ok" && !s.ways.includes(s.vendor) ? [...s.ways, s.vendor] : s.ways;
      if (ran.outcome === "undefined" && ran.message.includes("log_write")) goals.order = true;
      if (ran.outcome === "duplicate") goals.twice = true;
      if (ran.outcome === "ok" && ran.checksum === "main.o") goals.ok = true;
      if (ways.length === 2) goals.both = true;
      return { ...s, ran, ways, goals };
    }
  }
}
