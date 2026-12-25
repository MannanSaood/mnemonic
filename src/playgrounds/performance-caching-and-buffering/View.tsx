"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, LIMIT, SIZES, START, evaluate, init, missRate, step, type Flush, type Guess, type Setup, type Size } from "./model";

const int = (x: number) => Math.round(x).toLocaleString("en");
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "one", label: "About 1% fewer" }, { value: "half", label: "About half" }, { value: "none", label: "About the same" },
];
const COLS = 50, ROWS = 10;

/** 500 lookups. The coloured ones miss and go to the database. */
function Lookups({ miss }: { miss: number }) {
  const n = Math.round(COLS * ROWS * miss), missed = new Set(Array.from({ length: n }, (_, i) => (i * 233 + 57) % (COLS * ROWS)));
  return (
    <svg viewBox={`0 0 ${COLS * 12} ${ROWS * 12}`} className="pcb-grid" role="img" aria-label={`Of 500 lookups, ${n} miss the cache`}>
      {Array.from({ length: COLS * ROWS }, (_, i) => (
        <rect key={i} x={(i % COLS) * 12 + 1} y={Math.floor(i / COLS) * 12 + 1} width={10} height={10} className={missed.has(i) ? "miss" : ""} />
      ))}
    </svg>
  );
}

export default function CachingBufferingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, r = evaluate(s), base = evaluate(START), set = (patch: Partial<Setup>) => dispatch({ type: "set", patch });
  const over = r.busy > LIMIT, scale = 10, untuned = evaluate({ ...START, doubled: s.doubled });
  return (
    <PgFrame title="What reaches the database" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Every download looks up a file and notes when it was read. A cache and a buffer stand in front of the database. Next month the traffic doubles. Make it fit.</p>

      <PgPredict<Guess>
        question="The cache holds 5,000 files and hits 98.1% of the time. A larger one hits 99.1%. What happens to the lookups that reach the database?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={st.revealed} answer="half"
        explain="The database never sees a hit. Its work comes from the misses, and they go from 1.9% to 0.9%."
      />

      <div className="pg-card">
        <span className="label">Reads · the cache</span>
        <div className="pcb-row"><span className="pcb-k">Files it holds</span>
          <PgChoice label="Files in the cache" value={String(s.size)} onChange={(x) => set({ size: Number(x) as Size })} options={SIZES.map((x) => ({ value: String(x), label: int(x) }))} /></div>
        <div className="pcb-row"><span className="pcb-k">A hit takes</span>
          <PgChoice label="Time of a hit" value={s.fastHits ? "fast" : "slow"} onChange={(x) => set({ fastHits: x === "fast" })} options={[{ value: "slow", label: "10 µs" }, { value: "fast", label: "5 µs, twice as fast" }]} /></div>
        <Lookups miss={r.miss} />
        <p className="pcb-key"><i /> hit <i className="miss" /> miss, a trip to the database</p>
        <dl className="pg-stats" aria-live="polite">
          <div><dt>Hit rate</dt><dd>{pct(1 - r.miss)}</dd></div>
          <div><dt>Miss rate</dt><dd>{pct(r.miss)}</dd></div>
          <div><dt>Database lookups</dt><dd>{int(r.loads)} / s</dd></div>
          <div><dt>Mean lookup</dt><dd>{int(r.meanUs)} µs</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Writes · the buffer</span>
        <div className="pcb-row"><span className="pcb-k">Write to the DB</span>
          <PgChoice<Flush> label="When to write" value={s.flush} onChange={(x) => set({ flush: x })}
            options={[{ value: "0", label: "At once" }, { value: "0.1", label: "Every 0.1 s" }, { value: "1", label: "Every second" }, { value: "10", label: "Every 10 s" }]} /></div>
        <dl className="pg-stats" aria-live="polite">
          <div><dt>Statements</dt><dd>{int(r.writes)} / s</dd></div>
          <div><dt>Files in each</dt><dd>{int(r.rows)}</dd></div>
          <div className={r.atRisk > 0 ? "bad" : ""}><dt>Only in memory, at most</dt><dd>{int(r.atRisk)}</dd></div>
        </dl>
        <div className="pcb-row"><PgButton onClick={() => dispatch({ type: "crash" })}>Kill the process just before a flush</PgButton></div>
        {st.lost && <p className={"pcb-verdict" + (st.lost.updates ? " no" : "")} aria-live="polite">
          {st.lost.updates ? `${int(st.lost.updates)} files lose their last ${st.lost.seconds} s of updates. The callers were told that all went well.` : "Nothing is lost. Each update was in the database before the caller got an answer."}</p>}
      </div>

      <div className="pg-card">
        <span className="label">The database · it can keep {LIMIT} connections busy</span>
        <div className="pcb-row"><span className="pcb-k">Traffic</span>
          <PgChoice label="Traffic" value={s.doubled ? "2" : "1"} onChange={(x) => set({ doubled: x === "2" })} options={[{ value: "1", label: "Today, 4,000 / s" }, { value: "2", label: "Next month, 8,000 / s" }]} /></div>
        <div className="pcb-bar" role="img" aria-label={`${r.busy.toFixed(1)} busy connections, ${r.readBusy.toFixed(1)} for lookups and ${r.writeBusy.toFixed(1)} for updates. The limit is ${LIMIT}.`}>
          <i className="read" style={{ width: `${(r.readBusy / scale) * 100}%` }} /><i className="write" style={{ width: `${Math.min(100 - (r.readBusy / scale) * 100, (r.writeBusy / scale) * 100)}%` }} />
          <b style={{ left: `${(LIMIT / scale) * 100}%` }} />
        </div>
        <p className="pcb-key"><i className="read" /> lookups {r.readBusy.toFixed(1)} <i className="write" /> updates {r.writeBusy.toFixed(1)} · the line marks {LIMIT}</p>
        <p className={"pcb-verdict" + (over ? " no" : "")} aria-live="polite">{over ? `It needs ${r.busy.toFixed(1)} connections and can serve ${LIMIT}. Requests queue and time out.` : `${r.busy.toFixed(1)} of ${LIMIT} connections busy. It fits.`}</p>
        <ul className="pcb-goals">{GOALS.map((g) => <li key={g.id} className={st.goals.includes(g.id) ? "done" : ""}><span>{g.text}</span><b>{st.goals.includes(g.id) ? "✓ done" : "not yet"}</b></li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your setup</span>
        <p>
          A hit rate of {pct(1 - r.miss)} sends {int(r.loads)} lookups a second to the database, where {pct(1 - missRate(START.size))} would send {int(untuned.loads)}.
          {" "}{s.flush === "0" ? `Every update goes there on its own, ${int(r.writes)} a second.` : `The buffer turns ${int(r.rate * Number(s.flush))} updates into one statement and puts up to ${s.flush} s of them at risk.`}
          {" "}{r.busy.toFixed(1)} connections are busy, against {base.busy.toFixed(1)} at the start.
        </p>
        <p className="pg-takeaway">Judge a cache by what gets past it. Judge a buffer by what it saves and by what you lose if it never reaches the disk.</p>
      </div>

      <PgSources links={[
        { title: "Dan Luu, cache eviction compared", href: "https://danluu.com/2choices-eviction/" },
        { title: "Spanner's guide to batching writes", href: "https://docs.cloud.google.com/spanner/docs/throughput-optimized-writes" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pcb-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.pcb-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); min-width: 9em; }
.pcb-grid { width: 100%; height: auto; display: block; }
.pcb-grid rect { fill: var(--surface); stroke: var(--line); }
.pcb-grid .miss { fill: var(--pain); stroke: var(--pain); }
.pcb-key { margin: 0; font-size: .8rem; color: var(--ink-2); }
.pcb-key i { display: inline-block; width: 12px; height: 10px; margin: 0 2px 0 6px; border: 1px solid var(--line); }
.pcb-key .miss { background: var(--pain); }
.pcb-key .read, .pcb-bar .read { background: var(--accent); }
.pcb-key .write, .pcb-bar .write { background: var(--ink-2); }
.pcb-bar { position: relative; display: flex; height: 22px; border: 1px solid var(--line); background: var(--surface); }
.pcb-bar i { display: block; height: 100%; }
.pcb-bar b { position: absolute; top: -4px; bottom: -4px; width: 0; border-left: 3px solid var(--pain); }
.pcb-verdict { margin: 0; padding: 6px 10px; border-left: 3px solid var(--good); }
.pcb-verdict.no { border-left-color: var(--pain); background: var(--pain-bg); }
.pcb-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pcb-goals li { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--line); padding: 3px 0; }
.pcb-goals b { white-space: nowrap; color: var(--ink-2); font-weight: 400; }
.pcb-goals li.done b { color: var(--good); font-weight: 600; }
@media (prefers-reduced-motion: no-preference) { .pcb-bar i { transition: width .25s; } }
`;
