"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BUCKETS, QUESTIONS, hist, init, question, revealed, run, script, solved, step, type Guess, type Key, type QId } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "right", label: "Correct disk times" }, { value: "nothing", label: "An error, or no output" }, { value: "wrong", label: "Believable numbers that are wrong" },
];

function Bars({ label, values, bad }: { label: string; values: number[]; bad?: boolean }) {
  const h = hist(values);
  return (
    <div className={"pbr-hist" + (bad ? " bad" : "")} role="img" aria-label={`${label}: ${values.length ? values.join(", ") + " ms" : "nothing"}`}>
      <span className="label">{label}</span>
      {BUCKETS.map((b, i) => <div key={b} className="pbr-bar"><span>{b}</span><i><b style={{ width: `${(h[i] / 3) * 100}%` }} /></i><span>{h[i] || ""}</span></div>)}
    </div>
  );
}

export default function PairTheEventsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const q = question(st.q), r = run(st.q, st.key), done = solved(st);
  const [a, b] = q.eventKey;
  const eventLabel = b === null ? a : a === b ? a : `${a} / ${b.replace("args.", "")}`;

  return (
    <PgFrame title="Pair the start with the end" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">To time something, a script stores the time at the start event and subtracts it at the end event. Several are under way at once, so <b>each start needs a slot that its own end can find</b>. You choose the slot.</p>

      <PgPredict<Guess>
        question="The script below times a system call and stores each start under tid, the id of the thread on the CPU. It is right. You swap in the two disk probes and change nothing else. What does it print?"
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })} revealed={revealed(st)} answer="wrong"
        explain="The disk finishes a request while some unrelated thread is running. Its id leads to another request's start, or to none. Two of the three times are wrong, one is missing, and there is no error."
      />

      <div className="pg-card">
        <span className="label">1 · What do you want to time?</span>
        <PgChoice<QId> label="What to time" value={st.q} onChange={(id) => dispatch({ type: "question", id })} options={QUESTIONS.map((x) => ({ value: x.id, label: x.name + (done.includes(x.id) ? " ✓" : "") }))} />
        <span className="label">2 · Store the start under</span>
        <PgChoice<Key> label="Key" value={st.key} onChange={(key) => dispatch({ type: "key", key })}
          options={[{ value: "none", label: "nothing, one slot" }, { value: "tid", label: "tid" }, { value: "event", label: eventLabel }]} />
        <pre className="pbr-code">{script(st.q, st.key).join("\n")}</pre>
      </div>

      <div className="pg-card">
        <span className="label">3 · {q.ask}</span>
        <div className="pbr-scroll">
          <table className="pbr-table">
            <thead><tr><th>ms</th><th>What happened</th><th className={st.key === "tid" ? "key" : ""}>tid</th><th className={st.key === "event" ? "key" : ""}>event says</th><th>The script</th><th>Truth</th></tr></thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.ev.t} className={x.verdict}>
                  <td>{x.ev.t}</td><td>{x.ev.what}</td>
                  <td className={st.key === "tid" ? "key" : ""}>{x.ev.tid === 0 ? "0 idle" : x.ev.tid}</td>
                  <td className={st.key === "event" ? "key" : ""}>{x.ev.field}</td>
                  <td><code>{x.did}</code>{x.measured !== null && <b> = {x.measured} ms</b>}</td>
                  <td>{x.truth !== null && `${x.truth} ms`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pbr-hists">
          <Bars label="Script says, ms" values={r.measured} bad={r.right < 3} />
          <Bars label="Truth, ms" values={r.truth} />
        </div>
        <p className={"pbr-verdict " + (r.right === 3 ? "ok" : "no")} aria-live="polite">
          <b>{r.refused ? "Does not start. " : `${r.right} right, ${r.wrong} wrong, ${r.missing} missing. `}</b>{q.why[st.key]}
        </p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your recipes</span>
        <p>
          You tried {st.tried.length} of 9 combinations and found the right key for {done.length} of 3 questions.
          {done.length === 3 ? " Each question needed a different one." : ` Still open: ${QUESTIONS.filter((x) => !done.includes(x.id)).map((x) => x.name.toLowerCase()).join(", ")}.`}
        </p>
        <p className="pg-takeaway">Store the start under something that both events know. For a system call that is the thread. For a disk request or a wakeup, the thread on the CPU is a bystander, and the event itself carries the name you need.</p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, Latency modes", href: "https://www.brendangregg.com/FrequencyTrails/modes.html" },
        { title: "bpftrace, runqlat.bt", href: "https://github.com/bpftrace/bpftrace/blob/master/tools/runqlat.bt" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pbr-code { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .74rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.pbr-scroll { overflow-x: auto; }
.pbr-table { width: 100%; min-width: 520px; border-collapse: collapse; font-size: .84rem; }
.pbr-table th { text-align: left; font-family: var(--f-code); font-size: .64rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.pbr-table th, .pbr-table td { border-bottom: 1px solid var(--line); padding: 4px 6px; white-space: nowrap; }
.pbr-table code { font-size: .74rem; }
.pbr-table th.key, .pbr-table td.key { color: var(--accent); font-weight: 600; }
.pbr-table tr.right td:first-child { box-shadow: inset 3px 0 0 var(--good); }
.pbr-table tr.wrong td, .pbr-table tr.missing td { background: var(--pain-bg); }
.pbr-table tr.wrong b, .pbr-table tr.missing code { color: var(--pain); }
.pbr-table tr.right b { color: var(--good); }
.pbr-hists { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.pbr-hist { display: grid; gap: 2px; }
.pbr-bar { display: grid; grid-template-columns: 3.2em minmax(0, 1fr) 1.2em; gap: 6px; align-items: center; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.pbr-bar i { display: block; height: 9px; background: var(--surface); }
.pbr-bar b { display: block; height: 100%; background: var(--good); }
.pbr-hist.bad .pbr-bar b { background: var(--pain); }
.pbr-verdict { margin: 0; padding: 6px 10px; border-left: 3px solid var(--good); }
.pbr-verdict.no { border-left-color: var(--pain); background: var(--pain-bg); }
`;
