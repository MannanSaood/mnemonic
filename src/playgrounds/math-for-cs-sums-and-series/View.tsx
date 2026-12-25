"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BYTES, CHALLENGES, FACTORS, GAPS, TOTALS, bill, fixed, growing, init, pack, pairs, step, worstShare, type State } from "./model";

const num = (n: number) => Math.round(n).toLocaleString("en");
function big(n: number): string {
  for (const [size, name] of [[1e9, "billion"], [1e6, "million"]] as const)
    if (n >= size) return `${Number((n / size).toPrecision(3))} ${name}`;
  return num(n);
}
function bytes(n: number): string {
  const b = n * BYTES;
  return b >= 1e12 ? `${Number((b / 1e12).toPrecision(3))} TB` : b >= 1e9 ? `${Number((b / 1e9).toPrecision(3))} GB` : `${Number((b / 1e6).toPrecision(3))} MB`;
}
const times = (x: number) => (x >= 20 ? num(x) : (Math.floor(x * 100) / 100).toFixed(2).replace(/\.?0+$/, ""));

const W = 300, H = 126, ROW = 18, FIT = 6;

/** One bar per snapshot, oldest at the top. */
function Bars({ sizes, tone }: { sizes: number[]; tone: string }) {
  const k = sizes.length, last = sizes[k - 1] ?? 1, h = H / k;
  if (k > 60) return <polygon className={tone} points={`0,0 ${W},${H} 0,${H}`} />;
  return <>{sizes.map((s, i) => <rect key={i} className={tone} x={0} y={i * h} width={(s / last) * W} height={Math.max(1, h - Math.min(1.5, h * 0.2))} />)}</>;
}
/** The same bars laid into rows as long as the last snapshot. */
function Packed({ rows, tone }: { rows: { row: number; from: number; len: number }[]; tone: string }) {
  return <>{rows.map((p, i) => <rect key={i} className={tone} x={p.from * W} y={p.row * ROW + 1} width={Math.max(0.5, p.len * W - 1)} height={ROW - 3} />)}</>;
}

function Panel({ st, kind }: { st: State; kind: "fixed" | "growing" }) {
  const n = TOTALS[st.total], isFixed = kind === "fixed";
  const sizes = isFixed ? fixed(n, st.gap) : growing(n, st.factor), b = bill(sizes), tone = isFixed ? "msu-bad" : "msu-good";
  const rows = !isFixed ? pack(sizes) : pairs(b.snapshots, FIT).flatMap((r, row) => r.map((len, i) => ({ row, from: i ? r[0] : 0, len })));
  const hidden = isFixed ? Math.max(0, Math.ceil(b.inLast) - FIT) : 0;
  const share = worstShare(isFixed ? { gap: st.gap } : { factor: st.factor }, n);
  return (
    <div className="pg-card">
      <span className="label">{isFixed ? `Every ${num(st.gap)} new entries` : `When the state is ${st.factor} times as large`}</span>
      {b.snapshots === 0 ? <p className="msu-note">No snapshot yet. The state is smaller than the gap.</p> : <>
        <svg className="msu-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${num(b.snapshots)} snapshots. Together they are ${times(b.inLast)} times as long as the last one.`}>
          {st.packed ? <Packed rows={rows} tone={tone} /> : <Bars sizes={sizes} tone={tone} />}
        </svg>
        <p className="msu-note">{st.packed ? (hidden ? `and ${num(hidden)} more rows below` : `${times(b.inLast)} rows, each as long as the last snapshot`) : `${num(b.snapshots)} snapshots, one bar each`}</p>
        <dl className="msu-facts">
          <div><dt>Last snapshot</dt><dd>{big(b.last)}</dd></div>
          <div><dt>All snapshots</dt><dd>{big(b.total)}</dd></div>
          <div className="msu-key"><dt>Total, in last snapshots</dt><dd>{times(b.inLast)}</dd></div>
          <div><dt>Replay after a crash, at worst</dt><dd>{share > 1 ? "all" : `${Number((share * 100).toPrecision(2))}% of state`}</dd></div>
        </dl>
      </>}
    </div>
  );
}

export default function SumsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const n = TOTALS[st.total], f = bill(fixed(n, st.gap)), g = bill(growing(n, st.factor));
  const next = bill(fixed(n * 10, st.gap)), cap = st.factor / (st.factor - 1);
  return (
    <PgFrame title="How many last steps?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A service saves its whole state after every 10,000 new entries. The state grows to 10 million entries, so the last snapshot writes 10 million. How much do all 1,000 snapshots write together?"
        options={[{ value: "two", label: "About 2 times the last" }, { value: "ten", label: "About 10 times the last" }, { value: "hundreds", label: "About 500 times the last" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="hundreds"
        explain={<>The sizes climb evenly from almost nothing to 10 million, so the average snapshot is half of the last. A thousand halves make 500.</>}
      />
      {!st.revealed && <div><PgButton primary onClick={() => dispatch({ type: "total", value: TOTALS.indexOf(10_000_000) })}>Grow the state to 10 million</PgButton></div>}

      <div className="msu-controls">
        <label className="msu-range"><span className="label">State: {big(n)} entries</span>
          <input type="range" min={0} max={TOTALS.length - 1} step={1} value={st.total} aria-valuetext={`${big(n)} entries`} onChange={(e) => dispatch({ type: "total", value: Number(e.target.value) })} /></label>
        <div><span className="label">Fixed rule: save every</span>
          <PgChoice<string> label="Fixed rule: save every" value={String(st.gap)} onChange={(v) => dispatch({ type: "gap", value: Number(v) as State["gap"] })} options={GAPS.map((x) => ({ value: String(x), label: num(x) }))} /></div>
        <div><span className="label">Growing rule: save at</span>
          <PgChoice<string> label="Growing rule: save at" value={String(st.factor)} onChange={(v) => dispatch({ type: "factor", value: Number(v) as State["factor"] })} options={FACTORS.map((x) => ({ value: String(x), label: `× ${x}` }))} /></div>
        <div><span className="label">Drawing</span>
          <button className="pg-btn" aria-pressed={st.packed} onClick={() => dispatch({ type: "pack" })}>{st.packed ? "Unpack the bars" : "Pack the bars"}</button></div>
      </div>

      <div className="msu-panels"><Panel st={st} kind="fixed" /><Panel st={st} kind="growing" /></div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your total</span>
        {f.snapshots === 0 ? <p>The fixed rule has not saved anything yet. Grow the state.</p> : <>
          <p>To protect {big(n)} entries, the fixed rule writes <b>{bytes(f.total)}</b> and the growing rule <b>{bytes(g.total)}</b>, at {BYTES} bytes per entry.</p>
          <p className="pg-takeaway">The fixed rule wrote {times(f.inLast)} last snapshots. With ten times the entries it would write {times(next.inLast)}, each ten times as large. The growing rule wrote {times(g.inLast)}, and it can never pass {times(cap)}. When steps grow by a fixed amount, count the steps. When they grow by a factor, look at the last one.</p>
        </>}
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="msu-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Proofs without words (Wikipedia)", href: "https://en.wikipedia.org/wiki/Proof_without_words" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.msu-panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
.msu-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.msu-bad { fill: var(--pain); } .msu-good { fill: var(--accent); }
.msu-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
.msu-facts { margin: 0; display: grid; gap: 3px; font-size: .86rem; }
.msu-facts div { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--grid); }
.msu-facts dt { color: var(--ink-2); }
.msu-facts dd { margin: 0; font-family: var(--f-code); font-variant-numeric: tabular-nums; text-align: right; }
.msu-key dt, .msu-key dd { color: var(--ink); font-weight: 700; }
.msu-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px 14px; }
.msu-controls > div, .msu-range { display: grid; gap: 4px; align-content: start; justify-items: start; }
.msu-range input { width: 100%; accent-color: var(--accent); }
.msu-list { list-style: none; padding-left: 0 !important; }
.msu-list li.got { color: var(--good); }
`;
