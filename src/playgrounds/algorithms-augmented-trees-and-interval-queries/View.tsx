"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { REQUESTS, WINDOWS, hour, init, nodes, overlaps, parentOf, span, step, summary, type Action, type Mode, type Node, type Prediction, type State } from "./model";

const ROW = 58, H = ROW * 4;
/** Centre of a node in percent of the width. The bottom row has eight places. */
const cx = (n: Node) => { const row = nodes.filter((m) => m.depth === n.depth).sort((a, b) => a.i - b.i); return (100 * (row.findIndex((m) => m.i === n.i) + 0.5)) / row.length; };

export default function IsTheSlotFreePlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const q = REQUESTS[st.request], text = summary(st);
  return (
    <PgFrame title="Is the slot free?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="Fifteen maintenance windows are sorted by start time in a tree. A request asks for 14:00 to 16:00. You see all start times and no end times. How many windows must you open to be sure that the slot is free?"
        options={[{ value: "few", label: "3 or 4, one per level" }, { value: "half", label: "About half" }, { value: "most", label: "Almost all of them" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.result !== null && (st.result.good || st.mode === "latest")}
        answer="most"
        explain="It takes 14. Any window that starts before 16:00 may still be running at 14:00, however early it began. The order by start says nothing about the ends."
      />
      <div className="pg-card">
        <span className="label">Can this request go in?</span>
        <PgChoice label="Request" value={String(st.request)} options={REQUESTS.map((r, i) => ({ value: String(i), label: span(r) }))} onChange={(r) => dispatch({ type: "request", r: Number(r) })} />
        <span className="label">A closed window shows</span>
        <PgChoice<Mode> label="What a closed window shows" value={st.mode} options={[{ value: "start", label: "its start" }, { value: "latest", label: "its start and the latest end in its branch" }]} onChange={(mode) => dispatch({ type: "mode", mode })} />
      </div>
      <div className="pg-card">
        <span className="label">Click to open, from the top</span>
        <div className="alait-tree" style={{ height: H }}>
          <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-hidden="true">
            {nodes.map((n) => { const p = parentOf(n.i); return p && <line key={n.i} x1={cx(p)} y1={p.depth * ROW + 24} x2={cx(n)} y2={n.depth * ROW + 8} />; })}
          </svg>
          {nodes.map((n) => {
            const w = WINDOWS[n.i], open = st.opened.includes(n.i), p = parentOf(n.i), can = !st.result && (!p || st.opened.includes(p.i));
            return (
              <button key={n.i} disabled={open || !can} className={open ? (overlaps(w, q) ? "open hit" : "open") : ""} style={{ left: `${cx(n)}%`, top: n.depth * ROW }}
                aria-label={`Window from ${hour(w.start)}${open ? ` to ${hour(w.end)}, ${w.name}` : st.mode === "latest" ? `, closed, latest end in this branch ${hour(n.latest)}` : ", closed"}`} onClick={() => dispatch({ type: "open", i: n.i })}>
                <b>{open ? `${w.start}–${w.end}` : `${w.start}–?`}</b>{st.mode === "latest" && <span>max {n.latest}</span>}
              </button>
            );
          })}
        </div>
        <div className="alait-line" role="img" aria-label={`Timeline of 24 hours with the request ${span(q)} and the ${st.opened.length} windows you opened`}>
          <i className="ask" style={{ left: `${(100 * q.start) / 24}%`, width: `${(100 * (q.end - q.start)) / 24}%` }} />
          {st.opened.map((i) => <i key={i} className={overlaps(WINDOWS[i], q) ? "hit" : ""} style={{ left: `${(100 * WINDOWS[i].start) / 24}%`, width: `${(100 * (WINDOWS[i].end - WINDOWS[i].start)) / 24}%` }} />)}
        </div>
        <p className="pg-note">The bar is the day from 0 to 24. The tall part is the request, and the others are the windows you opened.</p>
        <div className="pg-actions">
          <PgButton primary disabled={!!st.result} onClick={() => dispatch({ type: "answer", free: true })}>It is free</PgButton>
          <PgButton primary disabled={!!st.result} onClick={() => dispatch({ type: "answer", free: false })}>It clashes</PgButton>
          <PgButton onClick={() => dispatch({ type: "tree" })}>Let the tree search</PgButton>
          {st.result && <PgButton onClick={() => dispatch({ type: "mode", mode: st.mode })}>Close all</PgButton>}
        </div>
        <p className="alait-say" aria-live="polite">Opened: <b>{st.opened.length} of {WINDOWS.length}</b>. {st.result?.text}</p>
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your search</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "the interval tree visualizer by ravensmove", href: "https://ravensmove.com/tools/interval-tree-visualizer" },
        { title: "the interval tree page of AUT", href: "https://cerv.aut.ac.nz/wp-content/uploads/2025/08/IntervalTrees.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.alait-tree { position: relative; width: 100%; max-width: 640px; margin: 0 auto; }
.alait-tree svg { position: absolute; inset: 0; width: 100%; height: 100%; } .alait-tree line { stroke: var(--line); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.alait-tree button { position: absolute; transform: translateX(-50%); width: 12%; min-width: 36px; height: 40px; padding: 0; border: 1px solid var(--line); background: var(--surface); display: grid; align-content: center; justify-items: center; line-height: 1.15; }
.alait-tree button b { font-family: var(--f-code); font-size: .68rem; } .alait-tree button span { font-family: var(--f-code); font-size: .56rem; color: var(--ink-2); }
.alait-tree button:not(:disabled) { border-color: var(--accent); } .alait-tree button:disabled:not(.open) { opacity: .6; }
.alait-tree .open { background: var(--surface-2); border-color: var(--ink-2); } .alait-tree .hit { background: var(--pain-bg); border-color: var(--pain); }
.alait-line { position: relative; height: 30px; border: 1px solid var(--line); background: var(--surface); }
.alait-line i { position: absolute; bottom: 0; height: 45%; background: var(--ink-2); opacity: .55; } .alait-line .ask { height: 100%; background: var(--accent); opacity: .3; } .alait-line .hit { background: var(--pain); opacity: .9; }
.alait-say { margin: 0; font-size: .95rem; min-height: 2.9em; }
`;
