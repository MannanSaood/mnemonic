"use client";
import { useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { POLICIES, RATES, TESTS, cells, falseRed, init, outcome, step, type Policy } from "./model";

type Guess = "one" | "three" | "quarter";
const LABEL: Record<Policy, string> = {
  nothing: "Leave it as it is", retry: "Run failed tests again, 3 tries", record: "Run again and write it down",
  aside: "Set the worst tests aside", repair: "Repair the worst tests",
};
const SAY: Record<Policy, string> = {
  nothing: "A red build has stopped meaning anything. People press the button again without reading the message, and one of the messages is about a real race.",
  retry: "The board is green. The race still happens in every tenth run, and three tries in a row nearly never show it. Your users make more than three tries.",
  record: "The builds are quiet, and the list of tests that needed a second try has one at the top. That is where the race is. Somebody still has to look at the list.",
  aside: "The remaining tests can be trusted again. The ones set aside guard nothing now, and the race is among them. Give each a name and a date.",
  repair: "Whoever repaired the worst tests found one that was right. The code had a race, and the test had said so for weeks.",
};
const num = (x: number) => (x > 0 && x < 1 ? "under 1" : String(Math.round(x)));

export default function FlakyTestsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [show, setShow] = useState(false);
  const o = outcome(s, s.policy), base = outcome(s, "nothing"), red = o.noise + o.real;
  return (
    <PgFrame title="100 builds of good code" onReset={() => { setGuess(null); setShow(false); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="300 tests. Each one fails for no reason once in 1,000 runs. How many of 100 builds are red for nothing?"
        options={[{ value: "one", label: "Fewer than 1" }, { value: "three", label: "About 3" }, { value: "quarter", label: "About 26" }]}
        value={guess} onChange={setGuess} revealed={guess !== null} answer="quarter"
        explain="A build is green only if all 300 tests are right at the same time. 0.999 to the power of 300 is 0.74, so 26 of 100 builds are red."
      />
      <div className="dft-set">
        <div><span className="label">Tests</span><PgChoice label="Number of tests" value={String(s.tests)} options={TESTS.map((v) => ({ value: String(v), label: String(v) }))} onChange={(v) => dispatch({ type: "tests", value: Number(v) })} /></div>
        <div><span className="label">Each fails falsely once in</span><PgChoice label="Runs for one false failure" value={String(s.oneIn)} options={RATES.map((v) => ({ value: String(v), label: `${v} runs` }))} onChange={(v) => dispatch({ type: "oneIn", value: Number(v) })} /></div>
      </div>
      <div className="pg-card">
        <span className="label">What do you do about it?</span>
        <div className="dft-pol" role="radiogroup" aria-label="What to do about flaky tests">
          {POLICIES.map((p) => <button key={p} role="radio" aria-checked={s.policy === p} onClick={() => dispatch({ type: "policy", value: p })}>{LABEL[p]}</button>)}
        </div>
      </div>
      <div className="pg-card">
        <span className="label">Expected result of 100 builds</span>
        <div className="dft-grid" role="img" aria-label={`${num(red)} of 100 builds are red`}>
          {cells(o).map((c, i) => <i key={i} className={c === "ok" ? "" : show ? c : "red"} />)}
        </div>
        <label className="dft-show"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show which ones are real. Your team cannot see this.</label>
      </div>
      <dl className="pg-stats">
        <div className={o.noise >= 5 ? "bad" : ""}><dt>Red for nothing</dt><dd>{num(o.noise)}</dd></div>
        <div><dt>Red for the race</dt><dd>{num(o.real)}</dd></div>
        <div className={o.unguarded ? "bad" : ""}><dt>Tests switched off</dt><dd>{o.unguarded}</dd></div>
        <div className={s.policy === "repair" || s.policy === "record" ? "" : "bad"}><dt>The race is</dt><dd>{o.race}</dd></div>
      </dl>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your 100 builds</span>
        <p>With {s.tests} tests, <b>{num(red)}</b> builds are red, and that costs <b>{o.hours.toFixed(1)} hours</b> of looking. {s.policy === "nothing"
          ? <>Only {num(o.real)} of them are about the real fault.</>
          : <>Without this rule it was {num(base.noise + base.real)} builds.</>}</p>
        <p className="pg-takeaway">{SAY[s.policy]}</p>
        <p className="pg-note">For comparison: {s.tests} tests that all fail once in {s.oneIn} runs give {Math.round(falseRed(s.tests, 1 / s.oneIn) * 100)} red builds in 100.</p>
      </div>
      <PgSources links={[
        { title: "Flaky tests on the Google Testing Blog", href: "https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html" },
        { title: "Eradicating Non-Determinism in Tests", href: "https://martinfowler.com/articles/nonDeterminism.html" },
      ]} />
      <style>{`
        .dft-set { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); }
        .dft-set > div { display: grid; gap: 4px; justify-items: start; }
        .dft-pol { display: grid; gap: 4px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); }
        .dft-pol button { border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; font-size: .86rem; text-align: left; }
        .dft-pol button[aria-checked="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .dft-grid { display: grid; grid-template-columns: repeat(20, minmax(0, 1fr)); gap: 3px; }
        .dft-grid i { height: 18px; background: var(--good-bg); border: 1px solid var(--good); }
        .dft-grid i.red, .dft-grid i.real { background: var(--pain); border-color: var(--pain); }
        .dft-grid i.noise { background: var(--pain-bg); border: 1px dashed var(--pain); }
        .dft-show { font-size: .86rem; color: var(--ink-2); display: flex; gap: 6px; align-items: baseline; }
      `}</style>
    </PgFrame>
  );
}
