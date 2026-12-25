"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SIZES, exponent, growth, init, levels, parts, step, total, type Config } from "./model";

const num = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d });
const rows = (n: number) => (n >= 1e9 ? `${num(n / 1e9)} billion` : `${num(n / 1e6)} million`);
const hours = (r: number) => { const m = Math.round(r / 2e6 / 60); return m < 60 ? `${m} min` : `${num(m / 60, 1)} h`; };
const PRESETS: { label: string; set: Partial<Config> }[] = [
  { label: "Two clean halves", set: { cut: 50, extra: 0 } }, { label: "90% and 10%", set: { cut: 90, extra: 0 } },
  { label: "Halves that overlap", set: { cut: 50, extra: 10 } }, { label: "A tenth dropped", set: { cut: 50, extra: -5 } },
];

export default function UnevenSplitPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config, [a, b] = parts(c), ls = levels(c), all = total(c), p = exponent(c);
  const clean = total({ ...c, cut: 50, extra: 0 }), top = Math.max(...ls.map((l) => l.rows));
  const sum = a + b, w = 340 / ls.length;
  return (
    <PgFrame title="Add up the parts" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A nightly job reads a billion rows, cuts them in two halves, and does the same with each half until a part fits into memory. Now each part should reach over the cut, so that it holds 60% and not 50%. That is a fifth more to read on each cut. How much longer does the job take?"
        options={[{ value: "fifth", label: "About a fifth longer" }, { value: "double", label: "About twice as long" }, { value: "many", label: "More than ten times as long" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="many"
        explain="Each level reads a fifth more than the level above it, and there are about twenty levels. A fifth more, twenty times in a row, is a factor of more than thirty at the bottom."
      />

      <div className="pg-card">
        <span className="label">The split of every part</span>
        <div className="mdr-split" role="img" aria-label={`Left part ${num(a * 100)} percent, right part ${num(b * 100)} percent`}>
          <div><i style={{ left: 0, width: `${Math.min(100, a * 100)}%` }} /><b>{num(a * 100)}%</b></div>
          <div><i style={{ right: 0, width: `${Math.min(100, b * 100)}%` }} /><b>{num(b * 100)}%</b></div>
        </div>
        <div className="pg-actions">{PRESETS.map((x) => <PgButton key={x.label} onClick={() => dispatch({ type: "set", value: x.set })}>{x.label}</PgButton>)}</div>
        <label className="mdr-range"><span>Where to cut: {c.cut}%</span><input type="range" min={10} max={90} step={5} value={c.cut} onChange={(e) => dispatch({ type: "set", value: { cut: Number(e.target.value) } })} /></label>
        <label className="mdr-range"><span>{c.extra < 0 ? `Each part leaves out ${-c.extra}% at the cut` : `Each part reaches ${c.extra}% over the cut`}</span><input type="range" min={-5} max={10} step={1} value={c.extra} onChange={(e) => dispatch({ type: "set", value: { extra: Number(e.target.value) } })} /></label>
        <label className="mdr-range"><span>Rows: {rows(c.n)}</span><input type="range" min={0} max={SIZES.length - 1} step={1} value={SIZES.indexOf(c.n)} onChange={(e) => dispatch({ type: "set", value: { n: SIZES[Number(e.target.value)] } })} /></label>
      </div>

      <div className="pg-card">
        <span className="label">Rows read on each level of calls, first call on the left</span>
        <svg className="mdr-bars" viewBox="0 0 360 132" role="img" aria-label={`${ls.length} levels. The first reads ${rows(ls[0].rows)} rows, the largest ${num(top / c.n, 1)} times as many.`}>
          {ls.map((l, i) => <rect key={i} x={10 + i * w} y={118 - (108 * l.rows) / top} width={Math.max(1, w - (w > 4 ? 2 : 0.4))} height={(108 * l.rows) / top} className={sum > 1.0001 ? "up" : ""} />)}
          <line x1="10" x2="350" y1={118 - (108 * c.n) / top} y2={118 - (108 * c.n) / top} />
          <text x="350" y="130" textAnchor="end">dashed: one pass over all rows</text>
        </svg>
        <dl className="pg-stats mdr-stats">
          <div><dt>the two parts together</dt><dd>{num(sum * 100)}%</dd></div>
          <div><dt>p, so that partᵖ + partᵖ = 1</dt><dd>{num(p, 2)}</dd></div>
          <div><dt>how the total grows</dt><dd>{growth(c)}</dd></div>
          <div><dt>times all rows are read</dt><dd>{num(all / c.n, 1)}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your job</span>
        <p>At two million rows a second this split takes {hours(all)}. Two clean halves take {hours(clean)}. That is a factor of {num(all / clean, 1)}.</p>
        <p className="pg-takeaway">{sum > 1.0001
          ? `Your parts add up to ${num(sum * 100)}%. The extra ${num((sum - 1) * 100)}% is paid on every level, on top of what the level above already read too much.`
          : sum < 0.9999 ? "The parts add up to less than the whole. Each level is smaller than the one above, so the total stays within a fixed number of passes, however many rows there are."
          : c.cut === 50 ? "Every level reads all rows once. The total is the number of levels times the number of rows."
          : "The parts still add up to the whole, so no level reads more than all rows. There are more levels, and the growth is the same as with halves."}</p>
      </div>

      <PgSources links={[
        { title: "MIT 6.042J, Divide and Conquer Recurrences", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/" },
        { title: "Visualising recursion trees (VisuAlgo)", href: "https://visualgo.net/en/recursion" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mdr-split { display: grid; gap: 4px; margin: 8px 0; }
.mdr-split > div { position: relative; height: 24px; border: 1px solid var(--line); overflow: hidden; }
.mdr-split i { position: absolute; top: 0; bottom: 0; background: var(--accent); opacity: .35; }
.mdr-split b { position: relative; display: block; text-align: center; font-family: var(--f-code); font-size: .8rem; line-height: 22px; }
.mdr-range { display: grid; gap: 2px; margin-top: 8px; font-size: .86rem; }
.mdr-range input { width: 100%; accent-color: var(--accent); }
@media (max-width: 520px) { .mdr-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.mdr-bars { display: block; width: 100%; height: auto; margin-top: 6px; }
.mdr-bars rect { fill: var(--accent); } .mdr-bars rect.up { fill: var(--pain); }
.mdr-bars line { stroke: var(--ink); stroke-dasharray: 5 4; }
.mdr-bars text { fill: var(--ink); font-size: 9.5px; font-family: var(--f-code); }
`;
