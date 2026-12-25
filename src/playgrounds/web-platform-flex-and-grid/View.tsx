"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GAP, columns, edges, init, step, sum, type Basis } from "./model";

const CARDS = ["Sales", "Open orders today", "Stock", "Returns", "Waiting for payment", "Reviews"];
const n1 = (v: number) => String(Math.round(v * 10) / 10);

function Stepper({ label, value, onStep }: { label: string; value: number; onStep: (by: -1 | 1) => void }) {
  return (
    <span className="wfg-step" role="group" aria-label={label}>
      <button aria-label={`${label}, less`} disabled={value === 0} onClick={() => onStep(-1)}>−</button>
      <b>{value}</b>
      <button aria-label={`${label}, more`} disabled={value === 4} onClick={() => onStep(1)}>+</button>
    </span>
  );
}

export default function FlexPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const row = useRef<HTMLDivElement>(null), board = useRef<HTMLDivElement>(null);
  const [real, setReal] = useState<{ width: number; sizes: number[] }>({ width: s.width, sizes: [] });
  const [cards, setCards] = useState({ width: 0, lefts: 0 });
  const [page, setPage] = useState(0);

  useEffect(() => {
    const ro = new ResizeObserver((e) => setPage(e[0].contentRect.width));
    if (row.current?.parentElement) ro.observe(row.current.parentElement);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (row.current) setReal({ width: row.current.clientWidth, sizes: [...row.current.children].map((c) => c.getBoundingClientRect().width) });
    if (board.current) {
      const lefts = edges([...board.current.children].map((c) => c.getBoundingClientRect().left));
      setCards({ width: board.current.clientWidth, lefts });
    }
  }, [s.width, s.items, s.basis, s.board, s.boardWidth, page]);
  useEffect(() => { if (cards.lefts) dispatch({ type: "seen", edges: cards.lefts }); }, [cards, s.board, dispatch]);

  const m = sum(s, real.width);
  const sign = (v: number) => (v >= 0 ? "+ " : "− ") + n1(Math.abs(v));
  const col = columns(cards.width, 120);

  return (
    <PgFrame title="Who gets the free space" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The panels start with 40, 100 and 60 px, and the row has room to spare. All three get flex-grow: 1. How wide are they then?"
        options={[{ value: "equal", label: "All equal" }, { value: "own", label: "Each a little wider, still different" }, { value: "big", label: "Sales gets the most extra" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.revealed} answer="own"
        explain="Grow splits only the free space. Everyone gets the same extra, and it is added to different starts."
      />

      <div className="pg-card">
        <span className="label">A real flex row, {real.width} px</span>
        <div className="wfg-hold"><div ref={row} className="wfg-row" style={{ width: s.width }}>
          {s.items.map((it) => (
            <div key={it.name} style={{ flexBasis: s.basis === "own" ? it.own : 0, flexGrow: it.grow, flexShrink: it.shrink }}><span>{it.name}</span></div>
          ))}
        </div></div>
        <label className="wfg-range"><span>Width of the row</span><input type="range" min={100} max={640} value={s.width} onChange={(e) => dispatch({ type: "width", width: Number(e.target.value) })} aria-valuetext={`${real.width} pixels`} /></label>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "growAll" })}>Grow 1 for all</PgButton>
          <PgChoice<Basis> label="Starting width" value={s.basis} options={[{ value: "own", label: "start: own width" }, { value: "zero", label: "start: 0" }]} onChange={(basis) => dispatch({ type: "basis", basis })} />
        </div>
        <p className="wfg-sum" aria-live="polite">
          Free space: {real.width} − {m.gaps} (gaps) − {m.started} (starts) = <b className={m.free < 0 ? "neg" : ""}>{n1(m.free)} px</b>
        </p>
        <div className="wfg-table" role="table" aria-label="Where the pixels went">
          <div role="row" className="head"><span role="columnheader">panel</span><span role="columnheader">grow</span><span role="columnheader">shrink</span><span role="columnheader">start and share</span><span role="columnheader">browser</span></div>
          {s.items.map((it, i) => (
            <div role="row" key={it.name}>
              <span role="cell">{it.name}</span>
              <span role="cell"><Stepper label={`Grow of ${it.name}`} value={it.grow} onStep={(by) => dispatch({ type: "grow", i, by })} /></span>
              <span role="cell"><Stepper label={`Shrink of ${it.name}`} value={it.shrink} onStep={(by) => dispatch({ type: "shrink", i, by })} /></span>
              <span role="cell">{s.basis === "own" ? it.own : 0} {sign(m.parts[i])}</span>
              <b role="cell">{n1(real.sizes[i] ?? 0)}</b>
            </div>
          ))}
        </div>
        <p className="pg-note">{m.free < 0 ? "There is too little space. Each panel gives up in proportion to shrink × start, so a wide one gives more." : s.items.some((i) => i.grow) ? "The free space is split by the grow numbers." : "Nobody grows, so the free space stays empty at the end of the row."}</p>
      </div>

      <div className="pg-card">
        <span className="label">Six cards, {cards.width} px</span>
        <PgChoice<"flex" | "grid"> label="Layout of the six cards" value={s.board} options={[{ value: "flex", label: "flex-wrap, flex: 1 1 auto" }, { value: "grid", label: "grid, auto-fill, minmax(120px, 1fr)" }]} onChange={(b) => dispatch({ type: "board", board: b })} />
        <div className="wfg-hold"><div ref={board} className={"wfg-board " + s.board} style={{ width: s.boardWidth }}>{CARDS.map((c) => <div key={c}>{c}</div>)}</div></div>
        <label className="wfg-range"><span>Width of the dashboard</span><input type="range" min={200} max={640} value={s.boardWidth} onChange={(e) => dispatch({ type: "boardWidth", width: Number(e.target.value) })} aria-valuetext={`${cards.width} pixels`} /></label>
        <p className="pg-explain" aria-live="polite">
          {s.board === "flex" ? `The left edges of the cards stand at ${cards.lefts} different places. Each row shared its own free space.` : `${col.n} ${col.n === 1 ? "column" : "columns"} of ${n1(col.each)} px, and ${cards.lefts} left ${cards.lefts === 1 ? "edge" : "edges"}. Every row uses the same columns.`}
        </p>
      </div>

      {s.revealed && s.seen.flex !== null && s.seen.grid !== null && (
        <div className="pg-result">
          <span className="label">Your dashboard</span>
          <p>At {cards.width} px, your six cards had {s.seen.flex} different left edges with flex and {s.seen.grid} with grid. In the row above, {n1(m.free)} px of free space were shared, and the panels are {real.sizes.map(n1).join(", ")} px wide.</p>
          <p className="pg-takeaway">Flex asks the items first and shares the rest. Grid asks the container first, and the items follow.</p>
        </div>
      )}
      <PgSources links={[
        { title: "MDN, Basic concepts of flexbox", href: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Flexible_box_layout/Basic_concepts" },
        { title: "MDN, Basic concepts of grid layout", href: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Grid_layout/Basic_concepts" },
      ]} />
      <p className="pg-note">The panels have min-width: 0, so that the plain sums hold. Gaps are {GAP} px.</p>
    </PgFrame>
  );
}

const CSS = `
.wfg-hold { overflow: hidden; }
.wfg-row { display: flex; gap: 8px; max-width: 100%; height: 58px; background: repeating-linear-gradient(90deg, var(--surface-2) 0 1px, transparent 1px 10px); outline: 1px dashed var(--line); outline-offset: -1px; }
.wfg-row > div { min-width: 0; overflow: hidden; display: grid; place-items: center; background: var(--hl); border-block: 2px solid var(--accent); font-size: .78rem; }
.wfg-row > div:nth-child(2) { background: var(--good-bg); border-color: var(--good); }
.wfg-row > div:nth-child(3) { background: var(--pain-bg); border-color: var(--pain); }
.wfg-range { display: grid; gap: 3px; font-size: .92rem; }
.wfg-sum { margin: 0; font-family: var(--f-code); font-size: .78rem; }
.wfg-sum b.neg { color: var(--pain); }
.wfg-table { display: grid; font-size: .84rem; }
.wfg-table > div { display: grid; grid-template-columns: minmax(3.2em, 1fr) 82px 82px minmax(4.6em, 1fr) 3.2em; gap: 6px; align-items: center; padding: 4px 0; border-top: 1px solid var(--line); }
.wfg-table .head { font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); border-top: 0; }
.wfg-step { display: inline-flex; align-items: center; gap: 4px; }
.wfg-step b { min-width: 1.2em; text-align: center; font-family: var(--f-code); font-size: .8rem; }
.wfg-step button { border: 1px solid var(--line); background: var(--surface); width: 28px; height: 28px; padding: 0; }
.wfg-step button:disabled { opacity: .4; }
.wfg-board { max-width: 100%; gap: 8px; }
.wfg-board.flex { display: flex; flex-wrap: wrap; }
.wfg-board.flex > div { flex: 1 1 auto; }
.wfg-board.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); }
.wfg-board > div { border: 1px solid var(--accent); background: var(--surface); padding: 10px; font-size: .84rem; }
@media (max-width: 480px) {
  .wfg-table > div { grid-template-columns: 82px 82px minmax(0, 1fr) 2.6em; }
  .wfg-table > div > :first-child { grid-column: 1 / -1; font-weight: 600; }
  .wfg-table .head > :first-child { display: none; }
}
`;
