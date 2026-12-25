"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CRASHES, CUSTOMERS, DUE, POLICIES, damage, init, sawBothGaps, step, type Crash, type Job, type NameFrom, type Policy, type State } from "./model";

const JOBS: { value: Job; label: string }[] = [
  { value: "billing", label: "Charge cards" }, { value: "mail", label: "Send newsletter" }, { value: "cleanup", label: "Delete old files" },
];
const POLICY: Record<Policy, { label: string; short: string }> = {
  skip: { label: "Skip it", short: "Skip" },
  again: { label: "Start it again", short: "Start again" },
  name: { label: "Start it again, same name", short: "Same name" },
};
const CRASH: Record<Crash, string> = { before: "before the launch", between: "after the launch, before recording it", after: "after recording it" };
const COL: Record<Crash, string> = { before: "Before launch", between: "Before record", after: "After record" };
const times = (n: number) => (n === 0 ? "never" : n === 1 ? "once" : "twice");

function takeaway(st: State): string {
  const { setup: s, shown } = st;
  const runs = shown!.runs;
  if (s.crash === "after") return "Both notes are in the log, so there is nothing to guess. Now let the leader die one step earlier.";
  if (s.policy === "name") return s.nameFrom === "due"
    ? "Both leaders work out the same name from the due time, so the second start cannot do harm. The new leader still does not know what happened, and it no longer needs to."
    : runs === 2 ? "The new leader started at 01:04, so its name was different and the runner saw a new run. Build the name from the time the run was due, which both leaders know."
      : "One run, by luck: the first leader never got as far as the runner. Let it die one step later.";
  if (s.job === "cleanup") return "Deleting old files is idempotent: a second run changes nothing, and a missed one is made up tomorrow. For a job like this either answer will do.";
  if (sawBothGaps(st, s.policy)) return s.policy === "again"
    ? "Starting it again is right in one gap and wrong in the other, and the log reads the same in both. No rule based on this log can always be right."
    : "Skipping is right in one gap and wrong in the other, and the log reads the same in both. No rule based on this log can always be right.";
  if (runs === 2) return "The run had started, but the leader died before it could say so. Now let it die before the launch and compare the log.";
  if (runs === 0) return "The run had not started, and the new leader did not dare to start it. Now let the leader die after the launch and compare the log.";
  return "It worked this time. Let the leader die in the other gap, with the same rule.";
}

export default function DistributedCronPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { setup: s, shown } = st;
  const hurt = shown && damage(s.job, shown.runs);
  const gap = (c: Crash) => (
    <button className="rdc-gap" aria-pressed={s.crash === c} onClick={() => dispatch({ type: "set", set: { crash: c } })}>
      {s.crash === c ? "Dies here" : "Die here"}
    </button>
  );
  return (
    <PgFrame title="Did the 01:00 run start?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`The scheduler died. Its log ends with "starting the ${DUE} run". Did the run start?`}
        options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "unknown", label: "The log cannot tell" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.tries > 0} answer="unknown"
        explain="The log cannot tell. It says the same whether the leader died just before it asked the runner or just after. Compare the first two columns of the board below."
      />

      <div className="pg-card">
        <span className="label">Leader A starts the {DUE} run · choose where it dies</span>
        <ol className="rdc-steps">
          <li className={s.crash ? "on" : ""}><span>Write “starting”</span></li>
          <li className="g">{gap("before")}</li>
          <li className={s.crash !== "before" ? "on" : ""}><span>Ask the runner to start the job</span></li>
          <li className="g">{gap("between")}</li>
          <li className={s.crash === "after" ? "on" : ""}><span>Write “started”</span></li>
          <li className="g">{gap("after")}</li>
        </ol>
        <div className="rdc-ctl">
          <span className="pg-place">The job</span>
          <PgChoice<Job> label="The job" value={s.job} onChange={(job) => dispatch({ type: "set", set: { job } })} options={JOBS} />
          <span className="pg-place">Leader B, if unsure</span>
          <PgChoice<Policy> label="What leader B does if unsure" value={s.policy} onChange={(policy) => dispatch({ type: "set", set: { policy } })} options={POLICIES.map((p) => ({ value: p, label: POLICY[p].label }))} />
          {s.policy === "name" && <>
            <span className="pg-place">Name made from</span>
            <PgChoice<NameFrom> label="Name made from" value={s.nameFrom} onChange={(nameFrom) => dispatch({ type: "set", set: { nameFrom } })} options={[{ value: "due", label: "Time it was due" }, { value: "now", label: "Time of starting" }]} />
          </>}
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Let leader B take over</PgButton></div>
      </div>

      {shown && hurt && (
        <>
          <div className="pg-sides">
            <div className="pg-side">
              <header><span className="label">All that leader B can read</span></header>
              <div className="rdc-log">{shown.log.map((l) => <code key={l}>{l}</code>)}</div>
              <p className="pg-note">{s.crash === "after" ? "Two notes. This run is settled." : "A death before the launch and a death after it leave exactly this log."}</p>
            </div>
            <div className="pg-side">
              <header><span className="label">What really happened</span></header>
              <ol className="rdc-lines">{shown.lines.map((l, i) => <li key={i} className={l.tone ?? ""}><b>{l.by === "runner" ? "Runner" : `Leader ${l.by}`}</b> {l.text}</li>)}</ol>
            </div>
          </div>
        </>
      )}

      <div className="pg-card">
        <span className="label">How often the job ran · press a cell to try it</span>
        <div className="rdc-board">
          <span />{CRASHES.map((c) => <span key={c} className="pg-place">{COL[c]}</span>)}
          {POLICIES.map((p) => [
            <span key={p} className="pg-place">{POLICY[p].short}</span>,
            ...CRASHES.map((c) => {
              const n = st.board[`${c}/${p}`], ok = n === undefined ? "" : damage(s.job, n).ok ? "ok" : "bad";
              return (
                <button key={c + p} className={ok} aria-pressed={!!shown && s.crash === c && s.policy === p} onClick={() => dispatch({ type: "run", set: { crash: c, policy: p } })}
                  aria-label={`${POLICY[p].label}, leader dies ${CRASH[c]}: ${n === undefined ? "not tried yet" : `ran ${times(n)}`}`}>
                  {n === undefined ? "?" : times(n)}
                </button>
              );
            }),
          ])}
        </div>
      </div>

      {shown && hurt && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your run</span>
          <p>Leader A died {CRASH[s.crash]}. The {DUE} job ran <b>{times(shown.runs)}</b>. {hurt.text}</p>
          <p className="pg-takeaway">{takeaway(st)}</p>
        </div>
      )}
      <p className="pg-note">Our assumptions: {CUSTOMERS.toLocaleString("en-US")} customers, one run, and a job runner that refuses a name it already has. Leader A is really gone and does not wake up.</p>
      <PgSources links={[
        { title: "the SRE book's chapter on distributed cron", href: "https://sre.google/sre-book/distributed-periodic-scheduling/" },
        { title: "the Kubernetes documentation on CronJobs", href: "https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rdc-steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr auto 1.3fr auto 1fr auto; gap: 6px; align-items: stretch; }
.rdc-steps li { display: grid; align-items: center; min-width: 0; }
.rdc-steps li:not(.g) { border: 1px dashed var(--line); padding: 8px 10px; font-size: .9rem; color: var(--ink-2); }
.rdc-steps li.on:not(.g) { border-style: solid; border-color: var(--accent); background: var(--surface); color: var(--ink); }
.rdc-gap { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-size: .8rem; }
.rdc-gap[aria-pressed="true"] { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); font-weight: 600; }
.rdc-ctl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.rdc-ctl .pg-choice { justify-self: start; }
.rdc-log { display: grid; gap: 4px; border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; }
.rdc-log code { background: none; padding: 0; font-size: .78rem; }
.rdc-lines { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; font-size: .9rem; }
.rdc-lines li { border-left: 3px solid var(--line); padding-left: 8px; }
.rdc-lines li.bad { border-color: var(--pain); } .rdc-lines li.good { border-color: var(--good); }
.rdc-board { display: grid; grid-template-columns: 5.5em repeat(3, minmax(0, 1fr)); gap: 4px; align-items: center; }
.rdc-board > .pg-place { font-size: .62rem; overflow-wrap: anywhere; }
.rdc-board button { border: 1px solid var(--line); background: var(--surface); padding: 8px 4px; font-size: .9rem; min-width: 0; }
.rdc-board button.ok { background: var(--good-bg); color: var(--good); }
.rdc-board button.bad { background: var(--pain-bg); color: var(--pain); }
.rdc-board button[aria-pressed="true"] { outline: 2px solid var(--ink); outline-offset: -2px; }
@media (max-width: 640px) { .rdc-steps { grid-template-columns: 1fr; } .rdc-gap { justify-self: start; min-width: 7em; } .rdc-ctl { grid-template-columns: 1fr; } }
`;
