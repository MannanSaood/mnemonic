"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FACTORS, GOALS, NAMES, STEPS, improved, init, largest, limit, step, sum, type Factor, type Times } from "./model";

type Guess = "100" | "150" | "191";
const ms = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 1 : 0 })} ms`;
const label = (f: Factor) => (f === 0 ? "gone" : f === 1 ? "as it is" : `${f}×`);

function Bar({ times, whole, name }: { times: Times; whole: number; name: string }) {
  return (
    <div className="perfam-bar">
      <span>{name}</span>
      <div role="img" aria-label={STEPS.map((s) => `${NAMES[s]} ${ms(times[s])}`).join(", ")}>
        {STEPS.map((s) => times[s] > 0 && <i key={s} className={s} style={{ width: `${(100 * times[s]) / whole}%` }} />)}
      </div>
      <b>{ms(sum(times))}</b>
    </div>
  );
}

export default function TimeBreakdownPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const after = improved(st.times, st.factors), before = sum(st.times), now = sum(after);
  const changed = STEPS.filter((s) => st.factors[s] !== 1), big = largest(after);

  return (
    <PgFrame title="Where is your effort worth it?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton onClick={() => dispatch({ type: "clear" })} disabled={!changed.length}>Undo all changes</PgButton>}>
      <PgPredict<Guess>
        question="A request takes 200 ms. Working out the prices takes 10 ms of it. You make that step 10 times faster. How long does the request take?"
        options={[{ value: "100", label: "About 100 ms" }, { value: "150", label: "About 150 ms" }, { value: "191", label: "191 ms" }]}
        value={guess} onChange={setGuess} revealed={st.goals.small} answer="191"
        explain="The step goes from 10 ms to 1 ms. The other 190 ms do not know about it."
      />

      <div className="pg-card">
        <Bar name="before" times={st.times} whole={Math.max(before, 1)} />
        <Bar name="after" times={after} whole={Math.max(before, 1)} />
      </div>

      <div className="perfam-steps">
        {STEPS.map((s) => (
          <div key={s} className={"perfam-step " + s}>
            <div className="perfam-head">
              <b>{NAMES[s]}</b>
              <label>ms <input type="number" min={0} inputMode="numeric" value={st.times[s]} aria-label={`Time to ${NAMES[s]} in ms`} onChange={(e) => dispatch({ type: "time", step: s, ms: Number(e.target.value) })} /></label>
              <small>{before ? Math.round((100 * st.times[s]) / before) : 0}% of the time, best total {ms(limit(st.times, s))}</small>
            </div>
            <PgChoice<string> label={`How much faster: ${NAMES[s]}`} value={`${st.factors[s]}`} onChange={(v) => dispatch({ type: "factor", step: s, factor: Number(v) as Factor })} options={FACTORS.map((f) => ({ value: `${f}`, label: label(f) }))} />
          </div>
        ))}
      </div>

      <dl className="pg-stats">
        <div><dt>Total now</dt><dd>{ms(now)}</dd></div>
        <div><dt>Time saved</dt><dd>{ms(before - now)}</dd></div>
        <div><dt>The whole is faster by</dt><dd>{now > 0 ? `${(before / now).toFixed(2)}×` : "no time left"}</dd></div>
        <div><dt>Largest step now</dt><dd>{now > 0 ? NAMES[big] : "none"}</dd></div>
      </dl>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="perfam-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {changed.length > 0 && before > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            You changed {changed.map((s) => `"${NAMES[s]}" (${Math.round((100 * st.times[s]) / before)}% of the time)`).join(" and ")}, and the request went from {ms(before)} to {ms(now)}.{" "}
            {changed.length === 1 ? `Even without that step it would take ${ms(limit(st.times, changed[0]))}. ` : ""}
            The share of a step limits what you can win there, so measure the shares first.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Brendan Gregg, CPU flame graphs", href: "https://www.brendangregg.com/FlameGraphs/cpuflamegraphs.html" },
        { title: "Brendan Gregg, The USE method", href: "https://www.brendangregg.com/usemethod.html" },
      ]} />

      <style>{`
        .perfam-bar { display: grid; grid-template-columns: 52px minmax(0, 1fr) 84px; gap: 8px; align-items: center; margin: 5px 0; font-size: .84rem; }
        .perfam-bar span { color: var(--ink-2); }
        .perfam-bar b { font-family: var(--f-code); text-align: right; font-weight: 500; }
        .perfam-bar div { display: flex; height: 24px; background: var(--bg); border: 1px solid var(--line); overflow: hidden; }
        .perfam-bar i { display: block; height: 100%; border-right: 1px solid var(--bg); transition: width .2s; }
        .perfam-bar .price { background: var(--pain); }
        .perfam-bar .stock { background: var(--good); }
        .perfam-bar .tax { background: var(--accent); }
        .perfam-bar .render { background: var(--ink-2); }
        .perfam-steps { display: grid; gap: 8px; }
        .perfam-step { border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; }
        .perfam-step.price { border-left-color: var(--pain); }
        .perfam-step.stock { border-left-color: var(--good); }
        .perfam-step.tax { border-left-color: var(--accent); }
        .perfam-step.render { border-left-color: var(--ink-2); }
        .perfam-head { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; font-size: .9rem; }
        .perfam-head input { width: 82px; min-height: 30px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font-family: var(--f-code); padding: 2px 6px; }
        .perfam-head small { color: var(--ink-2); }
        .perfam-goals { list-style: none !important; padding-left: 0 !important; }
        .perfam-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .perfam-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
