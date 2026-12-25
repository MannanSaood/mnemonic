"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CORES, LEVELS, SHOWN, WORK, busy, init, levelTime, seconds, span, step, summary, time, times, type Action, type Cores, type Prediction, type State } from "./model";

export default function TheLastJoinPlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const text = summary(st), total = time(st, st.cores);
  const levels = st.split.map((split, k) => ({ k, split, t: levelTime(k, st.cores, split) }));
  const rest = total - levels.reduce((s, l) => s + l.t, 0), top = Math.max(rest, ...levels.map((l) => l.t));
  return (
    <PgFrame title="The last join" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A sort halves 67 million rows again and again, and different cores sort the pieces. Two sorted pieces are always merged by one core. On one core the sort takes 17.4 s. How long does it take on 64?"
        options={[{ value: "full", label: "About 0.3 s" }, { value: "half", label: "About 0.6 s" }, { value: "tenth", label: "About 1.5 s" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="tenth"
        explain="1.5 s, about 11 times faster and not 64. The last merge goes through all rows on one core, and the merges just before it leave most cores idle too."
      />
      <div className="pg-card">
        <span className="label">Cores</span>
        <PgChoice label="Cores" value={String(st.cores)} options={CORES.map((c) => ({ value: String(c), label: String(c) }))} onChange={(c) => dispatch({ type: "cores", cores: Number(c) as Cores })} />
        <span className="label">Time for each level of merges, the last one on top</span>
        <ul className="alpws-levels">
          {levels.map(({ k, split, t }) => (
            <li key={k}>
              <span>{2 ** k} {k === 0 ? "merge" : "merges"}</span>
              <span className="track"><i className={split ? "split" : ""} style={{ width: `${Math.max(0.6, (100 * t) / top)}%` }} /></span>
              <b>{seconds(t)}</b>
              <button className="pg-btn" aria-pressed={split} onClick={() => dispatch({ type: "split", level: k })}>{split ? "split" : "split it"}</button>
              <small>{busy(k, st)} of {st.cores} {st.cores === 1 ? "core" : "cores"} busy</small>
            </li>
          ))}
          <li><span>{LEVELS - SHOWN} more</span><span className="track"><i className="split" style={{ width: `${Math.max(0.6, (100 * rest) / top)}%` }} /></span><b>{seconds(rest)}</b><span /><small>all cores busy, each with its own merges</small></li>
        </ul>
        <dl className="pg-stats alpws-stats">
          <div><dt>Whole sort</dt><dd>{seconds(total)}</dd></div>
          <div className={st.cores > 1 && WORK / total < st.cores / 2 ? "bad" : ""}><dt>Faster than one core</dt><dd>{times(WORK / total)}</dd></div>
          <div><dt>With endless cores</dt><dd>{times(WORK / span(st))}</dd></div>
        </dl>
        <p className="pg-note">A split merge is cut into one part per core. Each core merges its own part. Prices for this exercise: 10 ns per row and level, and starting a task is free.</p>
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your machine</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[{ title: "DAGViz, which draws the tasks of parallel programs", href: "https://research.chalmers.se/publication/?id=230200" }]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.alpws-levels { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.alpws-levels li { display: grid; grid-template-columns: 5.4em minmax(0, 1fr) 3.8em 5em; gap: 0 8px; align-items: center; font-size: .86rem; }
.alpws-levels small { grid-column: 2 / -1; color: var(--ink-2); } .alpws-levels .pg-btn { padding: 2px 6px; font-size: .78rem; } .alpws-levels .pg-btn[aria-pressed="true"] { background: var(--good-bg); border-color: var(--good); }
.alpws-levels .track { height: 18px; border: 1px solid var(--line); background: var(--surface); } .alpws-levels i { display: block; height: 100%; background: var(--pain); transition: width .25s var(--ease); } .alpws-levels i.split { background: var(--good); }
.alpws-levels b { text-align: right; } .alpws-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
@media (prefers-reduced-motion: reduce) { .alpws-levels i { transition: none; } }
`;
