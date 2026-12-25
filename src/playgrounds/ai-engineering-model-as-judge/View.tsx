"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ITEMS, JUDGES, REAL, flips, init, matrix, step, verdicts, wins, type Action, type Judge, type Order, type State } from "./model";

function Pairs({ s, dispatch }: { s: State; dispatch: (a: Action) => void }) {
  const v = verdicts(s.order, s.padded), base = verdicts("new", false), f = flips(s.padded);
  const real = REAL.filter((r) => r > 0).length, w = wins(v), ties = v.filter((x) => x === "tie").length;
  return (
    <>
      <PgPredict
        question="A judge model compares an old and a new answer to 12 questions. You show it the same 24 answers again, with the two in each pair swapped. How many verdicts change?"
        options={[{ value: "none", label: "None" }, { value: "some", label: "More than half" }, { value: "all", label: "All 12" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.swapped} answer="some"
        explain={`More than half, here ${flips(false)} of 12. This judge favours the answer it reads first. When the two are close, the place decides. Only clear cases keep their verdict.`} />
      <div className="pg-card">
        <span className="label">12 questions, old answer against new answer</span>
        <div className="aijd-row"><span className="aijd-k">Shown first</span>
          <PgChoice<Order> label="Which answer is shown first" value={s.order} onChange={(order) => dispatch({ type: "order", order })} options={[{ value: "new", label: "New answer" }, { value: "old", label: "Old answer" }, { value: "both", label: "Ask in both orders" }]} />
          <span className="aijd-k">New answers</span>
          <PgChoice<string> label="Length of the new answers" value={s.padded ? "pad" : "as"} onChange={(x) => dispatch({ type: "pad", on: x === "pad" })} options={[{ value: "as", label: "As written" }, { value: "pad", label: "Padded with empty sentences" }]} /></div>
        <div className="aijd-cells">
          {v.map((x, i) => <span key={i} className={`aijd-cell ${x}${x !== base[i] ? " moved" : ""}`}><b>{i + 1}</b>{x === "tie" ? "unclear" : `${x} wins`}</span>)}
        </div>
        <p className="pg-note">A thick border marks a verdict that differs from your first run.</p>
        {!s.swapped && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "order", order: "old" })}>Swap every pair</PgButton></div>}
        <dl className="pg-stats">
          <div className={Math.abs(w - real) > 2 ? "bad" : ""}><dt>New wins</dt><dd>{w} of 12</dd></div>
          <div><dt>Really better</dt><dd>{real} of 12</dd></div>
          <div className={f > 3 ? "bad" : ""}><dt>Depend on order</dt><dd>{f}</dd></div>
          <div><dt>Unclear</dt><dd>{ties}</dd></div>
        </dl>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">What the judge told you</span>
        <p>{s.order === "both" ? `Asked twice, the judge was sure about ${12 - ties} pairs and contradicted itself on ${ties}.` : `With the ${s.order} answer first${s.padded ? " and padding" : ""}, the new prompt wins ${w} of 12. It is really better on ${real}.`}</p>
        <p className="pg-takeaway">{s.order === "both" ? (s.padded ? "Asking twice removes the habit of place. The habit of length is still there, so padding still wins points." : "Counting only verdicts that hold in both orders costs a second call and removes the influence of the place.")
          : s.padded ? "Empty sentences won extra points. If you tune a prompt against this judge, you will get long answers." : "The answers did not change, only their places. A single run of this judge measures the order you chose."}</p>
      </div>
    </>
  );
}

function Labels({ s, dispatch }: { s: State; dispatch: (a: Action) => void }) {
  const j = JUDGES[s.judge], m = matrix(s.judge), x = ITEMS.find((i) => i.id === s.open)!;
  return (
    <>
      <div className="pg-card">
        <span className="label">The judge against 30 labels from a person</span>
        <PgChoice<Judge> label="Judge" value={s.judge} onChange={(judge) => dispatch({ type: "judge", judge })} options={(Object.keys(JUDGES) as Judge[]).map((value) => ({ value, label: JUDGES[value].name }))} />
        <p className="aijd-prompt">{j.prompt}</p>
        <div className="aijd-items">
          {ITEMS.map((i) => { const p = j.pass(i), ok = p === i.good; return (
            <button key={i.id} className={`aijd-item ${ok ? "ok" : "no"}${i.good ? "" : " bad"}${s.open === i.id ? " open" : ""}`} aria-pressed={s.open === i.id} aria-label={`Answer ${i.id}: person says ${i.good ? "good" : "bad"}, judge says ${p ? "pass" : "fail"}`} onClick={() => dispatch({ type: "open", id: i.id })}>{i.id}</button>
          ); })}
        </div>
        <p className="pg-note">Dark numbers are the six bad answers. Red means the judge disagrees with the person.</p>
        <p className="aijd-open" aria-live="polite"><b>Answer {x.id}.</b> {x.polite ? "Friendly and detailed." : "Short and plain."} {x.good ? (x.condition ? "Names the 30 days." : "Says “a month”, which the person accepted.") : x.condition ? "Names 30 days, but for the wrong kind of item." : "Never mentions the 30 days."} Person: <b>{x.good ? "good" : "bad"}</b>. Judge: <b>{j.pass(x) ? "pass" : "fail"}</b>.</p>
        <dl className="pg-stats">
          <div><dt>Agrees with person</dt><dd>{m.agree} of 30</dd></div>
          <div className={m.caught < 4 ? "bad" : ""}><dt>Bad answers caught</dt><dd>{m.caught} of {m.bad}</dd></div>
          <div><dt>False alarms</dt><dd>{m.falseAlarm}</dd></div>
          <div><dt>Agreement</dt><dd>{Math.round((m.agree / 30) * 100)}%</dd></div>
        </dl>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Can you trust it?</span>
        <p>“{j.name}” agrees with the person on {m.agree} of 30 answers and catches {m.caught} of the {m.bad} bad ones.</p>
        <p className="pg-takeaway">{s.judge === "always" ? "80% agreement with no judge at all, because most answers are good. Always ask how many of the bad ones were caught." : s.judge === "score" ? "It rewards a friendly tone and misses the missing condition. Agreement alone would have hidden that." : "One question with a clear yes or no finds most of the bad answers. You know that because you compared it with a person."}</p>
      </div>
    </>
  );
}

export default function JudgePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  return (
    <PgFrame title="Test the judge" onReset={() => dispatch({ type: "reset" })}
      toolbar={<PgChoice<string> label="Experiment" value={String(s.part)} onChange={(v) => dispatch({ type: "part", part: v === "1" ? 1 : 2 })} options={[{ value: "1", label: "Two answers" }, { value: "2", label: "Pass or fail" }]} />}>
      <style>{CSS}</style>
      {s.part === 1 ? <Pairs s={s} dispatch={dispatch} /> : <Labels s={s} dispatch={dispatch} />}
      <p className="pg-note">A small simulation. The judge is a formula with two habits that studies have found in real judges. The answers and labels are made up.</p>
      <PgSources links={[
        { title: "a study of models as judges", href: "https://arxiv.org/abs/2306.05685" },
        { title: "Your AI product needs evals", href: "https://hamel.dev/blog/posts/evals/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aijd-row { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; } .aijd-row .pg-choice { justify-self: start; }
.aijd-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.aijd-cells { display: grid; grid-template-columns: repeat(auto-fill, minmax(86px, 1fr)); gap: 4px; }
.aijd-cell { border: 1px solid var(--line); padding: 4px 7px; font-size: .78rem; background: var(--surface); display: flex; gap: 6px; } .aijd-cell b { font-family: var(--f-code); font-size: .68rem; color: inherit; }
.aijd-cell.new { background: var(--accent); color: var(--accent-ink); } .aijd-cell.tie { color: var(--ink-2); border-style: dashed; } .aijd-cell.moved { outline: 3px solid var(--pain); outline-offset: -2px; }
.aijd-prompt { margin: 0; border-left: 3px solid var(--accent); padding-left: 10px; font-size: .95rem; }
.aijd-items { display: grid; grid-template-columns: repeat(auto-fill, minmax(34px, 1fr)); gap: 4px; }
.aijd-item { border: 1px solid var(--good); background: var(--good-bg); color: var(--good); padding: 4px 0; font-family: var(--f-code); font-size: .74rem; } .aijd-item.no { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); } .aijd-item.bad { font-weight: 800; color: var(--ink); border-width: 2px; } .aijd-item.open { outline: 2px solid var(--ink); outline-offset: 1px; }
.aijd-open { margin: 0; font-size: .95rem; }
@media (max-width: 560px) { .aijd-row { grid-template-columns: 1fr; } }
`;
