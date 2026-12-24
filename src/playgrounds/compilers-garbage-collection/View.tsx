"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CUTTABLE, EDGES, GOALS, IDS, OBJECTS, ROOTS, broken, count, init, kb, needed, present, reachable, running, step, type EdgeId, type Mode, type ObjId, type RootId } from "./model";

type Guess = "all" | "invoice" | "nothing";
const size = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)} MB` : `${n} KB`);

/* Boxes in a 340 x 292 drawing: roots on the left, objects to the right. */
const W = 98, H = 42;
const AT: Record<ObjId | RootId, [number, number]> = {
  "g-settings": [2, 6], "g-recent": [2, 84], stack: [2, 162],
  settings: [122, 6], template: [240, 6], entry: [122, 84], order: [122, 162], invoice: [240, 162], customer: [122, 244],
};
const LINES: Record<EdgeId, [number, number, number, number]> = {
  "keeps-settings": [100, 27, 119, 27], uses: [220, 27, 237, 27], "keeps-entry": [100, 105, 119, 105], local: [100, 183, 119, 183],
  "entry-order": [171, 126, 171, 159], "order-invoice": [220, 183, 237, 183], "order-customer": [158, 204, 158, 241], "customer-order": [184, 244, 184, 207],
};

export default function GcPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const live = st.heap.live, reach = reachable(st.heap), need = needed(st.heap);
  const edges = present(st.heap);
  const run = running(st), tracing = st.mode === "tracing";
  const bad = broken(st);
  const status = (x: ObjId) => (!live.includes(x) ? "freed" : st.mark?.done.includes(x) ? "marked" : st.mark?.work.includes(x) ? "waiting" : !tracing ? `count ${count(st.heap, x)}` : !reach.includes(x) ? "unreachable" : !need.includes(x) ? "not needed" : "in use");
  const results = Object.entries(st.results) as [Mode, { left: number; waste: number; cut: number }][];
  const mine = st.results[st.mode];

  return (
    <PgFrame title="The script is over. What stays?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A script handled one order: 40 MB of invoice, a customer, and an order that links them. It has ended and will not use them again. A log entry of 1 KB in a global list still refers to the order. The collector runs. What does it free?"
        options={[{ value: "all", label: "All of the order's data" }, { value: "invoice", label: "The invoice, not the order" }, { value: "nothing", label: "Nothing" }]}
        value={guess} onChange={setGuess} revealed={st.goals.leak} answer="nothing"
        explain="The collector cannot know that the script is done with the data. It can only follow references. The global list leads to the entry, the entry to the order, and the order to everything else."
      />

      <PgChoice<Mode> label="Collector" value={st.mode} options={[{ value: "tracing", label: "Mark-sweep" }, { value: "counting", label: "Reference counting" }]} onChange={(mode) => dispatch({ type: "mode", mode })} />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Roots and objects</span>
          <svg className="cgc-map" viewBox="0 0 340 292" role="img" aria-label={`Objects: ${IDS.map((x) => `${OBJECTS[x].label} ${status(x)}`).join(", ")}`}>
            <defs><marker id="cgc-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 z" /></marker></defs>
            {edges.map((e) => { const [x1, y1, x2, y2] = LINES[e.id]; return <line key={e.id} x1={x1} y1={y1} x2={x2} y2={y2} className={live.includes(e.to) ? "" : "dead"} markerEnd="url(#cgc-tip)" />; })}
            {(Object.keys(ROOTS) as RootId[]).map((r) => {
              const [x, y] = AT[r], [kind, name] = ROOTS[r].split(": ");
              const off = r === "stack" && (!run || (tracing && !st.scanStack));
              return <g key={r} className={"cgc-root" + (off ? " off" : "")}><rect x={x} y={y} width={W} height={H} /><text x={x + 8} y={y + 17}>{name}</text><text x={x + 8} y={y + 33} className="sub">{r === "stack" ? (!run ? "stack, gone" : off ? "stack, skipped" : "stack") : kind}</text></g>;
            })}
            {IDS.map((x) => {
              const [px, py] = AT[x], s = status(x);
              const waste = live.includes(x) && !need.includes(x);
              return <g key={x} className={"cgc-obj" + (s === "freed" ? " freed" : s === "marked" ? " marked" : s === "waiting" ? " waiting" : waste ? " waste" : "")}><rect x={px} y={py} width={W} height={H} /><text x={px + 8} y={py + 17}>{OBJECTS[x].label}</text><text x={px + 8} y={py + 33} className="sub">{size(OBJECTS[x].kb)}, {s}</text></g>;
            })}
          </svg>
        </div>

        <div className="pg-card">
          <span className="label">The program</span>
          <div className="pg-actions">
            <PgButton primary onClick={() => dispatch({ type: "end" })} disabled={!run || !!st.mark || bad}>{run ? "End the script" : "The script has ended"}</PgButton>
            <PgButton onClick={() => dispatch({ type: "again" })}>Start again</PgButton>
          </div>
          <span className="label">Remove a reference</span>
          <div className="pg-actions">
            {CUTTABLE.map((id) => { const e = EDGES.find((x) => x.id === id)!; return <PgButton key={id} onClick={() => dispatch({ type: "cut", edge: id })} disabled={!!st.mark || !edges.some((x) => x.id === id)}><code className="cgc-ref">{e.label}</code></PgButton>; })}
          </div>
          {tracing ? (
            <>
              <span className="label">The collector</span>
              <div className="pg-actions">
                <PgButton primary onClick={() => dispatch({ type: "collect" })}>{st.mark ? "Finish collecting" : "Collect"}</PgButton>
                <PgButton onClick={() => dispatch({ type: "scan" })}>{!st.mark ? "Mark step by step" : st.mark.work.length ? `Look into ${OBJECTS[st.mark.work[0]].label}` : "Sweep"}</PgButton>
                <button className="pg-btn" aria-pressed={!st.scanStack} disabled={!!st.mark} onClick={() => dispatch({ type: "stack" })}>Forget the stack: {st.scanStack ? "no" : "yes"}</button>
              </div>
            </>
          ) : <p className="cgc-small">There is nothing to start. Each removal lowers a count, and an object is freed when its count reaches 0.</p>}
          <p className={"cgc-why" + (bad ? " bad" : "")} aria-live="polite">{st.note}</p>
          <dl className="pg-stats cgc-stats">
            <div><dt>In memory</dt><dd>{size(kb(live))}</dd></div>
            <div><dt>Needed</dt><dd>{size(kb(need))}</dd></div>
            <div className={kb(live) > kb(need) ? "bad" : ""}><dt>Kept for nothing</dt><dd>{size(kb(live) - kb(need))}</dd></div>
            <div><dt>{tracing ? "Objects visited" : "Count changes"}</dt><dd>{tracing ? st.visits : st.counts}</dd></div>
          </dl>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cgc-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {results.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">After the script ended</span>
          {results.map(([m, r]) => (
            <p key={m}>{m === "tracing" ? "Mark-sweep" : "Reference counting"}, with {r.cut === 0 ? "no reference" : r.cut === 1 ? "one reference" : `${r.cut} references`} removed: <b>{size(r.left)}</b> in memory, <b>{size(r.waste)}</b> of it kept for nothing.</p>
          ))}
          <p className="pg-takeaway">
            {mine && mine.waste > 0
              ? live.some((x) => !reach.includes(x)) ? (tracing ? "Some of it can go now, and it goes when the collector runs. " : `${size(mine.waste)} stay because order and customer count each other. `) : `${size(mine.waste)} hang on one path of references from a root. `
              : mine ? "Nothing is kept for nothing now. " : ""}
            A collector keeps what can be reached, because it cannot know what is needed. To let data go, find the path from a root and cut it.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "GC Explorer", href: "https://ekr.github.io/gcexplorer/doc/about/index.html" },
        { title: "Visualizing Garbage Collection Algorithms", href: "https://spin.atomicobject.com/visualizing-garbage-collection-algorithms/" },
        { title: "Crafting Interpreters, Garbage Collection", href: "https://craftinginterpreters.com/garbage-collection.html" },
      ]} />

      <style>{`
        .cgc-small { font-size: .88rem; margin: 0; color: var(--ink-2); }
        .cgc-map { width: 100%; max-width: 460px; height: auto; display: block; margin: 0 auto; }
        .cgc-map text { font-family: var(--f-code); font-size: 11px; fill: var(--ink); }
        .cgc-map text.sub { font-size: 9px; fill: var(--ink-2); }
        .cgc-map rect { fill: var(--surface); stroke: var(--line); stroke-width: 1.2; transition: fill .2s, stroke .2s; }
        .cgc-map line { stroke: var(--ink-2); stroke-width: 1.4; }
        .cgc-map line.dead { stroke: var(--pain); stroke-dasharray: 3 3; }
        .cgc-map marker path { fill: var(--ink-2); }
        .cgc-root rect { fill: var(--surface-2); stroke: var(--ink-2); }
        .cgc-root.off { opacity: .4; }
        .cgc-obj.waste rect { fill: var(--pain-bg); stroke: var(--pain); }
        .cgc-obj.waiting rect { stroke: var(--accent); stroke-dasharray: 4 3; }
        .cgc-obj.marked rect { fill: var(--hl); stroke: var(--accent); }
        .cgc-obj.freed { opacity: .35; }
        .cgc-obj.freed rect { stroke-dasharray: 3 3; fill: none; }
        .cgc-ref { background: none; padding: 0; font-size: .76rem; }
        .cgc-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; min-height: 2.8em; }
        .cgc-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .pg-stats.cgc-stats { grid-template-columns: 1fr 1fr; }
        .cgc-goals { list-style: none !important; padding-left: 0 !important; }
        .cgc-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .cgc-map rect { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
