// Three ways into a pipeline, and four things that stand in the way.
//
// After this, the reader can answer: a stranger can only open a pull request, so how does our
// deploy key get out? (Their text or their code runs in a job that holds the key.) And: what does a
// short-lived key change? (It does not stop the theft. It decides how long the thief can use it.)
//
// The pipeline is made up, and nothing is run or sent. `commands` reads only the small part of
// shell syntax that matters here: double quotes, $( ), backticks and separators.
// Pure state + step, tested in tests/delivery-and-cloud-pipeline-security.test.ts.

export type Attack = "title" | "tag" | "fork";
export type Defence = "data" | "pin" | "split" | "short";
export const ATTACKS: Attack[] = ["title", "tag", "fork"];
export const DEFENCES: Defence[] = ["data", "pin", "split", "short"];
export const SHORT_HOURS = 0.25;
export const BAD_TITLE = 'Fix typo"; ./send-out "$DEPLOY_KEY';

/** Which extra commands does a shell find in: echo "<title>" */
export function commands(title: string): string[] {
  const found: string[] = [];
  let inside = true, rest = "", collecting = false;
  const end = () => { if (collecting && rest.trim()) found.push(rest.trim()); rest = ""; };
  for (let i = 0; i < title.length; i++) {
    const c = title[i];
    if (c === "\\") { if (collecting) rest += title.slice(i, i + 2); i++; continue; }
    const close = c === "`" ? title.indexOf("`", i + 1) : c === "$" && title[i + 1] === "(" ? title.indexOf(")", i) : -1;
    if (close > 0) {
      const inner = title.slice(i + (c === "`" ? 1 : 2), close).trim();
      if (inner) found.push(inner);
      if (collecting) rest += title.slice(i, close + 1);
      i = close;
      continue;
    }
    if (c === '"') inside = !inside;
    if (!inside && (c === ";" || c === "|" || c === "&" || c === "\n")) { end(); collecting = true; continue; }
    if (collecting) rest += c;
  }
  end();
  // An open quote at the end is closed by the quote of the script.
  return found.map((f) => ((f.match(/"/g) ?? []).length % 2 ? f + '"' : f));
}

export interface State {
  on: Record<Defence, boolean>; title: string; notice: number;
  results: Partial<Record<Attack, Result>>; seenTheft: boolean;
}
export interface Result { ran: boolean; stolen: boolean; hours: number; why: string }
export type Action =
  | { type: "toggle"; value: Defence } | { type: "title"; value: string } | { type: "notice"; value: number }
  | { type: "attack"; value: Attack } | { type: "all" } | { type: "reset" };
export const init = (): State => ({ on: { data: false, pin: false, split: false, short: false }, title: BAD_TITLE, notice: 72, results: {}, seenTheft: false });

export function attack(s: Pick<State, "on" | "title" | "notice">, a: Attack): Result {
  const hours = s.on.short ? Math.min(SHORT_HOURS, s.notice) : s.notice;
  const no = (ran: boolean, why: string): Result => ({ ran, stolen: false, hours: 0, why });
  const yes = (why: string): Result => ({ ran: true, stolen: true, hours, why });
  if (a === "title") {
    if (s.on.data) return no(false, "The title arrives as a value. The shell prints it and does not read it.");
    if (!commands(s.title).length) return no(false, "This title contains no command. The hole is still open for the next one.");
    return s.on.split ? no(true, "The command ran in the check job. There is no key in it.") : yes("The title became part of the script, next to the key.");
  }
  if (a === "tag") return s.on.pin ? no(false, "You use an exact commit. The tag moved, and your pipeline did not.") : yes("The deploy job loaded the new code behind the old tag. This job needs the key, so splitting does not help.");
  return s.on.split ? no(true, "The stranger's tests ran, as they should. The check job has no key.") : yes("The changed test file read the key from the environment.");
}
const run = (s: State, list: Attack[]): State => {
  const results = { ...s.results };
  for (const a of list) results[a] = attack(s, a);
  return { ...s, results, seenTheft: s.seenTheft || Object.values(results).some((r) => r.stolen) };
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "toggle": return { ...s, on: { ...s.on, [a.value]: !s.on[a.value] }, results: {} };
    case "title": return { ...s, title: a.value.slice(0, 120), results: {} };
    case "notice": return { ...s, notice: a.value, results: {} };
    case "attack": return run(s, [a.value]);
    case "all": return run(s, ATTACKS);
  }
}
