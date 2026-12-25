"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  MANY, PARTS, PREDICT_ANSWER, arrivals, board, breakEven, costOf, days, init, partOf, saving, step, worstChoice, yearCost,
  type Part, type State,
} from "./model";

const odds = (p: Part) => Math.round(breakEven(p));

function Row({ p, st, dispatch }: { p: Part; st: State; dispatch: (a: Parameters<typeof step>[1]) => void }) {
  const built = st.built.includes(p.id), chance = st.chance[p.id], shown = st.years > 0, be = breakEven(p);
  return (
    <li className={"cocc-row" + (built ? " on" : "")}>
      <div className="cocc-top">
        <h4>{p.name}</h4>
        <button className={"pg-btn cocc-pick" + (built ? " primary" : "")} aria-pressed={built} onClick={() => dispatch({ type: "toggle", id: p.id })}>
          {built ? "Prepared" : "Prepare now"}
        </button>
      </div>
      <p className="cocc-ask">Might be asked: {p.request}. {p.why}</p>
      <dl className="cocc-nums">
        <div><dt>Prepare now</dt><dd>{days(p.now)}</dd></div>
        <div><dt>Then the request</dt><dd>{days(p.prepared)}</dd></div>
        <div><dt>Request, unprepared</dt><dd>{days(p.late)}</dd></div>
      </dl>
      <label className="cocc-chance">
        <span>Chance within a year: <b>{chance}%</b></span>
        <span className="cocc-track">
          <input type="range" min={0} max={100} step={5} value={chance} aria-label={`Chance of: ${p.request}`}
            onChange={(e) => dispatch({ type: "chance", id: p.id, value: Number(e.target.value) })} />
        </span>
      </label>
      {shown && (
        <p className={"cocc-odds" + (chance > be ? " good" : "")}>
          {days(p.now)} ÷ {days(saving(p))} saved = {odds(p)}%. {be >= 100 ? "Waiting is cheaper even if you are certain." : chance > be ? `Your ${chance}% is above that, so prepare.` : `Your ${chance}% is not above that, so wait.`}
        </p>
      )}
    </li>
  );
}

function Bars({ st }: { st: State }) {
  const b = board(st), top = Math.max(b.mine, b.none, b.all, 1);
  const rows: [string, number, string][] = [["Your plan", b.mine, "me"], ["Nothing early", b.none, ""], ["Everything early", b.all, ""]];
  return (
    <div className="pg-card">
      <span className="label">Days a year, over {st.years} {st.years === 1 ? "year" : "years"}</span>
      <div className="cocc-bars">
        {rows.map(([name, v, cls]) => (
          <div key={name} className={cls}><span>{name}</span><i><i style={{ width: `${(v / top) * 100}%` }} /></i><b>{v.toFixed(1)}</b></div>
        ))}
      </div>
    </div>
  );
}

export default function CostOfChangePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const b = board(st), asked = st.years ? arrivals(st.years, st.chance) : [], worst = worstChoice(st);
  return (
    <PgFrame title="Which changes do you prepare for" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A billing service, and six things somebody might ask for next year. Preparing costs days now, asked for or not. The estimates are ours. The chances are yours to change.</p>
      </div>

      <PgPredict
        question="The currency and the plug-in system are equally likely to be needed, 50% each. Which do you prepare for today?"
        options={[{ value: "currency", label: "The currency" }, { value: "plugins", label: "The plug-in system" }, { value: "both", label: "Both, they are equally likely" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.years > 0}
        answer={PREDICT_ANSWER}
        explain={<>The currency. It costs 1 day and saves 12 if euros come. The plug-in system costs 4 days and saves 3, so it loses even if the second provider is certain.</>}
      />

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "play", years: 1 })}>{st.years ? "Play one more year" : "Play a year"}</PgButton>
        <PgButton onClick={() => dispatch({ type: "play", years: MANY })}>Play {MANY} years</PgButton>
        <PgButton onClick={() => dispatch({ type: "plan", plan: "none" })}>Nothing early</PgButton>
        <PgButton onClick={() => dispatch({ type: "plan", plan: "all" })}>Everything early</PgButton>
      </div>

      {st.years > 0 && (
        <div className="pg-grid" aria-live="polite">
          <div className="pg-card">
            <span className="label">Year {st.years}: your plan took {days(yearCost(st.built, asked))}</span>
            <ul className="cocc-year">
              {PARTS.map((p) => {
                const built = st.built.includes(p.id), came = asked.includes(p.id), d = costOf(p, built, came);
                return (
                  <li key={p.id} className={came && !built && p.late > p.now + p.prepared ? "bad" : built && !came ? "idle" : ""}>
                    <span>{p.request}</span>
                    <span>{came ? "asked" : "not asked"}{built ? ", prepared" : ""}</span>
                    <b>{d ? days(d) : "0"}</b>
                  </li>
                );
              })}
            </ul>
          </div>
          <Bars st={st} />
        </div>
      )}

      <ul className="cocc-parts">{PARTS.map((p) => <Row key={p.id} p={p} st={st} dispatch={dispatch} />)}</ul>

      {st.years > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your plan was worth</span>
          <p>
            Over {st.years} {st.years === 1 ? "year" : "years"} your plan took {days(b.mine)} a year. Preparing nothing took {days(b.none)}, and preparing everything {days(b.all)}.{" "}
            {worst
              ? `Your dearest choice is ${st.built.includes(worst.id) ? "preparing for" : "not preparing for"} “${partOf(worst.id).request}”, which costs you about ${days(worst.days)} in an average year.`
              : "No single choice would improve it at these odds."}
            {st.years < 20 && " A few years are mostly luck. Play more of them to see the plan."}
          </p>
          <p className="pg-takeaway">Divide what it costs now by what it saves later. Prepare when the change is more likely than that. Stored data and published formats usually pass. Code that only you call usually does not.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Martin Fowler's Yagni", href: "https://martinfowler.com/bliki/Yagni.html" },
        { title: "his Design Stamina Hypothesis", href: "https://martinfowler.com/bliki/DesignStaminaHypothesis.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cocc-parts { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.cocc-row { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.cocc-row.on { border-left-color: var(--accent); }
.cocc-top { display: flex; justify-content: space-between; align-items: start; gap: 10px; }
.cocc-top h4 { margin: 0; font-size: 1rem; line-height: 1.3; min-width: 0; }
.cocc-pick { flex: none; white-space: nowrap; }
.cocc-ask { margin: 0; font-size: .9rem; color: var(--ink-2); }
.cocc-nums { margin: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.cocc-nums dt { font-size: .74rem; color: var(--ink-2); line-height: 1.25; }
.cocc-nums dd { margin: 0; font-family: var(--f-code); font-size: .85rem; font-weight: 600; }
.cocc-chance { display: grid; gap: 2px; font-size: .88rem; }
.cocc-chance input { width: 100%; margin: 0; accent-color: var(--accent); }
.cocc-odds { margin: 0; font-size: .88rem; padding: 4px 8px; background: var(--surface-2); }
.cocc-odds.good { background: var(--good-bg); color: var(--good); }
.cocc-year { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .86rem; }
.cocc-year li { display: grid; grid-template-columns: minmax(0, 1fr) auto 4.6em; gap: 8px; padding: 2px 6px; }
.cocc-year li > span:nth-child(2) { color: var(--ink-2); }
.cocc-year b { text-align: right; font-variant-numeric: tabular-nums; }
.cocc-year .bad { background: var(--pain-bg); }
.cocc-year .bad b { color: var(--pain); }
.cocc-year .idle { background: var(--surface-2); }
.cocc-bars { display: grid; gap: 8px; font-size: .88rem; }
.cocc-bars > div { display: grid; grid-template-columns: 7.6em minmax(0, 1fr) 2.8em; gap: 8px; align-items: center; }
.cocc-bars > div > i { display: block; height: 12px; background: var(--surface-2); }
.cocc-bars > div > i > i { display: block; height: 100%; background: var(--ink-2); transition: width .3s var(--ease); }
.cocc-bars .me > i > i { background: var(--accent); }
.cocc-bars b { text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 760px) { .cocc-parts { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .cocc-bars i { transition: none; } }
`;
