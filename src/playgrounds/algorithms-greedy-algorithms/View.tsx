"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CELLS, DAYS, LIMIT, OPEN, RULES, RULE_NAME, best, expensivePick, greedy, init, span, step, summary, verdict, worth, type Booking, type Goal, type Prediction, type Rule } from "./model";

const place = (b: Booking) => ({ gridColumn: `${b.s - OPEN + 1} / ${b.e - OPEN + 1}` });

export default function BreakTheRulePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const bad = expensivePick(st.day, st.rule, st.goal), mine = greedy(st.day, st.rule), top = bad?.plan ?? best(st.day, st.goal);
  const unit = st.goal === "count" ? "" : " h", score = (r: Rule) => worth(greedy(st.day, r), st.goal), most = worth(top, st.goal);
  const lane = (name: string, plan: Booking[], cls: (b: Booking) => string) => (
    <div className="agr-lane"><span className="pg-place">{name}</span>
      <div className="agr-row">{plan.map((b) => <span key={b.id} className={`agr-bar ${cls(b)}`} style={place(b)}>{span(b)}</span>)}</div>
    </div>
  );
  return (
    <PgFrame title="Break the rule" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="One test rig, many requests, and you want to accept as many as possible. A rule picks one request after another and never takes a pick back. Which rule gets the most bookings on every possible day?"
        options={[{ value: "short", label: "Shortest first" }, { value: "start", label: "Earliest start" }, { value: "finish", label: "Earliest finish" }, { value: "none", label: "Each loses on some day" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="finish"
        explain="A short booking can lie across two others, and an early one can last all day. The one that ends first leaves the most of the day free, so it never pushes out more than one booking of a best plan."
      />

      <div className="pg-card">
        <span className="label">{st.from === null ? "Add a request: press its first hour, then its last" : `From ${st.from}: press the last hour`}</span>
        <div className="agr-row" role="group" aria-label="Hours of the day">
          {Array.from({ length: CELLS }, (_, i) => OPEN + i).map((h) => (
            <button key={h} className={"agr-hour" + (st.from === h ? " on" : "")} onClick={() => dispatch({ type: "hour", h })} aria-pressed={st.from === h} aria-label={`Hour from ${h} to ${h + 1}`}>{h}</button>
          ))}
        </div>
        <div className="agr-day" role="group" aria-label="Requests. Press one to remove it.">
          {st.day.map((b) => (
            <div className="agr-row" key={b.id}>
              <button className={"agr-bar" + (mine.includes(b) ? " in" : " no")} style={place(b)} onClick={() => dispatch({ type: "remove", id: b.id })} aria-label={`${span(b)}, ${mine.includes(b) ? "accepted" : "refused"}. Remove.`}>{span(b)}</button>
            </div>
          ))}
        </div>
        <p className="agr-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "restart" })}>Start again</PgButton>
          <span className="pg-note">{st.day.length} of {LIMIT} requests. Press one to remove it.</span>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Who gets the rig</span>
        <PgChoice<Rule> label="Rule" value={st.rule} options={RULES.map((r) => ({ value: r, label: `${RULE_NAME[r]}: ${score(r)}${unit}` }))} onChange={(rule) => dispatch({ type: "rule", rule })} />
        {lane(`${RULE_NAME[st.rule]}: ${score(st.rule)}${unit}`, mine, (b) => (b === bad?.pick ? "bad" : "in"))}
        {lane(`Best plan: ${most}${unit}`, top, (b) => (bad?.out.includes(b) ? "out" : "in"))}
        <p className={"agr-verdict" + (bad ? " bad" : "")} aria-live="polite">{verdict(st)}</p>
        <PgChoice<Goal> label="Goal" value={st.goal} options={[{ value: "count", label: "Most bookings" }, { value: "hours", label: "Most hours in use" }]} onChange={(goal) => dispatch({ type: "goal", goal })} />
      </div>

      <div className="pg-card">
        <span className="label">Let the machine look</span>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "random" })}>Try 1,000 random days</PgButton></div>
        {st.trial && RULES.map((r) => (
          <div className="agr-lost" key={r}>
            <span>{RULE_NAME[r]}</span><b>{st.trial!.lost[r] ? `lost on ${st.trial!.lost[r]}` : "never lost"}</b>
            <i><em style={{ width: `${(100 * st.trial!.lost[r]) / DAYS}%` }} /></i>
            {st.trial!.smallest[r] && <PgButton onClick={() => dispatch({ type: "load", rule: r })}>{`Show a losing day with ${st.trial!.smallest[r]!.length} requests`}</PgButton>}
          </div>
        ))}
      </div>

      {st.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you found</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Interval Scheduling via examples", href: "https://cse.buffalo.edu/~atri/cse331/support/examples/interval_scheduling/index.html" },
        { title: "the earliest-finish demo slides by Kevin Wayne", href: "https://www.cs.princeton.edu/~wayne/kleinberg-tardos/pdf/04DemoEarliestFinishTimeFirst.pdf" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.agr-row { display: grid; grid-template-columns: repeat(${CELLS}, minmax(0, 1fr)); min-height: 26px; background: repeating-linear-gradient(90deg, var(--line) 0 1px, transparent 1px calc(100% / ${CELLS})); }
.agr-hour, .agr-bar { font-family: var(--f-code); font-size: .68rem; padding: 0; height: 26px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); text-align: center; line-height: 24px; white-space: nowrap; overflow: hidden; box-sizing: border-box; }
.agr-hour { height: 32px; cursor: pointer; } .agr-hour.on { background: var(--accent); color: var(--accent-ink); }
.agr-day { display: grid; gap: 4px; }
.agr-bar.in { border: 1px solid var(--accent); background: var(--hl); }
.agr-bar.no { border-style: dashed; color: var(--ink-2); text-decoration: line-through; }
.agr-bar.bad { border: 2px solid var(--pain); background: var(--pain-bg); line-height: 22px; font-weight: 700; }
.agr-bar.out { border: 1px dashed var(--pain); }
button.agr-bar { cursor: pointer; }
.agr-lane { display: grid; gap: 3px; }
.agr-note, .agr-verdict { margin: 0; min-height: 2.8em; } .agr-verdict.bad { color: var(--pain); }
.agr-lost { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 10px; font-size: .92rem; }
.agr-lost i { grid-column: 1 / -1; height: 8px; background: var(--surface-2); display: block; } .agr-lost em { display: block; height: 100%; background: var(--pain); }
.agr-lost .pg-btn { grid-column: 1 / -1; justify-self: start; }
@media (max-width: 480px) { .agr-bar { font-size: .58rem; } }
`;
