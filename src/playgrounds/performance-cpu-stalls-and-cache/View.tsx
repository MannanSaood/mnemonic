"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, JOBS, START, TARGET_MS, init, run, speedup, step, type Guess, type Job, type Setup } from "./model";

const ms = (x: number) => `${Math.round(x)} ms`;
const num = (x: number) => (x < 10 ? x.toFixed(2) : Math.round(x).toLocaleString("en"));
const times = (x: number) => (x >= 10 ? Math.round(x).toString() : x.toFixed(2));
const CELLS = 60;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "twice", label: "About twice as fast" }, { value: "third", label: "About a third faster" }, { value: "barely", label: "Hardly at all" },
];

function JobCard({ job, setup }: { job: Job; setup: Setup }) {
  const r = run(job, setup), base = run(job, START), up = speedup(job, setup);
  const width = Math.max(1, Math.round(CELLS * Math.min(1, r.itemNs / base.itemNs))), over = r.itemNs > base.itemNs * 1.005;
  const work = Math.min(width, Math.max(1, Math.round(width * (1 - r.waiting))));
  return (
    <div className="pg-card pcs-job">
      <span className="label">{job.name}</span>
      <p className="pcs-what">It {job.what}.</p>
      <p className="pcs-busy"><b>100%</b> CPU busy</p>
      <div className="pcs-cells" role="img" aria-label={`One ${job.item}: ${num(r.cycles)} cycles, ${Math.round(r.waiting * 100)}% of them waiting for memory`}>
        {Array.from({ length: CELLS }, (_, i) => <i key={i} className={i < work ? "work" : i < width ? "wait" : ""} />)}
      </div>
      <p className="pcs-key"><i className="work" /> working <i className="wait" /> waiting for memory <i /> saved{over ? " · longer than at the start" : ""}</p>
      <dl className="pg-stats" aria-live="polite">
        <div><dt>Instructions per cycle</dt><dd>{r.ipc.toFixed(2)}</dd></div>
        <div className={r.waiting > 0.5 ? "bad" : ""}><dt>Waiting</dt><dd>{Math.round(r.waiting * 100)}%</dd></div>
        <div><dt>Whole job</dt><dd>{ms(r.ms)}</dd></div>
        <div><dt>Against the start</dt><dd>{times(up)}×</dd></div>
      </dl>
      <p className="pcs-note">One {job.item}: {num(r.instructions)} instructions in {num(r.cycles)} cycles.</p>
    </div>
  );
}

export default function StallsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, set = (patch: Partial<Setup>) => dispatch({ type: "set", patch });
  const base = run(JOBS.sweep, START), now = run(JOBS.sweep, s);
  const tight = base.ms - run(JOBS.sweep, { ...START, loop: "half" }).ms, packed = base.ms - run(JOBS.sweep, { ...START, memory: "packed" }).ms;
  return (
    <PgFrame title="Working or waiting" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Two jobs, and each keeps one CPU at 100%. Make them faster. Every change below applies to both.</p>

      <PgPredict<Guess>
        question="You rewrite the loop so that it needs half as many instructions. How much faster does the session sweep get?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={st.tried} answer="barely"
        explain="The sweep works for 2 cycles per session and waits about 60 for memory. Half the instructions save 1 cycle of 62. The token check works most of the time, so it gets almost twice as fast."
      />

      <div className="pg-card">
        <span className="label">Your changes</span>
        <div className="pcs-row"><span className="pcs-k">The loop</span>
          <PgChoice label="Instructions in the loop" value={s.loop} onChange={(x) => set({ loop: x })}
            options={[{ value: "half", label: "Half the instructions" }, { value: "same", label: "As written" }, { value: "double", label: "Twice, for nothing" }]} /></div>
        <div className="pcs-row"><span className="pcs-k">The memory</span>
          <PgChoice label="Memory touched" value={s.memory} onChange={(x) => set({ memory: x })}
            options={[{ value: "record", label: "Visit every record" }, { value: "packed", label: "Pack the field it reads" }]} /></div>
        <div className="pcs-row"><span className="pcs-k">The CPU</span>
          <PgChoice label="Clock speed" value={s.clock} onChange={(x) => set({ clock: x })}
            options={[{ value: "3", label: "3 GHz" }, { value: "4.5", label: "4.5 GHz" }]} /></div>
      </div>

      <div className="pcs-jobs"><JobCard job={JOBS.sweep} setup={s} /><JobCard job={JOBS.token} setup={s} /></div>

      <div className="pg-card">
        <span className="label">Three things to try</span>
        <ul className="pcs-goals">{GOALS.map((g) => <li key={g.id} className={st.goals.includes(g.id) ? "done" : ""}><span>{g.text}</span><b>{st.goals.includes(g.id) ? "✓ done" : "not yet"}</b></li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your sweep</span>
        <p>
          It took {ms(base.ms)} at the start and takes {ms(now.ms)} with your settings, {now.ms < TARGET_MS ? "under" : "above"} the {TARGET_MS} ms you need.
          {" "}On its own, half the instructions save {ms(tight)} and packing the field saves {ms(packed)}.
        </p>
        <p className="pg-takeaway">A busy CPU can be a waiting CPU. Check the instructions per cycle first. If it waits, touch less memory.</p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, CPU utilization is wrong", href: "https://www.brendangregg.com/blog/2017-05-09/cpu-utilization-is-wrong.html" },
        { title: "Colin Scott, interactive latency numbers", href: "https://colin-scott.github.io/personal_website/research/interactive_latency.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pcs-jobs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.pcs-job { align-content: start; }
.pcs-what, .pcs-note { margin: 0; }
.pcs-note { color: var(--ink-2); font-size: .9rem; }
.pcs-busy { margin: 0; font-family: var(--f-code); color: var(--ink-2); }
.pcs-busy b { font-size: 1.4rem; color: var(--ink); }
.pcs-cells { display: grid; grid-template-columns: repeat(20, minmax(0, 1fr)); gap: 2px; }
.pcs-cells i { height: 13px; border: 1px solid var(--line); }
.pcs-cells .work, .pcs-key .work { background: var(--accent); border-color: var(--accent); }
.pcs-cells .wait, .pcs-key .wait { background: var(--pain-bg); border-color: var(--pain); }
.pcs-key { margin: 0; font-size: .8rem; color: var(--ink-2); }
.pcs-key i { display: inline-block; width: 12px; height: 10px; margin: 0 2px 0 6px; border: 1px solid var(--line); }
.pcs-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.pcs-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); min-width: 7em; }
.pcs-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pcs-goals li { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--line); padding: 3px 0; }
.pcs-goals b { white-space: nowrap; color: var(--ink-2); font-weight: 400; }
.pcs-goals li.done b { color: var(--good); font-weight: 600; }
@media (max-width: 560px) { .pcs-jobs { grid-template-columns: 1fr; } }
`;
