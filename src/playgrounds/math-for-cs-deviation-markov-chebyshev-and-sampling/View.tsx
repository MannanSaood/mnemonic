"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AUDITS, BIN, BINS, CHALLENGES, MARGIN, READS, TABLES, TRUTH, histogram, init, provenLimit, step, type Pick, type Run } from "./model";

const num = (n: number) => n.toLocaleString("en-US");
const pts = (x: number) => (x === 0 ? "exact" : `±${(x * 100).toFixed(2)}`);
const share = (read: number, rows: number) => { const p = (100 * read) / rows; return `${p >= 1 ? Math.round(p) : p < 0.001 ? p.toFixed(4) : p.toFixed(3)}%`; };
const NAMES = ["Small customer", "Large customer"];
const W = 320, H = 70;

/** How often each reported rate came up. The band is the promise: within one point of the truth. */
function Reports({ run, name }: { run: Run; name: string }) {
  const bins = histogram(run.reports), top = Math.max(...bins), w = W / BINS;
  const x = (rate: number) => (rate / (BINS * BIN)) * W;
  return (
    <svg className="mds-plot" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
      aria-label={`${name}: ${AUDITS} reports, ${run.missed} of them more than one point away from the true rate of 2%.`}>
      <rect className="band" x={x(TRUTH - MARGIN)} width={x(2 * MARGIN)} y={0} height={H} />
      {bins.map((n, i) => {
        const rate = i * BIN, h = (n / top) * (H - 6);
        return n > 0 && <rect key={i} className={rate < TRUTH - MARGIN - 1e-9 || rate > TRUTH + MARGIN + 1e-9 ? "off" : "in"} x={i * w} width={w - 1} y={H - h} height={h} />;
      })}
      <line x1={x(TRUTH)} x2={x(TRUTH)} y1={0} y2={H} />
    </svg>
  );
}

export default function SamplingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const large = st.runs?.[1];
  return (
    <PgFrame title="How many rows are enough" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="One customer has 5,000 invoices, another has 40 million. In both, 2% came out wrong. You read 800 random invoices of each and report the share that is wrong. Which report is closer to 2%?"
        options={[{ value: "small", label: "The small customer's" }, { value: "same", label: "About the same" }, { value: "large", label: "The large customer's" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="same"
        explain={<>Each random row is wrong with chance 2%, in a small table and in a huge one. The report only depends on how many such rows you read.</>}
      />

      <div className="pg-card">
        <span className="label">Random or not</span>
        <PgChoice<Pick> label="Which rows to read" value={st.pick} onChange={(value) => dispatch({ type: "pick", value })}
          options={[{ value: "random", label: "Random rows" }, { value: "newest", label: "The newest rows" }]} />
        <span className="label">Rows to read</span>
        <PgChoice label="Rows to read" value={String(st.read)} onChange={(v) => dispatch({ type: "read", value: Number(v) })}
          options={READS.map((n) => ({ value: String(n), label: num(n) }))} />
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Write {num(AUDITS)} reports</PgButton></div>
      </div>

      <div className="pg-sides" aria-live="polite">
        {TABLES.map((t, i) => {
          const run = st.runs?.[i];
          return (
            <div key={t.id} className="pg-side">
              <header><h4>{NAMES[i]}</h4><span className="mds-num">{num(t.rows)} rows</span></header>
              {!run ? <p className="pg-empty">Reads {st.read >= t.rows ? "every row" : `${num(st.read)} rows, ${share(st.read, t.rows)} of the table`}.</p> : <>
                <Reports run={run} name={NAMES[i]} />
                <div className="mds-axis" aria-hidden="true"><span>0%</span><span>2%</span><span>4%</span><span>6%</span><span>8%</span></div>
                <p className="mds-num">read {num(run.read)} ({share(run.read, t.rows)}) · <b className={run.missed > AUDITS / 20 ? "bad" : "good"}>{num(run.missed)} of {num(AUDITS)} miss by over 1 point</b></p>
              </>}
            </div>
          );
        })}
      </div>
      <p className="pg-note">Each bar counts reports that gave that rate. The line is the truth, 2%. The band is one point to each side.</p>

      {st.history.length > 0 && (
        <table className="mds-table">
          <caption className="label">19 of 20 reports land within this many points</caption>
          <thead><tr><th scope="col">Random rows</th><th scope="col">5,000 in all</th><th scope="col">40 million in all</th></tr></thead>
          <tbody>{st.history.map((h) => <tr key={h.read}><th scope="row">{num(h.read)}</th><td>{pts(h.small)}</td><td>{pts(h.large)}</td></tr>)}</tbody>
        </table>
      )}

      <div className="pg-result">
        <span className="label">What your reports say</span>
        {!large ? <p>Choose how many rows to read and write the reports.</p>
          : large.pick === "newest" ? <p className="pg-takeaway">The import broke mostly old invoices, and you read {num(st.read)} new ones. All {num(AUDITS)} reports on the large customer say {(large.reports[0] * 100).toFixed(1)}%, and all are wrong. More rows cannot repair this. The rows have to be random.</p>
          : <p className="pg-takeaway">You read {num(st.read)} random rows of 40 million, and 19 of 20 reports came within {(large.reach * 100).toFixed(2)} points of the truth. To halve that distance, read {num(st.read * 4)}. {num(large.missed)} of {num(AUDITS)} missed by over one point; {provenLimit(st.read) >= 1 ? "with so few rows, Chebyshev's rule promises nothing for a table you know nothing about" : `for a table you know nothing about, Chebyshev's rule proves at most ${(provenLimit(st.read) * 100).toFixed(1)}%`}.</p>}
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mds-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Interpreting Confidence Intervals (R Psychologist)", href: "https://rpsychologist.com/d3/CI/" },
        { title: "Margin of Error Explorer (Dan McCreary)", href: "https://dmccreary.github.io/statistics-course/sims/margin-of-error-explorer" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mds-num { margin: 0; font-family: var(--f-code); font-size: .78rem; overflow-wrap: anywhere; }
.mds-num .bad { color: var(--pain); } .mds-num .good { color: var(--good); }
.mds-plot { width: 100%; height: 84px; display: block; border: 1px solid var(--line); background: var(--surface); }
.mds-plot .band { fill: var(--good-bg); } .mds-plot .in { fill: var(--accent); } .mds-plot .off { fill: var(--pain); }
.mds-plot line { stroke: var(--ink); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.mds-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
.mds-table { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .8rem; }
.mds-table caption { text-align: left; padding-bottom: 4px; }
.mds-table th, .mds-table td { border: 1px solid var(--line); padding: 4px 8px; text-align: right; font-weight: 400; }
.mds-table thead th { color: var(--ink-2); font-size: .7rem; }
.mds-list { list-style: none; padding-left: 0 !important; }
.mds-list li.got { color: var(--good); }
`;
