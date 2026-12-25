// Error-recovery playground: a settings file of four correct lines, tokens the reader can delete,
// and four parsers that read the same broken file.
//
// Purpose. After this, the reader can answer: "What must a parser do after a syntax error before
// it reads on?" Find a place where a new statement must start. Reading on at the next token turns
// one mistake into messages about correct code, and stopping hides the mistakes after it.
//
// The parsers are real: one grammar rule, run four times with a different action after an error.

export interface Token { id: number; text: string; line: number }
const FILE = ['set region = "eu" ;', "set retries = 3 ;", "set timeout = 30 ;", 'set owner = "billing" ;'];
export const TOKENS: Token[] = FILE.flatMap((l, i) => l.split(" ").map((text) => ({ text, line: i + 1 }))).map((t, id) => ({ ...t, id }));

export type Mode = "stop" | "next" | "semi" | "boundary";
export const MODES: { id: Mode; name: string; how: string }[] = [
  { id: "stop", name: "Stop", how: "ends at the first mistake" },
  { id: "next", name: "Next token", how: "goes on right where it is" },
  { id: "semi", name: "Skip to ;", how: "drops tokens up to a ;" },
  { id: "boundary", name: "Skip to ; or set", how: "drops tokens up to a ; or before a set" },
];

export interface Message { line: number; text: string; /** false: the line it complains about has no mistake that explains it */ real: boolean }
export interface Read { messages: Message[]; skipped: number[]; unread: number[]; settings: number }

/** Lines with a deleted token. */
export const brokenLines = (gone: number[]) => [...new Set(gone.map((id) => TOKENS[id].line))].sort((a, b) => a - b);

export function parse(gone: number[], mode: Mode): Read {
  const toks = TOKENS.filter((t) => !gone.includes(t.id));
  const messages: Message[] = [], skipped: number[] = [], broken = new Set(brokenLines(gone));
  let pos = 0, settings = 0;
  const done = () => pos >= toks.length;
  const word = (t: string) => !["set", "=", ";"].includes(t);
  /** The number of the token that does not fit, or null when the statement was fine. */
  const statement = (): { want: string; at: number } | null => {
    for (const want of ["set", "a name", "=", "a value", ";"]) {
      const t = toks[pos];
      if (!t || (want.startsWith("a ") ? !word(t.text) : t.text !== want)) return { want, at: pos };
      pos++;
    }
    return null;
  };
  while (!done()) {
    const bad = statement();
    if (!bad) { settings++; continue; }
    const t = toks[bad.at], before = toks[bad.at - 1];
    // A missing token belongs to the line that was being read, so point behind the last good token.
    const line = bad.want === "set" ? t.line : before.line;
    messages.push({ line, text: `expected ${bad.want}, got ${t ? t.text : "the end of the file"}`, real: broken.delete(line) });
    if (mode === "stop") break;
    if (mode === "next") { pos++; continue; }
    while (!done() && !(mode === "boundary" && toks[pos].text === "set")) {
      skipped.push(toks[pos].id);
      if (toks[pos++].text === ";") break;
    }
  }
  return { messages, skipped, unread: mode === "stop" ? toks.slice(pos).map((t) => t.id) : [], settings };
}

/** Lines that have a mistake and get no message. */
export const missed = (gone: number[], r: Read) => brokenLines(gone).filter((l) => !r.messages.some((m) => m.real && m.line === l));

export type GoalId = "noise" | "hidden" | "swallow" | "all";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "noise", text: "Make one deleted token cause five messages in the second parser." },
  { id: "hidden", text: "Break two lines, so that the first parser hides one of them." },
  { id: "swallow", text: "Find a pair of mistakes where skipping to ; hides one as well." },
  { id: "all", text: "Break all four lines and get exactly four messages from the last parser." },
];
export interface State { gone: number[]; ran: boolean; mode: Mode; goals: Record<GoalId, boolean>; most: number }
export type Action = { type: "toggle"; id: number } | { type: "mode"; mode: Mode } | { type: "repair" } | { type: "reset" };
export const init = (): State => ({ gone: [], ran: false, mode: "boundary", goals: { noise: false, hidden: false, swallow: false, all: false }, most: 0 });

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "mode") return { ...s, mode: a.mode };
  if (a.type === "repair") return { ...s, gone: [] };
  const gone = s.gone.includes(a.id) ? s.gone.filter((x) => x !== a.id) : [...s.gone, a.id].sort((x, y) => x - y);
  const goals = { ...s.goals }, n = brokenLines(gone).length, next = parse(gone, "next").messages.length;
  if (gone.length === 1 && next === 5) goals.noise = true;
  if (n > 1 && missed(gone, parse(gone, "stop")).length) goals.hidden = true;
  if (n > 1 && missed(gone, parse(gone, "semi")).length) goals.swallow = true;
  const last = parse(gone, "boundary");
  if (n === 4 && last.messages.length === 4 && !missed(gone, last).length) goals.all = true;
  return { ...s, gone, ran: true, goals, most: Math.max(s.most, gone.length === 1 ? next : 0) };
}
