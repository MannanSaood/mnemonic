"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  HEAP, PAGE, SIZES, VERSIONS, VERSION_LABEL, init, numbers, open, replay, step,
  type Guess, type Piece, type Version,
} from "./model";

const CSS = `
.osfs-heap { display: grid; gap: 4px; }
.osfs-row { display: flex; gap: 0; border: 1px solid var(--line); }
.osfs-row > * { box-sizing: border-box; height: 34px; min-width: 0; padding: 0; font-family: var(--f-code); font-size: .74rem; overflow: hidden; display: grid; place-items: center; border-radius: 0; }
.osfs-live { background: linear-gradient(to right, var(--accent) var(--fill), var(--pain) var(--fill)); color: var(--accent-ink); border: 1px solid var(--surface); cursor: pointer; }
.osfs-live:focus-visible { outline: 2px solid var(--ink); outline-offset: -3px; }
.osfs-free { background: var(--surface); color: var(--ink-2); border: 1px dashed var(--line); }
.osfs-ctl { display: grid; gap: 8px; }
.osfs-ctl > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.osfs-ctl .label { min-width: 3.6em; }
.osfs-note { margin: 0; min-height: 1.5em; }
.osfs-wrap { overflow-x: auto; }
.osfs-table { width: 100%; border-collapse: collapse; font-size: .88rem; }
.osfs-table th, .osfs-table td { padding: 4px 6px; border-bottom: 1px solid var(--line); text-align: right; font-variant-numeric: tabular-nums; }
.osfs-table th:first-child, .osfs-table td:first-child { text-align: left; }
.osfs-table .on { font-weight: 700; }
.osfs-table .no { color: var(--pain); font-weight: 700; }
.osfs-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .85rem; color: var(--ink-2); margin: 0; }
.osfs-key i { display: inline-block; width: 12px; height: 12px; margin-right: 5px; vertical-align: -1px; border: 1px solid var(--line); }
`;
const ROWS = HEAP / PAGE;
/** The part of a piece that falls in one row of the drawing. */
const inRow = (p: Piece, r: number) => {
  const from = Math.max(p.at, r * PAGE), to = Math.min(p.at + p.size, (r + 1) * PAGE);
  return to > from ? { from, n: to - from } : null;
};
const RULE: Record<Version, string> = {
  cut: "Take the first free piece that is big enough and cut off the rest. A freed block goes back as it is.",
  join: "The same, and a freed block is joined with the free pieces right before and after it.",
  classes: "Round up to 4, 8 or 16 KB. Each row is a page with slots of one size. A page with no live block can take any size.",
};

export default function AllocatorPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const heap = replay(s.version, s.ops), n = numbers(s.version, s.ops);
  const some = open(s.ops).length > 0, r = s.refusals;
  return (
    <PgFrame title="64 KB, cut into pieces" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        You are the program that asks for memory. Place blocks, press a block to free it, and try to get a 12 KB request refused while plenty is free. <b>Fill the heap with 3 KB blocks, free all of them, and ask for 12 KB.</b>
      </p>
      <PgPredict<Guess>
        question="The heap was full of 3 KB blocks, and every one is freed. All 64 KB is free. The allocator cuts pieces and does nothing else. Does a 12 KB request fit?"
        options={[{ value: "fits", label: "Yes, everything is free" }, { value: "refused", label: "No, it is refused" }]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={r.cut !== undefined} answer="refused"
        explain={`${r.cut?.free ?? 64} KB is free, in pieces of at most ${r.cut?.largest ?? 3} KB. The cuts are still there although the blocks are gone.`}
      />
      <div>
        <span className="label">Allocator</span>
        <PgChoice<Version> label="Allocator" value={s.version} onChange={(version) => dispatch({ type: "version", version })} options={VERSIONS.map((v) => ({ value: v, label: VERSION_LABEL[v] }))} />
        <p className="pg-note">{RULE[s.version]}</p>
      </div>
      <div className="osfs-ctl">
        <div><span className="label">Fill</span>
          <PgButton primary onClick={() => dispatch({ type: "start", start: "small" })}>21 of 3 KB</PgButton>
          <PgButton onClick={() => dispatch({ type: "start", start: "mixed" })}>6 and 3 KB in turn</PgButton></div>
        <div><span className="label">Free</span>
          <PgButton onClick={() => dispatch({ type: "freeAll" })} disabled={!some}>All</PgButton>
          <PgButton onClick={() => dispatch({ type: "freeOther" })} disabled={!some}>Every second</PgButton>
          <PgButton onClick={() => dispatch({ type: "freeSize", size: 6 })} disabled={!open(s.ops).some((o) => o.size === 6)}>All 6 KB</PgButton></div>
        <div><span className="label">Ask for</span>
          {SIZES.map((k) => <PgButton key={k} primary={k === 12} onClick={() => dispatch({ type: "alloc", size: k })}>{k} KB</PgButton>)}</div>
      </div>
      <div className="pg-card">
        <span className="label">{n.free} KB free, largest piece {n.largest} KB</span>
        <div className="osfs-heap">
          {Array.from({ length: ROWS }, (_, row) => (
            <div key={row} className="osfs-row">
              {heap.pieces.map((p) => {
                const part = inRow(p, row);
                if (!part) return null;
                const style = { width: `${(part.n / PAGE) * 100}%`, "--fill": `${(p.want / p.size) * 100}%` } as React.CSSProperties;
                const first = part.from === p.at;
                return p.id === null
                  ? <span key={p.at} className="osfs-free" style={style}>{first ? p.size : ""}</span>
                  : <button key={p.at} className="osfs-live" style={style} tabIndex={first ? 0 : -1} aria-hidden={!first} aria-label={`Free the ${p.want} KB block at ${p.at} KB`} title="Press to free" onClick={() => dispatch({ type: "free", id: p.id! })}>{first ? p.want : ""}</button>;
              })}
            </div>
          ))}
        </div>
        <p className="osfs-key"><span><i style={{ background: "var(--accent)" }} />in use, press to free</span><span><i style={{ background: "var(--pain)" }} />handed out and unused</span><span><i style={{ borderStyle: "dashed" }} />free</span></p>
        <p className="osfs-note" aria-live="polite">{s.note}</p>
      </div>

      {s.ops.length > 0 && (
        <div className="pg-card">
          <span className="label">The same requests in all three</span>
          <div className="osfs-wrap"><table className="osfs-table">
            <thead><tr><th>Allocator</th><th>Refused</th><th>Unused inside</th><th>Free</th><th>Next 12 KB</th></tr></thead>
            <tbody>{VERSIONS.map((v) => {
              const x = numbers(v, s.ops);
              return <tr key={v} className={v === s.version ? "on" : ""}><td>{VERSION_LABEL[v]}</td><td>{x.refused}</td><td>{x.inside} KB</td><td>{x.free} KB</td><td className={x.fits ? "" : "no"}>{x.fits ? "fits" : "refused"}</td></tr>;
            })}</tbody>
          </table></div>
        </div>
      )}

      {(r.cut || r.join || r.classes) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            {VERSIONS.filter((v) => r[v]).map((v) => <span key={v}><b>{VERSION_LABEL[v]}</b> refused 12 KB with <b>{r[v]!.free} KB</b> free, because the largest piece was {r[v]!.largest} KB. </span>)}
            {s.served.length > 0 && <>It fitted with {s.served.map((v) => VERSION_LABEL[v]).join(" and ")}.</>}
          </p>
          <p className="pg-takeaway">
            Joining undoes every cut that has no live block beside it. What it cannot undo are the blocks that stay. Size classes keep those together, and pay with unused space inside each slot.
            {!r.join && " Now choose Cut and join, fill with 6 and 3 KB in turn, and free all the 6 KB blocks."}
            {r.join && !r.classes && " Can you get Size classes to refuse 12 KB too?"}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Sam Rose, Memory allocation", href: "https://samwho.dev/memory-allocation/" },
        { title: "OSTEP homework, malloc.py", href: "https://github.com/remzi-arpacidusseau/ostep-homework" },
      ]} />
    </PgFrame>
  );
}
