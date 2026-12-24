"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUILDS, CHALLENGES, EVENTS, MAX_ATTEMPTS, NOISE, STICKY, chance, failChance, falseRed, init, inEvent, markedSum, marksRight, outcomes, step,
  type EventId, type State,
} from "./model";

/** 2.7% · 0.0025% · 63% */
function pct(x: number): string {
  const v = x * 100;
  return `${v >= 99.95 && v < 100 ? ">99.9" : v === 0 ? "0" : v >= 10 ? Number(v.toFixed(1)) : v >= 0.01 ? Number(v.toPrecision(2)) : v >= 1e-6 ? Number(v.toPrecision(2)).toFixed(6).replace(/0+$/, "") : "<0.000001"}%`;
}
const spell = (id: string) => [...id].map((c) => (c === "F" ? "fail" : "pass")).join(", ");

function Tree({ st, onMark }: { st: State; onMark: (id: string) => void }) {
  const leaves = outcomes(st);
  return (
    <ol className="mps-tree">
      {leaves.map((o) => {
        const on = st.marks.includes(o.id), n = st.sim?.[o.id];
        const wrong = st.summed && on !== inEvent(st.event, o.id);
        const factors = [...o.id].map((c, i) => { const f = failChance(st, i); return Number((c === "F" ? f : 1 - f).toFixed(2)); });
        return (
          <li key={o.id}>
            <button className={"mps-leaf" + (on ? " on" : "") + (wrong ? " wrong" : "")} aria-pressed={on} onClick={() => onMark(o.id)}
              aria-label={`Outcome ${spell(o.id)}. Build ${o.id.includes("P") ? "green" : "red"}.${on ? ` Marked, chance ${pct(o.p)}.` : ""}`}>
              <span className="mps-path">{[...o.id].map((c, i) => <i key={i} className={c}>{c === "F" ? "fail" : "pass"}</i>)}</span>
              <span className={"mps-build " + (o.id.includes("P") ? "g" : "r")}>{o.id.includes("P") ? "green" : "red"}</span>
              <span className="mps-math">{on || st.summed ? <>{factors.join(" × ")} = <b>{pct(o.p)}</b></> : "click to mark"}</span>
              {n !== undefined && <span className="mps-sim"><span className="mps-bar"><i style={{ width: `${(n / BUILDS) * 100}%` }} /></span>{n.toLocaleString("en")} builds</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Result({ st }: { st: State }) {
  const red = chance(st, "red"), hidden = chance(st, "hidden"), ev = EVENTS.find((e) => e.id === st.event)!;
  const ran = st.sim ? Object.entries(st.sim).filter(([id]) => inEvent(st.event, id)).reduce((t, [, n]) => t + n, 0) : null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your outcomes say</span>
      {!st.summed ? <p>Mark the outcomes where {ev.text}. Then add them up.</p>
        : marksRight(st) ? <p>“{ev.label}” has a chance of {pct(markedSum(st))}.{ran !== null ? ` In ${BUILDS.toLocaleString("en")} simulated builds it happened ${ran.toLocaleString("en")} times.` : ""} Treating the {outcomes(st).length} outcomes as equally likely would have said {pct(st.marks.length / outcomes(st).length)}.</p>
        : <p>Those outcomes add up to {pct(markedSum(st))}, but they are not the event. You want the ones where {ev.text}.</p>}
      {st.revealed && <p className="pg-takeaway">With {st.attempts} attempt{st.attempts === 1 ? "" : "s"}, a bug that fails {pct(st.p)} of runs turns {pct(red)} of builds red and is hidden in {pct(hidden)}. A runner that also reports “failed, then passed” shows it in {pct(red + hidden)}, whatever the number of retries. List the outcomes, mark, multiply, add. Guess last.</p>}
    </div>
  );
}

export default function ProbabilityPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  return (
    <PgFrame title="Draw the outcomes of a retried test" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A race bug makes one test fail in 30% of runs. CI gives the test 3 attempts and goes green if any of them passes. How often does the bug turn the build red?"
        options={[{ value: "90", label: "About 90%" }, { value: "30", label: "About 30%" }, { value: "3", label: "About 3%" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="3"
        explain={<>2.7%. Red needs three failures in a row, and that is one path: 0.3 × 0.3 × 0.3. Extra attempts are extra chances to pass, and only one pass is needed.</>}
      />

      <div className="pg-card">
        <span className="label">1 · The outcomes. CI stops at the first pass</span>
        <span className="label">2 · Choose an event, then click its outcomes</span>
        <PgChoice<EventId> label="Event" value={st.event} onChange={(v) => dispatch({ type: "event", event: v })} options={EVENTS.map((e) => ({ value: e.id, label: e.label, note: e.text }))} />
        <Tree st={st} onMark={(id) => dispatch({ type: "mark", id })} />
        <span className="label">3 · Multiply along each path &nbsp; 4 · Add up the marked ones</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "sum" })} disabled={!st.marks.length || st.summed}>Add them up</PgButton>
          <PgButton onClick={() => dispatch({ type: "simulate" })}>Run {BUILDS.toLocaleString("en")} builds</PgButton>
        </div>
      </div>

      <Result st={st} />

      <div className="pg-sides">
        <div className="pg-side">
          <span className="label">Change the experiment</span>
          <label className="mps-range"><span className="label">One attempt fails · {pct(st.p)}</span>
            <input type="range" min={0.05} max={0.95} step={0.05} value={st.p} onChange={(e) => dispatch({ type: "p", p: Number(e.target.value) })} /></label>
          <PgChoice<string> label="Attempts" value={String(st.attempts)} onChange={(v) => dispatch({ type: "attempts", attempts: Number(v) })}
            options={Array.from({ length: MAX_ATTEMPTS }, (_, i) => ({ value: String(i + 1), label: `${i + 1}${i ? "" : " attempt"}` }))} />
          <label className="mps-check"><input type="checkbox" checked={st.sticky} onChange={() => dispatch({ type: "sticky" })} /> Break it: failures stick. After one failure on this machine, the next attempt fails {STICKY * 100}% of the time</label>
        </div>
        <div className="pg-side">
          <span className="label">Why teams retry: healthy code, noisy tests</span>
          <label className="mps-range"><span className="label">{st.tests} tests, each failing {NOISE * 100}% by noise</span>
            <input type="range" min={10} max={2000} step={10} value={st.tests} onChange={(e) => dispatch({ type: "tests", tests: Number(e.target.value) })} /></label>
          <table className="mps-table">
            <thead><tr><th>Attempts</th><th>False red build</th><th>Bug turns it red</th></tr></thead>
            <tbody>{Array.from({ length: MAX_ATTEMPTS }, (_, i) => i + 1).map((k) => (
              <tr key={k} className={k === st.attempts ? "on" : ""}><td>{k}</td><td>{pct(falseRed(st.tests, k))}</td><td>{st.revealed ? pct(chance({ ...st, attempts: k }, "red")) : "?"}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mps-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Seeing Theory", href: "https://seeing-theory.brown.edu/compound-probability/index.html" },
        { title: "Albert's probability simulator", href: "https://www.albert.io/blog/probability-simulator/" },
        { title: "Lehman, Leighton and Meyer, Mathematics for Computer Science", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-spring-2015/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mps-tree { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.mps-leaf { width: 100%; display: grid; grid-template-columns: minmax(0, 1.4fr) 4em minmax(0, 1.4fr); gap: 4px 10px; align-items: center; text-align: left; padding: 7px 9px; border: 1px solid var(--line); border-left-width: 3px; background: var(--surface); color: var(--ink); font-size: .8rem; }
.mps-leaf.on { border-color: var(--accent); }
.mps-leaf.wrong { border-color: var(--pain); border-style: dashed; }
.mps-path { display: flex; flex-wrap: wrap; gap: 4px; }
.mps-path i { font-style: normal; font-family: var(--f-code); font-size: .68rem; padding: 1px 6px; border: 1px solid var(--line); }
.mps-path i.F { color: var(--pain); border-color: var(--pain); }
.mps-path i.P { color: var(--good); border-color: var(--good); }
.mps-build { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; }
.mps-build.g { color: var(--good); } .mps-build.r { color: var(--pain); }
.mps-math { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); }
.mps-math b { color: var(--ink); }
.mps-sim { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) 7.5em; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.mps-bar { height: 5px; background: var(--grid); display: block; }
.mps-bar i { display: block; height: 100%; background: var(--accent); }
.mps-range { display: grid; gap: 2px; }
.mps-range input { width: 100%; accent-color: var(--accent); }
.mps-check { font-size: .86rem; line-height: 1.4; }
.mps-check input { accent-color: var(--accent); }
.mps-table { width: 100%; border-collapse: collapse; font-size: .8rem; font-variant-numeric: tabular-nums; }
.mps-table th, .mps-table td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--line); }
.mps-table tr.on td { color: var(--accent); font-weight: 600; }
.mps-list { list-style: none; padding-left: 0 !important; }
.mps-list li.got { color: var(--good); }
@media (max-width: 560px) { .mps-leaf { grid-template-columns: minmax(0, 1fr) auto; } .mps-math { grid-column: 1 / -1; } }
`;
