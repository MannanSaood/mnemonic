"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DAYS, LAYOUTS, LIVES, init, route, step } from "./model";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export default function BranchesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const top = Math.max(1, ...s.runs.map((r) => r.conflicts)), r = route(s.layout, s.old), last = s.runs[0];
  const lives = new Set(s.runs.map((x) => x.life));
  return (
    <PgFrame title="Run a quarter" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Your branches live half as long, so you merge twice as often. What happens to the number of conflicts in a quarter?"
        options={[{ value: "double", label: "It doubles" }, { value: "same", label: "It stays the same" }, { value: "half", label: "It halves" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={lives.size > 1} answer="half"
        explain="Two changes can clash only while both are unmerged. With shorter branches, fewer are open at the same time."
      />
      <div className="pg-grid">
        <div className="pg-card">
          <label className="gmod-in">People in the team: {s.people}<input type="range" min={2} max={20} value={s.people} onChange={(e) => dispatch({ type: "people", value: Number(e.target.value) })} /></label>
        </div>
        <div className="pg-card">
          <label className="gmod-in">Life of a branch: {days(s.life)}<input type="range" min={0} max={LIVES.length - 1} value={LIVES.indexOf(s.life)} aria-valuetext={days(s.life)} onChange={(e) => dispatch({ type: "life", value: LIVES[Number(e.target.value)] })} /></label>
        </div>
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run {DAYS} working days</PgButton></div>
      {s.runs.length > 0 && (
        <ul className="gmod-runs" aria-live="polite">
          {s.runs.map((x) => (
            <li key={`${x.people}-${x.life}`}>
              <b>{x.people} people, {days(x.life)}</b>
              <span className="bar"><i style={{ width: `${(x.conflicts / top) * 100}%` }} /></span>
              <span>{x.conflicts} conflicts in {x.merges} merges, about {x.perMerge < 1 ? x.perMerge.toFixed(1) : Math.round(x.perMerge)} per merge. Finished work waits {x.wait < 1 ? "half a day" : days(x.wait)} on average.</span>
            </li>
          ))}
        </ul>
      )}

      <div className="pg-card">
        <span className="label">Which branches stay for good?</span>
        <PgChoice label="Permanent branches" value={s.layout} onChange={(value) => dispatch({ type: "layout", value })} options={LAYOUTS.map((l) => ({ value: l.id, label: l.label }))} />
        <PgChoice label="Old versions that customers still run" value={String(s.old)} onChange={(v) => dispatch({ type: "old", value: Number(v) })} options={[{ value: "0", label: "One version" }, { value: "2", label: "Support two old versions" }]} />
        <p className="gmod-route">{r.steps.join(" → ")}</p>
        <p className={"gmod-why" + (r.fits ? " ok" : "")} aria-live="polite">{r.why}</p>
      </div>

      {last && (
        <div className="pg-result">
          <span className="label">Your team</span>
          <p>{last.people} people with branches of {days(last.life)}: {last.conflicts} conflicts per quarter, each merge meets the work of {Math.round((last.people - 1) * last.life)} other days. {r.fits ? "Your permanent branches fit the way you ship." : "Your permanent branches do not fit the way you ship yet."}</p>
          <p className="pg-takeaway">{last.life > 2 ? "Try 1 or 2 days. What cannot be finished in that time can often be merged in steps, with the new part switched off." : "Short branches need quick reviews and tests that you trust. If yours take three days, start there."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "Trunk Based Development", href: "https://trunkbaseddevelopment.com/" },
        { title: "DORA, Trunk-based development", href: "https://dora.dev/capabilities/trunk-based-development/" },
      ]} />
      <p className="pg-note">A small simulation. Rules: one piece of work per person and day, and two pieces that are open together clash in 1 of 100 cases. Your code will have another rate. The shape stays.</p>
    </PgFrame>
  );
}

const CSS = `
.gmod-in { display: grid; gap: 4px; font-size: .92rem; }
.gmod-in input { width: 100%; accent-color: var(--accent); }
.gmod-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.gmod-runs li { display: grid; gap: 3px; margin: 0; font-size: .9rem; }
.gmod-runs .bar { height: 10px; background: var(--surface-2); border: 1px solid var(--line); }
.gmod-runs .bar i { display: block; height: 100%; background: var(--pain); transition: width .25s; }
.gmod-route { margin: 0; font-size: .92rem; }
.gmod-why { margin: 0; border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 5px 10px; font-size: .92rem; }
.gmod-why.ok { border-left-color: var(--good); background: var(--good-bg); }
@media (prefers-reduced-motion: reduce) { .gmod-runs .bar i { transition: none; } }
`;
