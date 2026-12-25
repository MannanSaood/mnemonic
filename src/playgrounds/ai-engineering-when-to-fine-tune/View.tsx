"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { HOURS, JOBS, MEANS, best, complete, hours, init, reason, step, verdict, type Means, type Moment } from "./model";

const WORD = { works: "works", weak: "not enough", wrong: "wrong" } as const;
const OPTIONS = (Object.keys(MEANS) as Means[]).map((value) => ({ value, label: MEANS[value] }));
const MOMENTS: { value: Moment; label: string }[] = [{ value: "start", label: "First day" }, { value: "fact", label: "A fact changes" }, { value: "retired", label: "The model is retired" }];

export default function FineTunePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const ready = complete(s), later = s.at !== "start";
  const chosen = JOBS.map((job) => ({ job, means: s.picks[job.id] }));
  const good = chosen.filter((c) => c.means && verdict(c.job, c.means, s.at) === "works").length;
  const total = chosen.reduce((n, c) => n + (c.means ? hours(c.job, c.means, s.perMonth, s.models) : 0), 0);
  const least = JOBS.reduce((n, j) => n + hours(j, best(j, s.perMonth, s.models), s.perMonth, s.models), 0);
  const allFit = chosen.every((c) => c.means && c.means === best(c.job, s.perMonth, s.models));
  return (
    <PgFrame title="Six jobs, three means" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A model was trained on last year’s replies, with last year’s prices in them. Today a price changed. What will it say?"
        options={[{ value: "new", label: "The new price" }, { value: "unsure", label: "That it is not sure" }, { value: "old", label: "The old price, and it will sound sure" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={later} answer="old"
        explain="Nothing tells the model that the world has changed. It repeats what it saw in training. A fact that is looked up is as fresh as the place you look." />
      <div className="pg-card">
        <span className="label">Choose a means for each job</span>
        <div className="aift-jobs">
          {chosen.map(({ job, means }) => {
            const v = means && ready ? verdict(job, means, s.at) : null;
            return (
              <div key={job.id} className={`aift-job ${v ?? ""}`}>
                <div className="aift-t"><b>{job.title}</b><small>{job.detail}</small></div>
                <PgChoice<string> label={`Means for ${job.title}`} value={means ?? ""} onChange={(value) => dispatch({ type: "pick", job: job.id, means: value as Means })} options={OPTIONS} />
                {v && means && <p className="aift-why"><em>{WORD[v]}</em> {reason(job, means, s.at)}</p>}
              </div>
            );
          })}
        </div>
        {!ready && <div className="aift-row"><span className="pg-note">Choose all six to go on, or</span><PgButton onClick={() => dispatch({ type: "all", means: "tuned" })}>tune a model for everything</PgButton></div>}
      </div>
      {ready && (
        <>
          <div className="aift-row"><span className="aift-k">Time passes</span>
            <PgChoice<string> label="Time passes" value={s.at} onChange={(value) => dispatch({ type: "at", value: value as Moment })} options={MOMENTS} /></div>
          <dl className="pg-stats">
            <div><dt>Jobs that work</dt><dd>{good} of 6</dd></div>
            <div><dt>Work in six months</dt><dd>{Math.round(total)} h</dd></div>
            <div><dt>Least that works</dt><dd>{Math.round(least)} h</dd></div>
            <div><dt>Tuned models</dt><dd>{chosen.filter((c) => c.means === "tuned").length}</dd></div>
          </dl>
          <div className="pg-card">
            <span className="label">Your numbers for the next six months</span>
            <div className="aift-row">
              <label className="aift-in">Fact changes in a month <input type="number" inputMode="numeric" min={0} max={200} value={s.perMonth} onChange={(e) => dispatch({ type: "perMonth", value: Number(e.target.value) })} /></label>
              <label className="aift-in">New base models <input type="number" inputMode="numeric" min={0} max={6} value={s.models} onChange={(e) => dispatch({ type: "models", value: Number(e.target.value) })} /></label>
            </div>
            {later && <ul className="aift-best">{JOBS.map((j) => { const b = best(j, s.perMonth, s.models); return <li key={j.id}><span>{j.title}</span><b>{MEANS[b]}, {Math.round(hours(j, b, s.perMonth, s.models))} h</b></li>; })}</ul>}
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">{MOMENTS.find((m) => m.value === s.at)?.label}</span>
            <p>{!later ? "On the first day, tuning looks like the answer to everything. Let time pass." : allFit ? "You chose the least work that lasts for each job." : `${good} of 6 jobs work. The list above shows the least work that lasts.`}</p>
            <p className="pg-takeaway">{!later ? "The first day is the only day on which all facts in a trained model are right." : "Facts go where you can edit them. Train only what is a habit, and count the work of doing it again."}</p>
          </div>
        </>
      )}
      <p className="pg-note">A small simulation with fixed rules, no model is called or trained. The hours are invented: {OPTIONS.map((o) => `${o.label.toLowerCase()} ${HOURS[o.value].join(" / ")}`).join(", ")} for set-up / each fact change / each new model.</p>
      <PgSources links={[
        { title: "a study on training against retrieval for facts", href: "https://arxiv.org/abs/2312.05934" },
        { title: "the paper on low-rank adaptation", href: "https://arxiv.org/abs/2106.09685" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aift-jobs { display: grid; gap: 6px; }
.aift-job { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 12px; align-items: center; padding: 9px 11px; border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); } .aift-job.works { border-left-color: var(--accent); } .aift-job.weak { border-left-color: var(--ink-2); } .aift-job.wrong { border-left-color: var(--pain); }
.aift-t { display: grid; } .aift-t b { font-weight: 600; font-size: .94rem; } .aift-t small { color: var(--ink-2); font-size: .8rem; }
.aift-why { grid-column: 1 / -1; margin: 0; font-size: .86rem; } .aift-why em { font-style: normal; font-family: var(--f-code); font-size: .7rem; margin-right: 6px; } .works .aift-why em { color: var(--accent); } .wrong .aift-why em { color: var(--pain); }
.aift-row { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; } .aift-row .pg-note { margin: 0; }
.aift-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.aift-in { display: flex; gap: 8px; align-items: center; font-size: .9rem; } .aift-in input { width: 70px; font: inherit; padding: 5px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
.aift-best { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .88rem; } .aift-best li { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px dotted var(--line); padding: 3px 0; } .aift-best b { font-family: var(--f-code); font-size: .76rem; text-align: right; }
@media (max-width: 600px) { .aift-job { grid-template-columns: minmax(0, 1fr); } }
`;
