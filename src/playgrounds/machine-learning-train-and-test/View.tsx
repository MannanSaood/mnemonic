"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CUSTOMERS, KNOWN, NEXTS, SPLITS, WEEKS, held, init, pct, promise, real, step, type Next, type Split } from "./model";

const ROWS = 24, C = 7;
export default function TrainTest() {
  const { state: s, dispatch } = useModel(step, init);
  const live = s.launched.includes(s.next), said = s.split && promise(s.split), got = live ? real(s.next) : null;
  const gap = said !== null && got !== null ? Math.round(said * 100) - Math.round(got * 100) : 0;
  const fits = s.next === "later" ? "time" : "customer";
  return (
    <PgFrame title="A promise and a launch" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You hold back a quarter of last season's visits, picked at random, and the model gets 81% of them right. Next month it meets the same customers again. What will it get?"
        options={[{ value: "more", label: "More than 81%" }, { value: "same", label: "About 81%" }, { value: "less", label: "Less than 81%" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.launched.includes("later")} answer="less"
        explain="In the random split the model could look at the week before and the week after each test visit. Next month there is no week after." />

      <div className="pg-req">
        <span className="label">1 · Who will come after the launch?</span>
        <PgChoice<Next> label="After the launch" value={s.next} options={(Object.keys(NEXTS) as Next[]).map((value) => ({ value, label: NEXTS[value].label }))} onChange={(value) => dispatch({ type: "next", value })} />
        <p className="pg-note">{NEXTS[s.next].note}</p>
        <span className="label">2 · What do you hold back for the test?</span>
        <div className="pg-actions" role="group" aria-label="Split">
          {(Object.keys(SPLITS) as Split[]).map((x) => <button key={x} className="pg-btn" aria-pressed={s.split === x} onClick={() => dispatch({ type: "split", value: x })}>{s.split === x ? "● " : ""}{SPLITS[x].label}</button>)}
        </div>
      </div>

      <figure className="mltt-map">
        <svg viewBox={`0 0 ${WEEKS * C + 1} ${ROWS * C + 1}`} role="img" aria-label={s.split ? `Visits by customer and week. Held back: ${SPLITS[s.split].note}` : "Visits by customer and week, none held back yet."}>
          {KNOWN.map((v, i) => v.customer < ROWS && <rect key={i} x={(v.week - 1) * C + 1} y={v.customer * C + 1} width={C - 1} height={C - 1} className={s.split && held(s.split, v, i) ? "test" : v.bought ? "yes" : "no"} />)}
        </svg>
        <figcaption>Each row is a customer (24 of {CUSTOMERS}), each column a week. <span className="yes">bought</span> <span className="no">did not</span> <span className="test">held back for the test</span></figcaption>
      </figure>

      <div className="mltt-two">
        <div><span className="label">The test promises</span><b>{said === null ? "–" : pct(said)}</b><small>{s.split ? SPLITS[s.split].note : "choose what to hold back"}</small></div>
        <div className={said !== null && got !== null ? (said - got > 0.05 ? (said - got > 0.1 ? "bad" : "warn") : "ok") : ""} aria-live="polite"><span className="label">The launch delivers</span><b>{got === null ? "–" : pct(got)}</b>
          {live ? <small>{gap === 0 ? "as promised" : `${Math.abs(gap)} ${Math.abs(gap) === 1 ? "point" : "points"} ${gap > 0 ? "less" : "more"} than promised`}</small> : <button className="pg-btn primary" disabled={!s.split} onClick={() => dispatch({ type: "launch" })}>Launch</button>}</div>
      </div>

      {live && s.tried.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your three tests</span>
          <p>{NEXTS[s.next].label}: the launch delivers {pct(got!)}. {s.tried.map((x) => `${SPLITS[x].label} promised ${pct(promise(x))}`).join(". ")}. {s.tried.includes(fits) ? `The split that looks like this launch comes closest.` : `Try the split that looks most like this launch.`}</p>
          <p className="pg-takeaway">Hold back what will be new. Later weeks for the same customers, whole customers for new ones.</p>
        </div>
      )}
      <PgSources links={[{ title: "scikit-learn on cross-validation", href: "https://scikit-learn.org/stable/modules/cross_validation.html" }, { title: "Rules of Machine Learning", href: "https://developers.google.com/machine-learning/guides/rules-of-ml" }]} />
    </PgFrame>
  );
}

const CSS = `
.mltt-map { margin: 0 auto; width: 100%; max-width: 420px; display: grid; gap: 6px; }
.mltt-map svg { width: 100%; display: block; border: 1px solid var(--line); background: var(--surface); }
.mltt-map rect.yes { fill: var(--accent); }
.mltt-map rect.no { fill: var(--surface-2); }
.mltt-map rect.test { fill: var(--pain); }
.mltt-map figcaption { font-size: .8rem; color: var(--ink-2); }
.mltt-map figcaption span { border-left: 10px solid var(--surface-2); padding-left: 4px; margin-right: 8px; white-space: nowrap; }
.mltt-map figcaption .yes { border-color: var(--accent); }
.mltt-map figcaption .test { border-color: var(--pain); }
.mltt-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
.mltt-two > div { border: 1px solid var(--line); padding: 8px 12px; display: grid; gap: 4px; align-content: start; justify-items: start; background: var(--bg); }
.mltt-two b { font-family: var(--f-code); font-size: 1.6rem; line-height: 1.1; }
.mltt-two small { color: var(--ink-2); }
.mltt-two .ok { border-color: var(--good); background: var(--good-bg); }
.mltt-two .bad { border-color: var(--pain); background: var(--pain-bg); }
.mltt-two .warn { border-color: var(--pain); }
`;
