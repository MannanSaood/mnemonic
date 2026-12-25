"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FLEET, INPUTS, LIMIT, PER_RUN, cleaned, idle, init, isStandby, lost, plan, step, type Guards, type Input, type State } from "./model";

const GUARDS: { id: keyof Guards; name: string; note: string }[] = [
  { id: "size", name: `Stop if over ${LIMIT}%`, note: "refuse a plan that is too large" },
  { id: "cap", name: `At most ${PER_RUN} per run`, note: "the rest waits for the next hour" },
  { id: "traffic", name: "Check traffic first", note: "leave busy machines alone" },
];

function takeaway(s: State): string {
  const n = lost(s), r = s.last!, g = s.guards;
  if (r.stopped) return s.input === "project"
    ? "This time the plan is right, and the job still asks. That is the price of a size check. Read the plan, then approve this one run."
    : `The plan had ${r.planned} machines, and a normal day has 3. The job did not need to know what was wrong. It was enough that the plan could not be true.`;
  if (n === 0) return s.input === "good" ? "With a correct list, every setting does the job. Guards matter on the day the list is wrong." : r.spared > 0 ? `${r.spared} machines had traffic, so the job left them alone and reported them.` : g.cap && plan(s).length ? "So far only unused machines are gone. Run it again and see what comes next on the list." : "Only unused machines were removed.";
  if (g.traffic) return `The traffic check saved the busy machines. It could not see ${n === 1 ? "the standby, which is" : `the ${n} standbys, which are`} in use without any traffic. No single guard sees everything.`;
  if (g.cap) return `${n} machines in use are gone after ${s.runs} ${s.runs === 1 ? "run" : "runs"}, and the job will take ${PER_RUN} more every hour. The limit gives a person time, if somebody is told.`;
  if (g.size) return `The plan was small enough to look normal, so ${n} machines in use are gone. A size check finds large mistakes. A second source finds small ones.`;
  return `The job did what it was told, ${r.planned} times in a row. A person would have stopped at the third machine.`;
}

export default function SafeAutomationPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const gone = new Set(s.gone), free = idle(s.input), left = plan(s).length;
  return (
    <PgFrame title="A cleanup job and 100 machines" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Every hour a job deletes all machines that are not in the inventory. Tonight the inventory has a fault and returns an empty list, with status 200. What does the job do?"
        options={[{ value: "none", label: "Nothing, the list is empty" }, { value: "few", label: "Deletes the 3 unused ones" }, { value: "all", label: "Deletes all 100" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.started} answer="all"
        explain="All 100, unless something stops it. Nobody is on the list, so nobody has an owner. To the job, an empty list is a very clear order." />
      <div className="pg-card">
        <span className="label">What the inventory says</span>
        <PgChoice<Input> label="What the inventory says" value={s.input} onChange={(input) => dispatch({ type: "input", input })} options={(Object.keys(INPUTS) as Input[]).map((v) => ({ value: v, label: INPUTS[v] }))} />
        <span className="label">Guards</span>
        <div className="saf-guards">
          {GUARDS.map((g) => <button key={g.id} aria-pressed={s.guards[g.id]} onClick={() => dispatch({ type: "guard", guard: g.id })}><b>{s.guards[g.id] ? "✓ " : ""}{g.name}</b><span>{g.note}</span></button>)}
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={left === 0}>{s.runs === 0 ? "Run the cleanup" : "Run it again"}</PgButton>
          {s.last?.stopped && <PgButton onClick={() => dispatch({ type: "approve" })}>Approve this plan</PgButton>}
          {s.runs > 0 && <PgButton onClick={() => dispatch({ type: "refill" })}>Reset the fleet</PgButton>}
        </div>
      </div>
      <div className="pg-card">
        <span className="label">The fleet</span>
        <div className={"saf-fleet" + (reduced ? "" : " move")} role="img" aria-label={`${FLEET - s.gone.length} of ${FLEET} machines are left. ${lost(s)} machines in use were deleted.`}>
          {Array.from({ length: FLEET }, (_, i) => {
            const kind = gone.has(i) ? (free.has(i) ? "clean" : "lost") : free.has(i) ? "idle" : isStandby(i) ? "standby" : "busy";
            return <i key={i} className={kind}>{kind === "lost" ? "×" : ""}</i>;
          })}
        </div>
        <span className="saf-legend"><span><i className="busy" />in use</span><span><i className="standby" />in use, no traffic</span><span><i className="idle" />unused</span><span><i className="lost" />in use, deleted</span></span>
        <dl className="pg-stats">
          <div><dt>Last plan</dt><dd>{s.last ? s.last.planned : "none"}</dd></div>
          <div className={lost(s) ? "bad" : ""}><dt>In use, deleted</dt><dd>{lost(s)}</dd></div>
          <div><dt>Unused, removed</dt><dd>{cleaned(s)} of {free.size}</dd></div>
          <div><dt>Runs</dt><dd>{s.runs}</dd></div>
        </dl>
      </div>
      {s.last && <div className="pg-result" aria-live="polite">
        <span className="label">What your guards did</span>
        <p>{s.last.stopped ? `The job refused its own plan of ${s.last.planned} machines and deleted nothing.` : `The job planned ${s.last.planned} and deleted ${s.last.deleted.length}. ${lost(s)} machines in use are gone so far.`}</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>}
      <PgSources links={[{ title: "the SRE book on the evolution of automation", href: "https://sre.google/sre-book/automation-at-google/" }]} />
    </PgFrame>
  );
}

const CSS = `
.saf-guards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 6px; }
.saf-guards button { text-align: left; display: grid; gap: 2px; padding: 7px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .9rem; }
.saf-guards span { font-size: .8rem; color: var(--ink-2); } .saf-guards button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.saf-fleet { display: grid; grid-template-columns: repeat(20, minmax(0, 1fr)); gap: 3px; }
.saf-fleet i { aspect-ratio: 1; display: grid; place-items: center; font-style: normal; font-size: .7rem; line-height: 1; }
.saf-fleet.move i { transition: background .3s var(--ease); }
.saf-fleet .busy, .saf-legend .busy { background: var(--accent); } .saf-fleet .standby, .saf-legend .standby { background: var(--accent); opacity: .5; }
.saf-fleet .idle, .saf-legend .idle { background: var(--surface); border: 1px dashed var(--ink-2); } .saf-fleet .clean { background: transparent; border: 1px dotted var(--line); }
.saf-fleet .lost, .saf-legend .lost { background: var(--pain-bg); border: 1px solid var(--pain); color: var(--pain); }
.saf-legend { display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: .82rem; color: var(--ink-2); } .saf-legend i { display: inline-block; width: 11px; height: 11px; margin-right: 5px; }
@media (max-width: 560px) { .saf-fleet { grid-template-columns: repeat(10, minmax(0, 1fr)); max-width: 260px; } }
`;
