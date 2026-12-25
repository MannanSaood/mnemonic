// Purpose: after this, the reader can answer "what does one commit store, and what does it share?"
// Insight: a commit is a full snapshot. Unchanged files and folders keep their ids, so only the
// changed file, the folders above it and the commit itself are new objects.
//
// A real object store in memory: ids are SHA-1 over "kind length NUL content", trees use Git's own
// binary form, and commits carry a fixed author and time, so real Git gives the same ids.

// ---------------------------------------------------------------- SHA-1

const utf8 = (s: string) => new TextEncoder().encode(s);

export function sha1(data: Uint8Array): string {
  const len = data.length, total = ((len + 8) >> 6) * 64 + 64;
  const buf = new Uint8Array(total);
  buf.set(data);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 4, len * 8);
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const w = new Array<number>(80);
  const rot = (x: number, n: number) => (x << n) | (x >>> (32 - n));
  for (let at = 0; at < total; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getInt32(at + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rot(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1]
        : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
      const t = (rot(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rot(b, 30); b = a; a = t;
    }
    [a, b, c, d, e].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const raw = (hex: string) => Uint8Array.from(hex.match(/../g)!, (x) => parseInt(x, 16));

// ---------------------------------------------------------------- objects

export type Kind = "blob" | "tree" | "commit";
export interface Obj { id: string; kind: Kind; bytes: number }
/** One line of a snapshot: a file, a folder (path ends in /, the root is "/") or the commit. */
export interface Row { path: string; id: string; kind: Kind }
export interface Commit { id: string; message: string; rows: Row[]; fresh: string[]; copyBytes: number }

export type FileKey = "readme" | "license" | "http" | "pay" | "app" | "payts";
export const KEYS: FileKey[] = ["license", "readme", "http", "pay", "app", "payts"];
export const pathOf = (k: FileKey, renamed: boolean): string =>
  ({ license: "LICENSE", readme: "README.md", http: "config/http.yaml", pay: renamed ? "config/payments.yaml" : "config/pay.yaml", app: "src/app.ts", payts: "src/pay.ts" })[k];
/** The one line of each file. Version 0 is the first content; each edit changes one character or more. */
export const textOf = (k: FileKey, v: number): string => ({
  license: `Copyright ${2024 + v}`,
  readme: `Billing service, page ${v + 1}`,
  http: `timeout: ${5 + v}s`,
  pay: `retries: ${3 + v}`,
  app: `export const port = ${8080 + v};`,
  payts: `export const batch = ${50 + v};`,
})[k] + "\n";

const store = (objects: Record<string, Obj>, kind: Kind, body: Uint8Array): Obj => {
  const id = sha1(join(utf8(`${kind} ${body.length}\0`), body));
  return (objects[id] ??= { id, kind, bytes: body.length });
};

/** Store a snapshot, bottom up. Returns every object it uses; the caller compares with what was there. */
export function snapshot(objects: Record<string, Obj>, files: Record<string, string>, parent: string | null, message: string) {
  const rows: Row[] = [];
  const folder = (prefix: string): string => {
    const names = new Map<string, boolean>(); // name -> is it a folder
    for (const p of Object.keys(files)) if (p.startsWith(prefix)) { const [head, ...rest] = p.slice(prefix.length).split("/"); names.set(head, rest.length > 0); }
    const order = [...names].sort(([a, da], [b, db]) => (a + (da ? "/" : "") < b + (db ? "/" : "") ? -1 : 1));
    const at = rows.length;
    rows.push({ path: prefix || "/", id: "", kind: "tree" });
    const body = order.map(([name, dir]) => {
      const path = prefix + name;
      let id: string;
      if (dir) id = folder(path + "/");
      else { id = store(objects, "blob", utf8(files[path])).id; rows.push({ path, id, kind: "blob" }); }
      return join(utf8(`${dir ? "40000" : "100644"} ${name}\0`), raw(id));
    });
    return (rows[at].id = store(objects, "tree", join(...body)).id);
  };
  const tree = folder("");
  const who = "Dev <dev@example.com> 1772445600 +0000";
  const id = store(objects, "commit", utf8(`tree ${tree}\n${parent ? `parent ${parent}\n` : ""}author ${who}\ncommitter ${who}\n\n${message}\n`)).id;
  return { id, rows: [{ path: "commit", id, kind: "commit" as Kind }, ...rows] };
}

// ---------------------------------------------------------------- the reader's repository

export type Prediction = "1" | "4" | "10";
export interface State {
  versions: Record<FileKey, number>;
  renamed: boolean;
  objects: Record<string, Obj>;
  commits: Commit[];
  shown: number;
  prediction: Prediction | null;
}
export type Action =
  | { type: "edit"; key: FileKey; by: 1 | -1 }
  | { type: "rename" }
  | { type: "commit" }
  | { type: "show"; index: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const filesOf = (s: Pick<State, "versions" | "renamed">) => Object.fromEntries(KEYS.map((k) => [pathOf(k, s.renamed), textOf(k, s.versions[k])]));

function commit(s: State, message: string): State {
  const objects = { ...s.objects }, before = new Set(Object.keys(objects));
  const snap = snapshot(objects, filesOf(s), s.commits.at(-1)?.id ?? null, message);
  const c: Commit = {
    id: snap.id, message, rows: snap.rows,
    fresh: [...new Set(snap.rows.map((r) => r.id))].filter((id) => !before.has(id)),
    copyBytes: snap.rows.reduce((n, r) => n + objects[r.id].bytes, 0),
  };
  return { ...s, objects, commits: [...s.commits, c], shown: s.commits.length };
}

export const init = (): State => commit({
  versions: { license: 0, readme: 0, http: 0, pay: 0, app: 0, payts: 0 }, renamed: false,
  objects: {}, commits: [], shown: 0, prediction: null,
}, "First version");

/** Files that differ between a commit and the one before, worked out from ids alone. */
export interface Diff { path: string; how: "changed" | "added" | "removed" | "renamed"; from?: string }
export function diff(a: Row[], b: Row[]): Diff[] {
  const files = (r: Row[]) => new Map(r.filter((x) => x.kind === "blob").map((x) => [x.path, x.id]));
  const old = files(a), now = files(b);
  const gone = [...old].filter(([p]) => !now.has(p));
  const out: Diff[] = [];
  for (const [path, id] of now) {
    if (old.get(path) === id) continue;
    if (old.has(path)) { out.push({ path, how: "changed" }); continue; }
    const i = gone.findIndex(([, g]) => g === id);
    if (i >= 0) out.push({ path, how: "renamed", from: gone.splice(i, 1)[0][0] });
    else out.push({ path, how: "added" });
  }
  return [...out, ...gone.map(([path]) => ({ path, how: "removed" as const }))];
}

export const dirty = (s: State): boolean => {
  const last = new Map(s.commits.at(-1)!.rows.filter((r) => r.kind === "blob").map((r) => [r.path, r.id]));
  return Object.entries(filesOf(s)).some(([p, t]) => last.get(p) !== sha1(join(utf8(`blob ${utf8(t).length}\0`), utf8(t))));
};
/** True once the reader has committed a change to exactly one file. */
export const revealed = (s: State) => s.commits.some((c, i) => i > 0 && diff(s.commits[i - 1].rows, c.rows).length === 1 && c.fresh.length === 4);
export const totals = (s: State) => ({
  stored: Object.keys(s.objects).length,
  ifCopied: s.commits.reduce((n, c) => n + c.rows.length, 0),
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "edit": return { ...s, versions: { ...s.versions, [a.key]: Math.min(9, Math.max(0, s.versions[a.key] + a.by)) } };
    case "rename": return { ...s, renamed: !s.renamed };
    case "commit": return dirty(s) && s.commits.length < 8 ? commit(s, `Commit ${s.commits.length + 1}`) : s;
    case "show": return a.index >= 0 && a.index < s.commits.length ? { ...s, shown: a.index } : s;
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
