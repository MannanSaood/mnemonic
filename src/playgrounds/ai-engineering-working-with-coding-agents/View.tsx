"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHECKS, LINES, PARTS, WHOLE_RUN, best, init, part, split, step, whole, type Bill, type Check, type You } from "./model";

const h = (min: number) => `${(min / 60).toFixed(1)} h`;
const KEYS = [["agent", "agent works"], ["prepare", "writing tests"], ["read", "reading"], ["fix", "fixing"], ["later", "mistakes found later"]] as const;
const OPTIONS = (Object.keys(CHECKS) as Check[]).map((value) => ({ value, label: CHECKS[value] }));

export default function CodingAgentPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const one = whole(s), cut = split(s.picks, s), full = Math.max(one.total, cut.total, s.hand * 60, 1);
  const ideal = PARTS.every((p) => s.picks[p.id] === best(p, s));
  const bar = (label: string, b: Bill) => (
    <div className="aiwc-bar"><span className="aiwc-k">{label}</span>
      <div className="aiwc-track" role="img" aria-label={KEYS.map(([k, name]) => `${name} ${h(b[k])}`).join(", ")}>{KEYS.map(([k]) => <i key={k} className={k} style={{ width: `${b[k] / full * 100}%` }} />)}</div>
      <b>{h(b.total)}</b></div>
  );
  const num = (name: keyof You, label: string, step_: number) => <label className="aiwc-in">{label}<input type="number" inputMode="decimal" min={0} step={step_} value={s[name]} onChange={(e) => dispatch({ type: "set", name, value: Number(e.target.value) })} /></label>;
  return (
    <PgFrame title="An hour of writing, a day of checking" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`An agent writes a feature with ${LINES} lines in ${WHOLE_RUN} minutes. You read all of it once at the end. Where does most of the time go?`}
        options={[{ value: "agent", label: "Waiting for the agent" }, { value: "read", label: "Reading the code" }, { value: "later", label: "Mistakes that you did not see" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.ran} answer="later"
        explain="With these example numbers, reading takes under four hours and the mistakes that slip through take more than seven. In a long change, much looks right at a glance." />
      <div className="pg-actions">
        <PgButton primary={!s.ran} onClick={() => dispatch({ type: "run" })}>Build it in one run</PgButton>
        {s.ran && !s.cut && <PgButton primary onClick={() => dispatch({ type: "cut" })}>Split it into six tasks</PgButton>}
      </div>
      {s.ran && (
        <>
          {s.cut && (
            <div className="pg-card">
              <span className="label">How do you check each part?</span>
              <div className="aiwc-parts">
                {PARTS.map((p) => {
                  const b = part(p, s.picks[p.id], s), good = s.picks[p.id] === best(p, s);
                  return (
                    <div key={p.id} className={good ? "aiwc-part good" : "aiwc-part"}>
                      <div className="aiwc-t"><b>{p.name}</b><small>{p.lines} lines, test takes {p.testMin} min to write</small></div>
                      <PgChoice<string> label={`Check for ${p.name}`} value={s.picks[p.id]} onChange={(v) => dispatch({ type: "pick", id: p.id, check: v as Check })} options={OPTIONS} />
                      <span className="aiwc-cost">{Math.round(b.total)} min<small>{b.escaped.toFixed(1)} mistakes slip through</small></span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="pg-card">
            <span className="label">Time for the feature</span>
            {bar("One run", one)}
            {s.cut && bar("Six tasks", cut)}
            <div className="aiwc-bar"><span className="aiwc-k">By hand</span><div className="aiwc-track"><i className="hand" style={{ width: `${s.hand * 60 / full * 100}%` }} /></div><b>{h(s.hand * 60)}</b></div>
            <p className="aiwc-keys">{KEYS.map(([k, name]) => <span key={k}><i className={k} /> {name}</span>)}</p>
          </div>
          <div className="pg-card">
            <span className="label">Your numbers</span>
            <div className="aiwc-row">{num("rate", "Mistakes in 100 lines", 0.5)}{num("speed", "Lines you read in an hour", 10)}{num("escape", "Minutes for a mistake found later", 10)}{num("hand", "Hours to write it by hand", 1)}</div>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">{s.cut ? "Six tasks" : "One run"}</span>
            <p>{!s.cut ? `About ${one.escaped.toFixed(1)} mistakes reach your users. The run costs ${h(one.total)} in all, ${one.total > s.hand * 60 ? "more than" : "less than"} writing it by hand.` : `About ${cut.escaped.toFixed(1)} mistakes reach your users, against ${one.escaped.toFixed(1)} after one long run. You need ${h(cut.total)} in place of ${h(one.total)}.`}</p>
            <p className="pg-takeaway">{!s.cut ? "The agent was fast. The checking was not." : ideal ? "Each part has the check that costs you least. Notice that it is a different one for rules than for things you can see." : "Green edges mark the checks that cost least with your numbers. Try to get all six."}</p>
          </div>
        </>
      )}
      <p className="pg-note">Plain arithmetic with invented parts, no agent is called. A caught mistake costs 10 minutes. One long review catches about a third of the mistakes here. By hand no mistakes are counted, which is kind to that side. Put in what you have measured.</p>
      <PgSources links={[
        { title: "a survey of developers on working with these tools", href: "https://survey.stackoverflow.co/2025/ai" },
        { title: "a course lecture on coding with agents", href: "https://missing.csail.mit.edu/2026/agentic-coding/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aiwc-parts { display: grid; gap: 5px; }
.aiwc-part { display: grid; grid-template-columns: minmax(0, 1fr) auto 130px; gap: 6px 12px; align-items: center; padding: 8px 10px; border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); } .aiwc-part.good { border-left-color: var(--accent); }
.aiwc-t, .aiwc-cost { display: grid; } .aiwc-t b { font-weight: 600; font-size: .92rem; } .aiwc-part small { color: var(--ink-2); font-size: .74rem; } .aiwc-cost { font-family: var(--f-code); font-size: .82rem; text-align: right; } .aiwc-cost small { font-size: .64rem; }
.aiwc-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.aiwc-bar { display: grid; grid-template-columns: 80px minmax(0, 1fr) 56px; gap: 8px; align-items: center; } .aiwc-bar > b { font-family: var(--f-code); font-size: .8rem; text-align: right; }
.aiwc-track { display: flex; height: 22px; border: 1px solid var(--line); background: var(--surface); } .aiwc-track i { display: block; height: 100%; transition: width .25s; }
.aiwc-track .agent, .aiwc-keys .agent { background: var(--line); } .aiwc-track .prepare, .aiwc-keys .prepare { background: var(--accent); } .aiwc-track .read, .aiwc-keys .read { background: var(--ink-2); } .aiwc-track .fix, .aiwc-keys .fix { background: color-mix(in srgb, var(--accent) 45%, var(--surface)); } .aiwc-track .later, .aiwc-keys .later { background: var(--pain); } .aiwc-track .hand { background: repeating-linear-gradient(45deg, var(--ink-2) 0 2px, transparent 2px 6px); }
.aiwc-keys { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .78rem; color: var(--ink-2); } .aiwc-keys i { display: inline-block; width: 11px; height: 11px; vertical-align: -1px; border: 1px solid var(--line); }
.aiwc-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px 18px; } .aiwc-in { display: flex; justify-content: space-between; gap: 10px; align-items: center; font-size: .9rem; } .aiwc-in input { width: 80px; font: inherit; padding: 5px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
@media (max-width: 640px) { .aiwc-part { grid-template-columns: minmax(0, 1fr); } .aiwc-cost { text-align: left; } .aiwc-bar { grid-template-columns: minmax(0, 1fr) 56px; } .aiwc-bar .aiwc-k { grid-column: 1 / -1; } }
@media (prefers-reduced-motion: reduce) { .aiwc-track i { transition: none; } }
`;
