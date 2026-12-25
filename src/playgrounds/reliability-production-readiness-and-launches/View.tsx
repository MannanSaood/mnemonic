"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  FAULTS, LENGTH, QUESTIONS, STEPS, TIME_FOR,
  finished, init, lost, num, step, takeaway, untilDone,
  type Attempt, type Pace,
} from "./model";

/** Share of customers with the feature, minute by minute, red where checkouts fail. */
function Timeline({ a }: { a: Attempt }) {
  const runs: { from: number; to: number; share: number; bad: boolean }[] = [];
  a.share.forEach((share, m) => {
    const bad = a.failing[m] > 0, last = runs[runs.length - 1];
    if (last && last.share === share && last.bad === bad) last.to = m + 1; else runs.push({ from: m, to: m + 1, share, bad });
  });
  return (
    <div className="prl-time" aria-hidden="true">
      <div className="prl-bars">
        {runs.map((r) => (
          <i key={r.from} className={r.bad ? "bad" : ""} style={{ left: `${(r.from / LENGTH) * 100}%`, width: `max(3px, ${((r.to - r.from) / LENGTH) * 100}%)`, height: `${8 + Math.sqrt(r.share) * 9}%` }} />
        ))}
      </div>
      <div className="prl-axis"><span>0</span><span>30</span><span>60</span><span>90</span><span>120 min</span></div>
    </div>
  );
}

function AttemptCard({ a, n }: { a: Attempt; n: number }) {
  return (
    <li className={"prl-attempt" + (a.off === null ? " good" : "")}>
      <p className="prl-head"><b>Launch {n}</b><span>{a.off === null ? "everyone has it" : `stopped at ${a.share[a.share.length - 1]}% of customers`}</span></p>
      <Timeline a={a} />
      {a.off === null ? <p>All customers have “pay later” and nothing failed.</p> : (
        <>
          <ul>{a.found.map((f) => <li key={f}>{FAULTS[f]}.</li>)}</ul>
          <p>Alert after {a.noticed} min, off after {a.off} min. <b>{num(a.failed)} checkouts failed.</b></p>
        </>
      )}
    </li>
  );
}

export default function LaunchPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const started = st.attempts.length > 0, done = finished(st);
  const left = TIME_FOR - st.asked.length;
  const table = (["all", "steps"] as Pace[]).map((pace) => ({ pace, none: untilDone(pace, []).failed, mine: untilDone(pace, st.asked).failed }));

  return (
    <PgFrame title="Launch “pay later” on the busiest day" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A review found and fixed all it could. One problem is left that nobody thought of, and it breaks 1 checkout in 20. A switch turns the feature off within a minute of the alert. How many more checkouts fail if everyone gets the feature at once, compared with 1% first?"
        options={[{ value: "same", label: "About as many" }, { value: "2", label: "Twice as many" }, { value: "30", label: "About 30 times as many" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={done} answer="30"
        explain="About 30 times, 300 against 11. At 1% the alert needs longer to notice, and each of those minutes costs one checkout. With everyone on it, each minute costs 100."
      />

      <div className="pg-card">
        <span className="label">1 · The review. {started ? "Your questions" : left > 0 ? `Time for ${left} more` : "Time is up"}</span>
        <p className="pg-note">An e-mail to all customers will bring 2,000 checkouts a minute, ten times the usual number. Choose what to ask.</p>
        <ul className="prl-qs">
          {QUESTIONS.map((q) => {
            const on = st.asked.includes(q.id);
            return (
              <li key={q.id} className={on ? (q.changes ? "on hit" : "on") : ""}>
                <button aria-pressed={on} disabled={started || (!on && left === 0)} onClick={() => dispatch({ type: "ask", id: q.id })}>{q.text}</button>
                {on && <p aria-live="polite">{q.answer}</p>}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="pg-card">
        <span className="label">2 · The launch</span>
        <PgChoice<Pace> label="How customers get the feature" value={st.pace} onChange={(value) => dispatch({ type: "pace", value })}
          options={[{ value: "all", label: "Everyone at once" }, { value: "steps", label: `${STEPS.join("%, ")}%, 30 min each` }]}
          disabledOptions={started ? [st.pace === "all" ? "steps" : "all"] : []} />
        <div className="pg-actions">
          {!done && <PgButton primary onClick={() => dispatch({ type: "launch" })}>{started ? "Fix what broke and launch again" : "Launch"}</PgButton>}
          {started && <PgButton onClick={() => dispatch({ type: "replan" })}>Start over with another plan</PgButton>}
        </div>
        {started && <ol className="prl-list" aria-live="polite">{st.attempts.map((a, i) => <AttemptCard key={i} a={a} n={i + 1} />)}</ol>}
        {started && <p className="pg-note">Bar height is the share of customers who have the feature. Red minutes are minutes with failed checkouts.</p>}
      </div>

      {done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What this launch cost</span>
          <p>{st.attempts.length} {st.attempts.length === 1 ? "launch" : "launches"}, {num(lost(st))} failed checkouts.</p>
          <table className="prl-table">
            <thead><tr><th>Failed checkouts</th><th>No review</th><th>Your review</th></tr></thead>
            <tbody>
              {table.map((r) => (
                <tr key={r.pace}><td>{r.pace === "all" ? "Everyone at once" : "In small steps"}</td><td>{num(r.none)}</td><td className={r.pace === st.pace ? "me" : ""}>{num(r.mine)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="pg-takeaway">{takeaway(st.asked, st.pace)}</p>
          <p className="pg-note">The alert fires after 10 failed checkouts, and not before the second bad minute. The partner outage comes in minutes 45 to 65 of each launch until it is dealt with.</p>
        </div>
      )}
      <PgSources links={[
        { title: "the SRE book on product launches", href: "https://sre.google/sre-book/reliable-product-launches/" },
        { title: "the Toggle Game", href: "https://wiredferret.github.io/Toggle/The%20Toggle%20Game" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.prl-qs { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.prl-qs li { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); }
.prl-qs li.on { border-left-color: var(--ink-2); }
.prl-qs li.hit { border-left-color: var(--good); }
.prl-qs button { width: 100%; text-align: left; border: 0; background: transparent; color: var(--ink); padding: 6px 10px; font-size: .95rem; min-height: 34px; }
.prl-qs button:disabled { cursor: default; }
.prl-qs li:not(.on) button:disabled { opacity: .55; }
.prl-qs p { margin: 0; padding: 0 10px 7px; font-size: .9rem; color: var(--ink-2); }
.prl-qs .hit p { color: var(--good); }
.prl-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.prl-attempt { border-left: 3px solid var(--pain); padding: 4px 0 4px 10px; display: grid; gap: 5px; min-width: 0; }
.prl-attempt.good { border-left-color: var(--good); }
.prl-attempt p, .prl-attempt ul { margin: 0; font-size: .93rem; }
.prl-attempt ul { padding-left: 1.1em; }
.prl-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; }
.prl-head span { color: var(--ink-2); }
.prl-bars { position: relative; height: 54px; border-bottom: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.prl-bars i { position: absolute; bottom: 0; background: var(--accent); }
.prl-bars i.bad { background: var(--pain); }
.prl-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .64rem; color: var(--ink-2); }
.prl-table { width: 100%; border-collapse: collapse; font-size: .93rem; font-variant-numeric: tabular-nums; }
.prl-table th { font-family: var(--f-code); font-size: .62rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.prl-table th, .prl-table td { text-align: right; padding: 5px 6px; border-bottom: 1px solid var(--line); }
.prl-table th:first-child, .prl-table td:first-child { text-align: left; }
.prl-table .me { outline: 2px solid var(--ink); outline-offset: -2px; font-weight: 700; }
`;
