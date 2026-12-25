"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COLS, CUSTOMERS, DAYS, GROUPS, init, percent, range, result, step, type By, type Sort } from "./model";

export default function ColumnarFiles() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), seen = s.ran ? range(s) : null;
  const money = (n: number) => n.toLocaleString("en", { maximumFractionDigits: n < 100 ? 2 : 0 });
  return (
    <PgFrame title="How much of the file do you read?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="64 orders lie in 8 blocks, in random order. You want the total of day 9, which is 4 orders. How many blocks must be read?"
        options={[{ value: "1", label: "1 block" }, { value: "4", label: "4 at most, one per order" }, { value: "8", label: "All 8" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="8"
        explain="For each block the file knows only the smallest and the largest day. In random order every block runs from an early day to a late one, so day 9 could be in any of them." />

      <div className="pg-req">
        <span className="label">Your query</span>
        <div className="decf-row"><span>Columns</span>
          <div className="pg-actions" role="group" aria-label="Columns to read">
            {COLS.map((c) => <button key={c.id} className="pg-btn decf-col" aria-pressed={s.cols.includes(c.id)} onClick={() => dispatch({ type: "col", col: c.id })}>{s.cols.includes(c.id) ? "✓ " : ""}{c.id}</button>)}
            <button className="pg-btn" onClick={() => dispatch({ type: "all" })}>SELECT *</button>
          </div>
        </div>
        <div className="decf-row"><span>Filter</span>
          <PgChoice<By> label="Filter column" value={s.by} options={[{ value: "day", label: "one day" }, { value: "customer", label: "one customer" }]} onChange={(value) => dispatch({ type: "by", value })} />
          <label className="decf-val">{s.by} = {s.value}<input type="range" min={1} max={s.by === "day" ? DAYS : CUSTOMERS} value={s.value} onChange={(e) => dispatch({ type: "value", value: Number(e.target.value) })} /></label>
        </div>
        <div className="decf-row"><span>File is sorted by</span>
          <PgChoice<Sort> label="Sort order of the file" value={s.sort} options={[{ value: "none", label: "nothing" }, { value: "day", label: "day" }, { value: "customer", label: "customer" }]} onChange={(value) => dispatch({ type: "sort", value })} />
        </div>
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the query</PgButton>}
      </div>

      <div className="decf-file" aria-live="polite">
        <div className="decf-line decf-head"><span>block</span>{COLS.map((c) => <span key={c.id}>{c.id}</span>)}<span>{s.by} min–max</span></div>
        {r.groups.map((g, i) => (
          <div key={i} className="decf-line" aria-label={`Block ${i + 1}, ${s.by} ${g.min} to ${g.max}, ${s.ran ? (g.read ? "read" : "skipped") : "not read yet"}`}>
            <span>{i + 1}</span>
            {COLS.map((c) => <i key={c.id} className={s.ran && g.read && r.cols.includes(c.id) ? "on" : ""} />)}
            <span className={s.ran ? (g.read ? "hit" : "skip") : ""}>{g.min}–{g.max}{s.ran && (g.read ? (g.hits ? ` · ${g.hits} found` : " · nothing") : " · skipped")}</span>
          </div>
        ))}
        <div className="decf-foot">End of the file: where each block starts, and its min and max. A reader begins here.</div>
      </div>

      {s.ran && seen && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your price</span>
          <div className="decf-nums">
            <label>Table, TB<input type="number" min={0} value={s.tb} onChange={(e) => dispatch({ type: "num", field: "tb", value: Number(e.target.value) })} /></label>
            <label>Price for 1 TB read<input type="number" min={0} value={s.price} onChange={(e) => dispatch({ type: "num", field: "price", value: Number(e.target.value) })} /></label>
            <label>Runs a month<input type="number" min={0} value={s.runs} onChange={(e) => dispatch({ type: "num", field: "runs", value: Number(e.target.value) })} /></label>
          </div>
          <p>This query reads <b>{r.read} of {GROUPS} blocks</b> and <b>{percent(r.share)}</b> of the file to find {r.hits} orders. With your numbers it costs {money(r.cost)} a month.{seen.worst > seen.best && ` You have seen the share go from ${percent(seen.worst)} to ${percent(seen.best)}.`}</p>
          <p className="pg-takeaway">Name the columns you need, and sort the file by what people filter on. The skipping then happens by itself.</p>
        </div>
      )}
      <PgSources links={[{ title: "the Parquet file format", href: "https://parquet.apache.org/docs/file-format/" }, { title: "the Parquet page index", href: "https://parquet.apache.org/docs/file-format/pageindex/" }]} />
      <p className="pg-note">A small simulation of a columnar file. Real blocks hold very many rows, and compression makes the shares differ.</p>
    </PgFrame>
  );
}

const CSS = `
.decf-row { display: grid; grid-template-columns: 8em minmax(0, auto) minmax(0, 1fr); gap: 6px 10px; align-items: center; font-size: .9rem; }
.decf-row > .pg-actions { grid-column: 2 / -1; }
.decf-row > .pg-choice { justify-self: start; }
.decf-col { padding: 3px 8px; font-family: var(--f-code); font-size: .76rem; }
.decf-col[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
.decf-val { display: grid; gap: 2px; font-family: var(--f-code); font-size: .8rem; }
.decf-val input { width: 100%; accent-color: var(--accent); }
.pg-req > .pg-btn.primary { justify-self: start; }
.decf-file { display: grid; gap: 3px; }
.decf-line { display: grid; grid-template-columns: 2.6em .8fr .5fr .7fr .7fr .5fr 2.4fr 10.5em; gap: 3px; align-items: center; font-family: var(--f-code); font-size: .72rem; }
.decf-line > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.decf-head { color: var(--ink-2); font-size: .6rem; }
.decf-line i { height: 18px; border: 1px solid var(--line); background: var(--surface); transition: background .2s; }
.decf-line i.on { background: var(--accent); border-color: var(--accent); }
.decf-line .hit { color: var(--accent); }
.decf-line .skip { color: var(--ink-2); text-decoration: line-through; }
.decf-foot { border: 1px dashed var(--accent); padding: 4px 8px; font-size: .82rem; }
.decf-nums { display: flex; flex-wrap: wrap; gap: 8px 14px; }
.decf-nums label { display: grid; gap: 2px; font-size: .82rem; }
.decf-nums input { width: 8em; border: 1px solid var(--line); background: var(--surface); color: inherit; padding: 4px 6px; font-family: var(--f-code); }
@media (max-width: 640px) { .decf-row { grid-template-columns: minmax(0, 1fr); } .decf-row > .pg-actions { grid-column: auto; } .decf-line { grid-template-columns: 1.8em .8fr .5fr .7fr .7fr .5fr 1.6fr 7em; font-size: .6rem; } .decf-head span { font-size: .5rem; } }
@media (prefers-reduced-motion: reduce) { .decf-line i { transition: none; } }
`;
