"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CHALLENGES, MAX_ROWS, MIN_ROWS, ROW, init, lines, step,
  type Guess, type LeaseAt, type OutEnd, type Row, type ValueId,
} from "./model";

const CSS = `
.rust-box-deref-drop-code { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); background: var(--surface); }
.rust-box-deref-drop-code li { display: grid; grid-template-columns: 54px minmax(0, 1fr); gap: 8px; align-items: stretch; border-top: 1px solid var(--line); }
.rust-box-deref-drop-code li:first-child { border-top: 0; }
.rust-box-deref-drop-code li > div:last-child { padding: 4px 8px 4px 0; display: grid; gap: 1px; min-width: 0; }
.rust-box-deref-drop-code code { background: none; padding: 0; font-size: .74rem; overflow-wrap: anywhere; }
.rust-box-deref-drop-code li.hid code { color: var(--accent); font-style: italic; }
.rust-box-deref-drop-code li.skip code { text-decoration: line-through; color: var(--ink-2); }
.rust-box-deref-drop-code small { font-size: .8rem; color: var(--ink-2); }
.rust-box-deref-drop-code li.bad { background: var(--pain-bg); }
.rust-box-deref-drop-code li.bad small { color: var(--pain); font-weight: 600; }
.rust-box-deref-drop-code li.good small { color: var(--good); font-weight: 600; }
.rust-box-deref-drop-bars { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; padding: 0 4px; border-right: 1px solid var(--line); }
.rust-box-deref-drop-bars i { display: grid; place-items: center; font-style: normal; font-family: var(--f-code); font-size: .6rem; font-weight: 700; }
.rust-box-deref-drop-bars i.on { background: var(--bg); box-shadow: inset 3px 0 0 var(--accent); }
.rust-box-deref-drop-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); margin: 0; }
.rust-box-deref-drop-key b { font-family: var(--f-code); color: var(--ink); }
.rust-box-deref-drop-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-box-deref-drop-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-box-deref-drop-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-box-deref-drop-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
.rust-box-deref-drop-fresh small { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .rust-box-deref-drop-fresh small { animation: none; } }
`;

const COLS: { id: ValueId; letter: string }[] = [{ id: "lease", letter: "L" }, { id: "dir", letter: "D" }, { id: "out", letter: "O" }];
const NAMES: Record<ValueId, string> = { lease: "lease", dir: "dir", out: "out" };
const n = (x: number) => x.toLocaleString("en-US");
const pl = (x: number, one: string) => `${n(x)} ${one}${x === 1 ? "" : "s"}`;

export default function RustBoxDerefDrop() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const o = st.outcome;
  // Before a run, show the source with the lifetimes and no notes.
  const live: ValueId[] = [];
  const rows: Row[] = o ? o.trace : lines(st).map((line) => {
    if (line.makes) live.push(line.makes);
    if (line.drops) live.splice(live.indexOf(line.drops), 1);
    return { line, alive: [...live], note: "", tone: "plain", skipped: false };
  });
  return (
    <PgFrame title="Where the cleanup runs" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A settlement export. The writer <code>out</code> keeps rows in an 8 KiB buffer and writes the rest out when it is dropped.{" "}
        <b>The bars show how long each value lives.</b> Lines in italics are drops that the compiler adds.
      </p>

      <PgPredict<Guess>
        question="A small partner has 120 rows. The code below writes them, uploads the file and returns Ok. How many rows does the partner get?"
        options={[{ value: "all", label: "All 120" }, { value: "none", label: "None" }, { value: "error", label: "It fails with an error" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="120 rows of 40 bytes fit in the buffer, so nothing has reached the file yet. out is dropped at the end of the function, one line after the upload."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">out ends</span>
          <PgChoice<OutEnd> label="Where out ends" value={st.outEnd} onChange={(outEnd) => dispatch({ type: "outEnd", outEnd })}
            options={[{ value: "scope", label: "with the function" }, { value: "drop", label: "drop(out) before upload" }, { value: "flush", label: "flush()?, then drop" }]} />
          <span className="label">The lease is taken</span>
          <PgChoice<LeaseAt> label="How the lease is taken" value={st.lease} onChange={(lease) => dispatch({ type: "lease", lease })}
            options={[{ value: "first", label: "first" }, { value: "last", label: "after the directory" }, { value: "underscore", label: "first, as let _ =" }]} />
        </div>
        <div className="pg-card">
          <label className="label" htmlFor="rust-box-deref-drop-rows">Rows: {n(st.rows)} ({n(st.rows * ROW)} bytes)</label>
          <input id="rust-box-deref-drop-rows" type="range" min={MIN_ROWS} max={MAX_ROWS} step={20} value={st.rows} onChange={(e) => dispatch({ type: "rows", rows: Number(e.target.value) })} />
          <span className="label">The disk</span>
          <PgChoice<"ok" | "full"> label="Disk" value={st.diskFull ? "full" : "ok"} options={[{ value: "ok", label: "has room" }, { value: "full", label: "is full" }]} onChange={(v) => dispatch({ type: "disk", full: v === "full" })} />
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the export</PgButton></div>
        </div>
      </div>

      <div className="pg-card">
        <p className="rust-box-deref-drop-key"><span><b>L</b> lease</span><span><b>D</b> directory</span><span><b>O</b> out, a Box</span></p>
        <ol className="rust-box-deref-drop-code" key={st.runs}>
          {rows.map((r, i) => (
            <li key={r.line.id + i} className={[r.tone === "plain" ? "" : r.tone, r.line.hidden ? "hid" : "", r.skipped ? "skip" : "", o && !reduced ? "rust-box-deref-drop-fresh" : ""].filter(Boolean).join(" ")}>
              <div className="rust-box-deref-drop-bars" role="img" aria-label={r.alive.length ? `alive: ${r.alive.map((v) => NAMES[v]).join(", ")}` : "nothing alive"}>
                {COLS.map((c) => <i key={c.id} className={r.alive.includes(c.id) ? "on" : ""}>{r.line.makes === c.id && r.alive.includes(c.id) ? c.letter : ""}</i>)}
              </div>
              <div><code>{r.line.text}</code>{r.note && <small style={reduced ? undefined : { animationDelay: `${i * 60}ms` }}>{r.note}</small>}</div>
            </li>
          ))}
        </ol>
        <p className="pg-note" aria-live="polite">
          {!o ? "Not run yet." : o.error ? `export returned Err: ${o.error}. Nothing was uploaded.`
            : `export returned Ok. The partner got ${n(o.uploaded ?? 0)} of ${n(st.rows)} rows. Dropped in this order: ${o.order.map((v) => NAMES[v]).join(", ")}.`}
        </p>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-box-deref-drop-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {st.runs > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>In {pl(st.runs, "export")} the partner got {pl(st.sent, "row")} and missed {n(st.lost)}. {st.quiet === 0 ? "No export lost rows quietly." : `${pl(st.quiet, "export")} lost rows and still returned Ok.`}</p>
          <p className="pg-takeaway">
            Cleanup runs at the closing brace, last made first. You can point at the line, so check what happens just
            before it, and end a value early when the next line needs its cleanup done.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "The Rust Reference on destructors", href: "https://doc.rust-lang.org/reference/destructors.html" },
        { title: "The Rust Book, chapter 15.3", href: "https://doc.rust-lang.org/book/ch15-03-drop.html" },
      ]} />
    </PgFrame>
  );
}
