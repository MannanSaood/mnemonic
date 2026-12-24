"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ACTIONS, BASELINE, BUDGET, DETECT_ALERT, DETECT_SUPPORT, INCIDENTS, PUT_BACK, REBUILD, ROLLBACK, WHYS,
  daysOf, fits, init, isOpen, step,
  type ActionId, type Outcome, type Run, type Who,
} from "./model";

const LONGEST = DETECT_SUPPORT + REBUILD;
const SHORT: Record<ActionId, string> = { retrain: "Retraining", warning: "The warning", access: "No standing access", prompt: "The typed name", hold: "The 24-hour hold", alert: "The payout alert" };
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function result(o: Outcome): string {
  const by = o.helped.map((a) => SHORT[a]).join(" and ");
  if (o.prevented) return `Did not happen. ${by} stopped it.`;
  const spent = `${o.detect} min to notice, ${o.repair} min to repair.`;
  return o.helped.length ? `${spent} ${by} made it shorter.` : `${spent} None of your actions touched it.`;
}

function takeaway(r: Run): string {
  const has = (a: ActionId) => r.chosen.includes(a);
  const system = r.chosen.filter((a) => a !== "retrain" && a !== "warning");
  if (!r.chosen.length) return "No actions, no change. The same conditions are still waiting for the next person.";
  if (!system.length) {
    return r.who === "priya" && has("retrain")
      ? "Retraining worked once, because the same person met the same trap. The script and the release have never been to the training. Now ask why the command was possible."
      : "Priya will not do this again, but Priya was not there. The trap stayed where it was and Marc walked into it. Now ask why the command was possible.";
  }
  if (r.outcomes.every((o) => o.prevented || o.helped.length)) return "Every incident was stopped or got shorter, although none of them was a copy of the first. Your actions changed the system, so they protect whoever comes next, including scripts.";
  if (!has("alert")) return "The release that lost payouts without a purge went unnoticed for 50 minutes. Actions that stop one mistake do nothing for a different one. Faster notice helps with all of them.";
  return "Some incidents still ran their full course. Look at which question you have not asked yet.";
}

export default function BlamelessPostmortemsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = st.runs[0];
  const used = daysOf(st.chosen);
  const best = Math.min(...st.runs.map((r) => r.minutes));
  const worst = Math.max(...st.runs.map((r) => r.minutes), 1);
  const stale = run && (run.who !== st.who || run.chosen.length !== st.chosen.length || run.chosen.some((a) => !st.chosen.includes(a)));
  return (
    <PgFrame title="Priya purged the wrong queue" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-card">
        <span className="label">What happened</span>
        <p className="pg-note">At 16:42 Priya ran <code>queue purge payouts</code> to clean up staging. The tool was pointed at production. 3,000 payouts were gone, and customers waited {LONGEST} minutes: {DETECT_SUPPORT} until someone noticed and {REBUILD} to rebuild them.</p>
      </div>
      <PgPredict
        question="The draft report says: human error, retrain Priya, add a warning. How many of the next three payout incidents will that make shorter?"
        options={[{ value: "all", label: "All three" }, { value: "one", label: "The similar one" }, { value: "none", label: "None" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.runs.length > 0} answer="none"
        explain="None, while Marc is on call. Training changes one person, and the next mistake was made by someone else, then by a script, then by a release. If Priya happens to be on call again, it is one."
      />

      <div className="pg-card">
        <span className="label">1 · Causes</span>
        <p className="bpm-first">Priya typed the wrong command.</p>
        <div className="bpm-whys">
          {WHYS.map((w) => st.asked.includes(w.id)
            ? <p key={w.id} className="bpm-found"><b>{w.ask}</b> {w.found}</p>
            : <PgButton key={w.id} onClick={() => dispatch({ type: "ask", why: w.id })}>{w.ask}</PgButton>)}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">2 · Actions · {used} of {days(BUDGET)} used</span>
        <div className="bpm-acts">
          {ACTIONS.filter((a) => isOpen(st, a.id)).map((a) => {
            const on = st.chosen.includes(a.id), ok = fits(st, a.id);
            return (
              <label key={a.id} className={on ? "on" : ok ? "" : "off"}>
                <input type="checkbox" checked={on} disabled={!ok} onChange={() => dispatch({ type: "toggle", action: a.id })} />
                <span>{a.label}</span><b>{days(a.days)}</b>
              </label>
            );
          })}
        </div>
        {st.asked.length < WHYS.length && <p className="pg-note">{st.asked.length === 0 ? "The cause so far offers only these two. " : ""}Each question you ask above adds an action.</p>}
        <div className="bpm-ctl">
          <span className="pg-place">On call that night</span>
          <PgChoice<Who> label="Who is on call that night" value={st.who} onChange={(who) => dispatch({ type: "who", who })} options={[{ value: "marc", label: "Marc" }, { value: "priya", label: "Priya again" }]} />
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "replay" })}>Replay the next three incidents</PgButton></div>
      </div>

      {run && (
        <>
          <div className="pg-card" aria-live="polite">
            <span className="label">3 · The next three incidents{stale ? " · changed, replay again" : ""}</span>
            <ul className="bpm-inc">
              {run.outcomes.map((o, i) => (
                <li key={o.id}>
                  <span className="pg-place">{INCIDENTS[i].when}</span>
                  <p>{o.id === "terminal" ? `${run.who === "marc" ? "Marc" : "Priya"} ${INCIDENTS[i].what}` : INCIDENTS[i].what}.</p>
                  <span className="bpm-bar" aria-hidden="true">
                    <i className="d" style={{ width: `${(o.detect / LONGEST) * 100}%` }} /><i className="r" style={{ width: `${(o.repair / LONGEST) * 100}%` }} />
                    <b className={o.prevented ? "ok" : ""}>{o.prevented ? "prevented" : `${o.minutes} min`}</b>
                  </span>
                  <p className="pg-note">{result(o)}</p>
                </li>
              ))}
            </ul>
            <span className="bpm-legend"><span><i className="d" />Not noticed</span><span><i className="r" />Being repaired</span></span>
          </div>

          {st.runs.length > 1 && (
            <div className="pg-card">
              <span className="label">Your reports · minutes customers waited</span>
              <ul className="bpm-runs">
                {st.runs.map((r) => (
                  <li key={r.id}><span>{r.id}. {r.chosen.length ? r.chosen.map((a) => SHORT[a].replace(/^The /, "")).join(", ") : "No actions"}</span>
                    <span className="bpm-rb"><i className={r.minutes === best ? "best" : ""} style={{ width: `${(r.minutes / worst) * 100}%` }} /></span><b>{r.minutes}</b></li>
                ))}
              </ul>
            </div>
          )}

          <div className="pg-result" aria-live="polite">
            <span className="label">What your report changed</span>
            <p>You spent {days(run.days)} on {run.chosen.length} {run.chosen.length === 1 ? "action" : "actions"}. Over the next three incidents customers waited {run.minutes} minutes, against {BASELINE} if nothing had been done.</p>
            <p className="pg-takeaway">{takeaway(run)}</p>
          </div>
        </>
      )}
      <p className="pg-note">Our assumptions: support notices after {DETECT_SUPPORT} minutes and an alert after {DETECT_ALERT}. Rebuilding a purged queue takes {REBUILD} minutes, putting held messages back {PUT_BACK}, and a rollback {ROLLBACK}. A script fills in a typed name by itself. Nobody reads a warning at 2 a.m.</p>
      <PgSources links={[
        { title: "the SRE book's chapter on postmortem culture", href: "https://sre.google/sre-book/postmortem-culture/" },
        { title: "PagerDuty's postmortem guide", href: "https://docs.pagerduty.com/ops-guides/postmortem-best-practices/blameless-postmortem" },
        { title: "GitLab's 2017 database postmortem", href: "https://about.gitlab.com/blog/2017/02/10/postmortem-of-database-outage-of-january-31/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.bpm-first { margin: 0; padding: 6px 10px; border-left: 3px solid var(--pain); background: var(--pain-bg); }
.bpm-whys { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: start; }
.bpm-whys .pg-btn { text-align: left; }
.bpm-found { margin: 0; padding: 6px 10px; border-left: 3px solid var(--accent); background: var(--surface); font-size: .92rem; line-height: 1.4; }
.bpm-acts { display: grid; gap: 4px; }
.bpm-acts label { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); font-size: .92rem; }
.bpm-acts label.on { border-color: var(--accent); } .bpm-acts label.off { opacity: .55; }
.bpm-acts input { accent-color: var(--accent); }
.bpm-acts b { font-family: var(--f-code); font-size: .72rem; font-weight: 400; color: var(--ink-2); }
.bpm-ctl { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.bpm-inc { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.bpm-inc li { display: grid; gap: 4px; } .bpm-inc p { margin: 0; }
.bpm-bar { display: flex; align-items: center; height: 20px; background: var(--surface); border: 1px solid var(--line); padding-right: 6.5em; position: relative; }
.bpm-bar i { height: 100%; transition: width .3s var(--ease); }
.bpm-bar b { position: absolute; right: 6px; font-family: var(--f-code); font-size: .7rem; } .bpm-bar b.ok { color: var(--good); }
.bpm-bar .d, .bpm-legend .d { background: var(--ink-2); } .bpm-bar .r, .bpm-legend .r { background: var(--pain); }
.bpm-legend { display: flex; flex-wrap: wrap; gap: 3px 12px; font-size: .8rem; color: var(--ink-2); }
.bpm-legend i { display: inline-block; width: 11px; height: 11px; margin-right: 5px; vertical-align: -1px; }
.bpm-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: .86rem; }
.bpm-runs li { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) 2.5em; gap: 8px; align-items: center; }
.bpm-rb { height: 12px; background: var(--surface-2); } .bpm-rb i { display: block; height: 100%; background: var(--pain); } .bpm-rb i.best { background: var(--good); }
.bpm-runs b { text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 560px) { .bpm-whys { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .bpm-bar i { transition: none; } }
`;
