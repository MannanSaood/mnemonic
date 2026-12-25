// Image builds in a pipeline: what is there to reuse?
//
// After this, the reader can answer: my Dockerfile has the right order, so why does every build in
// the pipeline install all packages again? (The results are on another machine. A stored cache
// brings them along, but only with all stages. A cache folder never travels.)
//
// Rules: a step is a hit if its input and all earlier steps are unchanged and its layer is within
// reach. Within reach means: on the server that stays, or in the stored cache. "Result only" stores
// the layers of the final image, so the build stage is a hit only if nothing at all has changed.
// A cache folder exists only on the server that stays. When it is on, the packages live in it and
// not in the layer, which is the trap on a fresh machine.
// Simplified: times are made up and plausible, for a project with one build stage.
// Pure state + step, tested in tests/delivery-and-cloud-building-images-fast.test.ts.

export type Change = "code" | "package" | "nothing";
export type Machine = "stays" | "fresh";
export type Store = "none" | "min" | "max";
export type Order = "list" | "all";
export interface Setup { order: Order; machine: Machine; store: Store; folder: boolean }
export type Status = "hit" | "fetched" | "ran" | "part";
export interface Line { name: string; status: Status; seconds: number; note: string }
export interface Build { change: Change; setup: Setup; lines: Line[]; seconds: number; trap: boolean }
export interface State { setup: Setup; builds: Build[]; seen: { freshCode: boolean; trap: boolean } }
export type Action = { type: "set"; value: Partial<Setup> } | { type: "build"; change: Change } | { type: "reset" };

export const T = { base: 10, lookup: 3, fetch: 8, install: 90, onePackage: 8, reinstall: 4, compile: 120, warm: 12, warmPackage: 30, push: 6 };

export function build(setup: Setup, change: Change): Build {
  const { order, machine, store, folder } = setup, fresh = machine === "fresh", warm = folder && !fresh;
  const lines: Line[] = [], add = (name: string, status: Status, seconds: number, note: string) => lines.push({ name, status, seconds, note });
  const same = change === "nothing", listSame = same || (change === "code" && order === "list");
  const whole = same && (!fresh || store !== "none");
  let trap = false;
  if (fresh && store !== "none") add("look up the stored cache", "fetched", T.lookup, "in the registry");
  if (whole) {
    for (const name of ["base image", "install packages", "compile", "last stage"]) add(name, "hit", 0, "nothing has changed");
    return done();
  }
  add("base image", fresh ? "fetched" : "hit", fresh ? T.base : 0, fresh ? "not on this machine yet" : "already here");
  const reach = !fresh || store === "max";
  if (listSame && reach) {
    if (fresh && folder) { trap = true; add("install packages", "hit", 0, "the layer is a hit, and it is empty"); }
    else add("install packages", fresh ? "fetched" : "hit", fresh ? T.fetch : 0, fresh ? "one layer instead of an install" : "the list is the same");
  } else if (warm) add("install packages", "part", change === "package" ? T.onePackage : T.reinstall, change === "package" ? "one download, the rest is in the folder" : "from the folder");
  else add("install packages", "ran", T.install, listSame ? (store === "min" ? "this stage was not stored" : "nothing to reuse here") : change === "package" ? "the list has changed" : "an earlier step has changed");
  if (trap) add("compile", "ran", T.install + T.compile, "installs the missing packages first");
  else if (warm) add("compile", "part", change === "package" ? T.warmPackage : T.warm, "unchanged parts come from the folder");
  else add("compile", "ran", T.compile, "your code has to be built");
  add("last stage and push", "ran", T.push, "a small layer");
  return done();
  function done(): Build { return { change, setup, lines, trap, seconds: lines.reduce((a, l) => a + l.seconds, 0) }; }
}
/** Ten pushes on a normal day: eight of code, one package update, one repeated build. */
export const dayMinutes = (s: Setup) => (8 * build(s, "code").seconds + build(s, "package").seconds + build(s, "nothing").seconds) / 60;

export const init = (): State => ({ setup: { order: "list", machine: "stays", store: "none", folder: false }, builds: [], seen: { freshCode: false, trap: false } });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "set": return { ...s, setup: { ...s.setup, ...a.value } };
    case "build": {
      const b = build(s.setup, a.change);
      const freshCode = s.seen.freshCode || (a.change === "code" && s.setup.machine === "fresh" && s.setup.store === "none");
      return { ...s, builds: [b, ...s.builds].slice(0, 4), seen: { freshCode, trap: s.seen.trap || b.trap } };
    }
  }
}
