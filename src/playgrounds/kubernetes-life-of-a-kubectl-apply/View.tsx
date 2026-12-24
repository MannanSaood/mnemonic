"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CASES, RECORDS, current, done, evidence, init, isWritten, step, totals, type State } from "./model";

type Guess = "api" | "deployment" | "nobody";

function Result({ st }: { st: State }) {
  const t = totals(st);
  if (t.cases === 0) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your diagnosis, in your numbers</span>
      <p>
        You fixed {t.cases} stuck rollout{t.cases === 1 ? "" : "s"} by opening <b>{t.looks}</b> record{t.looks === 1 ? "" : "s"}, with {t.wrong} wrong turn{t.wrong === 1 ? "" : "s"}.
        {" "}Reading from the top each time would have opened {t.fromTop}.
        {t.looks < t.fromTop ? " Starting in the middle pays, because one written record clears everything above it." : ""}
      </p>
      <p className="pg-takeaway">Find the first record that is missing. Its component is the one to ask. A message means it tried and was refused, so fix what the message names. Silence means it never acted, so check the component itself.</p>
    </div>
  );
}

export default function LifeOfApplyPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const c = current(st);

  return (
    <PgFrame title="Find the missing write" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A rollout sits at 0 of 3 for half an hour. Which component can tell you the step it is stuck on?"
        options={[
          { value: "api", label: "The API server, which runs the steps" },
          { value: "deployment", label: "The deployment controller, which started it" },
          { value: "nobody", label: "None of them" },
        ]}
        value={guess} onChange={setGuess} revealed={st.solved.length > 0} answer="nobody"
        explain={<>Nobody runs the whole sequence. Each component waits for one record and writes the next, so only the records together show where it stopped.</>}
      />

      <div className="pg-card">
        <span className="label">Stuck rollout {st.index + 1} of {CASES.length}</span>
        <p className="klife-symptom">{st.phase === "fixed" ? <><b>3 of 3</b> pods answer.</> : <>You applied <code>invoices</code> 30 minutes ago. <b>0 of 3</b> pods answer.</>}</p>
        <p className="pg-note">{st.phase === "find" ? "Open any record, in any order. Then name the first one that is missing." : st.phase === "fix" ? "Now read what that component left behind, and choose what to fix." : c.id === "rbac" ? "This time you had to apply again." : "You never applied again. The rest of the chain carried on by itself."}</p>
      </div>

      <ol className="klife-list">
        {RECORDS.map((r, i) => {
          const open = st.looked.includes(i) || st.phase === "fixed";
          const ok = open && isWritten(st, i);
          return (
            <li key={r.what} className={open ? (ok ? "ok" : "no") : ""}>
              <div className="klife-row">
                <span className="klife-n" aria-hidden="true">{open ? (ok ? "✓" : "✕") : i + 1}</span>
                <span className="klife-what"><b>{r.what}</b><small>by {r.by}</small></span>
                {st.phase === "find" && (
                  <span className="klife-btns">
                    <button className="pg-btn" onClick={() => dispatch({ type: "look", row: i })} disabled={open} aria-label={`Open the record: ${r.what}`}>Open</button>
                    <button className="pg-btn" onClick={() => dispatch({ type: "name", row: i })} aria-label={`First missing: ${r.what}`}>First missing</button>
                  </span>
                )}
              </div>
              {open && <p className="klife-ev" aria-live="polite">{st.phase !== "fixed" && <code>{r.cmd}</code>}<span>{evidence(st, i)}</span></p>}
            </li>
          );
        })}
      </ol>

      {st.note && <p className={"klife-msg" + (st.note.ok ? " ok" : "")} role="status">{st.note.text}</p>}

      {st.phase === "fix" && (
        <div className="pg-card">
          <span className="label">What do you fix?</span>
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "fix", fix: "message" })}>What its message names</PgButton>
            <PgButton onClick={() => dispatch({ type: "fix", fix: "component" })}>The component: {RECORDS[c.at].by}</PgButton>
          </div>
        </div>
      )}
      {st.phase === "fixed" && (
        <div className="pg-actions">
          <span className="klife-did">Done: {c.repair}.</span>
          {!done(st) && <PgButton primary onClick={() => dispatch({ type: "next" })}>Next stuck rollout</PgButton>}
        </div>
      )}

      <Result st={st} />

      <PgSources links={[
        { title: "Learnkube's visual guide on troubleshooting deployments", href: "https://learnkube.com/troubleshooting-deployments" },
        { title: "What happens when I type kubectl run", href: "https://github.com/jamiehannaford/what-happens-when-k8s" },
      ]} />
      <style>{`
        .klife-symptom { margin: 0; font-size: 1.05rem; }
        .klife-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .klife-list li { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--bg); padding: 7px 10px; display: grid; gap: 6px; min-width: 0; }
        .klife-list li.ok { border-left-color: var(--good); }
        .klife-list li.no { border-left-color: var(--pain); background: var(--pain-bg); }
        .klife-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
        .klife-n { font-family: var(--f-code); font-size: .8rem; width: 1.2em; color: var(--ink-2); }
        .ok .klife-n { color: var(--good); }
        .no .klife-n { color: var(--pain); }
        .klife-what { flex: 1 1 150px; display: grid; min-width: 0; }
        .klife-what small { color: var(--ink-2); font-size: .8rem; }
        .klife-btns { display: flex; gap: 6px; }
        .klife-ev { margin: 0; display: grid; gap: 3px; font-size: .9rem; min-width: 0; }
        .klife-ev code { font-size: .7rem; justify-self: start; overflow-wrap: anywhere; }
        .klife-ev span { font-family: var(--f-code); font-size: .76rem; overflow-wrap: anywhere; }
        .klife-msg { margin: 0; border-left: 3px solid var(--pain); padding-left: 10px; }
        .klife-msg.ok { border-left-color: var(--good); }
        .klife-did { align-self: center; font-weight: 600; }
      `}</style>
    </PgFrame>
  );
}
