"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FILE, JOINS, MEMORY, NAME, PAID, SIZES, TRACES, choose, cost, factor, init, spills, step, summary, type Guess, type Join } from "./model";

const fmt = (x: number) => x.toLocaleString("en-US");
/** Position on a log axis from 1 to 1,000,000,000,000 steps. */
const width = (steps: number) => `${(100 * Math.log10(steps)) / 12}%`;

export default function QueryOperatorsAndJoins() {
  const { state: s, dispatch } = useModel(step, init);
  const plan = choose(SIZES[s.expected], s), lines = SIZES[s.actual], line = summary(s);
  const seen = TRACES[s.small].slice(0, s.at), now = seen.at(-1);
  const inTable = s.small === "hash" ? new Set(seen.slice(0, FILE.length).map((t) => t.line)) : null;
  const found = new Set(seen.map((t) => t.match).filter(Boolean));
  const shown = s.small === "merge" ? [...FILE].sort() : FILE;

  return (
    <PgFrame title="One join, three ways" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="The planner expects 1 line in the bank file, so it reads all 1,000,000 payments once for that line. Then 100,000 lines arrive. How much more work is that than a hash join?"
        options={[
          { value: "ten", label: "About 10 times" },
          { value: "thousand", label: "About 1,000 times" },
          { value: "huge", label: "About 90,000 times" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="huge"
        explain="The nested loop reads the payments again for every line. The hash join reads them once, however many lines there are." />

      <div className="pg-req">
        <label className="dqj-slide">
          <span className="pg-place">The plan expects</span>
          <input type="range" min={0} max={SIZES.length - 1} value={s.expected} aria-valuetext={`${fmt(SIZES[s.expected])} lines`}
            onChange={(e) => dispatch({ type: "expected", i: Number(e.target.value) })} />
          <b>{fmt(SIZES[s.expected])}</b>
        </label>
        <p className="dqj-plan" aria-live="polite">Cheapest for that number: <b>{NAME[plan]}</b></p>
        <label className="dqj-slide">
          <span className="pg-place">Really arrive</span>
          <input type="range" min={0} max={SIZES.length - 1} value={s.actual} aria-valuetext={`${fmt(lines)} lines`}
            onChange={(e) => dispatch({ type: "actual", i: Number(e.target.value) })} />
          <b>{fmt(lines)}</b>
        </label>
        <div className="dqj-knobs">
          <PgChoice label="Index on payments.reference" value={s.index ? "on" : "off"} onChange={(v) => dispatch({ type: "index", on: v === "on" })}
            options={[{ value: "off", label: "No index" }, { value: "on", label: "Index on payments" }]} />
          <PgChoice label="Order of the bank file" value={s.sorted ? "on" : "off"} onChange={(v) => dispatch({ type: "sorted", on: v === "on" })}
            options={[{ value: "off", label: "File in any order" }, { value: "on", label: "File sorted" }]} />
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the join</PgButton></div>
      </div>

      {s.last && (
        <div className="dqj-bars" aria-live="polite">
          <span className="label">Steps for {fmt(lines)} lines and 1,000,000 payments</span>
          {JOINS.map((j) => {
            const c = cost(j, lines, s), ran = j === s.last!.join, best = c === s.last!.bestSteps;
            return (
              <div key={j} className={"dqj-bar" + (ran ? " ran" : "") + (best ? " best" : "")}>
                <span><b>{NAME[j]}</b>{ran && <em>this one ran</em>}</span>
                <span className="n">{fmt(c)}{best ? " · fewest" : ` · ${factor(c / s.last!.bestSteps)}x`}</span>
                <i style={{ width: width(c) }} />
              </div>
            );
          })}
          {spills(lines) && <p className="pg-note">Neither side fits in memory ({fmt(MEMORY)} rows), so the hash join writes both to disk and reads them again.</p>}
          <p className="pg-note">On this scale, each twelfth of the width is ten times more work.</p>
        </div>
      )}

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your estimate cost</span>
          <p>{line}</p>
          <p className="pg-takeaway">All three joins return the same rows. The number of rows decides which is cheap, so a join is only as good as the row count it was chosen for.</p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Look inside, with 4 lines and 8 payments</span>
        <PgChoice<Join> label="Join to watch" value={s.small} onChange={(join) => dispatch({ type: "small", join })}
          options={JOINS.map((j) => ({ value: j, label: NAME[j] }))} />
        <div className="dqj-inside">
          <div><span className="pg-place">{inTable ? "File, in hash table" : s.small === "merge" ? "File, sorted" : "File"}</span>
            <div className="pg-chips">{shown.map((r) => <code key={r} className={"dqj-c" + (now?.line === r ? " now" : "") + (found.has(r) ? " hit" : "") + (inTable && !inTable.has(r) ? " out" : "")}>{r}</code>)}</div></div>
          <div><span className="pg-place">Payments</span>
            <div className="pg-chips">{PAID.map((r) => <code key={r} className={"dqj-c" + (now?.payment === r ? " now" : "") + (found.has(r) ? " hit" : "")}>{r}</code>)}</div></div>
        </div>
        <p className="dqj-say" aria-live="polite"><b>{s.at} of {TRACES[s.small].length} rows read.</b> {now ? now.text : "Press Next row."}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "next" })} disabled={s.at === TRACES[s.small].length}>Next row</PgButton>
          <PgButton onClick={() => dispatch({ type: "end" })} disabled={s.at === TRACES[s.small].length}>Run to the end</PgButton>
        </div>
      </div>

      <PgSources links={[
        { title: "Bert Wagner's animated joins", href: "https://bertwagner.com/posts/visualizing-nested-loops-joins-and-understanding-their-implications/" },
        { title: "Use The Index, Luke on joins", href: "https://use-the-index-luke.com/sql/join" },
      ]} />

      <style>{`
        .dqj-slide { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) 6em; gap: 4px 10px; align-items: center; }
        .dqj-slide input { width: 100%; accent-color: var(--accent); }
        .dqj-slide b { font-family: var(--f-code); font-size: .86rem; text-align: right; }
        .dqj-plan { font-size: .95rem; }
        .dqj-knobs { display: flex; flex-wrap: wrap; gap: 8px; }
        .dqj-bars { display: grid; gap: 8px; }
        .dqj-bars p { margin: 0; }
        .dqj-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; border: 1px solid var(--line); background: var(--bg); padding: 7px 10px; }
        .dqj-bar.ran { border-color: var(--ink); }
        .dqj-bar em { font-style: normal; font-size: .8rem; margin-left: 8px; color: var(--ink-2); }
        .dqj-bar .n { font-family: var(--f-code); font-size: .82rem; }
        .dqj-bar i { display: block; grid-column: 1 / -1; height: 8px; background: var(--line); transition: width .3s var(--ease); }
        .dqj-bar.best i { background: var(--good); }
        .dqj-bar.ran:not(.best) i { background: var(--pain); }
        .dqj-inside { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 10px; }
        .dqj-inside > div { display: grid; gap: 5px; align-content: start; }
        .dqj-c { border: 1px solid var(--line); background: var(--surface); padding: 3px 6px; }
        .dqj-c.out { opacity: .4; border-style: dashed; }
        .dqj-c.hit { color: var(--good); border-color: var(--good); }
        .dqj-c.now { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .dqj-say { min-height: 3em; font-size: .95rem; }
        @media (max-width: 480px) { .dqj-slide { grid-template-columns: 1fr auto; } .dqj-slide input { grid-column: 1 / -1; grid-row: 2; } .dqj-inside { grid-template-columns: 1fr; } }
        @media (prefers-reduced-motion: reduce) { .dqj-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
