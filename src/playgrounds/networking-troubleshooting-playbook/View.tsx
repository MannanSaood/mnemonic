"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { averageLeft, CASES, CAUSES, enough, ERROR, fitting, init, left, PART_NAME, removed, step, TESTS, truth, type Part, type TestId } from "./model";

const s1 = (n: number) => (n === 1 ? "" : "s");

export default function TroubleshootingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const t = truth(st), err = ERROR[t.error], rest = left(st), solved = rest.length === 1, cut = removed(st);
  const byError = fitting(t, [], true).length, best = enough(t);

  return (
    <PgFrame title="What the error already told you" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A call fails after 1 ms with connection refused. Which cause is impossible now?"
        options={[{ value: "stopped", label: "The process is stopped" }, { value: "firewall", label: "A firewall drops the packets" }, { value: "stale", label: "DNS gives an old machine" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="firewall"
        explain="A dropped packet brings no answer, and this was an answer. A stopped process and an old machine that is still running both refuse."
      />

      <div className="pg-card">
        <PgChoice<string> label="Case" value={String(st.which)} options={CASES.map((_, i) => ({ value: String(i), label: `Case ${i + 1}` }))} onChange={(v) => dispatch({ type: "case", which: Number(v) })} />
        <p className="ntp-err"><code>{err.text}</code><span>after {err.after}</span></p>
        {st.read
          ? <p className="pg-note" aria-live="polite">{err.why}</p>
          : <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "read" })}>Cross out what this error rules out</PgButton></div>}
      </div>

      <div className="pg-card">
        <span className="label" aria-live="polite">{solved ? "One suspect left" : `${rest.length} of ${CAUSES.length} suspects left`}</span>
        <div className="ntp-parts">
          {(Object.keys(PART_NAME) as Part[]).map((p) => (
            <div key={p}>
              <span className="pg-place">{PART_NAME[p]}</span>
              <ul>
                {CAUSES.filter((c) => c.part === p).map((c) => {
                  const on = rest.includes(c);
                  return <li key={c.id} className={on ? (solved ? "found" : "") : "out"}>{c.name}{!on && <span className="ntp-sr"> (ruled out)</span>}</li>;
                })}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Run a test</span>
        <ul className="ntp-tests">
          {(Object.keys(TESTS) as TestId[]).map((id) => {
            const i = st.tests.indexOf(id);
            return (
              <li key={id} className={i >= 0 ? "ran" : ""}>
                <button className="pg-btn" onClick={() => dispatch({ type: "test", id })} disabled={i >= 0 || solved}>{id}</button>
                <div><code>{TESTS[id].cmd}</code><span>{TESTS[id].where}</span></div>
                {i >= 0 && <p aria-live="polite">{t.out[id]} <b>{cut[i] ? `${cut[i]} suspect${s1(cut[i])} removed` : "nobody removed"}</b></p>}
              </li>
            );
          })}
        </ul>
      </div>

      {solved && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your search</span>
          <p>
            {t.name}. {st.read ? `The error removed ${CAUSES.length - byError} of ${CAUSES.length} suspects, and you needed ${st.tests.length} test${s1(st.tests.length)} for the rest.` : `You needed ${st.tests.length} test${s1(st.tests.length)} without using the error.`}
            {" "}Over all twelve causes, {st.tests[0]} as the first command leaves {averageLeft(st.tests[0], false).toFixed(1)} suspects on average when the log only says "ledger unavailable", and {averageLeft(st.tests[0], true).toFixed(1)} when it has the error.
          </p>
          <p className="pg-takeaway">
            {st.tests.length > 1
              ? `After the error, ${best.join(" or ")} alone would have been enough here. Pick the command whose output differs between the suspects that are left.`
              : "One error and one command. The command was a good choice because each suspect that was left would have shown something else."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Julia Evans, Debugging Mysteries", href: "https://mysteries.wizardzines.com/" },
        { title: "Marek Majkowski, SYN packet handling in the wild", href: "https://blog.cloudflare.com/syn-packet-handling-in-the-wild/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ntp-err { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 6px 10px; }
.ntp-err code { background: none; padding: 0; font-size: .84rem; overflow-wrap: anywhere; }
.ntp-err span { font-size: .84rem; color: var(--ink-2); }
.ntp-parts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 10px; }
.ntp-parts ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; }
.ntp-parts li { border: 1px solid var(--line); background: var(--surface); padding: 3px 8px; font-size: .84rem; }
.ntp-parts li.out { text-decoration: line-through; color: var(--ink-2); background: none; border-style: dashed; }
.ntp-parts li.found { border-color: var(--good); background: var(--good-bg); font-weight: 600; }
.ntp-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.ntp-tests { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.ntp-tests li { display: grid; grid-template-columns: 5.4rem minmax(0, 1fr); gap: 2px 10px; align-items: center; }
.ntp-tests div { display: grid; min-width: 0; }
.ntp-tests code { background: none; padding: 0; font-size: .74rem; overflow-wrap: anywhere; }
.ntp-tests span { font-size: .78rem; color: var(--ink-2); }
.ntp-tests p { grid-column: 1 / -1; margin: 0; border-left: 3px solid var(--accent); padding: 3px 10px; font-size: .9rem; background: var(--surface); }
`;
