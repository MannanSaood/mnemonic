"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { K, atScale, compared, counting, init, sortComparisons, step, summary, type Prediction, type Target, type Unit } from "./model";

const MILLION = 1e6, BIG = 20 * MILLION;

export default function OneInTheMiddlePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const k = K[st.target], big = atScale(st.target, BIG), count = counting(st.target, st.unit);
  return (
    <PgFrame title="The one in the middle" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="Fifteen request times, in no order. You want the median. You pick one time and put the faster ones on its left and the slower ones on its right. How much of the row do you still have to look at?"
        options={[{ value: "one", label: "Only one side" }, { value: "both", label: "Both sides" }, { value: "all", label: "All, it needs sorting" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="one"
        explain="The value you picked is now in its final place. The sizes of the two sides tell you which one holds the 8th value, and the other side is out."
      />

      <div className="pg-card">
        <span className="label">What do you want to know?</span>
        <PgChoice<Target> label="What do you want to know?" value={st.target} onChange={(value) => dispatch({ type: "target", value })}
          options={[{ value: "median", label: "The median" }, { value: "top", label: "The three slowest" }]} />
        <div className="als-row" role="group" aria-label="Request times. Press one to split the row around it.">
          {st.row.map((v, i) => {
            const on = i >= st.lo && i < st.hi, hit = st.found && i === k;
            const top = st.found && st.target === "top" && i > k;
            const settled = st.splits.some((x) => x.pivot === v);
            return (
              <button key={v} className={`als-bar${hit ? " hit" : top ? " top" : on ? "" : " out"}`} disabled={!on || st.found} onClick={() => dispatch({ type: "pick", index: i })}
                aria-label={`${v} milliseconds, place ${i + 1}${i === k ? ", the place you want" : ""}${on ? "" : ", out"}${settled ? ", in its final place" : ""}`}>
                <i style={{ height: `${v * 1.7}px` }} />
                <b>{v}</b>
                <em>{i === k ? "▲" : ""}</em>
              </button>
            );
          })}
        </div>
        <p className="als-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton primary={!st.found} onClick={() => dispatch({ type: "rest", how: "random" })} disabled={st.found}>Rest: random pivots</PgButton>
          <PgButton onClick={() => dispatch({ type: "rest", how: "fastest" })} disabled={st.found}>Rest: always the fastest left</PgButton>
          <PgButton onClick={() => dispatch({ type: "again" })} disabled={!st.splits.length}>Shuffle back</PgButton>
        </div>
        <dl className="pg-stats">
          <div><dt>Splits</dt><dd>{st.splits.length}</dd></div>
          <div><dt>Still in play</dt><dd>{st.found ? 0 : st.hi - st.lo}</dd></div>
          <div className={compared(st) > sortComparisons() ? "bad" : ""}><dt>Comparisons</dt><dd>{compared(st)}</dd></div>
          <div><dt>Full merge sort</dt><dd>{sortComparisons()}</dd></div>
        </dl>
      </div>

      {st.found && (
        <>
          <div className="pg-card">
            <span className="label">The same question, without comparing</span>
            <p className="als-text">Keep one counter for every possible time. Add 1 for each request, then walk the counters from zero until enough requests have gone by.</p>
            <PgChoice<Unit> label="Unit of the times" value={st.unit} onChange={(value) => dispatch({ type: "unit", value })}
              options={[{ value: "ms", label: "Times in milliseconds" }, { value: "us", label: "Times in microseconds" }]} />
            <p className="als-text" aria-live="polite"><b>{count.value} ms.</b> {count.added} additions and {count.read.toLocaleString("en")} counters read, out of {count.counters.toLocaleString("en")}. {st.unit === "ms" ? "The number of counters depends on the largest time, and more requests would not add any." : "The values are a thousand times finer, and so is the walk. For 15 requests that is a bad deal."}</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your search</span>
            <p className="pg-takeaway">{summary(st)}</p>
            <span className="label">With 20 million requests, in millions of steps</span>
            {([["Sort them all, at least", big.sort], ["Split, random pivots, on average", big.split], ["Count, times in ms", big.count]] as const).map(([name, v]) => (
              <div className="als-scale" key={name}><span>{name}</span><b>{Math.round(v / MILLION)}</b><i><em style={{ width: `${(100 * v) / big.sort}%` }} /></i></div>
            ))}
          </div>
        </>
      )}

      <PgSources links={[
        { title: "VisuAlgo's sorting page", href: "https://visualgo.net/en/sorting" },
        { title: "UC Riverside's radix sort steps", href: "https://cs.ucr.edu/~tyf/10c/08.sorting/sorting-viz.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.als-row { display: flex; gap: 2px; align-items: flex-end; min-height: 150px; }
.als-bar { flex: 1 1 0; min-width: 0; padding: 0; border: 0; background: transparent; display: grid; gap: 2px; justify-items: stretch; cursor: pointer; font-family: var(--f-code); }
.als-bar i { display: block; background: var(--hl); border: 1px solid var(--accent); }
.als-bar b { font-size: .74rem; text-align: center; color: var(--ink); } .als-bar em { height: 1em; font-size: .7rem; line-height: 1; font-style: normal; text-align: center; color: var(--accent); }
.als-bar:hover:enabled i { background: var(--accent); }
.als-bar:disabled { cursor: default; }
.als-bar.out i { background: transparent; border-color: var(--line); border-style: dashed; } .als-bar.out b { color: var(--ink-2); font-weight: 400; }
.als-bar.hit i { background: var(--accent); } .als-bar.top i { background: var(--good-bg); border-color: var(--good); }
.als-note { margin: 0; min-height: 4.4em; } .als-text { margin: 0; }
.als-scale { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; width: 100%; font-size: .92rem; }
.als-scale i { grid-column: 1 / -1; height: 8px; background: var(--surface-2); display: block; } .als-scale em { display: block; height: 100%; background: var(--accent); }
`;
