"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DESIGNS, RANGE, START, init, result, step, stepRight, type Design, type Name } from "./model";

const LABEL: Record<Design, string> = { agent: "Agent for all", flow: "Fixed flow for all", mix: "Flow, agent for the rest" };
const one = (x: number) => x.toLocaleString("en", { maximumFractionDigits: 1 });

export default function WorkflowOrAgentPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = Object.fromEntries(DESIGNS.map((d) => [d, result(s, d)])) as Record<Design, ReturnType<typeof result>>;
  const best = DESIGNS.reduce((a, d) => (r[d].good > r[a].good || (r[d].good === r[a].good && r[d].cost < r[a].cost) ? d : a), "mix" as Design);
  const slider = (name: Name, label: string, unit = "") => (
    <label className="aiwa-s"><span>{label}</span><input type="range" min={RANGE[name][0]} max={RANGE[name][1]} value={s[name]} onChange={(e) => dispatch({ type: "set", name, value: Number(e.target.value) })} /><b>{s[name]}{unit}</b></label>
  );
  const num = (name: Name, label: string) => (
    <label className="aiwa-n">{label}<input type="number" min={0} step={0.1} value={s[name]} onChange={(e) => dispatch({ type: "set", name, value: Number(e.target.value) })} /></label>
  );
  return (
    <PgFrame title="A hundred tickets, twenty steps" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`An agent handles a ticket in ${START.steps} steps. Each step is right 95% of the time, and nothing checks it. Of 100 tickets, how many come out right?`}
        options={[{ value: "95", label: "About 95" }, { value: "75", label: "About 75" }, { value: "36", label: "About 36" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.ran} answer="36"
        explain="About 36. All 20 steps have to be right, so 0.95 is multiplied by itself 20 times." />
      {!s.ran ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Send 100 tickets</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">Your numbers</span>
            {slider("right", "A step is right", "%")}
            {slider("found", "Errors a check finds", "%")}
            {slider("steps", "Steps of the agent")}
            {slider("flowSteps", "Model steps in the flow")}
            {slider("fits", "Tickets that fit the flow", "%")}
            <div className="aiwa-nums">{num("cents", "Cents per model call")}{num("seconds", "Seconds per model call")}</div>
          </div>
          <div className="aiwa-three">
            {DESIGNS.map((d) => (
              <div key={d} className={`pg-card ${d === best ? "aiwa-best" : ""}`}>
                <span className="label">{LABEL[d]}</span>
                <div className="aiwa-dots" role="img" aria-label={`${r[d].good} of 100 tickets right`}>{Array.from({ length: 100 }, (_, i) => <i key={i} className={i < r[d].good ? "ok" : ""} />)}</div>
                <p className="aiwa-big"><b>{r[d].good}</b> of 100 right</p>
                <p className="pg-note">{one(r[d].calls)} calls, {one(r[d].cost)} cents and {one(r[d].seconds)} s for each ticket</p>
              </div>
            ))}
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your tickets</span>
            <p>With your checks a step ends right {one(stepRight(s) * 100)}% of the time. Over {s.steps} steps that gives {r.agent.good} good tickets, over {s.flowSteps} it gives {Math.round(stepRight(s) ** s.flowSteps * 100)}, before counting tickets that do not fit.</p>
            <p className="pg-takeaway">{s.fits < 50 ? "Most tickets do not fit your plan, so the flow alone cannot help them. Here freedom is worth its price, with checks at every step."
              : s.found >= 60 && s.steps > 5 ? "Checks between the steps did the work. An error that is found early is not carried through the rest."
              : s.right >= 99 ? "Even at 99% a long chain loses some tickets. Fewer steps and checks still pay."
              : "Errors multiply with each free step. Fix the steps you know, let code do what code can, and check the rest."}</p>
          </div>
        </>
      )}
      <p className="pg-note">Pure arithmetic with your numbers, no model is called. It assumes that errors are independent and that a found error gets one more try. A ticket that does not fit the flow counts as not right there.</p>
      <PgSources links={[
        { title: "an article on simple and dependable agents", href: "https://www.anthropic.com/engineering/building-effective-agents" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aiwa-s { display: grid; grid-template-columns: 180px minmax(0, 1fr) 46px; gap: 10px; align-items: center; font-size: .9rem; } .aiwa-s input { width: 100%; accent-color: var(--accent); } .aiwa-s b { font-family: var(--f-code); font-size: .8rem; text-align: right; }
.aiwa-nums { display: flex; flex-wrap: wrap; gap: 8px 18px; } .aiwa-n { display: grid; gap: 3px; font-size: .84rem; color: var(--ink-2); } .aiwa-n input { width: 100px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 8px; font: inherit; }
.aiwa-three { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
.aiwa-best { border-color: var(--accent); }
.aiwa-dots { display: grid; grid-template-columns: repeat(20, minmax(0, 1fr)); gap: 2px; } .aiwa-dots i { aspect-ratio: 1; background: var(--pain-bg); border: 1px solid var(--pain); transition: background .2s; } .aiwa-dots .ok { background: var(--accent); border-color: var(--accent); }
.aiwa-big { margin: 0; } .aiwa-big b { font-family: var(--f-code); font-size: 1.3rem; }
@media (max-width: 480px) { .aiwa-s { grid-template-columns: minmax(0, 1fr) 46px; gap: 2px 10px; } .aiwa-s span { grid-column: 1 / -1; } }
@media (prefers-reduced-motion: reduce) { .aiwa-dots i { transition: none; } }
`;
