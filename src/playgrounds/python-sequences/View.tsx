"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, COLS, MAX_SHOWN, REF_BYTES, SIZES,
  init, revealed, say, step,
  type Build, type Copy, type End, type Guess, type State,
} from "./model";

const CSS = `
.pyseq-row { display: flex; flex-wrap: wrap; gap: 3px; min-height: 34px; align-items: center; }
.pyseq-slot { border: 1px solid var(--line); background: var(--surface); min-width: 30px; padding: 4px 5px; text-align: center; font-family: var(--f-code); font-size: .74rem; }
.pyseq-slot.moved { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.pyseq-slot.new { border-color: var(--good); background: var(--good-bg); color: var(--good); }
.pyseq-slot.go { animation: pyseq-in .25s ease-out both; }
@keyframes pyseq-in { from { transform: translateX(10px); } }
@media (prefers-reduced-motion: reduce) { .pyseq-slot.go { animation: none; } }
.pyseq-code { margin: 0; font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pyseq-pick { display: grid; gap: 4px; justify-items: start; }
.pyseq-grid { display: grid; gap: 4px; }
.pyseq-grid > div { display: grid; grid-template-columns: 3.6em repeat(4, minmax(0, 1fr)); gap: 4px; align-items: center; }
.pyseq-grid b { font-family: var(--f-code); font-size: .68rem; font-weight: 400; color: var(--ink-2); }
.pyseq-cell { border: 1px solid var(--line); background: var(--surface); padding: 6px 0; min-height: 32px; text-align: center; font-family: var(--f-code); font-size: .8rem; color: var(--ink); }
.pyseq-cell.hot { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.pyseq-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyseq-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyseq-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyseq-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "none", label: "None" },
  { value: "once", label: "200,000, one per job" },
  { value: "square", label: "About 20 billion" },
];
const ENDS: { value: End; label: string }[] = [{ value: "end", label: "the end" }, { value: "front", label: "the front" }];
const ADD: Record<End, [string, string]> = { end: ["append(job)", "append(job)"], front: ["insert(0, job)", "appendleft(job)"] };
const TAKE: Record<End, [string, string]> = { end: ["pop()", "pop()"], front: ["pop(0)", "popleft()"] };
const BUILD: Record<Build, string> = { times: "[[0] * 4] * 3", comprehension: "[[0] * 4 for _ in range(3)]" };
const COPY: Record<Copy, string> = { none: "no copy", slice: "table[:]", rows: "[row[:] for row in table]" };

function Row({ st, kind, reduced }: { st: State; kind: "list" | "deque"; reduced: boolean }) {
  const moved = kind === "list" ? st.last?.moved ?? [] : [];
  return (
    <div className="pyseq-row">
      {st.jobs.length === 0 && <span className="pg-empty">empty</span>}
      {st.jobs.map((j) => {
        const m = moved.includes(j), fresh = st.last?.what === "add" && st.last.job === j;
        return <span key={`${j}-${m ? st.next + st.jobs.length : ""}`} className={"pyseq-slot" + (m ? " moved" : fresh ? " new" : "") + (m && !reduced ? " go" : "")}>{j}</span>;
      })}
    </div>
  );
}

function Rows({ st, which, onHit }: { st: State; which: "table" | "copy"; onHit?: (r: number, c: number) => void }) {
  const t = st.table, ids = which === "table" ? t.table : t.copy!;
  return (
    <div className="pyseq-grid">
      {ids.map((id, r) => (
        <div key={r}>
          <b>list {id}</b>
          {t.lists[id].slice(0, COLS).map((v, c) => {
            const cls = "pyseq-cell" + (t.last?.list === id && t.last.col === c ? " hot" : "");
            return onHit
              ? <button key={c} className={cls} aria-label={`table[${r}][${c}], now ${v}. Add one.`} onClick={() => onHit(r, c)}>{v}</button>
              : <span key={c} className={cls}>{v}</span>;
          })}
        </div>
      ))}
    </div>
  );
}

function tableNote(st: State): string {
  const l = st.table.last;
  if (!l) return st.table.table[0] === st.table.table[1] ? "Three rows, and every one says list A. Click a cell." : "Three rows, three lists. Click a cell.";
  const rows = l.shownIn === 1 ? "One row of the table changed." : `You changed list ${l.list} once. ${l.shownIn} rows of the table are that list, so all of them show it.`;
  if (!st.table.copy) return rows;
  return `${rows} ${l.inCopy > 0 ? "The copy changed too: table[:] made a new outer list and filled it with the same rows." : "The copy did not change. It has rows of its own."}`;
}

function Takeaway({ st }: { st: State }) {
  const slow = st.runs.filter((r) => r.total > 0).sort((a, b) => b.total - a.total)[0];
  if (!slow) return <p className="pg-note">Run a backlog that touches the front of the list.</p>;
  const where = slow.setup.take === "front" ? (slow.setup.add === "front" ? "adding and taking at the front" : "taking from the front") : "adding at the front";
  return (
    <p className="pg-takeaway">
      Your list moved {say(slow.total)} references for {slow.setup.n.toLocaleString("en-US")} jobs, by {where}. A deque moved none.{" "}
      {st.seen.threeRows ? "One click changed three rows, because * 3 repeated a reference and made no new list. " : "Now click a cell of the table below the queue. "}
      A list is a packed row of references. Work at its end, use a deque when you need both ends, and build each row of a table separately.
    </p>
  );
}

export default function Sequences() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const s = st.setup, r = st.latest;
  const lastMoved = st.last ? st.last.moved.length : 0;
  return (
    <PgFrame title="Which end do you touch?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Failed jobs wait in a queue until a worker takes them. <b>Choose the end for adding and the end for taking, then run a whole backlog.</b>
      </p>

      <PgPredict<Guess>
        question="A list holds 200,000 jobs. A worker empties it with pop(0). How many references does Python move along the way?"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="square"
        explain="Each pop(0) closes the gap by moving every remaining reference one place: 199,999, then 199,998, and so on. The sum is about 20 billion." />

      <div className="pg-card">
        <div className="pyseq-pick">
          <span className="label">New jobs go in at</span>
          <PgChoice<End> label="New jobs go in at" value={s.add} onChange={(end) => dispatch({ type: "add-at", end })} options={ENDS} />
        </div>
        <div className="pyseq-pick">
          <span className="label">The worker takes from</span>
          <PgChoice<End> label="The worker takes from" value={s.take} onChange={(end) => dispatch({ type: "take-from", end })} options={ENDS} />
        </div>
        <div className="pyseq-pick">
          <span className="label">Size of the backlog</span>
          <PgChoice label="Size of the backlog" value={String(s.n)} onChange={(v) => dispatch({ type: "size", n: Number(v) })} options={SIZES.map((n) => ({ value: String(n), label: n.toLocaleString("en-US") }))} />
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "backlog" })}>Fill and empty {s.n.toLocaleString("en-US")}</PgButton>
          <PgButton onClick={() => dispatch({ type: "add" })} disabled={st.jobs.length >= MAX_SHOWN}>Add one job</PgButton>
          <PgButton onClick={() => dispatch({ type: "take" })} disabled={st.jobs.length === 0}>Take one job</PgButton>
        </div>
      </div>

      <div className="pg-sides" aria-live="polite">
        {(["list", "deque"] as const).map((kind, i) => {
          const total = r ? (kind === "list" ? r.total : 0) : null;
          return (
            <section key={kind} className="pg-side" aria-label={kind}>
              <header><h4>{kind}</h4><span className={"pg-status" + (total === 0 ? " done" : "")}>{total === null ? "" : total === 0 ? "nothing moved" : `${say(total)} moved`}</span></header>
              <code>{ADD[s.add][i]} · {TAKE[s.take][i]}</code>
              <Row st={st} kind={kind} reduced={reduced} />
              <p className="pg-note">
                {st.last ? `Job ${st.last.job} ${st.last.what === "add" ? "added" : "taken"}. Moved: ${kind === "list" ? lastMoved : 0}.` : "Six jobs, front on the left. Job 1 is the oldest."}
              </p>
            </section>
          );
        })}
      </div>
      {r && (
        <p className="pg-note" aria-live="polite">
          For {r.setup.n.toLocaleString("en-US")} jobs the list moved {say(r.filling)} references while filling and {say(r.emptying)} while emptying{r.total > 0 ? `, ${say(r.total * REF_BYTES)} bytes in all` : ""}.{" "}
          {r.oldestFirst ? "The oldest job comes out first." : "The newest job comes out first, so an old job waits until everything after it is done."}
        </p>
      )}

      <div className="pg-card">
        <span className="label">Attempts per priority and hour. Click a cell to add one</span>
        <PgChoice<Build> label="How the table is built" value={st.build} onChange={(b) => dispatch({ type: "build", build: b })} options={(["times", "comprehension"] as Build[]).map((v) => ({ value: v, label: BUILD[v] }))} />
        <Rows st={st} which="table" onHit={(row, col) => dispatch({ type: "hit", row, col })} />
        <span className="label">Keep a copy for a report</span>
        <PgChoice<Copy> label="Keep a copy" value={st.table.copyKind} onChange={(c) => dispatch({ type: "copy", copy: c })} options={(["none", "slice", "rows"] as Copy[]).map((v) => ({ value: v, label: COPY[v] }))} />
        {st.table.copy && <Rows st={st} which="copy" />}
        <p className="pg-note" aria-live="polite">{tableNote(st)}</p>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pyseq-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "Python Tutor", href: "https://pythontutor.com/" },
        { title: "Python Names and Values", href: "https://nedbatchelder.com/text/names1.html" },
        { title: "the deque documentation", href: "https://docs.python.org/3/library/collections.html#collections.deque" },
      ]} />
    </PgFrame>
  );
}
