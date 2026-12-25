// Properties and __getattr__ playground: a nightly billing job and the settings it reads.
//
// Purpose. After this, the reader can answer: "When does Python run my code for obj.x, and what
// happens to a name that does not exist?"
// A property takes over a known name, and the job does not change. __getattr__ is called only for
// names that were not found. If it returns a default, a typing mistake becomes a silent None.
//
// Outcomes and error texts were compared with a run in CPython 3.13.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Setup {
  timeout: "attribute" | "property";
  /** what __getattr__ does: not written, forward and raise, forward with None as default */
  missing: "none" | "strict" | "lenient";
  typo: boolean;
  /** the value of --timeout */
  flag: 10 | 0;
}

export const CUSTOMERS = 1200;
export const name = (s: Setup) => (s.typo ? "dry_rnu" : "dry_run");

export interface Line { code: string; note: string; state: "ok" | "fail" | "skipped"; hook: boolean }
export interface Run {
  setup: Setup;
  lines: Line[];
  charged: number;
  /** calls of __getattr__ */
  hooks: number;
  end: "charged" | "dry" | "error";
  error: string | null;
}

export const program = (s: Setup): string[] => [
  "settings.timeout = args.timeout",
  "bank = connect(timeout=settings.timeout)",
  `if not settings.${name(s)}:`,
  "    charge_all(bank)",
];

export function run(s: Setup): Run {
  const code = program(s);
  const lines: Line[] = [];
  let hooks = 0;
  const put = (note: string, state: Line["state"] = "ok", hook = false) => { lines.push({ code: code[lines.length], note, state, hook }); if (hook) hooks++; };
  const done = (end: Run["end"], charged = 0, error: string | null = null): Run => {
    while (lines.length < code.length) put("Not reached.", "skipped");
    return { setup: s, lines, charged, hooks, end, error };
  };

  if (s.timeout === "property" && s.flag <= 0) {
    put("The setter runs and refuses the value.", "fail");
    return done("error", 0, "ValueError: timeout must be above 0, got 0");
  }
  put(s.timeout === "property" ? `The setter runs, checks ${s.flag} and stores it.` : `${s.flag} is stored. Nothing checks it.`);
  const got = s.timeout === "property" ? "The getter returns" : "Found on the object:";
  if (s.flag === 0) {
    put(`${got} 0. The connection gets no time and fails.`, "fail");
    return done("error", 0, "The connection fails. The error comes from the network code, one step after the line that set the 0.");
  }
  put(`${got} ${s.flag}. __getattr__ is not called.`);

  if (s.missing === "none") {
    put(`The object has no ${name(s)}, and there is no __getattr__.`, "fail");
    return done("error", 0, `AttributeError: 'TenantSettings' object has no attribute '${name(s)}'`);
  }
  if (!s.typo) {
    put('Not on the object. __getattr__("dry_run") gets True from the shared settings.', "ok", true);
    put("Skipped, because this is a dry run.", "skipped");
    return done("dry");
  }
  if (s.missing === "strict") {
    put('Not on the object. __getattr__("dry_rnu") asks the shared settings, and they do not have it.', "fail", true);
    return done("error", 0, "AttributeError: 'Settings' object has no attribute 'dry_rnu'");
  }
  put('Not on the object. __getattr__("dry_rnu") finds nothing and returns None. not None is True.', "ok", true);
  put(`${CUSTOMERS.toLocaleString("en-US")} customers are charged.`, "fail");
  return done("charged", CUSTOMERS);
}

export function source(s: Setup): string[] {
  return [
    "class TenantSettings:",
    "    def __init__(self, shared):",
    "        self._shared = shared  # dry_run = True",
    ...(s.timeout === "property"
      ? ["", "    @property", "    def timeout(self):", "        return self._timeout", "", "    @timeout.setter", "    def timeout(self, value):", "        if value <= 0:", '            raise ValueError(f"timeout must be above 0, got {value}")', "        self._timeout = value"]
      : []),
    ...(s.missing === "none" ? [] : ["", "    def __getattr__(self, name):", `        return getattr(self._shared, name${s.missing === "lenient" ? ", None" : ""})`]),
  ];
}

export type Guess = "charged" | "dry" | "error";
export interface State {
  setup: Setup;
  last: Run | null;
  guess: Guess | null;
  revealed: boolean;
  runs: number;
  /** what the typo did under each __getattr__ */
  lenient: number | null;
  strict: number | null;
  late: boolean;
  early: boolean;
  dry: boolean;
}
export type Action = { type: "set"; setup: Partial<Setup> } | { type: "run" } | { type: "guess"; guess: Guess } | { type: "reset" };

export function init(): State {
  return {
    setup: { timeout: "attribute", missing: "lenient", typo: true, flag: 10 },
    last: null, guess: null, revealed: false, runs: 0, lenient: null, strict: null, late: false, early: false, dry: false,
  };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return st.guess || st.revealed ? st : { ...st, guess: a.guess };
    case "set": return { ...st, setup: { ...st.setup, ...a.setup }, last: null };
    case "run": {
      const last = run(st.setup);
      const next: State = { ...st, last, runs: st.runs + 1 };
      const reachedTypo = st.setup.typo && st.setup.flag > 0;
      if (reachedTypo && st.setup.missing === "lenient") { next.lenient = last.charged; next.revealed = true; }
      if (reachedTypo && st.setup.missing === "strict") next.strict = last.charged;
      if (st.setup.flag === 0) next[st.setup.timeout === "property" ? "early" : "late"] = true;
      if (last.end === "dry") next.dry = true;
      return next;
    }
  }
}

export interface Challenge { id: string; text: string; met: (st: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "strict", text: "Stop the job at the typo, without touching the job.", met: (st) => st.strict === 0 },
  { id: "dry", text: "Get a clean dry run.", met: (st) => st.dry },
  { id: "early", text: "Have a timeout of 0 refused at the line that sets it.", met: (st) => st.early },
];
