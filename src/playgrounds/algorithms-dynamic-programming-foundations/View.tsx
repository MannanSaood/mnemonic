"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  DEMAND, MONTHS, TERM, allStored, big, breaksRule, calls, growth, init, label, layout, nameOf, note, plainTree, planText, questions, step, summary, treeOf, walk,
  type Naming, type Prediction, type State,
} from "./model";

/** What a box shows: the month, and T while the term is available if that is part of the name. */
const short = (key: string) => {
  const [m, left] = key.split("/");
  return `${Number(m) === MONTHS ? "end" : Number(m) + 1}${left === "1" ? "T" : ""}`;
};

function Tree({ st, onPress }: { st: State; onPress: (key: string) => void }) {
  const root = treeOf(st), name = nameOf(st), { spots, leaves, depth } = layout(root);
  const seen = new Set<string>(), repeat = new Set<unknown>();
  for (const n of walk(root)) { // in call order: everything after the first call with a name is a repeat
    const k = name(n.m, n.left);
    if (seen.has(k)) repeat.add(n);
    seen.add(k);
  }
  const x = (v: number) => (100 * (v + 0.5)) / leaves, y = (d: number) => (100 * (d + 0.5)) / (depth + 1);
  const kind = (n: (typeof spots)[number]["node"]) => (n.cached ? "hit" : repeat.has(n) ? "again" : st.stored.includes(name(n.m, n.left)) ? "kept" : "");
  return (
    <div className="adp-tree" role="img" aria-label={`Call tree with ${calls(root)} calls. ${[...repeat].filter((n) => !(n as { cached: boolean }).cached).length} repeat an earlier question, ${walk(root).filter((n) => n.cached).length} are lookups.`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {spots.map((s) => s.parent && <line key={s.path} x1={x(s.parent.x)} y1={y(s.parent.depth)} x2={x(s.x)} y2={y(s.depth)} className={s.path.endsWith("1") ? "term" : ""} vectorEffect="non-scaling-stroke" />)}
      </svg>
      {spots.map((s) => {
        const key = name(s.node.m, s.node.left);
        return (
          <button key={s.path} tabIndex={-1} aria-hidden="true" onClick={() => onPress(key)} title={label(st, key)}
            className={`adp-node ${kind(s.node)}${st.focus === key ? " focus" : ""}`} style={{ left: `${x(s.x)}%`, top: `${y(s.depth)}%` }}>
            {short(key)}
          </button>
        );
      })}
    </div>
  );
}

export default function CollapseTheTreePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const tree = treeOf(st), now = calls(tree), plain = calls(plainTree(st.rule)), qs = questions(st), wrong = breaksRule(st);
  const toggle = (key: string) => dispatch({ type: "toggle", key });
  return (
    <PgFrame title="Collapse the call tree" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A function finds the cheapest capacity plan for 7 months. From each month it tries paying on demand and buying a 3-month term, and calls itself for the rest. That makes 27 calls. How many different questions do those calls ask?"
        options={[{ value: "3", label: "3" }, { value: "8", label: "8" }, { value: "27", label: "27, they are all different" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="8"
        explain="The only thing that varies is the month to continue from. There are 7 months and the end, so 8 questions. The other 19 calls ask one of them again."
      />

      <div className="pg-card">
        <span className="label">On demand, by month · or a {TERM.months}-month term for ${TERM.price}k</span>
        <ol className="adp-strip">{DEMAND.map((d, i) => <li key={i}><span>{i + 1}</span><b>${d}k</b></li>)}</ol>
      </div>

      <div className="pg-card">
        <span className="label">Every call the function makes · press a box to remember its answer</span>
        <Tree st={st} onPress={toggle} />
        <p className="adp-key"><i className="again" /> asked before <i className="kept" /> worked out once and remembered <i className="hit" /> lookup{st.rule && st.naming === "both" ? " · T: the term is still available" : ""}</p>
        <div className="adp-chips" role="group" aria-label="Questions to remember">
          {qs.map((q) => (
            <button key={q.key} aria-pressed={st.stored.includes(q.key)} onClick={() => toggle(q.key)} aria-label={`Remember "${label(st, q.key)}", asked ${q.asked} times`}>
              {short(q.key)} <small>×{q.asked}</small>
            </button>
          ))}
        </div>
        <p className="adp-note" aria-live="polite">{note(st)}</p>
        <div className="pg-actions">
          <PgButton primary={!st.stored.length} onClick={() => dispatch({ type: "all" })} disabled={allStored(st)}>Remember every answer</PgButton>
          <PgButton onClick={() => dispatch({ type: "none" })} disabled={!st.stored.length}>Forget them</PgButton>
        </div>
        <dl className="pg-stats">
          <div><dt>Calls</dt><dd>{now} of {plain}</dd></div>
          <div><dt>Questions</dt><dd>{qs.length}</dd></div>
          <div className={wrong ? "bad" : ""}><dt>Cheapest plan</dt><dd>${tree.cost}k</dd></div>
          <div className={wrong ? "bad" : ""}><dt>Terms bought</dt><dd>{tree.plan.filter((p) => p === "3").length}{st.rule ? " of 1 allowed" : ""}</dd></div>
        </dl>
        <p className="pg-note">Plan: {planText(tree.plan)}.</p>
      </div>

      {st.stored.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">{wrong ? "Fast and wrong" : "Your tree"}</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Break it: add a rule</span>
        <PgChoice<"off" | "on"> label="Purchase rule" value={st.rule ? "on" : "off"} options={[{ value: "off", label: "Any number of terms" }, { value: "on", label: "At most one term" }]} onChange={(v) => dispatch({ type: "rule", on: v === "on" })} />
        {st.rule && <>
          <span className="label">Store each answer under</span>
          <PgChoice<Naming> label="Name of an answer" value={st.naming} options={[{ value: "month", label: "The month" }, { value: "both", label: "The month and whether the term is left" }]} onChange={(naming) => dispatch({ type: "naming", naming })} />
          <p className="pg-rule">Without storage the plan costs ${plainTree(true).cost}k. Remember every answer under the month and compare.</p>
        </>}
      </div>

      <div className="pg-card">
        <span className="label">The same function over more months</span>
        <table className="adp-grow">
          <thead><tr><th scope="col">Months</th><th scope="col">Calls</th><th scope="col">Questions</th><th scope="col">Calls, remembering</th></tr></thead>
          <tbody>{[MONTHS, 24, 60].map((n) => { const g = growth(n); return <tr key={n}><th scope="row">{n}</th><td>{big(g.plain)}</td><td>{g.states}</td><td>{g.stored}</td></tr>; })}</tbody>
        </table>
      </div>

      <PgSources links={[
        { title: "VisuAlgo's recursion tree and DAG", href: "https://visualgo.net/en/recursion" },
        { title: "dpvis", href: "https://arxiv.org/abs/2411.07705" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.adp-strip { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; }
.adp-strip li { border: 1px solid var(--line); background: var(--surface); display: grid; justify-items: center; padding: 4px 0; margin: 0; font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .74rem; }
.adp-strip span { color: var(--ink-2); font-size: .62rem; }
.adp-tree { position: relative; height: 330px; }
.adp-tree svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.adp-tree line { stroke: var(--line); stroke-width: 1.5px; } .adp-tree line.term { stroke: var(--accent); stroke-dasharray: 4 3; }
.adp-node { position: absolute; transform: translate(-50%, -50%); width: 30px; height: 24px; padding: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .72rem; transition: left .3s var(--ease), top .3s var(--ease); }
.adp-node.again { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); }
.adp-node.kept { background: var(--good-bg); color: var(--good); border-color: var(--good); }
.adp-node.hit { background: transparent; color: var(--accent); border: 2px dashed var(--accent); }
.adp-node.focus { outline: 2px solid var(--ink); outline-offset: 1px; }
.adp-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
.adp-key i { display: inline-block; width: 11px; height: 11px; margin: 0 3px 0 8px; border: 1px solid var(--line); } .adp-key i:first-child { margin-left: 0; }
.adp-key .again { background: var(--pain-bg); border-color: var(--pain); } .adp-key .kept { background: var(--good-bg); border-color: var(--good); } .adp-key .hit { border: 2px dashed var(--accent); }
.adp-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.adp-chips button { border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-family: var(--f-code); font-size: .76rem; } .adp-chips small { color: var(--ink-2); }
.adp-chips button[aria-pressed="true"] { background: var(--good-bg); border-color: var(--good); color: var(--good); }
.adp-note { margin: 0; min-height: 2.8em; }
.adp-grow { width: 100%; margin: 0; border-collapse: collapse; font-size: .84rem; } .adp-grow th, .adp-grow td { border: 1px solid var(--line); padding: 4px 6px; text-align: right; font-weight: 500; }
@media (prefers-reduced-motion: reduce) { .adp-node { transition: none; } }
`;
