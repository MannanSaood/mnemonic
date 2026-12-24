"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, SHOWN, SIZES, SLOTS, before, compare, init, lineLoads, slotOf, step, summary, time,
  type Find, type Layout, type Payload, type Side, type State,
} from "./model";

const n0 = (x: number) => x.toLocaleString("en");
const due = (k: number) => `${(k + 1) * 5}m`;

/** The array: 24 entries side by side, four to a cache line. Clicking one inserts before it. */
function ArrayMemory({ st, onPick }: { st: State; onPick: (at: number) => void }) {
  const looks = st.find === "scan" ? st.at : 0;
  return (
    <div className="all-array" role="group" aria-label="The schedule as an array. Choose where the new retry goes.">
      {Array.from({ length: SHOWN }, (_, k) => (
        <button key={k} className={"all-cell" + (k < looks ? " read" : "") + (st.ran && k >= st.at ? " shift" : "") + (k === st.at ? " at" : "")}
          aria-pressed={k === st.at} aria-label={`Insert before the retry due in ${due(k)}`} onClick={() => onPick(k)}>{due(k)}</button>
      ))}
      <button className={"all-cell all-end" + (st.at === SHOWN ? " at" : "")} aria-pressed={st.at === SHOWN} onClick={() => onPick(SHOWN)}>insert at the end</button>
    </div>
  );
}

const CW = 42, CH = 26, COLS = 8;
const cx = (slot: number) => (slot % COLS) * CW + CW / 2 + Math.floor((slot % COLS) / 2) * 4 + 2;
const cy = (slot: number) => Math.floor(slot / COLS) * (CH + 4) + CH / 2 + 2;

/** The list: the same 24 retries, each in whatever heap slot the allocator returned. */
function ListMemory({ st }: { st: State }) {
  const walked = st.find === "held" ? 0 : st.at;
  const path = Array.from({ length: Math.min(walked + 1, SHOWN) }, (_, k) => slotOf(k, st.layout));
  const used = new Map(Array.from({ length: SHOWN }, (_, k) => [slotOf(k, st.layout), k] as const));
  const H = Math.ceil(SLOTS / COLS) * (CH + 4) + 2;
  return (
    <svg viewBox={`0 0 ${COLS * CW + 16} ${H}`} className="all-heap" role="img"
      aria-label={walked ? `The list walks ${walked} nodes and loads ${lineLoads(walked, st.layout)} cache lines to reach the spot.` : "The list does not walk: the position is known or at the front."}>
      {Array.from({ length: SLOTS }, (_, s) => {
        const k = used.get(s);
        return (
          <g key={s}>
            <rect x={cx(s) - CW / 2} y={cy(s) - CH / 2} width={CW} height={CH}
              className={"all-slot" + (k === undefined ? "" : k < walked ? " read" : " node") + (k === st.at || k === st.at - 1 ? " at" : "")} />
            {k !== undefined && <text x={cx(s)} y={cy(s) + 4} textAnchor="middle">{due(k)}</text>}
          </g>
        );
      })}
      {walked > 0 && <polyline points={path.map((s) => `${cx(s)},${cy(s)}`).join(" ")} className="all-walk" />}
    </svg>
  );
}

function Bars({ name, side, max, change }: { name: string; side: Side; max: number; change: string }) {
  const w = (ns: number) => `${(100 * ns) / max}%`;
  return (
    <div className="all-bar">
      <div className="all-barhead"><b>{name}</b><span>{time(side.ns)}</span></div>
      <div className="all-track" role="img" aria-label={`${name}: finding the spot ${time(side.findNs)}, ${change} ${time(side.changeNs)}`}>
        <i className="all-find" style={{ width: w(side.findNs) }} />
        <i className="all-change" style={{ width: w(side.changeNs) }} />
      </div>
      <p className="all-split">find {time(side.findNs)} · {change} {time(side.changeNs)}{side.cached ? " · fits in the cache" : ""}</p>
    </div>
  );
}

const FIND: { value: Find; label: string; note: string }[] = [
  { value: "scan", label: "scan from the front", note: "both structures check due times in order" },
  { value: "best", label: "best search", note: "the array can binary search; a list still has to walk" },
  { value: "held", label: "I already hold the node", note: "as when a hash map points at it" },
];
const LAYOUT: { value: Layout; label: string }[] = [
  { value: "scattered", label: "all over the heap" }, { value: "inorder", label: "in list order" },
];
const PAYLOAD: { value: Payload; label: string }[] = [
  { value: "small", label: "16 B: due time, id" }, { value: "inline", label: "1 KiB: payload inline" },
];

export default function ListsPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const r = compare(st);
  const max = Math.max(r.array.ns, r.list.ns);
  return (
    <PgFrame title="Insert one retry, two layouts" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="50,000 webhook retries wait in due-time order. A new one belongs in the middle. The array must shift 25,000 entries. The linked list writes four pointers. Both must first find the spot. Which finishes first?"
        options={[{ value: "list", label: "The list, by far" }, { value: "same", label: "About the same" }, { value: "array", label: "The array, by far" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.ran}
        answer="array"
        explain={<>At 50,000 retries the array needs about 100 µs and the list about 2.5 ms. The list has to follow 25,000 pointers to reach the spot, and each one waits for memory. Entries in an array sit side by side, so the CPU streams them in, both to scan and to shift.</>}
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Array · click where the new retry goes</span>
          <ArrayMemory st={st} onPick={(at) => dispatch({ type: "at", at })} />
          <p className="all-key"><i className="k-read" /> read to find the spot <i className="k-shift" /> shifted one place</p>
        </div>
        <div className="pg-card">
          <span className="label">Linked list · the same retries as heap nodes</span>
          <ListMemory st={st} />
          <p className="all-key"><i className="k-read" /> walked <i className="k-at" /> rewired. Two nodes share a cache line.</p>
        </div>
      </div>
      <p className="pg-rule">The picture shows {SHOWN} retries. Costs below are for <b>{n0(st.n)}</b>, with the new one after the first <b>{n0(before(st))}</b>.</p>

      {!st.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Insert the retry in both</PgButton></div>}

      {st.ran && (
        <>
          <div className={"pg-card" + (reduced ? "" : " all-anim")} aria-live="polite">
            <span className="label">Time for this insert · model prices</span>
            <Bars name="Array" side={r.array} max={max} change={`shift ${n0(r.array.changed)}`} />
            <Bars name="Linked list" side={r.list} max={max} change="rewire 4 pointers" />
          </div>

          <div className="pg-req all-controls">
            <span className="label">Change one thing and watch the bars</span>
            <div><span className="pg-place">Pending retries</span>
              <PgChoice label="Pending retries" value={String(st.n)} options={SIZES.map((n) => ({ value: String(n), label: n0(n) }))} onChange={(v) => dispatch({ type: "size", n: Number(v) })} /></div>
            <div><span className="pg-place">Finding the spot</span>
              <PgChoice<Find> label="Finding the spot" value={st.find} options={FIND} onChange={(v) => dispatch({ type: "find", find: v })} /></div>
            <div><span className="pg-place">List nodes sit</span>
              <PgChoice<Layout> label="List nodes sit" value={st.layout} options={LAYOUT} onChange={(v) => dispatch({ type: "layout", layout: v })} /></div>
            <div><span className="pg-place">Each entry holds</span>
              <PgChoice<Payload> label="Each entry holds" value={st.payload} options={PAYLOAD} onChange={(v) => dispatch({ type: "payload", payload: v })} /></div>
          </div>

          <div className="pg-req">
            <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
            <ul className="all-list">
              {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
            </ul>
          </div>

          <div className="pg-result" aria-live="polite">
            <span className="label">What your insert cost</span>
            <p className="pg-takeaway">{summary(st)}</p>
          </div>
        </>
      )}

      <PgSources links={[
        { title: "VisuAlgo, linked list operations", href: "https://visualgo.net/en/list" },
        { title: "Bjarne Stroustrup, Are lists evil?", href: "https://www.stroustrup.com/bs_faq.html#list" },
        { title: "Baptiste Wicht's vector, list and deque benchmark", href: "https://baptiste-wicht.com/posts/2012/12/cpp-benchmark-vector-list-deque.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.all-array { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px 0; }
.all-cell { border: 1px solid var(--line); border-left-width: 0; background: var(--surface); padding: 5px 0; font-family: var(--f-code); font-size: .64rem; text-align: center; min-width: 0; }
.all-cell:nth-child(4n+1) { border-left: 2px solid var(--ink-2); }
.all-cell.read { background: var(--accent); color: var(--accent-ink); }
.all-cell.shift { background: var(--pain-bg); color: var(--pain); }
.all-cell.at { box-shadow: inset 3px 0 0 var(--good); font-weight: 700; }
.all-end { grid-column: 1 / -1; border-left: 1px solid var(--line) !important; }
.all-heap { width: 100%; height: auto; display: block; }
.all-heap text { font-family: var(--f-code); font-size: 10px; fill: var(--ink); }
.all-slot { fill: transparent; stroke: var(--line); }
.all-slot.node { fill: var(--surface); stroke: var(--ink-2); }
.all-slot.read { fill: var(--accent); fill-opacity: .22; stroke: var(--accent); }
.all-slot.at { stroke: var(--good); stroke-width: 2.5; }
.all-walk { fill: none; stroke: var(--accent); stroke-width: 1.4; opacity: .75; stroke-linejoin: round; }
.all-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
.all-key i { display: inline-block; width: 10px; height: 10px; margin: 0 3px 0 6px; border: 1px solid var(--line); }
.all-key i:first-child { margin-left: 0; }
.all-key .k-read { background: var(--accent); } .all-key .k-shift { background: var(--pain); } .all-key .k-at { border: 2px solid var(--good); }
.all-bar { display: grid; gap: 3px; }
.all-barhead { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .82rem; }
.all-track { display: flex; height: 16px; border: 1px solid var(--line); background: var(--surface); }
.all-track i { display: block; height: 100%; }
.all-anim .all-track i { transition: width .35s var(--ease); }
.all-find { background: var(--accent); } .all-change { background: var(--pain); }
.all-split { margin: 0; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.all-controls > div { display: grid; gap: 3px; justify-items: start; }
.all-list { list-style: none; padding-left: 0 !important; }
.all-list li.got { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .all-anim .all-track i { transition: none; } }
`;
