"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CLASSES, GOALS, PARENT, SAYS, init, step, type Cls, type Rule, type Tables } from "./model";

type Guess = "once" | "loop" | "skip";

export default function MethodDispatchPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const run = st.run;
  const looks = (c: Cls) => run?.frames.reduce((n, f) => n + f.looked.filter((x) => x === c).length, 0) ?? 0;
  const runs = (c: Cls) => run?.frames.filter((f) => f.owner === c).length ?? 0;

  return (
    <PgFrame title="Where does super start?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="process is called on a Payment. Payment and Retry both call super, and this runtime starts super at the parent of the object's class. What happens?"
        options={[{ value: "once", label: "Each method runs once" }, { value: "loop", label: "Retry runs without end" }, { value: "skip", label: "Retry is skipped" }]}
        value={guess} onChange={setGuess} revealed={st.goals.loop} answer="loop"
        explain="Inside Retry.process the object is still a Payment. The parent of its class is Retry, so super finds the method that is already running."
      />

      <div className="objdisp-two">
        <div className="pg-card">
          <span className="label">The classes, parent at the top</span>
          <ol className="objdisp-chain">
            {CLASSES.map((c) => {
              const own = c === "Handler" || st.defines[c];
              return (
                <li key={c} className={(runs(c) ? "ran" : "") + (looks(c) > 0 ? " seen" : "")}>
                  <b>{c}</b>{PARENT[c] && <small>extends {PARENT[c]}</small>}
                  <span className={own ? "" : "none"}>{own ? `process: ${SAYS[c]}` : "no process of its own"}</span>
                  {run && <em>{looks(c)}× searched, {runs(c)}× run</em>}
                  {c !== "Handler" && <button className="objdisp-edit" onClick={() => dispatch({ type: "define", cls: c })}>{own ? "Remove process" : "Add process"}</button>}
                </li>
              );
            })}
          </ol>
        </div>

        <div className="pg-card">
          <span className="label">The call</span>
          <PgChoice<Cls> label="Class of the object" value={st.object} onChange={(object) => dispatch({ type: "object", object })} options={CLASSES.map((c) => ({ value: c, label: `a ${c}` }))} />
          <span className="label">super starts at the parent of</span>
          <PgChoice<Rule> label="Where super starts" value={st.rule} onChange={(rule) => dispatch({ type: "rule", rule })} options={[{ value: "object", label: "the object's class" }, { value: "owner", label: "the class it is written in" }]} />
          <span className="label">Method tables</span>
          <PgChoice<Tables> label="Method tables" value={st.tables} onChange={(tables) => dispatch({ type: "tables", tables })} options={[{ value: "chain", label: "own methods only" }, { value: "copied", label: "parent's copied in" }]} />
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "call" })}>Call process</PgButton></div>

          <ol className="objdisp-frames" aria-live="polite">
            {!run && <li className="empty">Not called yet.</li>}
            {run?.frames.map((f, i) => (
              <li key={i} className={run.full && i > 1 ? "again" : ""}>
                <b>{f.owner}.process</b>
                <span>{f.via === "call" ? `object is a ${st.object}` : `super starts at ${f.start}`}, searched {f.looked.join(", ")}</span>
              </li>
            ))}
            {run?.full && <li className="again"><b>… the stack is full</b><span>Handler never runs, so nothing is sent</span></li>}
          </ol>
        </div>
      </div>

      <p className={"objdisp-why" + (run?.full ? " bad" : "")} aria-live="polite">
        {!run ? "Choose an object and press Call process."
          : run.full ? `Every super call starts at ${PARENT[st.object]}, because the object is always a ${st.object}.`
            : `${run.frames.length} ${run.frames.length === 1 ? "method" : "methods"} ran for one object, with ${run.looks} ${run.looks === 1 ? "table" : "tables"} searched.${st.rule === "object" && run.frames.length > 1 ? " The start was right by luck: the object's class is also the class that contains the call." : ""}`}
      </p>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="objdisp-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.bad && st.good > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            One rule filled the stack, and in your best other run {st.good} {st.good === 1 ? "method" : "methods"} ran and returned. The first lookup starts at the object&apos;s class. A super call starts above the class it is written in, whatever the object is.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Crafting Interpreters, Superclasses", href: "https://craftinginterpreters.com/superclasses.html" },
        { title: "Vyacheslav Egorov, Inline caches", href: "https://mrale.ph/blog/2012/06/03/explaining-js-vms-in-js-inline-caches.html" },
      ]} />

      <style>{`
        .objdisp-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); gap: 12px; }
        .objdisp-chain, .objdisp-frames { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 14px; }
        .objdisp-chain li { position: relative; margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 3px; }
        .objdisp-chain li + li::before { content: "↑"; position: absolute; top: -17px; left: 50%; color: var(--ink-2); }
        .objdisp-chain li.seen { border-color: var(--accent); }
        .objdisp-chain li.ran { border-left: 4px solid var(--accent); }
        .objdisp-chain small, .objdisp-chain em { color: var(--ink-2); font-size: .8rem; font-style: normal; font-family: var(--f-code); }
        .objdisp-chain span { font-size: .9rem; }
        .objdisp-chain span.none { color: var(--ink-2); }
        .objdisp-edit { justify-self: start; min-height: 30px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font-family: var(--f-code); font-size: .74rem; padding: 3px 8px; cursor: pointer; }
        .objdisp-edit:hover { border-color: var(--accent); }
        .objdisp-frames { gap: 4px; }
        .objdisp-frames li { margin: 0; border-left: 3px solid var(--good); padding: 3px 8px; display: grid; background: var(--surface); }
        .objdisp-frames li.again { border-left-color: var(--pain); background: var(--pain-bg); }
        .objdisp-frames li.empty { border-left-color: var(--line); color: var(--ink-2); }
        .objdisp-frames b { font-family: var(--f-code); font-size: .84rem; }
        .objdisp-frames span { font-size: .8rem; color: var(--ink-2); }
        .objdisp-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .objdisp-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .objdisp-goals { list-style: none !important; padding-left: 0 !important; }
        .objdisp-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
