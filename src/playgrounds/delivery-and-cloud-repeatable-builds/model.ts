// The same commit, built on Monday and on Friday, while the world outside moves on.
//
// After this, the reader can answer: we did not change a line, so why does the rebuilt version
// behave differently? (The commit is only one of the inputs. Names such as "latest" or ^2.3 point
// to something new on Friday. An input stays the same only if its content is written down.)
//
// The two results are strings made of all inputs, with a small hash over them. It is not a
// cryptographic hash and only imitates the comparison of two digests.
// Pure state + step, tested in tests/delivery-and-cloud-repeatable-builds.test.ts.

export type Day = "monday" | "friday";
export interface Pins { base: "tag" | "digest"; deps: "range" | "exact" | "hash"; tool: "any" | "fixed"; date: "clock" | "commit" }
export interface Part { name: string; value: string; why: string }
export interface Result { day: Day; parts: Part[]; hash: string; error: string | null }
export interface State { pins: Pins; swapped: boolean; built: { monday: Result; friday: Result } | null; tries: number; seen: { same: boolean; stopped: boolean } }
export type Action = { type: "pin"; value: Partial<Pins> } | { type: "swap" } | { type: "build" } | { type: "reset" };

export function digest(text: string): string {
  let h = 0x811c9dc5;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

export function build(day: Day, p: Pins, swapped: boolean): Result {
  const late = day === "friday", swap = swapped && late;
  const version = p.deps === "range" && late ? "2.4.0" : "2.3.1";
  const parts: Part[] = [
    { name: "Source", value: "commit 7c41e0", why: "the same on both days" },
    { name: "Base image", value: p.base === "tag" && late ? "debian of Thursday" : "debian of last week", why: p.base === "tag" ? "the tag was moved on Thursday" : "the digest names one image" },
    { name: "Package money", value: `${version}${swap && version === "2.3.1" ? ", other content" : ""}`, why: p.deps === "range" ? "^2.3 takes the newest that fits" : p.deps === "exact" ? "the version is fixed, its content is not checked" : "version and hash are fixed" },
    { name: "Compiler", value: p.tool === "any" && late ? "1.26" : "1.25", why: p.tool === "any" ? "whatever the machine has" : "named in the repository" },
    { name: "Build date", value: p.date === "clock" ? (late ? "Fri 16:20" : "Mon 09:05") : "date of the commit", why: p.date === "clock" ? "read from the clock and written into the program" : "taken from the commit" },
  ];
  const error = p.deps === "hash" && swap ? "stopped: money 2.3.1 does not have the hash in the lock file" : null;
  return { day, parts, error, hash: error ? "" : digest(parts.map((x) => x.value).join("|")) };
}
export const differing = (b: NonNullable<State["built"]>) => b.monday.parts.filter((x, i) => x.value !== b.friday.parts[i].value).map((x) => x.name);
/** What a customer would notice: money 2.4.0 rounds in another way, and so does the swapped file. */
export const total = (r: Result) => (r.error ? "no build" : r.parts[2].value === "2.3.1" ? "10.02 €" : "10.03 €");

export const init = (): State => ({ pins: { base: "tag", deps: "range", tool: "any", date: "clock" }, swapped: false, built: null, tries: 0, seen: { same: false, stopped: false } });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "pin": return { ...s, pins: { ...s.pins, ...a.value }, built: null };
    case "swap": return { ...s, swapped: !s.swapped, built: null };
    case "build": {
      const built = { monday: build("monday", s.pins, s.swapped), friday: build("friday", s.pins, s.swapped) };
      return { ...s, built, tries: s.tries + 1, seen: { same: s.seen.same || (!built.friday.error && built.monday.hash === built.friday.hash), stopped: s.seen.stopped || built.friday.error !== null } };
    }
  }
}
