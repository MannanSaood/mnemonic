"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ENOUGH, TOPICS, grade, harm, init, passes, step, total, type Gate } from "./model";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const n = (x: number) => Math.round(x).toLocaleString("en");

export default function RunningPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const rows = grade(s.size, s.even), gate = passes(s.gate), found = s.pick === "warranty";
  const live = s.live === 12;
  return (
    <PgFrame title="Everything is green" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-card">
        <span className="label">Dashboard, release {s.live}</span>
        <dl className="airl-dash">
          <div><dt>Available</dt><dd>100%</dd></div>
          <div><dt>Errors</dt><dd>0</dd></div>
          <div><dt>Time for an answer</dt><dd>{live ? "2.1 s" : "3.0 s"}</dd></div>
          <div><dt>Cost</dt><dd>{live ? "40% lower" : "as planned"}</dd></div>
        </dl>
        {!live && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "switch" })}>Switch to the new model</PgButton></div>}
      </div>
      {live && <PgPredict
        question="Release 12 has been live for a day. What do you know about the quality of its answers?"
        options={[{ value: "better", label: "Better, the model is newer" }, { value: "same", label: "Fine, there are no errors" }, { value: "nothing", label: "Nothing yet" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.graded} answer="nothing"
        explain="All four numbers describe the machine. A wrong answer is sent as quickly and as cheaply as a right one." />}
      {live && !s.graded && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "grade" })}>Grade {s.size} real answers from each release</PgButton></div>}
      {s.graded && (
        <>
          <div className="pg-card">
            <span className="label">Good answers in the sample. Which topic broke?</span>
            <div className="airl-row">
              <label className="airl-s"><span>Answers graded</span><input type="range" min={20} max={500} step={10} value={s.size} onChange={(e) => dispatch({ type: "size", value: Number(e.target.value) })} /><b>{s.size}</b></label>
              <PgChoice<string> label="How the sample is taken" value={s.even ? "even" : "traffic"} onChange={(v) => dispatch({ type: "even", on: v === "even" })} options={[{ value: "traffic", label: "As the traffic comes" }, { value: "even", label: "Same number for each topic" }]} />
            </div>
            <div className="airl-table">
              <div className="airl-h"><span>Topic</span><span>Release 11</span><span>Release 12</span></div>
              {rows.map((r) => (
                <button type="button" key={r.topic.id} aria-pressed={s.pick === r.topic.id} className={s.pick === r.topic.id ? (r.topic.id === "warranty" ? "bad" : "sel") : ""} onClick={() => dispatch({ type: "pick", id: r.topic.id })}>
                  <span>{r.topic.name}{!r.enough && <small>few samples</small>}</span><span>{r.old} of {r.n}</span><span>{r.next} of {r.n}</span>
                </button>
              ))}
            </div>
            <p className="pg-note" aria-live="polite">{!s.pick ? `In all traffic the share of good answers went from ${(total("old") * 100).toFixed(1)}% to ${(total("next") * 100).toFixed(1)}%. Click the topic that explains it.`
              : !found ? "This topic got a little better. Look for one that fell."
              : rows[4].n < ENOUGH ? `Warranty. With only ${rows[4].n} samples you suspect it and cannot be sure. Grade more, or take the same number from each topic.`
              : `Warranty, clearly: ${pct(rows[4].old / rows[4].n)} before, ${pct(rows[4].next / rows[4].n)} now. It is 8% of the traffic, so the total hardly moved.`}</p>
          </div>
          {found && (
            <>
              <div className="pg-card">
                <span className="label">Which gate would have stopped it?</span>
                <PgChoice<string> label="Gate before a release" value={s.gate} onChange={(value) => dispatch({ type: "gate", value: value as Gate })} options={[{ value: "none", label: "No gate" }, { value: "average", label: "Test, look at the total" }, { value: "topic", label: "Test, look at each topic" }]} />
                <div className="airl-row">
                  <label className="airl-in">Questions a day <input type="number" inputMode="numeric" min={0} value={s.perDay} onChange={(e) => dispatch({ type: "perDay", value: Number(e.target.value) })} /></label>
                  <label className="airl-in">Days until somebody complains <input type="number" inputMode="numeric" min={0} max={365} value={s.days} onChange={(e) => dispatch({ type: "days", value: Number(e.target.value) })} /></label>
                </div>
              </div>
              <div className="pg-result" aria-live="polite">
                <span className="label">{gate.ok ? "Release 12 goes out" : "Release 12 is stopped"}</span>
                <p>{gate.why} {gate.ok ? `With your numbers, ${n(harm(s.perDay) * s.days)} more wrong answers about warranty reach customers.` : "Customers keep release 11. The failed cases show what to fix."}</p>
                <p className="pg-takeaway">{gate.ok ? "A total can hide a broken topic. Try a gate that looks at each one." : "The new model is still faster and cheaper. Fix the warranty case, or keep the old model for that topic, and try again."}</p>
              </div>
            </>
          )}
        </>
      )}
      <p className="pg-note">A small simulation with made-up grades, no model is called. The samples show expected values. Real samples also vary by chance, which makes small ones even weaker.</p>
      <PgSources links={[
        { title: "the common field names for traces of model calls", href: "https://github.com/open-telemetry/semantic-conventions-genai" },
        { title: "a book chapter on canary releases", href: "https://sre.google/workbook/canarying-releases/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.airl-dash { margin: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; } .airl-dash > div { border: 1px solid var(--line); border-top: 4px solid var(--accent); background: var(--surface); padding: 7px 10px; } .airl-dash dt { font-size: .76rem; color: var(--ink-2); } .airl-dash dd { margin: 0; font-family: var(--f-code); font-size: .92rem; }
.airl-row { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; }
.airl-s { flex: 1 1 260px; display: grid; grid-template-columns: auto minmax(0, 1fr) 40px; gap: 10px; align-items: center; font-size: .9rem; } .airl-s input { width: 100%; accent-color: var(--accent); } .airl-s b { font-family: var(--f-code); font-size: .8rem; text-align: right; }
.airl-table { display: grid; gap: 3px; } .airl-table > * { display: grid; grid-template-columns: minmax(0, 1fr) 100px 100px; gap: 8px; align-items: center; text-align: left; padding: 7px 10px; }
.airl-h { font-family: var(--f-code); font-size: .64rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.airl-table button { font: inherit; font-size: .92rem; color: var(--ink); border: 1px solid var(--line); background: var(--surface); cursor: pointer; } .airl-table button:hover { border-color: var(--accent); } .airl-table button.sel { border-color: var(--accent); } .airl-table button.bad { border-color: var(--pain); background: color-mix(in srgb, var(--pain) 9%, var(--surface)); }
.airl-table button span + span { font-family: var(--f-code); font-size: .8rem; } .airl-table small { margin-left: 8px; color: var(--ink-2); font-size: .72rem; }
.airl-in { display: flex; gap: 8px; align-items: center; font-size: .9rem; } .airl-in input { width: 100px; font: inherit; padding: 5px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
@media (max-width: 560px) { .airl-dash { grid-template-columns: repeat(2, minmax(0, 1fr)); } .airl-table > * { grid-template-columns: minmax(0, 1fr) 70px 70px; } .airl-table small { display: block; margin-left: 0; } }
`;
