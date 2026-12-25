"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COUNT, SIZES, WAYS, bytes, init, ms, num, parts, price, step, summary, target, type Action, type Prediction, type Size, type State, type Ways } from "./model";

export default function HowWideIsANodePlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const text = summary(st), t = target(st), top = Math.max(...st.priced.map((n) => price(n).us), 1);
  return (
    <PgFrame title="How wide is a node?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="An index holds a billion order numbers on an SSD. With one key in each node, a lookup reads 30 nodes. How many does it read with about 1,000 keys in each node?"
        options={[{ value: "three", label: "3" }, { value: "ten", label: "About 10" }, { value: "thirty", label: "Still about 30" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.priced.length > 0}
        answer="three"
        explain="Each read leaves a thousandth of the keys. After three reads, 1,000 × 1,000 × 1,000 is down to one."
      />
      <div className="pg-card">
        <span className="label">Find order {t} among {num(COUNT)}</span>
        <PgChoice label="Ways per node" value={String(st.ways)} options={WAYS.map((w) => ({ value: String(w), label: `${w} ways` }))} onChange={(w) => dispatch({ type: "ways", ways: Number(w) as Ways })} />
        <p className="pg-note">Each node splits what is left into parts. Click the part that contains {t}. Opening the next node is one more read from disk.</p>
        <div className="albt-node" aria-label="The open node">
          {st.found ? <b className="albt-hit">Order {t} found</b> : parts(st).map((p) => (
            <button key={p.from} className="pg-btn" aria-label={p.to - p.from === 1 ? `order ${p.from}` : `${p.from} to ${p.to - 1}`} onClick={() => dispatch({ type: "part", from: p.from })}>
              {p.to - p.from === 1 ? p.from : `${p.from}–${p.to - 1}`}
            </button>
          ))}
        </div>
        <p className="albt-say" aria-live="polite">Nodes read: <b>{st.reads}</b>. {st.found ? "Choose another width and search again." : st.wrong ? `${t} is not in that part.` : `${num(st.size)} orders left.`}</p>
      </div>
      <div className="pg-card">
        <span className="label">A billion orders on an SSD: pick the size of a node</span>
        <div className="pg-actions">{SIZES.map((n) => <PgButton key={n} primary={st.priced.length > 0 && st.node === n} onClick={() => dispatch({ type: "node", node: n as Size })}>{bytes(n)}</PgButton>)}</div>
        {st.priced.length > 0 && (
          <ul className="albt-bars">
            {SIZES.filter((n) => st.priced.includes(n)).map((n) => { const p = price(n); return (
              <li key={n} className={n === st.node ? "on" : ""}><span>{bytes(n)}</span><span className="track"><i style={{ width: `${Math.max(1, (100 * p.us) / top)}%` }} /></span><b>{ms(p.us)}</b><small>{num(p.fanout)} ways, {p.reads} reads</small></li>
            ); })}
          </ul>
        )}
        <p className="pg-note">Prices for this exercise: 0.1 ms to reach a node, then 2 GB per second. 16 bytes per entry, nodes full, nothing cached.</p>
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your tree</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "How does SQLite work? Part 2: btrees by Julia Evans", href: "https://jvns.ca/blog/2014/10/02/how-does-sqlite-work-part-2-btrees/" },
        { title: "Database Animations: How Index Seeks Work by Brent Ozar", href: "https://www.brentozar.com/archive/2026/07/database-animations-how-index-seeks-work/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.albt-node { display: grid; grid-template-columns: repeat(auto-fit, minmax(66px, 1fr)); gap: 4px; border: 2px solid var(--ink); padding: 6px; background: var(--surface); }
.albt-node .pg-btn { padding: 6px 2px; font-family: var(--f-code); font-size: .72rem; } .albt-hit { color: var(--good); padding: 5px; }
.albt-say { margin: 0; font-size: .95rem; }
.albt-bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.albt-bars li { display: grid; grid-template-columns: 4em minmax(0, 1fr) 4.8em; gap: 0 8px; align-items: center; font-size: .86rem; } .albt-bars small { grid-column: 2 / -1; color: var(--ink-2); }
.albt-bars .track { height: 15px; border: 1px solid var(--line); background: var(--surface); } .albt-bars i { display: block; height: 100%; background: var(--ink-2); opacity: .5; } .albt-bars .on i { background: var(--accent); opacity: 1; } .albt-bars b { text-align: right; }
`;
