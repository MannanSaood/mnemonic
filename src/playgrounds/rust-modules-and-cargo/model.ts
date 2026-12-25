// Release playground: the reader owns the library paygate 1.4.0. Another team, checkout, uses
// whatever it can reach. The reader sets who can see one internal function, changes the library,
// picks a version number and publishes. Three builds of checkout then run, with checkout's code
// untouched.
//
// Purpose. After this, the reader can answer: "I changed something and published it. Whose build
// breaks, and when?" A change breaks others only if they could reach the thing. It reaches them
// only if Cargo picks the new version: never with Cargo.lock, otherwise if Cargo.toml accepts it.
//
// The error codes come from rustc 1.90. Which version is picked was tried with cargo 1.90 and a
// local registry that held 1.4.0, 1.4.1 and 2.0.0.

export type Door = "mod" | "pub mod";
export type Vis = "private" | "crate" | "pub";
export type Change = "param" | "charge" | "refund";
export type Version = "1.4.1" | "1.5.0" | "2.0.0";
export type Where = "locked" | "fresh" | "updated";
export type Guess = "none" | "some" | "all";
export const ANSWER: Guess = "some";
export const OLD = "1.4.0";
export const WHERES: Where[] = ["locked", "fresh", "updated"];

export interface Setup { door: Door; vis: Vis; change: Change; version: Version }

/** The library's own client module calls backoff_ms. A private function is out of its reach. */
export const compiles = (s: Pick<Setup, "vis">): boolean => s.vis !== "private";
/** Another crate needs every step of the path to be public. */
export const reachable = (s: Pick<Setup, "door" | "vis">): boolean => s.vis === "pub" && s.door === "pub mod";
/** What stops checkout from calling paygate::transport::backoff_ms, or null. */
export const refusal = (s: Pick<Setup, "door" | "vis">): string | null =>
  s.door === "mod" ? "error[E0603]: module `transport` is private"
    : s.vis !== "pub" ? "error[E0603]: function `backoff_ms` is private" : null;

/** Does code that was written against 1.4.0 stop compiling? */
export const breaking = (s: Setup): boolean => s.change === "charge" || (s.change === "param" && reachable(s));

/** Checkout's Cargo.toml says paygate = "1.4", which accepts 1.4.0 up to, but not including, 2.0.0. */
export const accepts = (v: string): boolean => {
  const [major, minor] = v.split(".").map(Number);
  return major === 1 && minor >= 4;
};
export const picked = (where: Where, v: Version): string => (where === "locked" || !accepts(v) ? OLD : v);

export interface Build { where: Where; version: string; ok: boolean }
export const builds = (s: Setup): Build[] =>
  WHERES.map((where) => { const version = picked(where, s.version); return { where, version, ok: version === OLD || !breaking(s) }; });

export interface Release { id: number; setup: Setup; broken: number }
export interface State extends Setup { shown: Build[] | "refused" | null; releases: Release[]; runs: number; guess: Guess | null; revealed: boolean; done: string[] }
export type Action =
  | { type: "guess"; guess: Guess } | { type: "door"; door: Door } | { type: "vis"; vis: Vis }
  | { type: "change"; change: Change } | { type: "version"; version: Version } | { type: "publish" } | { type: "reset" };

export const CHALLENGES = [
  { id: "surprise", text: "Break the build of a team that changed nothing." },
  { id: "hidden", text: "Publish the same change to backoff_ms as 1.4.1 and break nobody." },
  { id: "closed", text: "Close the function so far that your own library does not compile." },
  { id: "major", text: "Change charge, which everybody calls, and break no build." },
];

export const init = (): State => ({ door: "pub mod", vis: "pub", change: "param", version: "1.4.1", shown: null, releases: [], runs: 0, guess: null, revealed: false, done: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "door": return { ...s, door: a.door, shown: null };
    case "vis": return { ...s, vis: a.vis, shown: null };
    case "change": return { ...s, change: a.change, shown: null };
    case "version": return { ...s, version: a.version, shown: null };
    case "publish": {
      const setup: Setup = { door: s.door, vis: s.vis, change: s.change, version: s.version };
      const runs = s.runs + 1;
      if (!compiles(s)) return { ...s, shown: "refused", runs, done: [...new Set([...s.done, "closed"])] };
      const shown = builds(setup);
      const broken = shown.filter((b) => !b.ok).length;
      const won = [
        broken > 0 && "surprise",
        broken === 0 && s.change === "param" && s.version === "1.4.1" && "hidden",
        broken === 0 && s.change === "charge" && "major",
      ].filter((x): x is string => !!x);
      return {
        ...s, shown, runs, releases: [...s.releases, { id: runs, setup, broken }],
        revealed: s.revealed || (s.change === "param" && broken > 0), done: [...new Set([...s.done, ...won])],
      };
    }
    case "reset": return init();
  }
}
