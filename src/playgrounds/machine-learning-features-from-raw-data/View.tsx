"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AVERAGE, CITIES, EMPTY, FLATS, MONTHS, TEST, encode, evaluate, init, step, type City, type Month, type Size } from "./model";

const SAMPLE = [TEST.find((f) => f.size !== null)!, TEST.find((f) => f.size === null)!];
const euro = (n: number) => `€${Math.round(n)}`;

export default function Features() {
  const { state: s, dispatch } = useModel(step, init);
  const now = evaluate(s.recipe), first = s.tried[0], best = s.tried.reduce((a, b) => (b.miss < a.miss ? b : a));
  const max = Math.max(...s.tried.map((t) => t.miss)), far = Math.max(300, ...now.cities.map(Math.abs));
  return (
    <PgFrame title="How do you write it as a number?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A model forecasts rents and is €226 off on average. It sees the city as a number from 1 to 8. You give each city a column of its own, with 0 or 1 in it. Same model, same flats. What happens?"
        options={[{ value: "none", label: "Nothing, same facts" }, { value: "little", label: "A few euros better" }, { value: "much", label: "Over €80 better" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.tried.some((t) => t.recipe.city === "columns")} answer="much"
        explain="With one number the model can only say: each step from 1 to 8 adds the same amount. With eight columns each city gets an amount of its own." />

      <div className="mlfr-knobs">
        <div className="pg-card"><span className="label">City</span>
          <PgChoice<City> label="City" value={s.recipe.city} options={[{ value: "none", label: "left out" }, { value: "number", label: "1 to 8" }, { value: "columns", label: "a column each" }]} onChange={(value) => dispatch({ type: "city", value })} /></div>
        <div className="pg-card"><span className="label">Month of the advert</span>
          <PgChoice<Month> label="Month" value={s.recipe.month} options={[{ value: "none", label: "left out" }, { value: "number", label: "1 to 12" }, { value: "columns", label: "a column each" }]} onChange={(value) => dispatch({ type: "month", value })} /></div>
        <div className="pg-card"><span className="label">Size not given ({EMPTY} of {FLATS.length})</span>
          <PgChoice<Size> label="Missing size" value={s.recipe.size} options={[{ value: "zero", label: "write 0" }, { value: "average", label: `write ${Math.round(AVERAGE)} and a mark` }]} onChange={(value) => dispatch({ type: "size", value })} /></div>
      </div>

      <div className="pg-req">
        <span className="label">What the model gets · {now.columns} columns</span>
        <ul className="mlfr-rows">
          {SAMPLE.map((f, k) => (
            <li key={k}><span>{f.size === null ? "size unknown" : `${f.size} m²`}, {CITIES[f.city].name}, {MONTHS[f.month]}</span>
              <span className="mlfr-cells">{encode(f, s.recipe).slice(1).map((c) => <code key={c.name} className={c.value ? "on" : ""} title={c.name}>{c.value ? <><small>{c.name}</small> {c.value}</> : "0"}</code>)}</span></li>
          ))}
        </ul>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Average miss on 400 new flats</span>
          <p className="mlfr-miss" aria-live="polite">{euro(now.miss)}</p>
          <ul className="mlfr-tries">
            {s.tried.slice(-6).map((t, i) => <li key={i} className={t.miss === now.miss ? "on" : ""}><i style={{ width: `${(t.miss / max) * 100}%` }} /><b>{euro(t.miss)}</b></li>)}
          </ul>
          <small>your last versions</small>
        </div>
        <div className="pg-card">
          <span className="label">In which cities is it wrong?</span>
          <ul className="mlfr-cities">
            {CITIES.map((c, i) => { const v = now.cities[i], w = (Math.abs(v) / far) * 50; return (
              <li key={c.name}><span>{c.name}</span><span className="axis"><i style={{ left: `${v < 0 ? 50 - w : 50}%`, width: `${w}%` }} className={Math.abs(v) > 80 ? "bad" : ""} /></span><code>{v > 0 ? "+" : "−"}{Math.abs(Math.round(v))}</code></li>); })}
          </ul>
          <small>+ means the real rent is higher than the forecast</small>
        </div>
      </div>

      {s.tried.length > 2 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your columns</span>
          <p>You started at {euro(first.miss)} and your best version is {euro(best.miss)} off, {Math.round((1 - best.miss / first.miss) * 100)}% less. The model and the flats never changed.</p>
          <p className="pg-takeaway">A number says more and less. Use one for things that have an order, a column for each thing that has none, and a mark for what you do not know.</p>
        </div>
      )}
      <PgSources links={[{ title: "Crash Course on categorical data", href: "https://developers.google.com/machine-learning/crash-course/categorical-data" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlfr-knobs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.mlfr-rows, .mlfr-tries, .mlfr-cities { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 6px; }
.mlfr-rows li { display: grid; gap: 4px; font-size: .88rem; }
.mlfr-cells { display: flex; flex-wrap: wrap; gap: 3px; }
.mlfr-cells code { font-size: .74rem; padding: 1px 5px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); }
.mlfr-cells code.on { background: var(--hl); color: var(--ink); }
.mlfr-miss { margin: 0; font-family: var(--f-code); font-size: 1.7rem; font-weight: 600; line-height: 1.1; }
.mlfr-tries { gap: 3px !important; }
.mlfr-tries li { display: grid; grid-template-columns: minmax(0, 1fr) 3.4em; gap: 8px; align-items: center; font-size: .78rem; }
.mlfr-tries i { height: 8px; background: var(--ink-2); }
.mlfr-tries li.on i { background: var(--accent); }
.mlfr-tries b { font-family: var(--f-code); }
.mlfr-cities { gap: 3px !important; }
.mlfr-cities li { display: grid; grid-template-columns: 3.6em minmax(0, 1fr) 3.2em; gap: 6px; align-items: center; font-size: .82rem; }
.mlfr-cities .axis { position: relative; height: 10px; background: linear-gradient(var(--ink-2), var(--ink-2)) center / 1px 100% no-repeat, var(--surface); }
.mlfr-cities .axis i { position: absolute; top: 1px; height: 8px; background: var(--good); }
.mlfr-cities .axis i.bad { background: var(--pain); }
.mlfr-cities code { font-size: .74rem; text-align: right; background: none; padding: 0; }
@media (max-width: 760px) { .mlfr-knobs { grid-template-columns: minmax(0, 1fr); } }
`;
