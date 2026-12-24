"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ELEM, LINE, MAX_ROW, MIN_ROW, ROWS, SETS, WAYS,
  address, compare, cycles, found, init, split, step, towers,
  type Kind, type Prediction, type State,
} from "./model";

const PRESETS = [500, 512, 520, 640, 1024];
const CELL = 10;
const bits = (n: number, w: number) => n.toString(2).padStart(w, "0");

/** One column per set. Lines stack up; anything above the 8-way ceiling cannot stay. */
function Towers({ st }: { st: State }) {
  const t = st.kind === "sets" ? towers(st.row) : Array.from({ length: SETS }, (_, i) => (i < ROWS ? 1 : 0));
  const H = ROWS * 5 + 14;
  const tallest = Math.max(...t);
  const label = st.kind === "sets"
    ? `${ROWS} lines spread over ${t.filter((n) => n).length} of ${SETS} sets. The fullest set is wanted by ${tallest} lines and holds ${WAYS}.`
    : `${ROWS} lines, each free to use any of ${SETS * WAYS} places.`;
  return (
    <>
      <svg className="cor-svg" viewBox={`0 0 ${SETS * CELL} ${H}`} role="img" aria-label={label}>
        {t.map((n, s) => (
          <g key={s}>
            <rect x={s * CELL + 0.5} y={H - WAYS * 5} width={CELL - 1} height={WAYS * 5} className="cor-slot" />
            {Array.from({ length: n }, (_, i) => (
              <rect key={i} x={s * CELL + 1} y={H - (i + 1) * 5 + 0.5} width={CELL - 2} height={4} className={i < WAYS ? "cor-in" : "cor-out"} />
            ))}
          </g>
        ))}
        <line x1={0} x2={SETS * CELL} y1={H - WAYS * 5} y2={H - WAYS * 5} className="cor-cap" />
      </svg>
      <p className="muted">{label}</p>
    </>
  );
}

export default function FillOneSetPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const setRow = (v: number) => dispatch({ type: "row", value: v });
  const mine = st.results.find((r) => r.row === st.row && r.kind === st.kind);
  const f = found(st);
  const c = compare(st);
  const any = st.results.find((r) => r.kind === "any" && r.row === 512);

  return (
    <PgFrame title="Fill one set" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question={`A check reads ${ROWS} counters, one per row. The cache has room for ${SETS * WAYS} lines. A row grows from 500 to 512 counters. When the same check runs again, how many of its ${ROWS} reads miss?`}
        options={[{ value: "none", label: "None, they all fit" }, { value: "some", label: "About 8" }, { value: "all", label: `All ${ROWS}` }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.results.some((r) => r.kind === "sets" && r.row === 512)}
        answer="all"
        explain={`512 counters are 4,096 bytes, which is exactly ${SETS} sets of ${LINE} bytes. Every row lands on the same set, and a set holds ${WAYS} lines. Each read pushes out a line that the next check needs.`}
      />

      <div className="pg-req">
        <span className="label">Counters per row: {st.row} · {(st.row * ELEM).toLocaleString("en-US")} bytes between reads</span>
        <input className="cor-range" type="range" min={MIN_ROW} max={MAX_ROW} value={st.row} aria-label="Counters per row" onChange={(e) => setRow(Number(e.target.value))} />
        <div className="pg-actions">
          <PgButton onClick={() => setRow(st.row - 1)}>−1</PgButton>
          <PgButton onClick={() => setRow(st.row + 1)}>+1</PgButton>
          {PRESETS.map((p) => <PgButton key={p} onClick={() => setRow(p)}>{p}</PgButton>)}
        </div>
        <div className="cor-row">
          <span className="pg-place">A line may go</span>
          <PgChoice<Kind> label="Where a line may go" value={st.kind} onChange={(v) => dispatch({ type: "kind", value: v })}
            options={[{ value: "sets", label: "Only in its set" }, { value: "any", label: "Anywhere (what if)" }]} />
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "check" })}>Run the check twice</PgButton></div>
      </div>

      <div className="pg-card">
        <span className="label">{st.kind === "sets" ? `L1 cache · ${SETS} sets across, ${WAYS} ways high` : `L1 cache · ${SETS * WAYS} lines, no sets`}</span>
        <Towers st={st} />
        <p className="cor-legend"><span className="in">fits</span><span className="out">no room in this set</span><span>empty place</span></p>
      </div>

      <div className="pg-card">
        <span className="label">Why: the address picks the set</span>
        <div className="cor-scroll">
          <table className="cor-table">
            <thead><tr><th>Row</th><th>Address bits</th><th>Set</th></tr></thead>
            <tbody>
              {[0, 1, 2, 3].map((s) => {
                const p = split(address(st.row, s));
                return (
                  <tr key={s}><th scope="row">{s}</th>
                    <td><code>{bits(p.tag, 3)} <b>{bits(p.set, 6)}</b> {bits(p.offset, 6)}</code></td><td>{p.set}</td></tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted">Tag, <b>set</b>, offset in the line. When the row length is 512, adding a row changes only the tag.</p>
      </div>

      <dl className="pg-stats">
        <div><dt>First check</dt><dd>{mine ? `${mine.firstMisses} misses` : "not run"}</dd></div>
        <div className={mine && mine.laterMisses > 0 ? "bad" : ""}><dt>Same check again</dt><dd>{mine ? `${mine.laterMisses} misses` : "not run"}</dd></div>
        <div><dt>Cycles again (model)</dt><dd>{mine ? cycles(mine) : "not run"}</dd></div>
        <div><dt>Cache in use</dt><dd>{Math.round((ROWS / (SETS * WAYS)) * 100)}% wanted</dd></div>
      </dl>

      <div className="pg-req">
        <span className="label">Try to</span>
        <ul className="cor-list">
          <li className={f.thrash ? "got" : ""}><span aria-hidden="true">{f.thrash ? "■" : "□"}</span> Find another row length that misses on all {ROWS} reads.</li>
          <li className={f.smallest ? "got" : ""}><span aria-hidden="true">{f.smallest ? "■" : "□"}</span> Find the smallest row above 512 that stops the misses.</li>
          <li className={f.counterfactual ? "got" : ""}><span aria-hidden="true">{f.counterfactual ? "■" : "□"}</span> Run 512 on a cache where a line may go anywhere.</li>
        </ul>
        {any && <p aria-live="polite">With no sets, the 512 row misses {any.laterMisses} times. The size of the cache was never the problem.</p>}
      </div>

      {c && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs show</span>
          <p>
            Rows of {c.worst.row} used {c.worst.setsUsed} of {SETS} sets and missed {c.worst.laterMisses} of {ROWS} reads on a repeat.
            Rows of {c.best.row} used {c.best.setsUsed} sets and missed {c.best.laterMisses}. The check read the same {ROWS} counters each time.
          </p>
          <p className="pg-takeaway">An address can only go in its own set. Keep hot data from sharing one, and be suspicious of strides that are large powers of two.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Igor Ostrovsky's Gallery of Processor Cache Effects", href: "http://igoro.com/archive/gallery-of-processor-cache-effects/" },
        { title: "Algorithmica on cache associativity", href: "https://en.algorithmica.org/hpc/cpu-cache/associativity/" },
        { title: "the HMC CS105 cache notes", href: "https://www.cs.hmc.edu/courses/2026/spring/cs105/lectures/lec21-caches2/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.cor-range { width: 100%; accent-color: var(--accent); }
.cor-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.cor-svg { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.cor-slot { fill: var(--surface-2); }
.cor-in { fill: var(--accent); }
.cor-out { fill: var(--pain); }
.cor-cap { stroke: var(--ink); stroke-width: 1.5; stroke-dasharray: 5 4; }
.cor-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 0; font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); text-transform: uppercase; letter-spacing: .05em; }
.cor-legend span::before { content: ""; display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; background: var(--surface-2); border: 1px solid var(--line); }
.cor-legend .in::before { background: var(--accent); }
.cor-legend .out::before { background: var(--pain); }
.cor-scroll { overflow-x: auto; }
.cor-table { width: 100%; border-collapse: collapse; font-size: .82rem; }
.cor-table th, .cor-table td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; }
.cor-table thead th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
.cor-table code { font-size: .78rem; white-space: nowrap; background: none; padding: 0; }
.cor-table code b { color: var(--accent); }
.cor-list { list-style: none; padding-left: 0 !important; }
.cor-list li.got { color: var(--good); }
`;
