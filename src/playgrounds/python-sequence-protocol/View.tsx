"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, COUNT, LINES, PAGE, PAGES, SOURCE, codeOf, compare, init, row, step, type Guess, type State, type Version } from "./model";

const CSS = `
.pysp-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pysp-lines { display: flex; flex-wrap: wrap; gap: 6px; }
.pysp-lines button { border: 1px solid var(--line); background: var(--surface); padding: 5px 9px; font-family: var(--f-code); font-size: .76rem; }
.pysp-lines button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.pysp-keys { display: flex; flex-wrap: wrap; gap: 5px; min-height: 28px; align-items: center; }
.pysp-keys code { border: 1px solid var(--accent); background: var(--surface); padding: 2px 7px; font-size: .78rem; }
.pysp-pages { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pysp-page { border: 1px dashed var(--line); padding: 6px; display: grid; gap: 5px; opacity: .65; }
.pysp-page.on { border: 1px solid var(--accent); background: var(--surface); opacity: 1; }
.pysp-page > span { font-size: .72rem; color: var(--ink-2); }
.pysp-rows { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; }
.pysp-rows i { font-style: normal; font-family: var(--f-code); font-size: .72rem; text-align: center; border: 1px solid var(--line); padding: 1px 0; }
.pysp-rows i.used { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.pysp-out { margin: 0; border-left: 3px solid var(--good); padding-left: 9px; font-size: .95rem; overflow-wrap: anywhere; }
.pysp-out.fail { border-left-color: var(--pain); }
.pysp-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pysp-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pysp-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pysp-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "nine", label: "9, the last index" },
  { value: "minus", label: "-1" },
  { value: "slice", label: "a slice" },
];
const pages = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

function Takeaway({ st }: { st: State }) {
  const c = compare(st);
  if (!c) return <p className="pg-note">Run orders[1:9][0] with both versions that understand a slice.</p>;
  return (
    <p className="pg-takeaway">
      For the same order, the slice that returned a list loaded {pages(c.list)} and the slice that returned Orders loaded {c.view}. Your runs sent {c.keys} keys to __getitem__, each one as it was written or counted up from 0. The class decides what a key means, and what the answer costs.
    </p>
  );
}

export default function SequenceProtocol() {
  const { state: st, dispatch } = useModel(step, init);
  const r = st.last;
  return (
    <PgFrame title="What arrives at __getitem__?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        orders stands for {COUNT} orders in a database, in pages of {PAGE}. <b>Pick a line, run it, then change the class and run it again.</b>
      </p>

      <PgPredict<Guess>
        question="Your class has __len__ and __getitem__, and there are 10 orders. Someone writes orders[-1]. Which key does __getitem__ get?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer="minus"
        explain="The key arrives as it was written. A list counts from the end because list does that itself. Your class has to do it too." />

      <div className="pg-card">
        <span className="label">class Orders</span>
        <PgChoice<Version> label="How the class answers" value={st.version} onChange={(version) => dispatch({ type: "version", version })}
          options={[{ value: "naive", label: "as written" }, { value: "list", label: "a slice returns a list" }, { value: "view", label: "a slice returns Orders" }]} />
        <pre className="pysp-code">{SOURCE[st.version].join("\n")}</pre>
      </div>

      <div className="pg-card">
        <span className="label">The line to run</span>
        <div className="pysp-lines">
          {LINES.map((l) => <button key={l.id} aria-pressed={st.line === l.id} onClick={() => dispatch({ type: "line", line: l.id })}>{l.code}</button>)}
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run {codeOf(st.line)}</PgButton></div>
        <span className="label">Keys that arrive</span>
        <div className="pysp-keys" aria-live="polite">
          {r ? r.keys.map((k, i) => <code key={i}>{k}</code>) : <span className="pg-note">Run the line to see them.</span>}
        </div>
        <span className="label">Pages in the database</span>
        <div className="pysp-pages">
          {Array.from({ length: PAGES }, (_, p) => {
            const on = !!r?.pages.includes(p);
            return (
              <div key={p} className={"pysp-page" + (on ? " on" : "")}>
                <span>page {p}, {on ? "loaded" : "not loaded"}</span>
                <div className="pysp-rows">
                  {Array.from({ length: Math.min(PAGE, COUNT - p * PAGE) }, (_, i) => p * PAGE + i).map((n) => <i key={n} className={r?.rows.includes(n) ? "used" : ""}>{row(n)}</i>)}
                </div>
              </div>
            );
          })}
        </div>
        {r && <p className={"pysp-out" + (r.ok ? "" : " fail")} aria-live="polite">{r.result}</p>}
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pysp-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "Inner workings of sequence slicing", href: "https://mathspp.com/blog/pydonts/inner-workings-of-sequence-slicing" },
        { title: "the Python reference on __getitem__", href: "https://docs.python.org/3/reference/datamodel.html#object.__getitem__" },
      ]} />
    </PgFrame>
  );
}
