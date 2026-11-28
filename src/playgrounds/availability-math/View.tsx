"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, EXTRA, LEVELS, OWN, SPECS, TARGETS,
  allowedMinutes, challengeDone, evaluate, init, minutesText, nines, pctText, step,
  type Dep, type DepId, type Mode, type PartResult, type Result, type State,
} from "./model";

const lvl = (a: number) => `${+(a * 100).toFixed(2)}%`;
const share = (x: number, total: number) => (total > 0 ? Math.round((x / total) * 100) : 0);

function DepCard({ d, p, revealed, dispatch }: { d: Dep; p: PartResult; revealed: boolean; dispatch: (a: Parameters<typeof step>[1]) => void }) {
  const spec = SPECS[d.id];
  const removable = EXTRA.includes(d.id);
  return (
    <li className={"am-dep" + (d.mode === "fallback" ? " soft" : " hard")}>
      <div className="am-dep-head">
        <h4>{spec.name}</h4>
        <label className="am-sel">
          <span className="sr-only">{spec.name} availability</span>
          <select value={d.avail} onChange={(e) => dispatch({ type: "avail", id: d.id, avail: Number(e.target.value) })}>
            {LEVELS.map((l) => <option key={l} value={l}>{lvl(l)}</option>)}
          </select>
        </label>
      </div>
      <p className="am-call">checkout needs it to {spec.call}</p>
      {spec.fallback ? (
        <>
          <PgChoice<Mode> label={`${spec.name}: how checkout depends on it`} value={d.mode}
            onChange={(m) => dispatch({ type: "mode", id: d.id, mode: m })}
            options={[{ value: "hard", label: "Hard" }, { value: "fallback", label: "Fallback" }]} />
          {d.mode === "fallback" && <p className="am-fb">↳ on error or timeout: {spec.fallback}</p>}
        </>
      ) : (
        <p className="am-fb">Hard: no order without it.</p>
      )}
      {spec.copies && (
        <div className="am-copies">
          <span className="am-k">{spec.copies}</span>
          <button className="pg-btn" aria-label={`Remove a ${spec.name} copy`} disabled={d.copies <= 1}
            onClick={() => dispatch({ type: "copies", id: d.id, copies: d.copies - 1 })}>−</button>
          <span className={"am-stack" + (d.shared && d.copies > 1 ? " shared" : "")} aria-label={`${d.copies} ${spec.copies}`}>
            {Array.from({ length: d.copies }, (_, i) => <i key={i} />)}
          </span>
          <button className="pg-btn" aria-label={`Add a ${spec.name} copy`} disabled={d.copies >= 3}
            onClick={() => dispatch({ type: "copies", id: d.id, copies: d.copies + 1 })}>+</button>
          {d.copies > 1 && (
            <button className={"pg-btn am-toggle" + (d.shared ? " on" : "")} aria-pressed={d.shared} title={spec.shared}
              onClick={() => dispatch({ type: "shared", id: d.id })}>
              {d.shared ? "Shared failure domain" : "Independent"}
            </button>
          )}
        </div>
      )}
      {d.copies > 1 && <p className="am-fb">{d.shared ? `Shared: ${spec.shared}. Half of each copy's failures hit both.` : "Independent: different zones, power and deploys."}</p>}
      <p className="am-formula">{p.formula}</p>
      <p className={"am-cost" + (p.fail > 0.0001 ? " bad" : "")}>
        {revealed
          ? <>fails {minutesText(p.fail * 43200)} a month{p.degraded > 0 ? <>, degrades {minutesText(p.degraded * 43200)}</> : null}</>
          : "predict first to see minutes"}
      </p>
      {removable && <PgButton onClick={() => dispatch({ type: "remove", id: d.id })}>Remove</PgButton>}
    </li>
  );
}

function Breakdown({ r }: { r: Result }) {
  const total = r.parts.reduce((s, p) => s + p.fail, 0);
  const shown = r.parts.filter((p) => p.fail > 1e-7);
  return (
    <div className="am-break">
      <span className="label">Where the failed minutes come from</span>
      <div className="am-bar" role="img" aria-label={shown.map((p) => `${p.name} ${share(p.fail, total)}%`).join(", ")}>
        {shown.map((p, i) => (
          <i key={p.id} className={"t" + (i % 4)} style={{ width: `${(p.fail / total) * 100}%` }} title={`${p.name}: ${share(p.fail, total)}%`} />
        ))}
      </div>
      <ul className="am-legend">
        {shown.map((p, i) => <li key={p.id}><i className={"t" + (i % 4)} />{p.name} {share(p.fail, total)}%</li>)}
      </ul>
    </div>
  );
}

function Budget({ r, target }: { r: Result; target: number }) {
  const max = Math.max(r.downMin, r.budgetMin) * 1.15;
  return (
    <div className="am-budget">
      <div className="am-track" role="img"
        aria-label={`${minutesText(r.downMin)} of failures against ${minutesText(r.budgetMin)} allowed by ${lvl(target)}`}>
        <i className={r.meets ? "ok" : "over"} style={{ width: `${(r.downMin / max) * 100}%` }} />
        <b style={{ left: `${(r.budgetMin / max) * 100}%` }} />
      </div>
      <p className="am-k">bar: failed minutes · line: what {lvl(target)} allows ({minutesText(r.budgetMin)})</p>
    </div>
  );
}

function takeaway(st: State, r: Result): string {
  const sharedDep = st.deps.find((d) => d.copies > 1 && d.shared);
  if (sharedDep) {
    const one = evaluate({ ...st, deps: st.deps.map((d) => (d.id === sharedDep.id ? { ...d, copies: 1, shared: false } : d)) });
    const indep = evaluate({ ...st, deps: st.deps.map((d) => (d.id === sharedDep.id ? { ...d, shared: false } : d)) });
    const name = SPECS[sharedDep.id].name.toLowerCase();
    return `Your ${name} copies share a failure domain, so the extra copies buy ${minutesText(one.downMin - r.downMin)} a month instead of the ${minutesText(one.downMin - indep.downMin)} they would buy if they failed independently. The formula 1 − (1 − a)ⁿ assumes independence; a shared zone, a shared config push or a shared bug takes every copy down together.`;
  }
  if (!st.timeouts && st.deps.some((d) => d.mode === "fallback"))
    return "Without timeouts, half of each fallback's failures are hangs, and a hung call never reaches its fallback: the client gives up first. A fallback only works if the caller stops waiting.";
  if (st.target === 0.9999 && !r.meets && r.availability >= 0.9994)
    return `Every dependency is off the critical path or doubled, and you still miss 99.99%: checkout's own code and deploys are ${lvl(OWN)}, and a bad build reaches every instance at once. A service cannot be more available than its own critical path, and that path includes itself.`;
  const soft = st.deps.filter((d) => d.mode === "fallback").map((d) => SPECS[d.id].name.toLowerCase());
  const doubled = st.deps.filter((d) => d.copies > 1).map((d) => SPECS[d.id].name.toLowerCase());
  if (r.meets && (soft.length || doubled.length)) {
    const how = [soft.length ? `took ${soft.join(", ")} off the critical path` : "", doubled.length ? `gave ${doubled.join(" and ")} an independent second copy` : ""].filter(Boolean).join(" and ");
    return `You met ${lvl(st.target)} without making any service more reliable. You ${how}. Each hard dependency multiplies in; each one you take off the path stops counting.`;
  }
  const total = r.parts.reduce((s, p) => s + p.fail, 0);
  return `Hard dependencies multiply, so the path is worse than its worst part. The biggest share is ${r.worst.name.toLowerCase()}, ${share(r.worst.fail, total)}% of the failed minutes. Give it a fallback or a second copy and watch the total.`;
}

export default function AvailabilityMathPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const r = evaluate(st);
  const revealed = st.prediction !== null;
  const missing = EXTRA.filter((x) => !st.deps.some((d) => d.id === x));
  const softN = st.deps.filter((d) => d.mode === "fallback").length;

  return (
    <PgFrame title="Build a checkout request path" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={reduced ? "am still" : "am"}>
        <PgPredict
          question="Checkout's own code is 99.95% available. It needs five services: four at 99.9% or better and recommendations at 99.5%. How long is checkout down in a 30-day month?"
          options={[
            { value: "weakest", label: "About 3.6 hours, like its weakest part" },
            { value: "product", label: "About 6 hours" },
            { value: "typical", label: "About 43 minutes, like a typical part" },
          ]}
          value={st.prediction}
          onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={revealed}
          answer="product"
          explain={<>About 6 hours 11 minutes. Every part must work, so the availabilities multiply: 0.9995 × 0.9999 × 0.999 × 0.995 × 0.999 × 0.999 ≈ 99.14%. The failures add up instead of hiding behind the worst one. Now change the shape of the path below.</>}
        />

        <div className="pg-card">
          <span className="label">The request path · every hard part must answer</span>
          <div className="am-flow" aria-hidden="true">
            <span>Shopper</span><em>→</em><span className="am-own">Checkout · own code {lvl(OWN)}</span><em>→</em><span>{st.deps.length} services</span>
          </div>
          <ul className="am-deps">
            {st.deps.map((d) => (
              <DepCard key={d.id} d={d} p={r.parts.find((p) => p.id === d.id)!} revealed={revealed} dispatch={dispatch} />
            ))}
          </ul>
          <div className="pg-actions">
            {missing.map((id) => (
              <PgButton key={id} onClick={() => dispatch({ type: "add", id: id as DepId })}>+ {SPECS[id].name} ({lvl(SPECS[id].avail)})</PgButton>
            ))}
            <button className={"pg-btn am-toggle" + (st.timeouts ? " on" : "")} aria-pressed={st.timeouts} onClick={() => dispatch({ type: "timeouts" })}>
              Fallback timeouts: {st.timeouts ? "on" : "off"}
            </button>
          </div>
        </div>

        <div className="pg-card">
          <span className="label">What the shopper sees · 30-day window</span>
          <div className="am-target">
            <span className="am-k">Target</span>
            <PgChoice<string> label="Availability target" value={String(st.target)}
              onChange={(v) => dispatch({ type: "target", target: Number(v) })}
              options={TARGETS.map((t) => ({ value: String(t), label: lvl(t) }))} />
          </div>
          {revealed ? (
            <>
              <dl className="pg-stats">
                <div className={r.meets ? "" : "bad"}><dt>Availability</dt><dd>{pctText(r.availability)}</dd></div>
                <div><dt>Nines</dt><dd>{nines(r.availability).toFixed(1)}</dd></div>
                <div className={r.meets ? "" : "bad"}><dt>Failed / month</dt><dd>{minutesText(r.downMin)}</dd></div>
                <div><dt>Degraded / month</dt><dd>{r.degradedMin > 0.01 ? minutesText(r.degradedMin) : "none"}</dd></div>
              </dl>
              <Budget r={r} target={st.target} />
              <Breakdown r={r} />
            </>
          ) : (
            <p className="pg-empty">Make a prediction above to see the totals.</p>
          )}
        </div>

        {revealed && (
          <div className="pg-result" aria-live="polite">
            <span className="label">Your path, in numbers</span>
            <p>
              {r.hard} part{r.hard === 1 ? "" : "s"} on the critical path (checkout included){softN ? `, ${softN} behind a fallback` : ""}.
              Checkout answers {pctText(r.availability)} of requests: about {minutesText(r.downMin)} of failures per 30 days
              {r.degradedMin > 0.01 ? `, plus ${minutesText(r.degradedMin)} of degraded answers` : ""}.
              The {lvl(st.target)} target allows {minutesText(allowedMinutes(st.target))}, so you are {r.meets ? `inside it by ${minutesText(r.budgetMin - r.downMin)}` : `over it by ${minutesText(r.downMin - r.budgetMin)}`}.
            </p>
            <p className="pg-takeaway">{takeaway(st, r)}</p>
          </div>
        )}

        <div className="pg-card">
          <span className="label">Challenges</span>
          <ol className="am-ch">
            {CHALLENGES.map((c) => {
              const done = challengeDone(st, c.id);
              return <li key={c.id} className={done ? "done" : ""}>{done ? "✓ " : ""}{c.text}</li>;
            })}
          </ol>
        </div>

        <PgSources links={[
          { title: "The Calculus of Service Availability (ACM Queue)", href: "https://queue.acm.org/detail.cfm?id=3096459" },
          { title: "AWS on availability with dependencies", href: "https://docs.aws.amazon.com/whitepapers/latest/availability-and-beyond-improving-resilience/availability-with-dependencies.html" },
          { title: "the series/parallel availability architecture explorer", href: "https://dmccreary.github.io/atam/sims/availability-architecture-explorer/" },
        ]} />
      </div>
    </PgFrame>
  );
}

const CSS = `
.am { display: grid; gap: 12px; }
.am .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.am-k { font-family: var(--f-code); font-size: .62rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.am-flow { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; letter-spacing: .05em; }
.am-flow span { border: 1px solid var(--line); background: var(--surface); padding: 3px 6px; }
.am-flow .am-own { border-color: var(--ink-2); }
.am-flow em { font-style: normal; color: var(--ink-2); }
.am-deps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; }
.am-dep { border: 1px solid var(--line); border-left: 4px solid var(--pain); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.am-dep.soft { border-left-style: dashed; border-left-color: var(--good); }
.am-dep-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.am-dep h4 { margin: 0; font-family: var(--f-code); font-size: .74rem; letter-spacing: .06em; text-transform: uppercase; }
.am-sel select { font: inherit; font-family: var(--f-code); font-size: .8rem; background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 0; padding: 2px 4px; }
.am-call, .am-fb { margin: 0; font-size: .85rem; color: var(--ink-2); }
.am-copies { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.am-copies .pg-btn { min-width: 30px; }
.am-stack { display: inline-flex; gap: 3px; padding: 3px; border: 1px dashed transparent; }
.am-stack.shared { border-color: var(--pain); background: var(--pain-bg); }
.am-stack i { width: 14px; height: 18px; background: var(--accent); display: block; }
.am-toggle.on { background: var(--hl); border-color: var(--accent); }
.am-formula { margin: 0; font-family: var(--f-code); font-size: .74rem; color: var(--ink); overflow-wrap: anywhere; }
.am-cost { margin: 0; font-family: var(--f-code); font-size: .74rem; color: var(--good); }
.am-cost.bad { color: var(--pain); }
.am-target { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.am-budget { display: grid; gap: 4px; }
.am-track { position: relative; height: 16px; border: 1px solid var(--line); background: var(--surface); }
.am-track i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--good); transition: width .35s var(--ease); }
.am-track i.over { background: var(--pain); }
.am-track b { position: absolute; top: -4px; bottom: -4px; width: 2px; background: var(--ink); transition: left .35s var(--ease); }
.am-break { display: grid; gap: 4px; }
.am-bar { display: flex; height: 14px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.am-bar i { display: block; height: 100%; transition: width .35s var(--ease); }
.am .t0 { background: var(--pain); } .am .t1 { background: var(--accent); } .am .t2 { background: var(--ink-2); } .am .t3 { background: var(--good); }
.am-legend { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 2px 12px; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
.am-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; }
.am-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.am-ch li.done { color: var(--good); }
.am.still .am-track i, .am.still .am-track b, .am.still .am-bar i { transition: none; }
@media (prefers-reduced-motion: reduce) { .am-track i, .am-track b, .am-bar i { transition: none; } }
@media (max-width: 420px) { .am-deps { grid-template-columns: 1fr; } }
`;
