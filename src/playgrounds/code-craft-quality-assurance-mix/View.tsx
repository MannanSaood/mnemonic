"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL, CHECKS, KINDS, MAX, TOTAL, escaped, gain, init, run, step, summary, type Action, type Prediction, type State } from "./model";

export default function WhereTheBugsGetThroughPlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const by = run(st.on), left = escaped(st.on), text = summary(st);
  return (
    <PgFrame title="Where the bugs get through" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A team reviews each change and writes unit tests. 52 of 100 bugs still reach the users. There is time for one more check. Which one stops the most bugs?"
        options={[{ value: "tests", label: "Twice as many unit tests" }, { value: "reviewer", label: "A second reviewer" }, { value: "other", label: "A small share of real traffic first" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.changed}
        answer="other"
        explain="Real traffic stops 25 more, the second reviewer 7 and the additional tests 3. It looks at something that neither of the other two sees."
      />
      <div className="pg-card">
        <span className="label">Your checks · {st.on.length} of {MAX}</span>
        <div className="ccqa-checks">{ALL.map((c) => { const on = st.on.includes(c); return (
          <button key={c} className="pg-btn" aria-pressed={on} disabled={!on && st.on.length >= MAX} onClick={() => dispatch({ type: "toggle", check: c })}>
            <b>{CHECKS[c].name}</b><small>{CHECKS[c].what}</small>
            <span>{on ? `only this one: ${gain(st.on, c)}` : st.changed ? `would add ${gain(st.on, c)}` : "\u00a0"}</span>
          </button>
        ); })}</div>
        <span className="label">{TOTAL} bugs · red ones reach the users</span>
        <ul className="ccqa-bugs">{KINDS.map((k, i) => { const n = by[i].filter((x) => x === null).length; return (
          <li key={k.id}><span><b>{k.name}</b><small>{k.eg}</small></span><span className="dots" aria-hidden="true">{by[i].map((x, j) => <i key={j} className={x === null ? "out" : ""} />)}</span><em>{n} of {k.n}</em></li>
        ); })}</ul>
        <dl className="pg-stats"><div className={left > 30 ? "bad" : ""}><dt>Reach the users</dt><dd>{left} of {TOTAL}</dd></div></dl>
        <p className="pg-note">The bugs and the rates are made up for this exercise. Your team has other rates. Count your own bugs by kind to find them.</p>
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your mix</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "Effective Testing: the Swiss cheese model by Feabhas", href: "https://blog.feabhas.com/2011/12/effective-testing-the-swiss-cheese-model/" },
        { title: "Defense in Depth is Actually a Good Thing by Hillel Wayne", href: "https://buttondown.com/hillelwayne/archive/defense-in-depth-is-actually-a-good-thing" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.ccqa-checks { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 6px; }
.ccqa-checks .pg-btn { display: grid; gap: 2px; padding: 7px; text-align: left; align-content: start; white-space: normal; } .ccqa-checks b { font-size: .88rem; } .ccqa-checks small { color: var(--ink-2); } .ccqa-checks .pg-btn > span { font-size: .78rem; font-family: var(--f-code); }
.ccqa-checks .pg-btn[aria-pressed="true"] { background: var(--good-bg); border-color: var(--good); }
.ccqa-bugs { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; } .ccqa-bugs li { display: grid; grid-template-columns: 8.4em minmax(0, 1fr) 4.4em; gap: 8px; align-items: center; font-size: .88rem; } .ccqa-bugs li > span:first-child { display: grid; } .ccqa-bugs small { color: var(--ink-2); }
.ccqa-bugs .dots { display: flex; flex-wrap: wrap; gap: 3px; } .ccqa-bugs i { width: 8px; height: 8px; border: 1px solid var(--good); } .ccqa-bugs .out { background: var(--pain); border-color: var(--pain); } .ccqa-bugs em { font-style: normal; font-family: var(--f-code); text-align: right; font-size: .8rem; }
`;
