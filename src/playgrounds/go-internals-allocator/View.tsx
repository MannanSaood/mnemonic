"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, COUNTS, FIELDS, LOCKED, NOTES, SHIPPED, bill, blockOf, hasLocked, init, key, layout, revealed, step,
  type Guess, type Setup,
} from "./model";

const CSS = `
.gal-fields { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.gal-fields li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 3px 8px; font-size: .84rem; }
.gal-fields li.hole { border-style: dashed; background: var(--pain-bg); grid-template-columns: 1fr; padding: 1px 8px; font-size: .76rem; }
.gal-fields li.new { border-color: var(--accent); }
.gal-fields code { overflow-wrap: anywhere; font-size: .76rem; }
.gal-fields .at { color: var(--ink-2); font-size: .74rem; font-variant-numeric: tabular-nums; }
.gal-fields .mv { display: flex; gap: 3px; }
.gal-slot { display: flex; height: 26px; border: 2px solid var(--ink); background: var(--surface); }
.gal-slot i { display: block; min-width: 1px; border-right: 1px solid var(--bg); background: var(--accent); }
.gal-slot i.pad { background: repeating-linear-gradient(45deg, var(--pain) 0 2px, var(--pain-bg) 2px 6px); }
.gal-slot i.spare { background: var(--pain-bg); }
.gal-slot i.head { background: var(--ink-2); }
.gal-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; margin: 0; }
.gal-key span::before { content: ""; display: inline-block; width: 10px; height: 10px; margin-right: 5px; background: var(--accent); }
.gal-key .pad::before { background: repeating-linear-gradient(45deg, var(--pain) 0 2px, var(--pain-bg) 2px 6px); }
.gal-key .spare::before { background: var(--pain-bg); outline: 1px solid var(--line); }
.gal-key .head::before { background: var(--ink-2); }
.gal-ruler { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-family: var(--f-code); font-size: .78rem; }
.gal-ruler span { border: 1px solid var(--line); padding: 2px 8px; color: var(--ink-2); }
.gal-ruler b { border: 1px solid var(--accent); padding: 2px 8px; background: var(--hl); }
.gal-span { display: flex; flex-wrap: wrap; gap: 1px; border: 1px solid var(--line); padding: 3px; background: var(--surface); }
.gal-span i { display: block; height: 9px; background: var(--line); }
.gal-span i:first-child { background: var(--accent); }
.gal-scroll { overflow-x: auto; }
.gal-runs { width: 100%; border-collapse: collapse; font-size: .82rem; }
.gal-runs th, .gal-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.gal-runs th:first-child, .gal-runs td:first-child { text-align: left; }
.gal-runs tr.cur td { background: var(--hl); }
`;

const n = (x: number) => x.toLocaleString("en-US");
const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${b >= 1e8 ? Math.round(b / 1e6) : (b / 1e6).toFixed(1)} MB`);
const words = (c: number) => (c === 5_000_000 ? "5 million" : n(c));

function label(s: Setup) {
  const at = (o: number[]) => o.join("");
  const lk = hasLocked(s), base = at([...SHIPPED, ...(lk ? [LOCKED] : [])]);
  const l = layout(s);
  const waste = l.size - l.used;
  const how = at(s.order) === base ? (lk ? "Locked at the end" : "as shipped") : `${lk ? "with Locked" : "without Locked"}, ${waste} bytes of padding`;
  return s.notes ? `${how}, Notes [${s.notes}]` : how;
}

export default function Allocator() {
  const { state: s, dispatch } = useModel(step, init);
  const l = layout(s.setup), b = blockOf(s.setup), made = s.runs.some((r) => key(r) === key(s.setup));
  const holes = l.size - l.used;
  const sorted = [...s.runs].sort((x, y) => blockOf(x).slot - blockOf(y).slot);
  // Compare versions with the same Notes, so the difference comes from the layout alone.
  const same = sorted.filter((r) => r.notes === s.setup.notes);
  const lo = same[0], hi = same[same.length - 1];
  const twin = s.runs.flatMap((x) => s.runs.map((y) => [x, y] as const)).find(([x, y]) => layout(x).size < layout(y).size && blockOf(x).slot === blockOf(y).slot);
  return (
    <PgFrame title="What one object really takes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A service allocates one <code>Session</code> per logged-in user. The struct is 64 bytes. <b>Add the new field, create the sessions, then get the memory back by moving fields.</b>
      </p>

      <PgPredict<string>
        question="Locked is one bool, added at the end. How much more memory does each session take?"
        options={[{ value: "1", label: "1 byte" }, { value: "8", label: "8 bytes" }, { value: "16", label: "16 bytes" }]}
        value={s.guess === null ? null : String(s.guess)}
        onChange={(g) => dispatch({ type: "guess", guess: Number(g) as Guess })}
        revealed={revealed(s)}
        answer={String(ANSWER)}
        explain="At the end, the bool makes the struct 72 bytes, since its size is a multiple of 8. The heap has slots of 64 and of 80 bytes and none between them. So each session moves from a 64-byte slot to an 80-byte one."
      />

      <div className="pg-card">
        <span className="label">type Session struct</span>
        <div className="pg-actions">
          <PgButton primary={!hasLocked(s.setup)} onClick={() => dispatch({ type: "locked" })}>{hasLocked(s.setup) ? "Remove Locked" : "Add Locked bool"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "largest" })}>Largest first</PgButton>
          <PgButton onClick={() => dispatch({ type: "shipped" })}>As shipped</PgButton>
        </div>
        <ul className="gal-fields">
          {l.fields.flatMap((f, i) => [
            f.hole > 0 && <li key={`h${i}`} className="hole">{f.hole} {f.hole === 1 ? "byte" : "bytes"} of padding</li>,
            <li key={f.name} className={f.name === FIELDS[LOCKED].name ? "new" : ""}>
              <code>{f.name} {f.type}</code>
              <span className="at">at {f.at}, {f.size} B</span>
              {i < s.setup.order.length ? (
                <span className="mv">
                  <button className="pg-btn" disabled={i === 0} onClick={() => dispatch({ type: "move", index: i, by: -1 })} aria-label={`Move ${f.name} up`}>↑</button>
                  <button className="pg-btn" disabled={i === s.setup.order.length - 1} onClick={() => dispatch({ type: "move", index: i, by: 1 })} aria-label={`Move ${f.name} down`}>↓</button>
                </span>
              ) : <span />}
            </li>,
          ])}
          {l.tail > 0 && <li className="hole">{l.tail} {l.tail === 1 ? "byte" : "bytes"} of padding at the end</li>}
        </ul>
        <span className="label">Notes [n]byte, kept inside the struct</span>
        <PgChoice<string> label="Bytes of notes inside the struct" value={String(s.setup.notes)} options={NOTES.map((x) => ({ value: String(x), label: x ? n(x) : "none" }))} onChange={(v) => dispatch({ type: "notes", notes: NOTES.find((x) => String(x) === v)! })} />
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">The slot one session gets</span>
        <p className="pg-note">Sizeof says <b>{n(b.size)}</b> bytes. The slot has <b>{n(b.slot)}</b>, and the fields use {n(l.used)} of them.</p>
        <div className="gal-slot" role="img" aria-label={`A slot of ${b.slot} bytes: ${l.used} bytes of fields, ${holes} of padding${b.header ? `, ${b.header} of header` : ""}, ${b.spare} left over`}>
          {b.header > 0 && <i className="head" style={{ flex: b.header }} />}
          {l.fields.flatMap((f) => [f.hole > 0 && <i key={`h${f.name}`} className="pad" style={{ flex: f.hole }} />, <i key={f.name} style={{ flex: f.size }} title={f.name} />])}
          {l.tail > 0 && <i className="pad" style={{ flex: l.tail }} />}
          {b.spare > 0 && <i className="spare" style={{ flex: b.spare }} />}
        </div>
        <p className="gal-key">
          <span>fields {n(l.used)}</span><span className="pad">padding {holes}</span>{b.header > 0 && <span className="head">type header {b.header}</span>}<span className="spare">rest of the slot {b.spare}</span>
        </p>
        <div className="gal-ruler" aria-label={`Slot sizes: ${b.smaller}, then ${b.slot}, then ${b.larger}`}>
          slots of <span>{n(b.smaller)}</span><b>{n(b.slot)}</b><span>{n(b.larger)}</span>
        </div>
        <p className="pg-note">{b.header > 0
          ? `Over 512 bytes, an object with pointers also carries an 8-byte header. It needs ${n(b.size + b.header)} bytes in all.`
          : `To save memory the struct has to shrink to ${b.smaller} bytes. It can grow to ${b.slot} for free.`}</p>
        <span className="label">One span of {n(b.span / 1024)} KiB: {b.perSpan} slots, for this size only</span>
        <div className="gal-span" aria-hidden="true">{Array.from({ length: b.perSpan }, (_, i) => <i key={i} style={{ flex: `0 0 calc(${(b.slot / (b.span / 4)) * 100}% - 1px)` }} />)}</div>
      </div>

      <div className="pg-card">
        <span className="label">Sessions to create</span>
        <PgChoice<string> label="Number of sessions" value={String(s.count)} options={COUNTS.map((c) => ({ value: String(c), label: words(c) }))} onChange={(v) => dispatch({ type: "count", count: COUNTS.find((c) => String(c) === v)! })} />
        <div className="pg-actions"><PgButton primary disabled={made} onClick={() => dispatch({ type: "create" })}>{made ? "Created, see the table" : `Create ${words(s.count)} sessions`}</PgButton></div>
      </div>

      {s.runs.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your versions, {words(s.count)} sessions each</span>
          <div className="gal-scroll" tabIndex={0} role="group" aria-label="Table of the versions you created">
            <table className="gal-runs">
              <thead><tr><th scope="col">Version</th><th scope="col">Sizeof</th><th scope="col">Slot</th><th scope="col">Live heap</th><th scope="col">Next GC near</th><th scope="col">New span needed</th></tr></thead>
              <tbody>{s.runs.map((r) => {
                const x = bill(r, s.count);
                return <tr key={key(r)} className={key(r) === key(s.setup) ? "cur" : ""}><td>{label(r)}</td><td>{n(layout(r).size)}</td><td>{n(blockOf(r).slot)}</td><td>{mb(x.bytes)}</td><td>{mb(x.nextGc)}</td><td>1 in {x.oneIn}</td></tr>;
              })}</tbody>
            </table>
          </div>
          {lo && hi && blockOf(lo).slot < blockOf(hi).slot ? (
            <p className="pg-takeaway">
              {hasLocked(lo) === hasLocked(hi) ? "The same fields" : "Your versions"} made {words(s.count)} sessions take {mb(bill(hi, s.count).bytes)} or {mb(bill(lo, s.count).bytes)}. The heap has slots of {blockOf(lo).slot} and {blockOf(hi).slot} bytes, and a session takes a whole one. {twin
                ? `Going from ${n(layout(twin[1]).size)} to ${n(layout(twin[0]).size)} bytes saved you nothing, because both take a ${n(blockOf(twin[0]).slot)}-byte slot.`
                : "Only a change that reaches another slot size counts."}
            </p>
          ) : <p>{hasLocked(s.setup) ? "Now move Locked, or press Largest first, and create them again." : "Now add Locked and create them again."}</p>}
        </div>
      )}

      <p className="pg-note">Sizes are those of Go 1.25 on a 64-bit machine, compared with the real allocator for 48 layouts. &quot;New span needed&quot; counts the allocations that find the P&apos;s span full, when all spans start empty. &quot;Next GC near&quot; assumes GOGC=100 and nothing else on the heap.</p>
      <PgSources links={[
        { title: "Ankur Anand's visual guide to the Go allocator", href: "https://ankuranand.com/blog/2019/02/20/a-visual-guide-to-golang-memory-allocator-from-ground-up/" },
        { title: "Go 101 on memory layouts", href: "https://go101.org/article/memory-layout.html" },
      ]} />
    </PgFrame>
  );
}
