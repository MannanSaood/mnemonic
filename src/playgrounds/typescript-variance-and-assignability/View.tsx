"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CRASH, PREDICT_ANSWER, SLOT, SLOTS, SWAPS, accepts, crashes, foundHoles, hasRun, have, holes, init, keyOf, program, revealed, step, verdict, want, why,
  type Predict, type State, type Swap, type Verdict,
} from "./model";

const RESULT: Record<Verdict, string> = { good: "works", caught: "error, rightly", hole: "compiles, crashes", overcautious: "error, wrongly" };
const SWAP: Record<Swap, string> = { cardsForAll: "Card part where all payments are asked for", allForCards: "All-payments part where cards are asked for" };
const FLOW = { out: "values come out", in: "values go in", both: "values go in and come out" };

function takeaway(s: State): string {
  const c = verdict(s);
  if (!hasRun(s)) return "Read the verdict, decide what will happen, then run it.";
  if (c === "hole") return s.slot === "property"
    ? "Without strictFunctionTypes, callback parameters are compared in both directions, and one of them is wrong. Switch the flag on and this swap is refused."
    : s.slot === "method"
      ? "The same callback in method syntax. strictFunctionTypes leaves methods out, so the flag does not help. Write the member as a property with an arrow type."
      : "The list is read by one side and written by the other. The flag does not cover it. Ask for a readonly list wherever you only read.";
  if (c === "caught") return "The compiler refused a swap that really crashes. Compare the other column: the opposite swap is the safe one, unless values go both ways.";
  return SLOT[s.slot].flow === "in"
    ? "Where values go in, the part that handles more may stand in for the part that handles less."
    : "Where values only come out, the more specific part may stand in for the general one.";
}

export default function VariancePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const ok = accepts(st);
  const ran = hasRun(st);
  const crash = crashes(st);
  const p = program(st);
  const flow = SLOT[st.slot].flow;
  const found = foundHoles(st, st.strict).length;
  const all = holes(st.strict).length;
  const here = st.ran.filter((k) => k.endsWith(st.strict ? "/on" : "/off")).length;

  return (
    <PgFrame title="Swap the part" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A <code>CardPayment</code> is a <code>Payment</code> with a <code>last4</code>. A bank transfer is a payment without one. Code that prints <code>last4</code> crashes on a transfer.</p>
        <p className="pg-rule"><b>Pick a swap, read the verdict, run it. Find the swaps that compile and still crash.</b></p>
      </div>

      <PgPredict<Predict>
        question="A CardPayment[] is passed to a function that wants a Payment[]. The function adds a bank transfer. What happens?"
        options={[
          { value: "refused", label: "The compiler refuses the call" },
          { value: "fine", label: "It compiles and works" },
          { value: "crash", label: "It compiles and crashes later" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(st)}
        answer={PREDICT_ANSWER}
        explain={<>TypeScript compares lists by what they hold, and every card is a payment. The function then writes a transfer into a list that others still read as cards.</>}
      />

      <div className="tsv-flag">
        <span className="label">strictFunctionTypes</span>
        <PgChoice<"on" | "off"> label="strictFunctionTypes" value={st.strict ? "on" : "off"} onChange={(v) => dispatch({ type: "strict", value: v === "on" })}
          options={[{ value: "on", label: "on, as in strict" }, { value: "off", label: "off" }]} />
      </div>

      <table className="tsv-grid">
        <thead><tr><th scope="col">Part</th><th scope="col">Card part for all payments</th><th scope="col">All-payments part for cards</th></tr></thead>
        <tbody>
          {SLOTS.map((slot) => (
            <tr key={slot}>
              <th scope="row">{SLOT[slot].title}</th>
              {SWAPS.map((swap) => {
                const c = { slot, swap, strict: st.strict };
                const done = st.ran.includes(keyOf(c));
                const v = verdict(c);
                const on = st.slot === slot && st.swap === swap;
                return (
                  <td key={swap}>
                    <button aria-pressed={on} className={"tsv-cell" + (done ? ` ${v}` : "")} aria-label={`${SLOT[slot].title}: ${SWAP[swap]}. ${done ? RESULT[v] : "not run"}`}
                      onClick={() => { dispatch({ type: "slot", value: slot }); dispatch({ type: "swap", value: swap }); }}>
                      {done ? RESULT[v] : "try"}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="tsv-case">
        <div className="tsv-wire">
          <span className="tsv-end"><b>you have</b><code>{SLOT[st.slot].type(have(st))}</code></span>
          <span className={`tsv-flow ${flow}` + (reduced ? "" : " move")} key={keyOf(st)}>
            <i aria-hidden="true">{flow === "out" ? "→" : flow === "in" ? "←" : "⇄"}</i>{FLOW[flow]}
          </span>
          <span className="tsv-end"><b>asked for</b><code>{SLOT[st.slot].type(want(st))}</code></span>
        </div>
        <pre className="tsv-code" aria-label="The program">
          <code>{p.offer}</code>
          <code>{p.user}</code>
          <code className={ok ? "" : "err"}>{p.swap}</code>
          {p.after && <code>{p.after}</code>}
        </pre>
        <p className={"tsv-line " + (ok ? "ok" : "no")}><span className="label">Compiler</span>{ok ? "accepts the swap." : `refuses the swap: ${have(st)} and ${want(st)} do not fit this way round.`}</p>
        <div className="pg-actions">
          <button className="pg-btn primary" onClick={() => dispatch({ type: "run" })} disabled={ran}>{ok ? "Run it" : "Run it anyway"}</button>
        </div>
        <div aria-live="polite">
          {ran && <p className={"tsv-line " + (crash ? "no" : "ok")}><span className="label">Run</span>{crash ? `TypeError: ${CRASH}.` : "finishes without an error."} {why(st)}</p>}
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Swaps run</dt><dd>{here}/10</dd></div>
        <div className={found ? "bad" : ""}><dt>Holes found</dt><dd>{found}/{all}</dd></div>
        <div><dt>Compiler</dt><dd>{ok ? "accepts" : "refuses"}</dd></div>
        <div className={ran && crash ? "bad" : ""}><dt>Run</dt><dd>{ran ? (crash ? "crashes" : "works") : "not yet"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>With strictFunctionTypes {st.strict ? "on" : "off"} you ran {here} of 10 swaps and found {found} of {all} that compile and crash.</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tsv-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Covariance and Contravariance in TypeScript by Dmitri Pavlutin", href: "https://dmitripavlutin.com/typescript-covariance-contravariance/" },
        { title: "the strictFunctionTypes reference", href: "https://www.typescriptlang.org/tsconfig/strictFunctionTypes.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsv-flag { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
.tsv-grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
.tsv-grid th, .tsv-grid td { border: 1px solid var(--line); padding: 5px 6px; text-align: left; vertical-align: middle; overflow-wrap: anywhere; }
.tsv-grid thead th { font-family: var(--f-code); font-size: .62rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); font-weight: 500; }
.tsv-grid tbody th { font-size: .88rem; font-weight: 500; }
.tsv-cell { width: 100%; border: 1px dashed var(--line); background: var(--surface); color: var(--ink-2); padding: 5px 6px; font-size: .8rem; }
.tsv-cell[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: 1px; }
.tsv-cell.good, .tsv-cell.caught { border-style: solid; border-color: var(--good); color: var(--good); }
.tsv-cell.hole { border-style: solid; border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.tsv-case { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 10px; min-width: 0; }
.tsv-case > * { min-width: 0; }
.tsv-wire { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 8px; align-items: center; }
.tsv-end { border: 1px solid var(--accent); background: var(--surface); padding: 5px 8px; display: grid; gap: 1px; min-width: 0; }
.tsv-end b { font-family: var(--f-code); font-size: .6rem; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-2); }
.tsv-end code { font-size: .74rem; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsv-flow { display: grid; justify-items: center; font-size: .78rem; color: var(--ink-2); max-width: 8.5em; text-align: center; }
.tsv-flow i { font-style: normal; font-size: 1.3rem; color: var(--accent); line-height: 1; }
.tsv-flow.move i { animation: pg-hop .35s var(--ease) both; }
.tsv-code { margin: 0; display: grid; gap: 3px; background: var(--surface); border: 1px solid var(--line); padding: 8px 10px; white-space: normal; }
.tsv-code code { font-size: .75rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsv-code code.err { text-decoration: underline wavy var(--pain); text-underline-offset: 3px; }
.tsv-line { margin: 0; border-left: 3px solid var(--good); padding-left: 10px; font-size: .97rem; overflow-wrap: anywhere; }
.tsv-line.no { border-left-color: var(--pain); }
.tsv-line .label { margin-right: 8px; }
.tsv-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsv-todo li.done { color: var(--good); }
@media (max-width: 520px) { .tsv-wire { grid-template-columns: minmax(0, 1fr); } .tsv-flow { max-width: none; } }
@media (prefers-reduced-motion: reduce) { .tsv-flow.move i { animation: none; } }
`;
