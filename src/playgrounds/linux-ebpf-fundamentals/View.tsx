"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SECONDS, best, init, revealed, run, say, step, type Guess, type Hook, type Out, type Setup } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "enter", label: "Where openat begins" },
  { value: "exit", label: "Where openat ends" },
  { value: "either", label: "Both work" },
];
/** The program as the reader has built it, in shortened C. */
function source(s: Setup): { line: string; bad?: boolean }[] {
  return [
    { line: `SEC("tracepoint/syscalls/sys_${s.hook}_openat")` },
    s.hook === "exit" ? { line: "if (ctx->ret >= 0) return 0;" } : { line: "// no result yet" },
    ...(s.out === "lines" ? [{ line: "send(program, error);" }] : [
      { line: "n = lookup(&failed, &key);" },
      s.check ? { line: "if (n) *n += 1; else insert(1);" } : { line: "*n += 1;", bad: true },
    ]),
  ];
}

export default function BuildProgramPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, r = run(s), top = Math.max(1, ...r.rows.map((x) => x.n));
  const set = (value: Partial<Setup>) => dispatch({ type: "set", value });
  return (
    <PgFrame title="Build the program" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Somebody on this host asks for a file that does not exist, thousands of times a second. <b>Build an eBPF program that names the culprit.</b></p>

      <PgPredict<Guess>
        question="Your program can sit where the system call openat begins or where it ends. Where does it see that a file is missing?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="exit"
        explain="At the start the kernel has not looked yet. At the end the result is there: a number below zero for an error."
      />

      <div className="pg-card">
        <span className="label">1 · Your decisions</span>
        <div className="lef-rows">
          <span>It sits</span>
          <PgChoice<Hook> label="It sits" value={s.hook} onChange={(hook) => set({ hook })} options={[{ value: "enter", label: "Where openat begins" }, { value: "exit", label: "Where it ends" }]} />
          <span>It leaves</span>
          <PgChoice<Out> label="It leaves" value={s.out} onChange={(out) => set({ out })} options={[{ value: "map", label: "A sum in a map" }, { value: "lines", label: "A line for each" }]} />
          {s.out === "map" && <>
            <span>The pointer is</span>
            <PgChoice label="The pointer is" value={s.check ? "y" : "n"} onChange={(x) => set({ check: x === "y" })} options={[{ value: "y", label: "Checked" }, { value: "n", label: "Used as it is" }]} />
          </>}
        </div>
        <pre className="lef-code">{source(s).map((l) => <span key={l.line} className={l.bad && st.ran ? "bad" : ""}>{l.line}{"\n"}</span>)}</pre>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })} disabled={st.ran}>Load it and wait {SECONDS} s</PgButton></div>
      </div>

      <div className="pg-card">
        <span className="label">2 · What you get</span>
        {!st.ran ? <p className="lef-note">Load the program to see its result.</p>
          : !r.loads ? <p className="lef-refused">Verifier: R0 invalid mem access &apos;map_value_or_null&apos;</p>
          : (
            <ul className="lef-list">
              {r.rows.map((x) => <li key={x.name}><code>{x.name}</code><span><i style={{ width: `${(x.n / top) * 100}%` }} /></span><b>{x.n.toLocaleString("en-US")}</b></li>)}
            </ul>
          )}
        <dl className="pg-stats">
          <div className={st.ran && !r.loads ? "bad" : ""}><dt>Loaded</dt><dd>{st.ran ? (r.loads ? "yes" : "refused") : "–"}</dd></div>
          <div><dt>You count</dt><dd>{st.ran && r.loads ? (s.hook === "enter" ? "all opens" : "failed opens") : "–"}</dd></div>
          <div className={st.ran && r.read > 1000 ? "bad" : ""}><dt>Records to read</dt><dd>{st.ran && r.loads ? r.read.toLocaleString("en-US") : "–"}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your answer</span>
        <p>{st.ran ? <>{best(s) ? <b>Found, for very little work. </b> : null}{say(s)}</> : "Nothing is attached yet."}</p>
        <p className="pg-takeaway">First ask where the fact you need is known for the first time. Then let the kernel add up, and read only the sum.</p>
      </div>

      <PgSources links={[
        { title: "eBPF.io, what is eBPF?", href: "https://ebpf.io/what-is-ebpf/" },
        { title: "bpftrace, one-liner tutorial", href: "https://bpftrace.org/tutorial-one-liners" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.lef-rows { display: grid; grid-template-columns: 8em minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; font-size: .9rem; }
.lef-code { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface-2); font-size: .76rem; line-height: 1.5; overflow-x: auto; }
.lef-code .bad { background: var(--pain-bg); color: var(--pain); }
.lef-note { margin: 0; color: var(--ink-2); font-size: .9rem; }
.lef-refused { margin: 0; padding: 6px 10px; border-left: 4px solid var(--pain); background: var(--pain-bg); font-family: var(--f-code); font-size: .78rem; overflow-wrap: anywhere; }
.lef-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.lef-list li { display: grid; grid-template-columns: 6.5em minmax(0, 1fr) 5em; gap: 8px; align-items: center; font-size: .86rem; }
.lef-list code { background: none; padding: 0; } .lef-list b { text-align: right; font-variant-numeric: tabular-nums; }
.lef-list i { display: block; height: 12px; background: var(--accent); min-width: 2px; }
@media (max-width: 520px) { .lef-rows { grid-template-columns: 1fr; gap: 3px; } .lef-rows > .pg-choice { margin-bottom: 6px; } }
`;
