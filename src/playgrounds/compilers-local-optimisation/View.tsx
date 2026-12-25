"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, ORDERS, RESULTS, block, byValue, init, step, text, work } from "./model";

type Guess = "3" | "6" | "both";
const num = (n: number) => n.toLocaleString("en-US");

export default function LocalOptimisationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const code = block(st.coupon), rows = byValue(code).rows;
  const ran = st.ran, wrong = ran?.orders.findIndex((o) => !o.ok) ?? -1;
  const bad = ran && wrong >= 0 ? RESULTS.find((r) => ran.orders[wrong].got[r] !== ran.orders[wrong].want[r])! : null;

  return (
    <PgFrame title="Which lines can be skipped?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="These steps work out a receipt. Line 3 has the same text as line 1. Line 6 has a text of its own. Which of the two repeats a calculation that has already been done?"
        options={[{ value: "3", label: "Line 3" }, { value: "6", label: "Line 6" }, { value: "both", label: "Both" }]}
        value={guess} onChange={setGuess} revealed={ran !== null && st.goals.hidden || st.numbers} answer="6"
        explain="Line 2 gives price a new value, so line 3 multiplies other numbers than line 1. unit is a copy of the new price, so line 6 multiplies the same two numbers as line 3."
      />

      <div className="pg-card">
        <span className="label">Press a green offer to skip the work on that line</span>
        <ol className="clo-code">
          {code.map((i) => {
            const on = st.skip.includes(i.line), r = rows.find((x) => x.line === i.line)!;
            return (
              <li key={i.line} className={on ? "skip" : ""}>
                <i>{i.line}</i>
                <code>{i.dst} = <s>{text(i)}</s>{on ? <b> {i.offer}</b> : null}</code>
                {i.offer !== undefined && <button className="clo-offer" aria-pressed={on} onClick={() => dispatch({ type: "toggle", line: i.line })}>{on ? "work it out" : typeof i.offer === "number" ? `write ${i.offer}` : `use ${i.offer}`}</button>}
                {st.numbers && <span className="clo-num">value {r.dst}{r.b !== null ? ` = ${r.a} ${i.op} ${r.b}` : ""}</span>}
              </li>
            );
          })}
        </ol>
        <p className="clo-why">Work: {work(code, st.skip)} of {work(code, [])}. A multiplication counts 3, a plus or minus 1, a copy nothing.</p>
      </div>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Run two orders</PgButton>
        <PgButton onClick={() => dispatch({ type: "text" })}>Compiler compares text</PgButton>
        <PgButton onClick={() => dispatch({ type: "value" })}>Compiler compares values</PgButton>
        <PgButton onClick={() => dispatch({ type: "coupon" })}>{st.coupon ? "Take line 2 out" : "Put line 2 back"}</PgButton>
      </div>

      {ran && (
        <div className="clo-orders">
          {ran.orders.map((o, k) => (
            <div key={k} className={"clo-order" + (o.ok ? "" : " bad")}>
              <span className="label">{ORDERS[k].name}: {o.ok ? "right" : "wrong"}</span>
              <dl>{RESULTS.map((r) => <div key={r}><dt>{r}</dt><dd>{num(o.got[r])}{o.got[r] !== o.want[r] ? <em> should be {num(o.want[r])}</em> : null}</dd></div>)}</dl>
            </div>
          ))}
        </div>
      )}
      <p className={"clo-why" + (bad ? " bad" : "")} aria-live="polite">
        {!ran ? "Not run yet."
          : bad ? `${bad} is wrong for one order. ${st.skip.includes(3) && st.coupon ? "full was worked out with the old price, and line 2 has changed it since." : ""} The other order would not have shown it.`
            : `Both orders are right with ${ran.work} units of work instead of ${ran.before}.${st.by === "value" ? " Equal numbers mean equal values, so those lines were skipped." : ""}`}
      </p>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="clo-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {(st.best !== null || st.goals.hidden) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            {st.goals.hidden ? "One choice passed the order without a coupon and overcharged the other by 600. " : ""}
            {st.best !== null ? `Your best correct version does ${st.best} of 18 units of work. ` : ""}
            A calculation can be skipped when its values are the same as before. The names in the text do not tell you that.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Max Bernstein, Value numbering", href: "https://bernsteinbear.com/blog/value-numbering/" },
        { title: "Cornell CS 6120, Global value numbering", href: "https://www.cs.cornell.edu/courses/cs6120/2019fa/blog/global-value-numbering" },
      ]} />

      <style>{`
        .clo-code { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 3px; }
        .clo-code li { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; margin: 0; padding: 3px 6px; min-height: 32px; border-left: 3px solid var(--line); }
        .clo-code li.skip { border-left-color: var(--good); background: var(--surface-2); }
        .clo-code li > i { font-style: normal; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); width: 1em; }
        .clo-code code { background: none; padding: 0; font-size: .84rem; }
        .clo-code s { text-decoration: none; }
        .clo-code li.skip s { text-decoration: line-through; color: var(--ink-2); }
        .clo-offer { border: 1px solid var(--good); color: var(--good); background: var(--surface); font-family: var(--f-code); font-size: .74rem; padding: 3px 8px; cursor: pointer; }
        .clo-num { margin-left: auto; font-family: var(--f-code); font-size: .72rem; color: var(--accent); }
        .clo-orders { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 10px; }
        .clo-order { border: 1px solid var(--line); border-top: 3px solid var(--good); padding: 8px 10px; background: var(--surface); }
        .clo-order.bad { border-top-color: var(--pain); }
        .clo-order dl { margin: 4px 0 0; }
        .clo-order dl div { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
        .clo-order dt, .clo-order dd { font-family: var(--f-code); font-size: .8rem; margin: 0; }
        .clo-order em { font-style: normal; color: var(--pain); }
        .clo-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .clo-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .clo-goals { list-style: none !important; padding-left: 0 !important; }
        .clo-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
