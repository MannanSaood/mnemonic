"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, LINE, ORDERS, deploy, euro, init, step, summary, type Guess, type Process, type State, type Way } from "./model";

const CSS = `
.pypf-code { margin: 0; font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pypf-wire { border: 1px dashed var(--pain); background: var(--surface); padding: 8px 10px; text-align: left; display: grid; gap: 3px; width: 100%; }
.pypf-wire[aria-pressed="true"] { border: 1px solid var(--good); }
.pypf-wire code { background: none; padding: 0; font-size: .76rem; overflow-wrap: anywhere; }
.pypf-wire[aria-pressed="false"] code { text-decoration: line-through; opacity: .6; }
.pypf-wire span { font-size: .88rem; }
.pypf-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 12px; }
.pypf-proc { border: 1px solid var(--line); border-top: 3px solid var(--good); background: var(--surface); padding: 9px 10px; display: grid; gap: 7px; align-content: start; }
.pypf-proc.bad { border-top-color: var(--pain); }
.pypf-proc p { margin: 0; font-size: .88rem; }
.pypf-proc b { font-size: .95rem; }
.pypf-rules { display: flex; flex-wrap: wrap; gap: 4px; }
.pypf-rules code { font-size: .74rem; border: 1px solid var(--line); background: var(--bg); padding: 1px 6px; }
.pypf-rules code.new { border-color: var(--good); color: var(--good); }
.pypf-rules code.gone { border-style: dashed; border-color: var(--pain); color: var(--pain); text-decoration: line-through; }
.pypf-orders { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.pypf-orders li { display: flex; justify-content: space-between; gap: 8px; font-size: .86rem; border-top: 1px solid var(--line); padding-top: 3px; }
.pypf-orders span:last-child { font-family: var(--f-code); white-space: nowrap; }
.pypf-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pypf-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pypf-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pypf-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "full", label: "€40.00" },
  { value: "none", label: "€0.00" },
  { value: "error", label: "an error at start" },
];
const RULE: Record<Way, string> = {
  list: "def black_friday(order):\n    return order.cents * 20 // 100",
  decorator: "@promotion\ndef black_friday(order):\n    return order.cents * 20 // 100",
  loader: "@promotion\ndef black_friday(order):\n    return order.cents * 20 // 100",
};

function Rules({ p }: { p: Process }) {
  const known = p.rules.includes("black_friday");
  return (
    <div className="pypf-rules">
      <code>loyalty</code><code>bulk</code>
      <code className={known ? "new" : "gone"}>black_friday</code>
    </div>
  );
}

function Takeaway({ st }: { st: State }) {
  const s = summary(st);
  if (!s) return <p className="pg-note">Leave the line out once with the decorator and once with the list.</p>;
  return (
    <p className="pg-takeaway">
      {s.silent} of your {s.deploys} deploys had a green test and still charged customers {euro(s.cents)} too much. A decorator registers a function when its module is imported, and the test had imported it. Test through the same start-up code as the shop, and log which rules are active.
    </p>
  );
}

export default function PatternsWithFunctions() {
  const { state: st, dispatch } = useModel(step, init);
  const d = st.last;
  const line = LINE[st.way];
  const right = deploy("list", true).shop.discounts;
  return (
    <PgFrame title="Is the rule in effect?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        black_friday.py is written and correct. <b>Choose how the shop gets to know the rule, then deploy.</b> Each customer should get the best discount.
      </p>

      <PgPredict<Guess>
        question="The rule has the decorator @promotion, and its test is green. No file of the shop imports black_friday.py. Ana orders for €200. Which discount does the shop give her?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer="none"
        explain="The decorator is a line in a file that the shop never runs. The rule is missing from the list, and a missing entry raises no error." />

      <div className="pg-card">
        <span className="label">How the shop gets to know a rule</span>
        <PgChoice<Way> label="How rules are collected" value={st.way} onChange={(way) => dispatch({ type: "way", way })}
          options={[{ value: "list", label: "a list by hand" }, { value: "decorator", label: "a decorator" }, { value: "loader", label: "a decorator and a loader" }]} />
        <pre className="pypf-code">{RULE[st.way]}</pre>
        <span className="label">What somebody has to remember</span>
        <button className="pypf-wire" aria-pressed={st.wired} onClick={() => dispatch({ type: "wire" })}>
          <code>{line.code}</code>
          <span>{st.wired ? line.done : line.missing}. {st.way === "loader" ? "Press to move the file." : st.wired ? "Press to leave it out." : `Press to add it to ${line.file}.`}</span>
        </button>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "deploy" })}>Test and deploy</PgButton></div>
      </div>

      <div className="pypf-two" aria-live="polite">
        <div className={"pypf-proc" + (d && !d.green ? " bad" : "")}>
          <span className="label">The test process</span>
          {!d && <p className="pg-empty">Not run yet.</p>}
          {d && <>
            <p>The test file imports black_friday.py.</p>
            <Rules p={d.test} />
            <p><b>{d.green ? "Green" : "Red"}.</b> best_discount for €200 gives {euro(d.test.discounts[0])}, expected {euro(right[0])}.</p>
          </>}
        </div>
        <div className={"pypf-proc" + (d && d.overcharged ? " bad" : "")}>
          <span className="label">The shop</span>
          {!d && <p className="pg-empty">Not deployed yet.</p>}
          {d && <>
            <p>{d.shop.imported ? "black_friday.py is imported at start." : "black_friday.py is never imported."}</p>
            <Rules p={d.shop} />
            <ul className="pypf-orders">
              {ORDERS.map((o, i) => <li key={o.who}><span>{o.who}, {euro(o.cents)}</span><span>-{euro(d.shop.discounts[i])}{d.shop.discounts[i] < right[i] ? `, not ${euro(right[i])}` : ""}</span></li>)}
            </ul>
            <p><b>{d.overcharged ? `${euro(d.overcharged)} too much paid, and no error.` : "Everyone got the best discount."}</b></p>
          </>}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pypf-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your deploys showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "the Python tutorial on modules", href: "https://docs.python.org/3/tutorial/modules.html#more-on-modules" },
        { title: "the packaging guide on finding plug-ins", href: "https://packaging.python.org/en/latest/guides/creating-and-discovering-plugins/" },
      ]} />
    </PgFrame>
  );
}
