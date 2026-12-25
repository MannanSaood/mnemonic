"use client";
import { useState } from "react";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { TRICKS, init, measure, play, step, users, type Trick } from "./model";

type Guess = "same" | "half" | "up";
const LABEL: Record<Trick, string> = {
  empty: "Deploy again with nothing in it, each time", relabel: "Stop calling a rollback a failure", clock: "Squash commits just before the deploy",
  rare: "Deploy once a month, to be careful", real: "Ship each change by itself and roll back by script",
};
const SAY: Record<Trick, string> = {
  empty: "Two numbers look twice as good. The users got the same changes and the same bad hours. Changes for each deploy would have shown it.",
  relabel: "No failures any more, on paper. The users had the same bad hours. A measure of what users see, such as an SLO, does not depend on what you call it.",
  clock: "The clock starts at the commit, so a new commit starts it late. The work waited as long as before.",
  rare: "Fewer failures in the calendar, and every other number shows the price: waiting, one huge deploy, and a long repair.",
  real: "Nothing was aimed at a number, and all five moved. The bad hours of the users moved with them. That is how you recognise the real thing.",
};
const pct = (x: number) => `${Math.round(x * 100)}%`, n1 = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

export default function DeliveryMetricsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const base = measure(play(null).records), was = users(play(null).truth), { records, truth } = play(s.trick), m = measure(records), u = users(truth);
  const rows: [string, string, string, number][] = [
    ["Change lead time", `${n1(base.lead)} days`, `${n1(m.lead)} days`, base.lead - m.lead],
    ["Deployment frequency", `${n1(base.perWeek)} a week`, `${n1(m.perWeek)} a week`, m.perWeek - base.perWeek],
    ["Failed deployment recovery time", `${n1(base.recovery!)} h`, m.recovery === null ? "no failures" : `${n1(m.recovery)} h`, base.recovery! - (m.recovery ?? 0)],
    ["Change fail rate", pct(base.failRate), pct(m.failRate), base.failRate - m.failRate],
    ["Deployment rework rate", pct(base.rework), pct(m.rework), base.rework - m.rework],
  ];
  const truthRows: [string, string, string, number][] = [
    ["Changes that reached users", String(was.changes), String(u.changes), 0],
    ["Hours with trouble", n1(was.badHours), n1(u.badHours), was.badHours - u.badHours],
    ["Days from the work to the user", n1(was.real), n1(u.real), was.real - u.real],
  ];
  const better = rows.filter((r) => r[3] > 1e-9).length, felt = truthRows.filter((r) => r[3] > 0.05).length;
  const line = ([name, a, b, d]: [string, string, string, number]) => (
    <tr key={name} className={!s.trick || Math.abs(d) < 1e-9 ? "" : d > 0 ? "up" : "down"}><th>{name}</th><td>{a}</td><td>{s.trick ? b : "-"}</td><td>{!s.trick ? "" : Math.abs(d) < 1e-9 ? "same" : d > 0 ? "better" : "worse"}</td></tr>
  );
  return (
    <PgFrame title="Improve the numbers" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A team of one service has a change fail rate of 20%. From now on it runs every deploy a second time, with nothing new in it. What happens to the rate?"
        options={[{ value: "same", label: "It stays at 20%" }, { value: "half", label: "It falls to 10%" }, { value: "up", label: "It rises" }]}
        value={guess} onChange={setGuess} revealed={s.tried.includes("empty")} answer="half"
        explain="An empty deploy cannot fail, and it counts. Two failures in 20 deploys are 10%. The users notice no difference."
      />
      <div className="pg-card">
        <span className="label">Your plan for this month</span>
        <div className="ddm-tricks" role="radiogroup" aria-label="Your plan">
          {TRICKS.map((t) => <button key={t} role="radio" aria-checked={s.trick === t} onClick={() => dispatch({ type: "trick", value: t })}>{LABEL[t]}</button>)}
        </div>
      </div>
      <div className="pg-card">
        <span className="label">The month, one bar for each deploy</span>
        <div className="ddm-month" role="img" aria-label={`${truth.length} deploys, ${truth.filter((d) => d.failed).length} failed`}>
          {truth.map((d, i) => <i key={i} className={d.failed ? "bad" : d.rework ? "fix" : d.commits.length ? "" : "none"} style={{ left: `${(d.day / 28.5) * 100}%`, height: `${Math.min(100, 12 + d.commits.length * 14)}%` }} />)}
        </div>
        <p className="pg-note">Height: number of changes. Marked: failed. Hollow: a repair after a failure. Lines on the floor: empty deploys.</p>
      </div>
      <div className="ddm-wrap" aria-live="polite"><table className="ddm-table">
        <thead><tr><th>In the report</th><th>Before</th><th>Now</th><th /></tr></thead><tbody>{rows.map(line)}</tbody>
        <thead><tr><th>For the users</th><th>Before</th><th>Now</th><th /></tr></thead><tbody>{truthRows.map(line)}</tbody>
      </table></div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your report</span>
        {s.trick ? <p><b>{better} of 5</b> measures got better. Of the things that users feel, <b>{felt ? `${felt} got better` : "none did"}</b>.</p> : <p>Choose a plan and see which numbers move.</p>}
        <p className="pg-takeaway">{s.trick ? SAY[s.trick] : "A measure tells you something as long as nobody has a reason to push it."}</p>
      </div>
      <PgSources links={[
        { title: "the DORA guide to its metrics", href: "https://dora.dev/guides/dora-metrics/" },
        { title: "DORA research", href: "https://dora.dev/research/" },
      ]} />
      <style>{`
        .ddm-tricks { display: grid; gap: 4px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); }
        .ddm-tricks button { border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; font-size: .86rem; text-align: left; }
        .ddm-tricks button[aria-checked="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .ddm-month { position: relative; height: 90px; width: 100%; border-bottom: 1px solid var(--ink-2); }
        .ddm-month i { position: absolute; bottom: 0; width: 2.4%; background: var(--accent); }
        .ddm-month i.bad { background: var(--pain); }
        .ddm-month i.fix { background: var(--surface); border: 1px solid var(--accent); }
        .ddm-month i.none { height: 4px !important; background: var(--ink-2); margin-left: 2.6%; }
        .ddm-wrap { overflow-x: auto; }
        .ddm-table { border-collapse: collapse; width: 100%; font-size: .86rem; }
        .ddm-table th, .ddm-table td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; font-variant-numeric: tabular-nums; }
        .ddm-table thead th { background: var(--surface-2); font-size: .78rem; }
        .ddm-table tr.up td:nth-child(n+3) { color: var(--good); }
        .ddm-table tr.down td:nth-child(n+3) { color: var(--pain); }
      `}</style>
    </PgFrame>
  );
}
