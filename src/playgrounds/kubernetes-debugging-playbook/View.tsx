"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CASES, PLACES, STEPS, current, finished, init, step, totals, type State } from "./model";

type Guess = "all" | "half" | "few";

function Result({ st }: { st: State }) {
  const t = totals(st);
  if (t.pods === 0) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your shift, in your numbers</span>
      <p>
        You explained {t.pods} pod{t.pods === 1 ? "" : "s"} with <b>{t.looks}</b> look{t.looks === 1 ? "" : "s"}, and <b>{t.empty}</b> of them showed nothing useful. Plain <code>kubectl logs</code> would have named the cause in {t.logs} of {t.pods}.
      </p>
      <p className="pg-takeaway">Read the state first. It says which step stopped. A program that never ran has no logs, so look at the events. If it ran and died, read its last state and the logs of the container that died.</p>
    </div>
  );
}

export default function DebuggingPlaybookPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const c = current(st);
  const at = STEPS.findIndex((x) => x.id === c.stopped), known = st.phase !== "step";

  return (
    <PgFrame title="Six broken pods" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Six pods are broken in six ways. In how many of them will plain kubectl logs name the cause?"
        options={[{ value: "all", label: "All six" }, { value: "half", label: "About half" }, { value: "few", label: "One or none" }]}
        value={guess} onChange={setGuess} revealed={finished(st)} answer="few"
        explain={<>One. Three programs never ran, so they wrote nothing. One was killed without a word. One had already been replaced by a fresh container with an empty log.</>}
      />

      <div className="pg-card">
        <span className="label">Pod {st.index + 1} of {CASES.length}</span>
        <dl className="kdbg-row">
          <div><dt>Ready</dt><dd>{c.ready}</dd></div>
          <div className="wide"><dt>Status</dt><dd>{c.status}</dd></div>
          <div><dt>Restarts</dt><dd>{c.restarts}</dd></div>
        </dl>
        <p className="pg-q">{st.phase === "step" ? "1. Which step stopped?" : st.phase === "look" ? "2. Where do you look? 3. What is the cause?" : "Explained."}</p>
        <div className="kdbg-steps" role="group" aria-label="Which step stopped">
          {STEPS.map((x, i) => (
            <button key={x.id} className={known ? (i < at ? "ok" : i === at ? "stop" : "later") : ""} disabled={known} onClick={() => dispatch({ type: "step", step: x.id })}>
              <i aria-hidden="true">{known ? (i < at ? "✓" : i === at ? "✕" : "·") : i + 1}</i>{x.name}
            </button>
          ))}
        </div>
      </div>

      {st.note && <p className={"kdbg-msg" + (st.note.ok ? " ok" : "")} role="status">{st.note.text}</p>}

      {known && (
        <div className="pg-card">
          <span className="label">Where to look</span>
          <ul className="kdbg-looks">
            {PLACES.map((p) => {
              const open = st.looked.includes(p.id);
              return (
                <li key={p.id}>
                  <button className="pg-btn" disabled={open || st.phase === "done"} onClick={() => dispatch({ type: "look", place: p.id })}><code>{p.cmd}</code> <small>{p.gives}</small></button>
                  {open && <pre aria-live="polite">{c.looks[p.id].text}</pre>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {st.phase === "look" && (
        <div className="pg-card">
          <span className="label">The cause</span>
          <div className="pg-actions">
            {c.shown.map((i) => <PgButton key={i} disabled={st.looked.length === 0} onClick={() => dispatch({ type: "cause", cause: i })}>{c.causes[i]}</PgButton>)}
          </div>
          {st.looked.length === 0 && <p className="pg-note">Look somewhere first.</p>}
        </div>
      )}
      {st.phase === "done" && !finished(st) && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "next" })}>Next pod</PgButton></div>}

      <Result st={st} />

      <PgSources links={[
        { title: "Learnkube's visual guide on troubleshooting deployments", href: "https://learnkube.com/troubleshooting-deployments" },
        { title: "SadServers", href: "https://sadservers.com" },
      ]} />
      <style>{`
        .kdbg-row { display: flex; flex-wrap: wrap; gap: 1px; margin: 0; background: var(--line); border: 1px solid var(--line); }
        .kdbg-row div { background: var(--surface); padding: 6px 10px; flex: 1 1 70px; min-width: 0; }
        .kdbg-row .wide { flex-grow: 3; }
        .kdbg-row dt { font-family: var(--f-code); font-size: .6rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
        .kdbg-row dd { margin: 0; font-family: var(--f-code); font-size: .85rem; font-weight: 600; overflow-wrap: anywhere; }
        .kdbg-steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); gap: 4px; }
        .kdbg-steps button { border: 1px solid var(--line); background: var(--surface); padding: 7px 8px; font-size: .86rem; text-align: left; display: flex; gap: 6px; }
        .kdbg-steps i { font-style: normal; font-family: var(--f-code); color: var(--ink-2); }
        .kdbg-steps .ok { border-color: var(--good); }
        .kdbg-steps .ok i { color: var(--good); }
        .kdbg-steps .stop { border-color: var(--pain); background: var(--pain-bg); }
        .kdbg-steps .stop i { color: var(--pain); }
        .kdbg-steps .later { opacity: .5; }
        .kdbg-msg { margin: 0; border-left: 3px solid var(--pain); padding-left: 10px; }
        .kdbg-msg.ok { border-left-color: var(--good); }
        .kdbg-looks { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .kdbg-looks li { display: grid; gap: 4px; min-width: 0; }
        .kdbg-looks .pg-btn { text-align: left; }
        .kdbg-looks code { font-size: .78rem; }
        .kdbg-looks small { color: var(--ink-2); }
        .kdbg-looks pre { margin: 0; padding: 7px 10px; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .76rem; white-space: pre-wrap; overflow-wrap: anywhere; }
      `}</style>
    </PgFrame>
  );
}
