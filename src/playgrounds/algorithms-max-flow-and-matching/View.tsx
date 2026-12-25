"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PEOPLE, ROOM, SHIFTS, canOf, init, load, openShifts, step, summary, type Action, type Prediction, type State } from "./model";

const W = 340, ROW = 44, LX = 74, RX = 236;
const sy = (s: number) => ROW * s + ROW / 2, py = (p: number) => ROW * (p * 1.5 + 0.75) + ROW / 2 - 10;

export default function LastShiftPlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const can = canOf(st.strict), open = openShifts(st), text = summary(st), changed = new Set(st.chain?.map((l) => l.shift));
  return (
    <PgFrame title="The last shift" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="Five of six on-call shifts have somebody. Only Ana can take Saturday, and she has no room left. Can the week still be filled?"
        options={[{ value: "no", label: "No, Ana is full" }, { value: "restart", label: "Only by planning it again" }, { value: "chain", label: "Yes, by moving a few shifts" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="chain"
        explain="Ana gives one of her shifts to Cy, and Cy gives one to Bo, who has room. The rest of the plan stays."
      />
      <div className="pg-card">
        <span className="label">On-call week · lines show who can take a shift</span>
        <div className="almfm-net" style={{ aspectRatio: `${W} / ${ROW * 6}` }}>
          <svg viewBox={`0 0 ${W} ${ROW * 6}`} aria-hidden="true">
            {can.flatMap((people, s) => people.map((p) => (
              <line key={`${s}-${p}`} x1={LX} y1={sy(s)} x2={RX} y2={py(p)} className={st.who[s] === p ? (changed.has(s) ? "on new" : "on") : st.picked === s ? "may" : ""} />
            )))}
          </svg>
          {SHIFTS.map((name, s) => (
            <button key={name} className={"almfm-shift" + (st.who[s] === null ? " open" : "") + (st.stuck?.shifts.includes(s) ? " stuck" : "")} aria-pressed={st.picked === s}
              aria-label={`${name}, ${st.who[s] === null ? "open" : `held by ${PEOPLE[st.who[s]!]}`}`} style={{ top: `${(100 * s) / 6}%` }} onClick={() => dispatch({ type: "shift", s })}>{name}</button>
          ))}
          {PEOPLE.map((name, p) => (
            <button key={name} className={"almfm-person" + (load(st.who, p) >= ROOM[p] ? " full" : "") + (st.stuck?.people.includes(p) ? " stuck" : "")} style={{ top: `${(100 * (py(p) - 21)) / (ROW * 6)}%` }}
              onClick={() => dispatch({ type: "person", p })}><b>{name}</b> {load(st.who, p)} of {ROOM[p]}</button>
          ))}
        </div>
        <p className="almfm-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton primary={open.length > 0} disabled={!open.length} onClick={() => dispatch({ type: "chain" })}>Search for a chain</PgButton>
          <PgButton onClick={() => dispatch({ type: "strict" })}>{st.strict ? "Let Bo take Thursday again" : "Only Cy can take Thursday"}</PgButton>
        </div>
        <dl className="pg-stats almfm-stats">
          <div className={open.length ? "bad" : ""}><dt>Open shifts</dt><dd>{open.length ? open.map((s) => SHIFTS[s]).join(", ") : "none"}</dd></div>
          <div><dt>Changes so far</dt><dd>{st.moves}</dd></div>
        </dl>
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your week</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "iFlow, a max-flow and min-cut visualizer", href: "https://arxiv.org/html/2411.10484v1" },
        { title: "the Ford-Fulkerson applet of TU München", href: "https://algorithms.discrete.ma.tum.de/graph-algorithms/flow-ford-fulkerson/index_en.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.almfm-net { position: relative; width: 100%; max-width: 440px; margin: 0 auto; }
.almfm-net svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.almfm-net line { stroke: var(--line); stroke-width: 1.5; } .almfm-net line.may { stroke: var(--accent); stroke-width: 2; stroke-dasharray: 4 3; }
.almfm-net line.on { stroke: var(--ink); stroke-width: 3; } .almfm-net line.new { stroke: var(--good); stroke-width: 4; }
.almfm-net button { position: absolute; border: 1px solid var(--line); background: var(--surface); padding: 2px 4px; min-height: 34px; font-size: .86rem; }
.almfm-shift { left: 0; width: 21.5%; margin-top: 1%; } .almfm-person { right: 0; width: 30%; }
.almfm-net .open { border: 2px dashed var(--pain); color: var(--pain); } .almfm-net .full { background: var(--surface-2); }
.almfm-net .stuck { background: var(--pain-bg); border-color: var(--pain); } .almfm-shift[aria-pressed="true"] { border: 2px solid var(--accent); }
.almfm-note { margin: 0; font-size: .95rem; min-height: 2.9em; } .almfm-stats { grid-template-columns: 1fr 1fr; }
`;
