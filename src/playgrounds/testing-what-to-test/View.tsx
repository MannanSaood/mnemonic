"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AT_RISK, BUDGET, GOAL, PREDICT_ANSWER, PRESETS, SPLIT_MINUTES,
  best, canAdd, canSplit, compared, count, hint, init, lostIn, minutesPerTest, pieces, predictRevealed, spent, step,
  type Action, type Piece, type Predict, type Quadrant, type State,
} from "./model";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const time = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

const QUADRANTS: { id: Quadrant; title: string; verdict: string }[] = [
  { id: "core", title: "Important, few collaborators", verdict: "Test every path" },
  { id: "both", title: "Important, many collaborators", verdict: "Split it" },
  { id: "trivial", title: "Trivial, few collaborators", verdict: "Skip" },
  { id: "coordinator", title: "Simple, many collaborators", verdict: "One integration test" },
];

function Card({ p, st, dispatch }: { p: Piece; st: State; dispatch: (a: Action) => void }) {
  const k = count(st.plan, p.id);
  const lost = st.shipped ? lostIn(st.shipped.plan, p) : null;
  return (
    <li className={"wtt-card" + (lost === null ? "" : lost >= 2000 ? " bad" : " good")}>
      <b>{p.name}</b>
      <span>{p.what}</span>
      <span className="wtt-cost">{n(p.losses.length, "path")} · {n(p.collaborators, "collaborator")} · {minutesPerTest(p)} min a test</span>
      <div className="wtt-ctl">
        <button className="pg-btn" onClick={() => dispatch({ type: "add", piece: p.id, by: -1 })} disabled={k === 0} aria-label={`Remove a test from ${p.name}`}>−</button>
        <span className="wtt-paths" role="img" aria-label={`${k} of ${p.losses.length} paths tested`}>
          {p.losses.map((_, i) => <i key={i} className={i < k ? "on" : ""} />)}
        </span>
        <button className="pg-btn" onClick={() => dispatch({ type: "add", piece: p.id, by: 1 })} disabled={!canAdd(st.plan, p)} aria-label={`Add a test to ${p.name}`}>+</button>
      </div>
      {lost !== null && <span className="wtt-lost">{lost ? `Lost ${usd(lost)}` : "Nothing lost"}</span>}
      {p.id === "renew" && <PgButton onClick={() => dispatch({ type: "split", on: true })} disabled={!canSplit(st.plan)}>Split it ({time(SPLIT_MINUTES)})</PgButton>}
      {p.id === "job" && <PgButton onClick={() => dispatch({ type: "split", on: false })}>Undo the split</PgButton>}
    </li>
  );
}

export default function WhatToTestPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const used = spent(st.plan);
  const top = best(st);
  const { whole, split } = compared(st);
  return (
    <PgFrame title="Ten hours of tests" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={"wtt" + (reduced ? " still" : "")}>
        <div className="pg-req">
          <span className="label">The setup</span>
          <p>A billing service has no tests, and you have {time(BUDGET)} to change that. Every path through the code has one bug waiting. Each test you add covers the most expensive path left in its piece. Then the quarter ships, and you see what the untested paths cost.</p>
        </div>
        <PgPredict<Predict>
          question="RenewSubscription is the riskiest code, and one test of it takes 110 minutes. What saves the most money in ten hours?"
          options={[
            { value: "asis", label: "Test it as it is" },
            { value: "split", label: "Spend 2 hours splitting it first" },
            { value: "even", label: "Spread tests evenly over everything" },
          ]}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={predictRevealed(st)} answer={PREDICT_ANSWER}
          explain="The rules are what need many tests, and the collaborators are what make each test slow. While both sit in one piece, you pay for the collaborators again with every rule. Apart, the rules cost 10 minutes a test."
        />
        <div className="wtt-time">
          <span className="wtt-bar" role="img" aria-label={`${time(used)} of ${time(BUDGET)} used`}><i style={{ width: `${(100 * used) / BUDGET}%` }} /></span>
          <span>{time(used)} of {time(BUDGET)} used, {time(BUDGET - used)} left</span>
        </div>
        <div className="wtt-map">
          {QUADRANTS.map((q) => {
            const here = pieces(st.plan.split).filter((p) => p.quadrant === q.id);
            return (
              <section key={q.id} className={`wtt-quad ${q.id}`} aria-label={q.title}>
                <header><span className="label">{q.title}</span>{st.history.length > 0 && <b>{q.verdict}</b>}</header>
                {here.length ? <ul>{here.map((p) => <Card key={p.id} p={p} st={st} dispatch={dispatch} />)}</ul> : <p className="wtt-note">Empty now. That is where you want this box.</p>}
              </section>
            );
          })}
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "ship" })} disabled={!!st.shipped}>Ship the quarter</PgButton>
          {PRESETS.map((p) => <PgButton key={p.id} onClick={() => dispatch({ type: "preset", plan: p.plan() })}>{p.label}</PgButton>)}
        </div>
        {top && (
          <div className="pg-result" aria-live="polite">
            <span className="label">What the quarter cost</span>
            {st.shipped
              ? <p>{n(st.shipped.tests, "test")} in {time(st.shipped.minutes)}. The untested paths cost {usd(st.shipped.lost)} of the {usd(AT_RISK)} at risk. {hint(st.shipped)}</p>
              : <p>Change the plan and ship again.</p>}
            {st.history.length > 1 && (
              <table className="wtt-table">
                <thead><tr><th>Plan</th><th>Tests</th><th>Time</th><th>Lost</th></tr></thead>
                <tbody>{st.history.slice(-5).map((o, i) => <tr key={i} className={o === top ? "best" : ""}><td>{o.plan.split ? "Renewal split" : "Renewal as it was"}</td><td>{o.tests}</td><td>{time(o.minutes)}</td><td>{usd(o.lost)}</td></tr>)}</tbody>
              </table>
            )}
            {whole && split && split.lost < whole.lost && (
              <p className="pg-takeaway">With the renewal code in one piece, your best plan lost {usd(whole.lost)}. Split, it lost {usd(split.lost)} in the same ten hours. Give the tests to important code with few collaborators, skip the trivial code, and split what is both important and tangled.</p>
            )}
          </div>
        )}
        <p>{st.history.some((o) => o.lost < GOAL) ? "✓ " : "○ "}Challenge: lose less than {usd(GOAL)}.</p>
        <p className="wtt-note">The minutes and dollars are example figures. A test takes 10 minutes, plus 20 for each collaborator to set up.</p>
      </div>
      <PgSources links={[
        { title: "Vladimir Khorikov: Unit Testing, chapter 7", href: "https://livebook.manning.com/book/unit-testing/chapter-7/" },
        { title: "dzx.fr: Lessons from Unit Testing Principles, Practices, and Patterns", href: "https://dzx.fr/blog/unit-testing-principles-practices-patterns/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wtt { display: grid; gap: 12px; }
.wtt p { margin: 0; }
.wtt-time { display: grid; gap: 4px; font-size: .88rem; }
.wtt-bar { height: 14px; border: 1px solid var(--line); background: var(--surface); }
.wtt-bar i { display: block; height: 100%; background: var(--accent); transition: width .25s var(--ease); }
.wtt-map { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.wtt-quad { border: 1px solid var(--line); background: var(--bg); padding: 8px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.wtt-quad.both { border-style: dashed; border-color: var(--pain); }
.wtt-quad.core { border-color: var(--accent); }
.wtt-quad header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 8px; }
.wtt-quad header b { font-size: .84rem; color: var(--accent); }
.wtt-quad ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.wtt-card { display: grid; gap: 3px; justify-items: start; border: 1px solid var(--line); border-left-width: 3px; background: var(--surface); padding: 6px 8px; font-size: .84rem; min-width: 0; }
.wtt-card b { font-family: var(--f-code); font-size: .82rem; overflow-wrap: anywhere; }
.wtt-card.good { border-left-color: var(--good); }
.wtt-card.bad { border-left-color: var(--pain); }
.wtt-cost { color: var(--ink-2); font-size: .78rem; }
.wtt-ctl { display: flex; gap: 6px; align-items: center; }
.wtt-paths { display: flex; flex-wrap: wrap; gap: 3px; }
.wtt-paths i { width: 10px; height: 14px; border: 1px solid var(--ink-2); background: transparent; }
.wtt-paths i.on { background: var(--good); border-color: var(--good); }
.wtt-lost { font-weight: 600; }
.wtt-card.bad .wtt-lost { color: var(--pain); }
.wtt-note { font-size: .85rem; color: var(--ink-2); }
.wtt-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.wtt-table th, .wtt-table td { border-bottom: 1px solid var(--line); padding: 3px 4px; text-align: right; }
.wtt-table th:first-child, .wtt-table td:first-child { text-align: left; }
.wtt-table tr.best td { font-weight: 700; color: var(--good); }
@media (max-width: 560px) { .wtt-map { grid-template-columns: minmax(0, 1fr); } }
.wtt.still * { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .wtt-bar i { transition: none; } }
`;
