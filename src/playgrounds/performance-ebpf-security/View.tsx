"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AGENT_MS, ANSWER_MS, TOOLS, TOOL_IDS, explain, good, init, outcome, revealed, seen, step, type Guess, type Tool } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "saved", label: "The credentials are safe" },
  { value: "gone", label: "The credentials are gone" },
];

export default function GuardPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, o = outcome(s), t = TOOLS[s.tool];
  const events: { at: string; what: string; bad?: boolean; good?: boolean }[] = [
    { at: "0.0 ms", what: "The converter calls connect()" },
    ...(t.at === "tracepoint" ? [{ at: "0.0 ms", what: `The tracepoint reports ${seen(s)}` }] : [{ at: "0.0 ms", what: `The hook is asked about ${seen(s)}` }]),
    ...(o.leaked ? [{ at: `${ANSWER_MS} ms`, what: "The credentials arrive", bad: true }] : [{ at: "0.0 ms", what: "connect() fails: operation not permitted", good: true }]),
    ...(s.tool === "kill" && o.noticed ? [{ at: `${AGENT_MS.toFixed(1)} ms`, what: "The agent kills the converter", bad: true }] : []),
    ...(o.noticed ? [{ at: `${AGENT_MS.toFixed(1)} ms`, what: "The agent writes a log entry" }] : [{ at: `${AGENT_MS.toFixed(1)} ms`, what: "The agent sees nothing special", bad: true }]),
  ];
  return (
    <PgFrame title="Protect the credentials" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">An image converter has been taken over. It asks an address on the machine for cloud credentials. <b>A nightly backup uses the same address for good reasons.</b> You choose what your tool does.</p>

      <PgPredict<Guess>
        question="Your agent sees the connect() call and kills the converter two milliseconds later. What about the credentials?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="gone"
        explain="The answer takes less than half a millisecond. A tool that learns of an action through an event is always behind it."
      />

      <div className="pg-card">
        <span className="label">1 · Your tool</span>
        <PgChoice<Tool> label="What the tool does" value={s.tool} onChange={(x) => dispatch({ type: "set", value: { tool: x } })}
          options={TOOL_IDS.map((x) => ({ value: x, label: TOOLS[x].name }))} />
        <PgChoice label="Exception for the backup" value={s.exception ? "y" : "n"} onChange={(x) => dispatch({ type: "set", value: { exception: x === "y" } })}
          options={[{ value: "n", label: "No exceptions" }, { value: "y", label: "Exception for the backup" }]} />
      </div>
      <div className="pg-card">
        <span className="label">2 · The attack</span>
        <PgChoice label="The attacker" value={s.swap ? "y" : "n"} onChange={(x) => dispatch({ type: "set", value: { swap: x === "y" } })}
          options={[{ value: "n", label: "Asks directly" }, { value: "y", label: "Changes the address after the check" }]} />
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "attack" })}>Run the attack</PgButton></div>
        {st.ran && (
          <ol className="pes-time">
            {events.map((e, i) => <li key={i} className={e.bad ? "bad" : e.good ? "good" : ""}><span>{e.at}</span>{e.what}</li>)}
          </ol>
        )}
        <dl className="pg-stats pes-stats">
          <div className={st.ran && o.leaked ? "bad" : ""}><dt>Credentials</dt><dd>{st.ran ? (o.leaked ? "gone" : "safe") : "–"}</dd></div>
          <div className={st.ran && !o.converterUp ? "bad" : ""}><dt>Converter</dt><dd>{st.ran ? (o.converterUp ? "running" : "down") : "–"}</dd></div>
          <div className={st.ran && !o.backupOk ? "bad" : ""}><dt>Nightly backup</dt><dd>{st.ran ? (o.backupOk ? "works" : "fails") : "–"}</dd></div>
          <div><dt>Attack in the log</dt><dd>{st.ran ? (o.noticed ? "yes" : "no") : "–"}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your protection</span>
        <p>{!st.ran ? "Run the attack to see what your tool achieves." : <>{good(s) ? <b>All three are fine. </b> : null}{explain(s)}</>}</p>
        <p className="pg-takeaway">To stop an action you have to be asked before it, about the kernel&apos;s own copy of the data. And before you say no, listen for a while.</p>
      </div>

      <PgSources links={[
        { title: "Linux kernel, LSM BPF programs", href: "https://docs.kernel.org/bpf/prog_lsm.html" },
        { title: "eBPF tutorial, LSM connect", href: "https://eunomia.dev/tutorials/19-lsm-connect/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pes-time { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.pes-time li { display: grid; grid-template-columns: 4.6em minmax(0, 1fr); gap: 8px; border-left: 4px solid var(--line); background: var(--surface); padding: 3px 8px; font-size: .9rem; }
.pes-time li span { font-family: var(--f-code); font-size: .76rem; color: var(--ink-2); }
.pes-time li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.pes-time li.good { border-left-color: var(--good); background: var(--good-bg); }
.pes-stats dd { overflow-wrap: anywhere; }
`;
