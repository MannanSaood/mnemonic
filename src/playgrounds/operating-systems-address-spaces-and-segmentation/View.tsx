"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  KINDS, MEM, OS, SCHEMES, SCHEME_LABEL, free, holes, init, largest, step, translate, used, waste,
  type Guess, type Kind, type Memory, type Part, type Scheme, type State,
} from "./model";

const CSS = `
.osas-mem { position: relative; height: 40px; border: 1px solid var(--line); background: var(--bg); overflow: hidden; }
.osas-mem > span { position: absolute; top: 0; bottom: 0; box-sizing: border-box; border-right: 1px solid var(--bg); font-family: var(--f-code); font-size: .56rem; display: flex; align-items: center; justify-content: center; overflow: hidden; transition: left .35s var(--ease); }
.osas-os { background: var(--ink-2); color: var(--bg); }
.osas-code { background: var(--accent); color: var(--accent-ink); }
.osas-heap { background: var(--good); color: var(--bg); }
.osas-stack { background: var(--ink); color: var(--bg); }
.osas-waste { background: repeating-linear-gradient(45deg, var(--pain), var(--pain) 2px, var(--surface) 2px, var(--surface) 5px); }
.osas-mem > .osas-sel { box-shadow: inset 0 0 0 2px var(--pain); }
.osas-mem > .osas-point { width: 3px; background: var(--pain); z-index: 2; border: 0; transition: none; }
.osas-row { display: grid; gap: 4px; }
.osas-row p { margin: 0; font-size: .84rem; color: var(--ink-2); }
.osas-row p b { color: var(--ink); }
.osas-bad { color: var(--pain) !important; }
.osas-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); }
.osas-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; border: 1px solid var(--line); }
.osas-procs { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.osas-procs li { display: flex; gap: 6px; align-items: center; justify-content: space-between; }
.osas-pick { flex: 1; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 8px; font: inherit; font-size: .84rem; cursor: pointer; }
.osas-pick[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
.osas-range { width: 100%; accent-color: var(--accent); }
.osas-map { margin: 0; display: grid; gap: 6px; }
.osas-map dt { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; color: var(--ink-2); }
.osas-map dd { margin: 0; font-size: .86rem; overflow-wrap: anywhere; }
@media (prefers-reduced-motion: reduce) { .osas-mem > span { transition: none; } }
`;

const pos = (kb: number) => `${(kb / MEM) * 100}%`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "yes", label: "Yes, 20 KB is enough" },
  { value: "split", label: "Yes, with its heap split over two holes" },
  { value: "no", label: "No, not until something moves" },
];

/** How base and bounds spends a slot: code, heap, unused middle, stack. */
function slotParts(kind: Kind): { part: Part | "waste"; v: number; size: number }[] {
  const s = KINDS[kind].size;
  return [
    { part: "code", v: 0, size: s.code }, { part: "heap", v: s.code, size: s.heap },
    { part: "waste", v: s.code + s.heap, size: 16 - used(kind) }, { part: "stack", v: 16 - s.stack, size: s.stack },
  ];
}

function Strip({ s, scheme }: { s: State; scheme: Scheme }) {
  const m: Memory = s.mem[scheme];
  const running = Object.keys(m.procs).length;
  const sel = s.selected !== null ? m.procs[s.selected] : undefined;
  const hit = sel ? translate(scheme, sel, s.va) : null;
  const refused = s.last && !s.last.got[scheme];
  return (
    <div className="osas-row">
      <span className="label">{SCHEME_LABEL[scheme]}</span>
      <div className="osas-mem" role="img" aria-label={`${SCHEME_LABEL[scheme]}: ${running} processes, ${free(m)} KB free in ${holes(m).length} holes, largest ${largest(m)} KB, ${waste(m)} KB wasted inside`}>
        <span className="osas-os" style={{ left: 0, width: pos(OS) }}>OS</span>
        {s.procs.flatMap(({ pid, kind }) => (m.procs[pid] ?? []).flatMap((p, i) => {
          const cls = pid === s.selected ? " osas-sel" : "";
          if (p.part === "all") {
            return slotParts(kind).map((q) => (
              <span key={`${pid}-${q.part}`} className={`osas-${q.part}${cls}`} style={{ left: pos(p.at + q.v), width: pos(q.size) }}>{q.part === "heap" ? `P${pid}` : ""}</span>
            ));
          }
          return [<span key={`${pid}-${i}`} className={`osas-${p.part}${cls}`} style={{ left: pos(p.at), width: pos(p.size) }}>{p.part === "heap" ? `P${pid}` : ""}</span>];
        }))}
        {hit?.physical != null && <span className="osas-point" style={{ left: pos(hit.physical / 1024) }} />}
      </div>
      <p>
        <b>{running}</b> running, <b>{free(m)} KB</b> free, largest hole <b>{largest(m)} KB</b>, <b>{waste(m)} KB</b> handed out and unused.
        {refused && <span className="osas-bad"> Refused P{s.last!.pid}.</span>}
      </p>
    </div>
  );
}

function Result({ s }: { s: State }) {
  const st = s.stuck;
  if (!st) return null;
  const count = (k: Scheme) => Object.keys(s.mem[k].procs).length;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your result</span>
      <p>
        P{st.pid}, a {KINDS[st.kind].label.toLowerCase()}, needed {used(st.kind)} KB. The segmented memory had <b>{st.segFree} KB</b> free and refused it, because its largest hole was <b>{st.segLargest} KB</b> and the heap needs {KINDS[st.kind].size.heap} KB in one piece.
        {" "}{st.got.page ? "The paged memory spread the same process over whatever frames were free." : "The paged memory was full as well."}
        {s.copied > 0 && <> To fix the segments, you copied <b>{s.copied} KB</b> of live memory.</>}
        {" "}Right now base and bounds runs {count("base")}, segments run {count("seg")} and pages run {count("page")}, with {waste(s.mem.base)}, {waste(s.mem.seg)} and {waste(s.mem.page)} KB unused inside.
      </p>
      <p className="pg-takeaway">
        Pieces of any size leave holes of any size. Make every piece the same size and every hole fits, for the price of a table entry per page and a little waste at the end of each part.
        {s.copied === 0 ? " Now compact the segments and start the cache again." : ""}
      </p>
    </div>
  );
}

export default function AddressSpacesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const sel = s.procs.find((p) => p.pid === s.selected);
  return (
    <PgFrame title="One memory, three ways to share it" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Every process has a 16 KB address space: code at the bottom, heap above it, stack at the top, and an empty middle. The same processes start and exit in three copies of a 64 KB memory. <b>Get a start refused while enough memory is free.</b>
      </p>

      <PgPredict<Guess>
        question="After a busy morning the segmented memory has 20 KB free. A cache arrives that needs 2 KB of code, 10 KB of heap and 2 KB of stack. Does it start?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.stuck !== null} answer="no"
        explain={s.stuck ? `${s.stuck.segFree} KB was free, but in holes of at most ${s.stuck.segLargest} KB. One base and one bound can only describe one unbroken piece, so a heap cannot be split.` : ""}
      />

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "script" })}>Play the busy morning</PgButton>
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <PgButton key={k} onClick={() => dispatch({ type: "start", kind: k })} title={`${KINDS[k].size.code} + ${KINDS[k].size.heap} + ${KINDS[k].size.stack} KB`}>Start {KINDS[k].label.toLowerCase()} ({used(k)} KB)</PgButton>
        ))}
        <PgButton onClick={() => dispatch({ type: "compact" })} disabled={holes(s.mem.seg).length < 2}>Compact segments</PgButton>
      </div>

      <div className="pg-card">
        {SCHEMES.map((k) => <Strip key={k} s={s} scheme={k} />)}
        <div className="osas-legend">
          <span><i className="osas-code" />code</span><span><i className="osas-heap" />heap</span><span><i className="osas-stack" />stack</span>
          <span><i className="osas-waste" />paid for, unused</span><span><i />free</span>
        </div>
        <p className="pg-note" aria-live="polite">{s.note || "Memory is empty. Start a process, or play the busy morning."}</p>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Processes</span>
          {s.procs.length === 0 ? <p className="pg-empty">None yet.</p> : (
            <ul className="osas-procs">{s.procs.map((p) => (
              <li key={p.pid}>
                <button className="osas-pick" aria-pressed={p.pid === s.selected} onClick={() => dispatch({ type: "select", pid: p.pid })}>P{p.pid} {KINDS[p.kind].label}</button>
                <PgButton onClick={() => dispatch({ type: "exit", pid: p.pid })} title={`Exit P${p.pid}`}>Exit P{p.pid}</PgButton>
              </li>
            ))}</ul>
          )}
        </div>
        <div className="pg-card">
          <span className="label">Follow one address</span>
          {!sel ? <p className="pg-empty">Select a process to translate its addresses.</p> : <>
            <label htmlFor="osas-va">P{sel.pid} uses its address <b>{s.va}</b></label>
            <input id="osas-va" className="osas-range" type="range" min={0} max={16128} step={256} value={s.va} onChange={(e) => dispatch({ type: "address", va: Number(e.target.value) })} />
            <dl className="osas-map" aria-live="polite">
              {SCHEMES.map((k) => {
                const pieces = s.mem[k].procs[sel.pid];
                const t = pieces && translate(k, pieces, s.va);
                return <div key={k}><dt>{SCHEME_LABEL[k]}</dt><dd className={t && !t.ok ? "osas-bad" : ""}>{t ? t.text : "This process could not start here."}</dd></div>;
              })}
            </dl>
            <p className="pg-note">Move the address into the empty middle. Base and bounds lets it through, since the memory there was handed out too.</p>
          </>}
        </div>
      </div>

      <Result s={s} />
      <p className="pg-note">Tiny numbers to make it visible. Real pages are usually 4 KB, and real address spaces are far emptier in the middle.</p>

      <PgSources links={[
        { title: "OSTEP, Segmentation", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/vm-segmentation.pdf" },
        { title: "OSTEP homework, relocation.py and segmentation.py", href: "https://github.com/remzi-arpacidusseau/ostep-homework" },
      ]} />
    </PgFrame>
  );
}
