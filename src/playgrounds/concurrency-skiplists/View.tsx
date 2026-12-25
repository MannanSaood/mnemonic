"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, HEIGHTS, KEYS, LANES, NEW_HEIGHT, NEW_KEY, TARGETS, average, build, init, lost, path, revealed, step, type Guess, type Lanes, type Order, type State } from "./model";

const CSS = `
.csk-part { display: grid; gap: 8px; border: 1px solid var(--line); background: var(--surface); padding: 10px; min-width: 0; }
.csk-row { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: end; }
.csk-row > div { display: grid; gap: 4px; justify-items: start; }
.csk-list { overflow-x: auto; }
.csk-list svg { display: block; width: 100%; min-width: 520px; height: auto; }
.csk-list text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.csk-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--bg); }
.csk-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "found", label: "It finds 165" }, { value: "missed", label: "It misses 165" }, { value: "broken", label: "It gets lost" },
];
const W = 660, CELL = 18, H = 15;

/** The list as towers. `on` are cells to fill, `gone` are keys that a search cannot find. */
function Towers({ lanes, on, fresh, gone, label }: { lanes: number; on: Set<string>; fresh?: Set<number>; gone?: Set<number>; label: string }) {
  const cols = fresh ? [...KEYS, NEW_KEY].sort((a, b) => a - b) : KEYS, x = (i: number) => 26 + i * CELL, y = (l: number) => (lanes - 1 - l) * H + 2;
  const height = (k: number) => (k === NEW_KEY ? NEW_HEIGHT : Math.min(HEIGHTS[k / 10 - 1], lanes));
  return (
    <div className="csk-list"><svg viewBox={`0 0 ${W} ${lanes * H + 16}`} role="img" aria-label={label}>
      {Array.from({ length: lanes }, (_, l) => <g key={l}>
        <line x1={18} x2={x(cols.length)} y1={y(l) + 5} y2={y(l) + 5} stroke="var(--line)" />
        <rect x={4} y={y(l)} width={13} height={H - 5} fill={on.has(`0-${l}`) ? "var(--accent)" : "var(--bg)"} stroke="var(--ink-2)" />
      </g>)}
      {cols.map((k, i) => <g key={k}>
        {Array.from({ length: height(k) }, (_, l) => {
          const mine = k === NEW_KEY, linked = !mine || fresh!.has(l);
          return <rect key={l} x={x(i)} y={y(l)} width={13} height={H - 5} strokeDasharray={linked ? undefined : "2 2"} stroke={mine ? "var(--accent)" : "var(--ink-2)"}
            fill={gone?.has(k) ? "var(--pain)" : on.has(`${k}-${l}`) || (mine && linked) ? "var(--accent)" : "var(--bg)"} />;
        })}
        {(k === NEW_KEY || k % 40 === 0) && <text x={x(i) + 6} y={lanes * H + 12} textAnchor="middle">{k}</text>}
      </g>)}
    </svg></div>
  );
}

function Search({ st, set }: { st: State; set: (a: { type: "lanes"; lanes: Lanes } | { type: "target"; target: number }) => void }) {
  const p = path(build(st.lanes), st.target);
  return (
    <div className="csk-part">
      <span className="label">1. Search</span>
      <div className="csk-row">
        <div><span className="label">Lanes</span><PgChoice<string> label="Lanes" value={String(st.lanes)} onChange={(l) => set({ type: "lanes", lanes: Number(l) as Lanes })} options={LANES.map((l) => ({ value: String(l), label: String(l) }))} /></div>
        <div><span className="label">Search for</span><PgChoice<string> label="Search for" value={String(st.target)} onChange={(t) => set({ type: "target", target: Number(t) })} options={TARGETS.map((t) => ({ value: String(t), label: String(t) }))} /></div>
      </div>
      <Towers lanes={st.lanes} on={new Set([...p.hops.map((h) => `${h.key}-${h.lane}`), `${st.target}-0`])} label={`Skip list with ${st.lanes} lanes, and the way to ${st.target}`} />
      <p className="csk-say" role="status">{p.looks} comparisons to find {st.target}. The average over all {KEYS.length} keys is {average(st.lanes).toFixed(1)}.</p>
    </div>
  );
}

function Insert({ st, onOrder, onLink }: { st: State; onOrder: (o: Order) => void; onLink: () => void }) {
  const gone = lost(st.order, st.linked), here = path(build(5, st.order, st.linked), NEW_KEY).found;
  const linked = new Set(Array.from({ length: st.linked }, (_, i) => (st.order === "bottom" ? i : NEW_HEIGHT - 1 - i)));
  return (
    <div className="csk-part">
      <span className="label">2. Insert {NEW_KEY}, one lane at a time</span>
      <div className="csk-row">
        <div><span className="label">Link first</span><PgChoice<Order> label="Link first" value={st.order} onChange={onOrder} options={[{ value: "bottom", label: "the bottom" }, { value: "top", label: "the top" }]} /></div>
        <PgButton primary disabled={st.linked >= NEW_HEIGHT} onClick={onLink}>{st.linked ? "Link the next lane" : "Link the first lane"}</PgButton>
      </div>
      <Towers lanes={5} on={new Set()} fresh={linked} gone={new Set(gone)} label={`Insert with ${st.linked} of ${NEW_HEIGHT} lanes linked`} />
      {st.linked > 0 && <p className={"csk-say" + (gone.length ? " bad" : "")} role="status">
        {st.linked} of {NEW_HEIGHT} lanes linked. If the writer stops here, other threads {here ? `find ${NEW_KEY}` : `do not find ${NEW_KEY}`}
        {gone.length ? `, and they no longer find ${gone.join(", ")}.` : `, and all ${KEYS.length} old keys.`}
      </p>}
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const top = st.checked.includes("top1"), more = st.seen.filter((l) => l > 1);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {more.length > 0 && <>{Math.max(...more)} lanes brought the average from {average(1).toFixed(1)} comparisons down to {average(Math.max(...more) as Lanes).toFixed(1)}. </>}
        Linked at the bottom only, {NEW_KEY} was found at once and nothing was lost.{top && <> Linked at the top first, {lost("top", 1).length} old keys disappeared for a moment.</>}
      </p>
      <p className="pg-takeaway">The bottom list decides what is in a skip list, and the lanes only make it quick. Link from the bottom up, and every moment in between is a correct list for readers without a lock.</p>
      {!top ? <p className="muted">Next: link from the top first.</p> : !more.length && <p className="muted">Next: search with more lanes.</p>}
    </div>
  );
}

export default function SkipLists() {
  const { state: st, dispatch } = useModel(step, init);
  return (
    <PgFrame title="Ride the lanes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Each column is a key, and its height says how many lanes it is in. A search runs along the top lane, and goes down when the next key would be too large. <b>Search with more lanes, then stop an insert halfway.</b></p>
      <PgPredict<Guess>
        question="A writer has linked 165 into the bottom list, and not yet into the three lanes above. Now another thread searches for 165. What happens?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="Every search ends in the bottom list, and 165 is there. The missing lanes would only have made the way shorter."
      />
      <Search st={st} set={dispatch} />
      <Insert st={st} onOrder={(order) => dispatch({ type: "order", order })} onLink={() => dispatch({ type: "link" })} />
      <Result st={st} />
      <p className="pg-note">The heights are fixed here, so that your numbers can be repeated. A real list draws them by chance. With only {KEYS.length} keys, more than 3 lanes bring nothing.</p>
      <PgSources links={[
        { title: "LevelDB: skiplist.h", href: "https://github.com/google/leveldb/blob/main/db/skiplist.h" },
        { title: "Java: ConcurrentSkipListMap", href: "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ConcurrentSkipListMap.html" },
      ]} />
    </PgFrame>
  );
}
