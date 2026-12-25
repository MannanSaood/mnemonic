"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL, CAUSES, FEATURES, NONE, REVIEW, SAMPLE, caught, differs, init, result, shown, step, type Feature } from "./model";

const NAMES: Record<Feature, string> = { night: "Hour of the payment", ratio: "Average payment", age: "Age of the card, days" };
const say = (f: Feature, v: number) => (f === "night" ? `${String(v).padStart(2, "0")}:00` : f === "ratio" ? `€${v.toFixed(2)}` : String(v));

export default function ServingAndSkew() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), f = s.open, picked = s.tried.find((t) => t.startsWith(f)), cause = CAUSES[f].find((c) => `${f}/${c.value}` === picked);
  const off = differs(f), fixed = FEATURES.filter((x) => s.fixed[x]);
  return (
    <PgFrame title="Find the difference" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`In the test the model finds ${caught(ALL, ALL)} of 100 false payments. In the service it finds ${caught(ALL, NONE)}. No errors in the log, the same model file, similar customers. Where do you look?`}
        options={[{ value: "model", label: "Train again" }, { value: "inputs", label: "The inputs" }, { value: "line", label: "The threshold" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.looked} answer="inputs"
        explain="The model file is fine. The service works out the inputs with its own code, and three of them come out a little different from those in training." />

      <div className="mlss-tabs" role="group" aria-label="Inputs">
        {FEATURES.map((x) => <button key={x} aria-pressed={x === f} onClick={() => dispatch({ type: "open", value: x })}>{s.fixed[x] ? "✓ " : ""}{NAMES[x]}</button>)}
      </div>
      <table className="mlss-table">
        <caption>{NAMES[f]}: the same six payments in both programs</caption>
        <thead><tr><th scope="col">payment</th><th scope="col">training job</th><th scope="col">service</th></tr></thead>
        <tbody>
          {SAMPLE.map((p, i) => { const a = shown(p, f, true), b = shown(p, f, s.fixed[f]); return <tr key={i}><th scope="row">#{4100 + i * 37}</th><td>{say(f, a)}</td><td className={a === b ? "" : "bad"}>{say(f, b)}</td></tr>; })}
        </tbody>
      </table>
      <div className="pg-req">
        <p>{s.fixed[f] ? "Both programs now agree on every payment." : `They differ in ${Math.round(off * 100)}% of all payments. What explains it?`}</p>
        {!s.fixed[f] && <div className="pg-actions">{CAUSES[f].map((c) => <PgButton key={c.value} onClick={() => dispatch({ type: "cause", value: c.value })}>{c.label}</PgButton>)}</div>}
        {cause && <p aria-live="polite" className={cause.ok ? "mlss-ok" : "mlss-no"}><b>{cause.ok ? "Found and fixed. " : "Not this. "}</b>{cause.why}</p>}
      </div>

      <div className="mlss-bars" aria-live="polite">
        {([["Test, on stored data", r.test], ["Service, on live payments", r.live]] as const).map(([name, v]) => (
          <div key={name}><span>{name}</span><i className={name.startsWith("S") && v < r.test ? "bad" : "good"}><em style={{ width: `${v}%` }} /></i><b>{v} of 100</b></div>
        ))}
      </div>
      <label className="mlss-check"><input type="checkbox" checked={s.logged} onChange={() => dispatch({ type: "logged" })} /> Fix nothing, and train on the values the service has logged</label>

      {s.looked && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your repair</span>
          <p>{s.logged ? `Trained on logged values, the test says ${r.test} and the service delivers ${r.live}. The number is lower than ${caught(ALL, ALL)}, because the service still sends poor inputs, and now the test tells you so.` : fixed.length === 0 ? `Nothing repaired yet. The service finds ${r.live} of 100.` : `You repaired ${fixed.map((x) => NAMES[x].toLowerCase()).join(" and ")}. The service went from ${caught(ALL, NONE)} to ${r.live} of 100, looking at ${REVIEW} payments.`} {!s.logged && s.fixed.ratio && "The 28 days differ in every row and cost nothing here. A difference is a reason to look, and the effect must be measured."}</p>
          <p className="pg-takeaway">Work out each input in one piece of code, and log the values the service really used. Two versions drift apart, and nothing raises an error.</p>
        </div>
      )}
      <p className="pg-note">The payments are invented. The model is really trained, in your browser.</p>
      <PgSources links={[{ title: "Rules of Machine Learning, on training-serving skew", href: "https://developers.google.com/machine-learning/guides/rules-of-ml" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlss-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
.mlss-tabs button { border: 1px solid var(--line); background: var(--surface); padding: 5px 10px; font-size: .9rem; }
.mlss-tabs button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.mlss-table { width: 100%; border-collapse: collapse; font-size: .92rem; margin: 0; }
.mlss-table caption { text-align: left; color: var(--ink-2); font-size: .85rem; padding-bottom: 4px; }
.mlss-table th, .mlss-table td { border-bottom: 1px solid var(--line); padding: 4px 8px; text-align: left; font-weight: 400; }
.mlss-table thead th { color: var(--ink-2); font-size: .8rem; }
.mlss-table td, .mlss-table tbody th { font-family: var(--f-code); }
.mlss-table td.bad { background: var(--pain-bg); color: var(--pain); font-weight: 600; }
.mlss-ok b { color: var(--good); }
.mlss-no b { color: var(--pain); }
.mlss-bars { display: grid; gap: 6px; font-size: .9rem; }
.mlss-bars div { display: grid; grid-template-columns: 9.5em minmax(0, 1fr) 5.8em; gap: 8px; align-items: center; }
.mlss-bars i { height: 14px; background: var(--surface-2); }
.mlss-bars em { display: block; height: 100%; background: var(--good); transition: width .3s; }
.mlss-bars .bad em { background: var(--pain); }
.mlss-bars b { font-family: var(--f-code); font-size: .85rem; text-align: right; }
.mlss-check { display: flex; gap: 8px; align-items: center; font-size: .95rem; }
@media (prefers-reduced-motion: reduce) { .mlss-bars em { transition: none; } }
@media (max-width: 480px) { .mlss-bars div { grid-template-columns: minmax(0, 1fr) 5.8em; } .mlss-bars span { grid-column: 1 / -1; } }
`;
