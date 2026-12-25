"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BANKS, CHALLENGES, CHANCES, DAYS, GROUPINGS, LONG_DAYS, MAX_CAPACITY, average, batches, chanceOver, init, mean, step, type Grouping,
} from "./model";

const one = (n: number) => n.toFixed(1);
const pct = (p: number) => (p === 0 ? "0%" : p < 0.0001 ? "under 0.01%" : `${(p * 100).toFixed(p < 0.01 ? 2 : 1)}%`);
const W = 365, H = 100;

/** One bar per day of the year. The scale is the same for every grouping, so the pictures compare. */
function Year({ days, capacity, avg, name }: { days: number[]; capacity: number; avg: number; name: string }) {
  const y = (n: number) => H - (n / MAX_CAPACITY) * H;
  const bars = (over: boolean) => days.map((d, i) => (d > capacity === over && d > 0 ? `M${i} ${H}V${y(d).toFixed(2)}h.85V${H}z` : "")).join("");
  const worst = Math.max(...days);
  return (
    <svg className="mrv-year" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${name}: a year of days, average ${one(mean(days))} failures, worst day ${worst}.`}>
      <path d={bars(false)} className="ok" /><path d={bars(true)} className="over" />
      <line x1="0" x2={W} y1={y(avg)} y2={y(avg)} className="avg" />
      <line x1="0" x2={W} y1={y(capacity)} y2={y(capacity)} className="cap" />
    </svg>
  );
}

export default function ExpectationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const avg = average(st.chances), name = (g: Grouping) => GROUPINGS.find((x) => x.value === g)!.label;
  const run = st.years[st.grouping], shown = GROUPINGS.filter((g) => st.years[g.value]);
  const worst = run ? Math.max(...run) : 0, over = run ? run.filter((d) => d > st.capacity).length : 0;
  return (
    <PgFrame title="The average day and the worst day" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="200 payouts go out each day, and about 5.5 of them fail. To save fees, all payouts for one bank will travel in one file, and a bad file fails every payout in it. Each payout keeps the chance it had. What happens to the average number of failures per day?"
        options={[{ value: "up", label: "It goes up" }, { value: "same", label: "It stays 5.5" }, { value: "down", label: "It goes down" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="same"
        explain={<>Give every payout a variable that is 1 if it fails and 0 if not. Its average is its chance. Averages of a sum add up, even when the variables all change together. The days look nothing alike, though.</>}
      />

      <div className="pg-card">
        <span className="label">1 · Add up the chances</span>
        <div className="mrv-banks">
          {BANKS.map((b, i) => {
            const at = CHANCES.indexOf(st.chances[i] as (typeof CHANCES)[number]);
            return (
              <div key={b.id} className="mrv-bank"><span>{b.label}</span>
                <span className="mrv-step">
                  <button className="pg-btn" aria-label={`Lower chance: ${b.label}`} disabled={at === 0} onClick={() => dispatch({ type: "chance", bank: i, by: -1 })}>−</button>
                  <b>{b.payouts} × {st.chances[i] * 100}%</b>
                  <button className="pg-btn" aria-label={`Higher chance: ${b.label}`} disabled={at === CHANCES.length - 1} onClick={() => dispatch({ type: "chance", bank: i, by: 1 })}>+</button>
                </span>
              </div>
            );
          })}
        </div>
        <p className="mrv-sum">{BANKS.map((b, i) => Number((b.payouts * st.chances[i]).toFixed(1))).join(" + ")} = <b>{one(avg)} failures on an average day</b></p>
      </div>

      <div className="pg-card">
        <span className="label">2 · Which payouts fail together</span>
        <PgChoice<Grouping> label="Which payouts fail together" value={st.grouping} options={GROUPINGS} onChange={(value) => dispatch({ type: "group", value })} />
        <label className="mrv-range"><span className="label">3 · Failures the team can handle in a day · {st.capacity}</span>
          <input type="range" min={0} max={MAX_CAPACITY} step={1} value={st.capacity} onChange={(e) => dispatch({ type: "capacity", value: Number(e.target.value) })} /></label>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "year" })}>Run a year</PgButton>
          <PgButton onClick={() => dispatch({ type: "long" })}>Run 30 years of each</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">One bar per day, up to {MAX_CAPACITY} failures</span>
        {shown.length === 0 && <p className="pg-empty">No year has run yet.</p>}
        {shown.map((g) => {
          const days = st.years[g.value]!;
          return (
            <figure key={g.value} className="mrv-fig">
              <figcaption><b>{g.label}</b> <span>average {one(mean(days))} · worst day {Math.max(...days)}</span></figcaption>
              <Year days={days} capacity={st.capacity} avg={avg} name={g.label} />
            </figure>
          );
        })}
        {shown.length > 0 && <p className="muted">Solid line: the average from step 1. Dashed line: your capacity. Highlighted bars: days that need more than you have.</p>}
        {st.long && <p className="mrv-sum" aria-live="polite">Average over {LONG_DAYS / DAYS} years: {GROUPINGS.map((g) => `${g.label.toLowerCase()} ${st.long![g.value].toFixed(2)}`).join(", ")}.</p>}
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your year says</span>
        {!run ? <p>Run a year with “{name(st.grouping)}” to see its days.</p>
          : <p className="pg-takeaway">The chances add up to {one(avg)} failures a day, and your year averaged {one(mean(run))}. The worst day had {worst}, which is {one(worst / avg)} times the average. A team that handles {st.capacity} fell short on {over} of {DAYS} days; the exact chance is {pct(chanceOver(batches(st.chances, st.grouping), st.capacity))} a day. {st.grouping === "single" ? "When payouts fail one by one, the days stay close to the average." : "The average did not warn you. To plan for bad days, ask which things fail together."}</p>}
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mrv-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Seeing Theory, Basic Probability", href: "https://seeing-theory.brown.edu/basic-probability/index.html" },
        { title: "Linearity of Expectation (Brilliant)", href: "https://brilliant.org/wiki/linearity-of-expectation/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mrv-banks { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 6px 14px; }
.mrv-bank { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: .86rem; }
.mrv-step { display: flex; align-items: center; gap: 6px; font-family: var(--f-code); font-size: .8rem; }
.mrv-step .pg-btn { padding: 2px 9px; }
.mrv-sum { margin: 0; font-family: var(--f-code); font-size: .84rem; }
.mrv-range { display: grid; gap: 2px; }
.mrv-range input { width: 100%; accent-color: var(--accent); }
.mrv-fig { margin: 0; display: grid; gap: 4px; }
.mrv-fig figcaption { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 2px 10px; font-size: .84rem; }
.mrv-fig figcaption span { font-family: var(--f-code); font-size: .76rem; color: var(--ink-2); }
.mrv-year { width: 100%; height: 96px; display: block; border: 1px solid var(--line); background: var(--surface); }
.mrv-year .ok { fill: var(--ink-2); } .mrv-year .over { fill: var(--pain); }
.mrv-year line { vector-effect: non-scaling-stroke; }
.mrv-year .avg { stroke: var(--accent); stroke-width: 1.5; }
.mrv-year .cap { stroke: var(--ink); stroke-width: 1; stroke-dasharray: 4 3; }
.mrv-list { list-style: none; padding-left: 0 !important; }
.mrv-list li.got { color: var(--good); }
`;
