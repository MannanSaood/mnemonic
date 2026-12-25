"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { OBJECTS, PER_SLAB, WANT, free, freeBlocks, init, largest, pages, place, revealed, step, type Guess, type Mode } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "works", label: "It works, enough pages are free" },
  { value: "fails", label: "It fails" },
  { value: "moves", label: "It works, objects are moved" },
];

export default function PagesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const used = pages(st), blocks = freeBlocks(used), at = place(used), max = largest(used), n = free(used), live = st.live.filter(Boolean).length;
  const inBig = (p: number) => st.big === "ok" && at !== null && p >= at && p < at + WANT;
  return (
    <PgFrame title="Sixteen pages" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">The kernel has 16 pages and {OBJECTS} small objects. <b>Later a driver needs {WANT} pages in a row.</b> The objects cannot be moved, since other parts of the kernel hold pointers to them.</p>

      <PgPredict<Guess>
        question="Each object has a page of its own. Every second object is freed, so 8 pages are free. A driver asks for 8 pages in a row. What happens?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="fails"
        explain="The free pages are single ones between used ones. Enough memory is free, and none of it is in one piece."
      />

      <div className="pg-card">
        <span className="label">1 · The objects</span>
        <PgChoice<Mode> label="Where the objects live" value={st.mode} onChange={(x) => dispatch({ type: "mode", value: x })}
          options={[{ value: "page", label: "A page for each" }, { value: "slab", label: `A slab, ${PER_SLAB} per page` }]} />
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "half" })} disabled={st.stage !== "empty"}>Free every second one</PgButton>
          <PgButton onClick={() => dispatch({ type: "rest" })} disabled={st.stage !== "half"}>Free the rest</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "ask" })}>Ask for {WANT} in a row</PgButton>
        </div>
        <div className="lka-pages" role="img" aria-label={`${n} pages free, ${live} objects. Largest free block: ${max} pages.`}>
          {used.map((u, p) => (
            <span key={p} className={inBig(p) ? "big" : u ? "used" : "free"}>
              <i>{p}</i>
              {st.mode === "slab" && p * PER_SLAB < OBJECTS && u > 0
                ? <em>{Array.from({ length: PER_SLAB }, (_, k) => <b key={k} className={st.live[p * PER_SLAB + k] ? "on" : ""} />)}</em>
                : <em>{u > 0 && <b className="on" />}</em>}
            </span>
          ))}
        </div>
        <p className="lka-lists"><b>Free blocks:</b> {[1, 2, 4, 8, 16].map((size) => <span key={size}>{size}: {blocks.filter((b) => b.size === size).length}</span>)}</p>
        <dl className="pg-stats">
          <div><dt>Objects</dt><dd>{live}</dd></div>
          <div><dt>Free pages</dt><dd>{n}</dd></div>
          <div className={max < WANT ? "bad" : ""}><dt>Longest block</dt><dd>{max}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">The driver</span>
        <p>{st.big === "none" ? "It has not asked yet."
          : st.big === "ok" ? `It gets pages ${at} to ${at! + WANT - 1}.${st.stage === "free" ? " The free neighbours had joined into larger blocks." : st.mode === "slab" ? ` The objects sit together on ${used.filter(Boolean).length} pages.` : ""}`
          : `It gets nothing. ${n} pages are free, and the longest block has ${max}.`}
          {st.mode === "slab" && st.stage === "half" ? " Half of the objects are gone, and not one page came back. Each page still holds two of them." : ""}</p>
        <p className="pg-takeaway">What counts is how the free pages lie. A slab keeps small objects together, and pays for it with pages that one object can hold on to.</p>
      </div>

      <PgSources links={[
        { title: "Linux kernel, memory allocation guide", href: "https://docs.kernel.org/core-api/memory-allocation.html" },
        { title: "slabinfo(5)", href: "https://man7.org/linux/man-pages/man5/slabinfo.5.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.lka-pages { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 3px; max-width: 34rem; }
.lka-pages span { display: grid; grid-template-rows: auto 1fr; min-height: 44px; border: 1px solid var(--line); padding: 2px 3px; }
.lka-pages i { font-style: normal; font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); }
.lka-pages em { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; align-content: center; justify-items: center; }
.lka-pages em b { width: 9px; height: 9px; border: 1px solid var(--accent); } .lka-pages em b.on { background: var(--accent); }
.lka-pages em b:only-child { grid-column: 1 / -1; }
.lka-pages .used { background: var(--surface-2); }
.lka-pages .free { background: var(--good-bg); }
.lka-pages .big { background: var(--good-bg); border-color: var(--good); box-shadow: inset 0 0 0 1px var(--good); }
.lka-lists { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 0; font-size: .84rem; } .lka-lists span { font-family: var(--f-code); font-size: .78rem; }
`;
