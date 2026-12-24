"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CHALLENGES, DONE, TOTAL, WORKER_STEPS, canStep, hung, init, senders, step, textOf, workerOf, wrong,
  type DropAt, type Guess, type State, type Thread, type Way,
} from "./model";

const CSS = `
.rust-threads-and-channels-lanes { display: grid; gap: 10px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.rust-threads-and-channels-t { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.rust-threads-and-channels-t.stuck { border-color: var(--pain); background: var(--pain-bg); }
.rust-threads-and-channels-t.over { opacity: .65; border-style: dashed; }
.rust-threads-and-channels-t header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px; font-family: var(--f-code); font-size: .74rem; }
.rust-threads-and-channels-t ol { list-style: none; margin: 0; padding: 0; font-family: var(--f-code); font-size: .7rem; display: grid; gap: 1px; }
.rust-threads-and-channels-t li { padding: 1px 6px; border-left: 3px solid transparent; overflow-wrap: anywhere; }
.rust-threads-and-channels-t li.at { border-left-color: var(--accent); color: var(--ink); font-weight: 600; }
.rust-threads-and-channels-t li.was { color: var(--ink-2); }
.rust-threads-and-channels-tx { font-family: var(--f-code); font-size: .66rem; border: 1px solid var(--accent); padding: 0 6px; }
.rust-threads-and-channels-tx.gone { border-color: var(--line); border-style: dashed; color: var(--ink-2); text-decoration: line-through; }
.rust-threads-and-channels-var { font-family: var(--f-code); font-size: .72rem; overflow-wrap: anywhere; }
.rust-threads-and-channels-q { display: flex; flex-wrap: wrap; gap: 6px; list-style: none; margin: 0; padding: 0; }
.rust-threads-and-channels-q li { font-family: var(--f-code); font-size: .72rem; border: 1px solid var(--accent); background: var(--surface); padding: 2px 8px; }
.rust-threads-and-channels-q li.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.rust-threads-and-channels-pop { animation: pg-hop .25s var(--ease) both; }
.rust-threads-and-channels-err { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 8px 10px; display: grid; gap: 4px; }
.rust-threads-and-channels-err code { background: none; padding: 0; font-size: .76rem; overflow-wrap: anywhere; }
.rust-threads-and-channels-err p { margin: 0; font-size: .92rem; }
.rust-threads-and-channels-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-threads-and-channels-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-threads-and-channels-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-threads-and-channels-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (max-width: 640px) { .rust-threads-and-channels-lanes { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .rust-threads-and-channels-pop { animation: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "ends", label: "It ends: the workers are done" },
  { value: "waits", label: "It waits for ever" },
  { value: "error", label: "It fails with an error" },
];
const WAYS: { value: Way; label: string }[] = [
  { value: "new", label: "new row, send(row)" },
  { value: "reuse", label: "reuse row, send(row)" },
  { value: "clone", label: "reuse row, send(row.clone())" },
  { value: "shared", label: "not Rust: send a pointer" },
];
const DROPS: { value: DropAt; label: string }[] = [
  { value: "never", label: "nowhere" }, { value: "before", label: "before the loop" }, { value: "after", label: "after the loop" },
];

function WorkerLane({ st, id, act }: { st: State; id: "A" | "B"; act: (t: Thread) => void }) {
  const w = workerOf(st, id);
  const over = w.pc === DONE;
  const moved = st.way === "new" && w.buf === null && (w.pc === 2 || w.pc === 4);
  return (
    <div className={"rust-threads-and-channels-t" + (over ? " over" : "")}>
      <header><b>Worker {id}</b><span className={"rust-threads-and-channels-tx" + (over ? " gone" : "")}>sender</span></header>
      <ol aria-label={`Program of worker ${id}`}>
        {WORKER_STEPS.map((x, i) => <li key={i} className={i === w.pc ? "at" : i < w.pc ? "was" : ""}>{x === "write" ? `write row ${i / 2 + 1}` : x === "send" ? `send row ${(i + 1) / 2}` : "finish, drop sender"}</li>)}
      </ol>
      <span className="rust-threads-and-channels-var">row: {w.buf ?? (moved ? "moved away" : "empty")}</span>
      <PgButton onClick={() => act(id)} disabled={!canStep(st, id)} title={`Let worker ${id} do one step`}>Step worker {id}</PgButton>
    </div>
  );
}

function MainLane({ st, act }: { st: State; act: (t: Thread) => void }) {
  const stuck = hung(st);
  const state = stuck ? "stuck for ever" : st.main === "waiting" && st.queue.length === 0 ? "waiting for a row" : st.main === "ended" ? "finished" : st.main === "start" ? "workers started" : "in the loop";
  const drop = (at: DropAt) => st.dropAt === at && <li className={at === "before" && st.main === "start" ? "at" : at === "before" ? "was" : ""}>drop(tx);</li>;
  const looping = st.main === "loop" || st.main === "waiting" || (st.main === "start" && st.dropAt !== "before");
  return (
    <div className={"rust-threads-and-channels-t" + (stuck ? " stuck" : st.main === "ended" ? " over" : "")}>
      <header><b>Main</b><span className={"rust-threads-and-channels-tx" + (st.mainTx ? "" : " gone")}>sender</span></header>
      <ol aria-label="Program of main">
        {drop("before")}
        <li className={looping ? "at" : st.main === "ended" ? "was" : ""}>for row in rx {"{ write }"}</li>
        {drop("after")}
        <li className={st.main === "ended" ? "at" : ""}>Ok(())</li>
      </ol>
      <span className="rust-threads-and-channels-var">{state}</span>
      <PgButton onClick={() => act("main")} disabled={!canStep(st, "main")} title="Let main do one step">Step main</PgButton>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!hung(st) && st.main !== "ended") return null;
  const bad = wrong(st);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {st.written.length} of {TOTAL} rows are in the file{bad > 0 ? `, and ${bad} ${bad === 1 ? "is not the row" : "are not the rows"} the worker sent` : ""}.{" "}
        {hung(st)
          ? "Main is still waiting, because 1 sender is left and main itself holds it."
          : "No sender was left, so the loop ended and the program could finish."}
        {st.copies > 0 && ` Cloning cost ${st.copies} copies.`}
        {st.ends.hung + st.ends.ended > 1 && ` Over your ${st.ends.hung + st.ends.ended} runs, ${st.ends.hung} never finished.`}
      </p>
      <p className="pg-takeaway">
        A sent value belongs to the receiver, so nobody can change it behind the receiver&apos;s back. The receiving loop
        ends when the last sender is dropped, and the one you cloned from counts too.
      </p>
    </div>
  );
}

export default function RustThreadsAndChannels() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const act = (thread: Thread) => dispatch({ type: "step", thread });
  const over = hung(st) || st.main === "ended";
  return (
    <PgFrame title="Who still holds a sender" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Two workers render rows of an export and main writes them to a file. <b>You are the scheduler:</b> pick which thread
        takes the next step, or let it run to the end.
      </p>

      <PgPredict<Guess>
        question="Main made tx and gave each worker a clone. Both workers send their rows and finish. What does main's loop do after the last row?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="Two of three senders are gone. The third is the original tx, which main still holds while it waits. As long as a sender exists, another row could come."
      />

      <div className="pg-card">
        <span className="label">Where main says drop(tx)</span>
        <PgChoice<DropAt> label="Where main drops its sender" value={st.dropAt} options={DROPS} onChange={(dropAt) => dispatch({ type: "dropAt", dropAt })} />
        <span className="label">How a worker sends a row</span>
        <PgChoice<Way> label="How a worker sends a row" value={st.way} options={WAYS} onChange={(way) => dispatch({ type: "way", way })} />
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "finish" })} disabled={st.error || over}>Run to the end</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })}>Start again</PgButton>
        </div>
      </div>

      {st.error ? (
        <div className="rust-threads-and-channels-err" role="status">
          <code>error[E0382]: borrow of moved value: `row`</code>
          <p>The first send moved the row into the channel. Writing the second row into the same variable would touch something the worker no longer owns, so there is no program to run. Pick another way to send.</p>
        </div>
      ) : (
        <>
          <div className="rust-threads-and-channels-lanes">
            <WorkerLane st={st} id="A" act={act} />
            <WorkerLane st={st} id="B" act={act} />
            <MainLane st={st} act={act} />
          </div>
          <div className="pg-card">
            <span className="label">In the channel, oldest first</span>
            {st.queue.length === 0 && <p className="pg-empty">empty</p>}
            <ol className="rust-threads-and-channels-q">
              {st.queue.map((q, i) => {
                const text = textOf(st, q);
                return <li key={`${q.from}${q.sent}`} className={(text !== q.sent ? "bad" : "") + (reduced || i < st.queue.length - 1 ? "" : " rust-threads-and-channels-pop")}>{q.live ? "→ " : ""}{text}</li>;
              })}
            </ol>
            <span className="label">In the file</span>
            {st.written.length === 0 && <p className="pg-empty">empty</p>}
            <ol className="rust-threads-and-channels-q">
              {st.written.map((w, i) => <li key={i} className={w.got !== w.sent ? "bad" : ""}>{w.got}</li>)}
            </ol>
            <dl className="pg-stats">
              <div className={hung(st) ? "bad" : ""}><dt>Senders</dt><dd>{senders(st).length}</dd></div>
              <div><dt>Written</dt><dd>{st.written.length} of {TOTAL}</dd></div>
              <div className={wrong(st) ? "bad" : ""}><dt>Wrong rows</dt><dd>{wrong(st)}</dd></div>
              <div><dt>Copies</dt><dd>{st.copies}</dd></div>
            </dl>
            <p className="pg-note" aria-live="polite">{st.note || "Nothing has run yet."}</p>
          </div>
        </>
      )}

      <Result st={st} />

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-threads-and-channels-goals">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Following messages through a channel (Derek Molloy)", href: "https://book.derekmolloy.ie/textbook/edge-programming/chapter10/103-passing-data-channels/" },
        { title: "The Rust Book, chapter 16.2", href: "https://doc.rust-lang.org/book/ch16-02-message-passing.html" },
      ]} />
    </PgFrame>
  );
}
