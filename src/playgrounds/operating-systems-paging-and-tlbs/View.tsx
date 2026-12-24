"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BIG, BLOCK, BLOCKS, ENTRIES, CHECKS, WALK, init, key, pageBytes, reach, result, step, walks,
  type Guess, type Order, type Page, type Setup, type Size,
} from "./model";

const CSS = `
.osptl-map { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; }
.osptl-map button { border: 1px solid var(--line); background: var(--surface); color: var(--ink); min-height: 38px; padding: 2px; font-family: var(--f-code); font-size: .68rem; cursor: pointer; transition: background .2s var(--ease); }
.osptl-map button.in { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.osptl-map button.now { outline: 3px solid var(--ink); outline-offset: -3px; }
.osptl-strip { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); gap: 2px; }
.osptl-strip i { height: 14px; border: 1px solid var(--line); background: var(--surface); box-sizing: border-box; }
.osptl-strip i.hit { background: var(--good); border-color: var(--good); }
.osptl-strip i.miss { background: repeating-linear-gradient(45deg, var(--pain), var(--pain) 2px, var(--pain-bg) 2px, var(--pain-bg) 4px); border-color: var(--pain); }
.osptl-tlb { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
.osptl-tlb span { border: 1px dashed var(--line); padding: 4px 6px; font-family: var(--f-code); font-size: .7rem; min-height: 1.4em; }
.osptl-tlb span.on { border: 1px solid var(--accent); }
.osptl-controls { display: flex; flex-wrap: wrap; gap: 8px 14px; }
.osptl-controls > div { display: grid; gap: 4px; }
.osptl-table { width: 100%; border-collapse: collapse; font-size: .88rem; }
.osptl-table th, .osptl-table td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--line); }
.osptl-table td:last-child, .osptl-table th:last-child { text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 480px) { .osptl-map { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
@media (prefers-reduced-motion: reduce) { .osptl-map button { transition: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "four", label: "4, as before" },
  { value: "sixteen", label: "16, one per page" },
  { value: "most", label: "More than 30" },
];
const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(4, "0")}`;
const name = (s: Setup) => `${s.size === "small" ? "16 KB" : "64 KB"}, ${s.order === "signin" ? "as they signed in" : "sorted by address"}, ${s.page} KB pages`;

export default function PagingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const set = (setup: Partial<Setup>) => dispatch({ type: "set", setup });
  const big = result(s, BIG);
  const small = result(s, { ...BIG, size: "small" });
  const fixes = s.runs.filter((r) => r.setup.size === "big" && key(r.setup) !== key(BIG));
  const best = fixes.length ? fixes.reduce((a, b) => (b.walks < a.walks ? b : a)) : null;
  const perPage = pageBytes(s.page) / BLOCK;
  const finished = s.done.length === CHECKS;
  return (
    <PgFrame title="How far the TLB reaches" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A billing sweep checks {CHECKS} accounts in a table. The CPU remembers {ENTRIES} translations in its TLB. An address in any other page costs a walk of {WALK} extra memory reads. <b>Run the batch, grow the table, then get the walks back under 17.</b>
      </p>

      <PgPredict<Guess>
        question={`With a 16 KB table the ${CHECKS} checks need 4 walks, one for each page. The table grows to 64 KB, which is 16 pages. How many walks do the same checks need now?`}
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={big !== null} answer="most"
        explain={`It took ${big} walks. There are only 16 pages, but the TLB holds ${ENTRIES}, so most pages are forgotten before the next check comes back to them.`}
      />

      <div className="osptl-controls">
        <div><span className="label">Table</span>
          <PgChoice<Size> label="Table size" value={s.size} onChange={(size) => set({ size })} options={[{ value: "small", label: "16 KB" }, { value: "big", label: "64 KB" }]} /></div>
        <div><span className="label">Order of checks</span>
          <PgChoice<Order> label="Order of checks" value={s.order} onChange={(order) => set({ order })} options={[{ value: "signin", label: "As they signed in" }, { value: "sorted", label: "Sorted by address" }]} /></div>
        <div><span className="label">Page size</span>
          <PgChoice<Page> label="Page size" value={s.page} onChange={(page) => set({ page })} options={[{ value: "4", label: "4 KB" }, { value: "16", label: "16 KB" }]} /></div>
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the {CHECKS} checks</PgButton>
        <PgButton onClick={() => dispatch({ type: "next" })} disabled={finished}>One check</PgButton>
      </div>

      <div className="pg-card">
        <span className="label">The table, in blocks of 4 KB. Filled means the TLB covers it. Press one to touch it.</span>
        <div className="osptl-map">
          {Array.from({ length: BLOCKS[s.size] }, (_, b) => {
            const page = Math.floor(b / perPage), covered = s.tlb.includes(page);
            const now = s.last !== null && Math.floor(s.last.va / BLOCK) === b;
            return <button key={b} className={(covered ? "in" : "") + (now ? " now" : "")} onClick={() => dispatch({ type: "touch", block: b })} aria-label={`Block ${b}, page ${page}, ${covered ? "in the TLB" : "not in the TLB"}`}>pg {page}</button>;
          })}
        </div>
        <span className="label">TLB, least recently used first. Reach: {ENTRIES} x {s.page} KB = {reach(s.page)} KB</span>
        <div className="osptl-tlb">
          {Array.from({ length: ENTRIES }, (_, i) => <span key={i} className={s.tlb[i] === undefined ? "" : "on"}>{s.tlb[i] === undefined ? "empty" : `page ${s.tlb[i]}`}</span>)}
        </div>
        <p className="pg-note" aria-live="polite">
          {!s.last ? "The TLB is empty. The first touch of any page needs a walk." : <>
            Address {hex(s.last.va)} is page {s.last.page}, offset {s.last.offset}.{" "}
            {s.last.hit ? `The TLB had it: frame ${s.last.frame}, 1 memory read.` : `Not in the TLB: ${WALK} reads to walk the page table, then the data in frame ${s.last.frame}.`}
            {s.last.evicted !== null && ` Page ${s.last.evicted} lost its place.`}
          </>}
        </p>
      </div>

      <div className="pg-card">
        <span className="label">This batch: {s.done.length} of {CHECKS} checks, {walks(s)} walks</span>
        <div className="osptl-strip" role="img" aria-label={`${s.done.length - walks(s)} TLB hits and ${walks(s)} walks so far`}>
          {Array.from({ length: CHECKS }, (_, i) => <i key={i} className={s.done[i] === undefined ? "" : s.done[i] ? "hit" : "miss"} />)}
        </div>
        <p className="pg-note">Solid is a hit. Striped is a walk.</p>
        {s.runs.length > 0 && (
          <table className="osptl-table">
            <thead><tr><th>Your runs</th><th>Walks</th></tr></thead>
            <tbody>{s.runs.map((r) => <tr key={key(r.setup)}><td>{name(r.setup)}</td><td>{r.walks}</td></tr>)}</tbody>
          </table>
        )}
      </div>

      {big !== null && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            {small !== null && <>The 16 KB table took <b>{small}</b> walks. </>}
            The 64 KB table took <b>{big}</b> for the same {CHECKS} checks, so {CHECKS} useful reads became <b>{CHECKS + big * WALK}</b>.
            {best && <> With {best.setup.order === "sorted" ? "sorted accounts" : "accounts as they signed in"} and {best.setup.page} KB pages it took <b>{best.walks}</b> walks.</>}
          </p>
          <p className="pg-takeaway">
            {best
              ? "The TLB did not grow. You either came back to a page while its translation was still there, or made each translation cover more."
              : "Now fix it without a bigger TLB. Change the order of the checks, or the page size."}
          </p>
        </div>
      )}
      <p className="pg-note">Tiny numbers to make it visible. Real CPUs hold a thousand or more translations, and part of a walk is often answered by the data caches.</p>

      <PgSources links={[
        { title: "UW CSE 351 virtual memory simulator", href: "https://courses.cs.washington.edu/courses/cse351/vmsim/" },
        { title: "OSTEP, Translation Lookaside Buffers", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/vm-tlbs.pdf" },
      ]} />
    </PgFrame>
  );
}
