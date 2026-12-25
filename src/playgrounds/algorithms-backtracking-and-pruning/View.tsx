"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL, DEPLOYS, ONLY, SLOTS, clashNames, init, num, search, step, summary, why, type Prediction, type Run, type State, type When } from "./model";

const W = 360, ROW = 26;

function Tree({ run, order }: { run: Run; order: number[] }) {
  return (
    <div className="abap-tree">
      <ol aria-hidden="true">{order.map((i, d) => <li key={i}>{d + 1}. {DEPLOYS[i]}</li>)}</ol>
      <svg viewBox={`0 0 ${W} ${ROW * DEPLOYS.length}`} preserveAspectRatio="none" role="img" aria-label={`The search tree, one row per deploy. ${num(run.tries)} of ${num(ALL)} cells were tried.`}>
        {run.cells.map((c) => {
          const w = W / SLOTS.length ** (c.depth + 1), gap = w > 6 ? 1 : 0;
          return <rect key={`${c.depth}-${c.at}`} x={c.at * w} y={c.depth * ROW} width={w - gap} height={ROW - 2} className={c.dead ? "dead" : c.depth === DEPLOYS.length - 1 ? "plan" : "open"} />;
        })}
      </svg>
    </div>
  );
}

export default function CutItHighPlayground() {
  const { state: st, dispatch } = useModel<State, Parameters<typeof step>[1]>(step, init);
  const run = search(st.order, st.when), text = summary(st);
  return (
    <PgFrame title="Cut it high" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A search places six deploys in three slots and gives up on a branch as soon as two deploys clash. You change only the order in which it places them. It must still find every valid plan. How far can the work drop?"
        options={[{ value: "same", label: "It stays the same" }, { value: "third", label: "By about a third" }, { value: "tenth", label: "To less than a tenth" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.moved}
        answer="tenth"
        explain="The list order needs 354 tries and the best order 30. A clash found in the first rows removes everything below it. The same clash found in the last row removes nothing."
      />
      <div className="pg-card">
        <span className="label">Look at the rules</span>
        <PgChoice<When> label="When to check" value={st.when} options={[{ value: "end", label: "when a plan is complete" }, { value: "each", label: "after every step" }]} onChange={(when) => dispatch({ type: "when", when })} />
        <span className="label">Order of the decisions</span>
        <ol className="abap-order">
          {st.order.map((i, d) => (
            <li key={i}>
              <b>{DEPLOYS[i]}</b>
              <span>{i in ONLY ? `only ${SLOTS[ONLY[i]]} · ` : ""}not with {clashNames(i).join(", ")}</span>
              <button className="pg-btn" disabled={d === 0} aria-label={`Place ${DEPLOYS[i]} earlier`} onClick={() => dispatch({ type: "up", at: d })}>↑</button>
            </li>
          ))}
        </ol>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "tightest" })}>Most restricted first</PgButton></div>
      </div>
      <div className="pg-card">
        <span className="label">Everything the search tried</span>
        <Tree run={run} order={st.order} />
        <p className="abap-key"><i className="open" /> goes on <i className="dead" /> dead end <i className="plan" /> valid plan <i className="gone" /> never tried</p>
        <dl className="pg-stats abap-stats">
          <div><dt>Tries</dt><dd>{num(run.tries)} of {num(ALL)}</dd></div>
          <div><dt>Plans found</dt><dd>{run.plans}</dd></div>
          <div><dt>Your best</dt><dd>{st.best === null ? "none yet" : num(st.best)}</dd></div>
        </dl>
        <p className="abap-why" aria-live="polite">{why(st)}</p>
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your search</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "SAT-IT, an interactive tracer for SAT search", href: "https://ebooks.iospress.nl/pdf/doi/10.3233/FAIA230704" },
        { title: "the AIMA notebook on constraint problems", href: "https://zoo.cs.yale.edu/classes/cs370/aima/csp.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.abap-order { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.abap-order li { display: grid; grid-template-columns: 5em minmax(0, 1fr) auto; gap: 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .88rem; }
.abap-order span { color: var(--ink-2); font-size: .8rem; line-height: 1.3; }
.abap-tree { display: grid; grid-template-columns: 6.4em minmax(0, 1fr); gap: 8px; }
.abap-tree ol { list-style: none; margin: 0; padding: 0; display: grid; grid-auto-rows: 1fr; font-family: var(--f-code); font-size: .7rem; align-items: center; }
.abap-tree svg { width: 100%; height: 170px; background: var(--surface); border: 1px solid var(--line); }
.abap-tree .open { fill: var(--accent); opacity: .55; } .abap-tree .dead { fill: var(--pain); } .abap-tree .plan { fill: var(--good); }
.abap-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
.abap-key i { display: inline-block; width: 11px; height: 11px; margin: 0 2px 0 6px; vertical-align: -1px; border: 1px solid var(--line); } .abap-key i:first-child { margin-left: 0; }
.abap-key .open { background: var(--accent); opacity: .55; } .abap-key .dead { background: var(--pain); } .abap-key .plan { background: var(--good); } .abap-key .gone { background: var(--surface); }
.abap-stats { grid-template-columns: 1.4fr 1fr 1fr; } .abap-why { margin: 0; font-size: .95rem; min-height: 2.9em; }
`;
