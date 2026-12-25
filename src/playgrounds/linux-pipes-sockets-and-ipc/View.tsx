"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CAPACITY, CHANNELS, JOBS, READERS, SIZES, WRITER, childBlocked, copied, flow, init, step, stuck, type Channel, type Guess, type JobId } from "./model";

export default function PipePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = st.run, hang = stuck(r), blocked = childBlocked(r), done = r.parent === "done";
  const f = flow(st.reader);
  const parent = hang ? "inside wait(), until the child exits" : r.parent === "done" ? "finished" : r.waited ? "wait() returned. The messages are still in the pipe" : r.read > 0 ? "has read to the end" : "decides what to do first";
  const child = r.killed ? "killed" : r.exited ? "wrote everything and exited" : blocked ? `inside write(), until there is room. ${r.size - r.written} KB to go` : "writing";
  const picked = (Object.keys(JOBS) as JobId[]).filter((j) => st.picks[j]);

  return (
    <PgFrame title="Fill the pipe" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question={`A pipe holds ${CAPACITY} KB. A child prints 65 KB of messages into it and then exits. The parent waits for the child to exit, and reads the messages after that. What does the parent get?`}
        options={[{ value: "all", label: "All 65 KB" }, { value: "cut", label: "The first 64 KB" }, { value: "never", label: "Nothing, it never returns" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.hung}
        answer="never"
        explain="The child cannot exit before its last KB is in the pipe. The parent makes no room before the child exits. Each waits for the other."
      />

      <div className="lip-head">
        <span className="label">The child prints</span>
        <PgChoice label="The child prints" value={String(r.size)} onChange={(v) => dispatch({ type: "size", value: Number(v) })} options={SIZES.map((x) => ({ value: String(x), label: `${x} KB` }))} />
      </div>

      <div className={"lip-row" + (hang ? " hang" : "")} aria-live="polite">
        <div className="lip-box"><b>Child</b><p>{child}</p></div>
        <div className="lip-pipe"><b>Pipe</b>
          <div className="lip-tank" aria-hidden="true"><i style={{ width: `${(100 * r.inPipe) / CAPACITY}%` }} /></div>
          <p>{r.inPipe} of {CAPACITY} KB</p>
        </div>
        <div className="lip-box"><b>Parent</b><p>{parent}</p></div>
      </div>

      <div className="pg-actions">
        <PgButton primary disabled={r.parent !== "ready" || r.waited} onClick={() => dispatch({ type: "move", value: "wait" })}>Parent: wait()</PgButton>
        <PgButton primary disabled={r.parent !== "ready" || (r.read > 0)} onClick={() => dispatch({ type: "move", value: "read" })}>Parent: read to the end</PgButton>
        <PgButton disabled={r.exited} onClick={() => dispatch({ type: "move", value: "kill" })}>Kill the child</PgButton>
        <PgButton disabled={r.parent === "ready" && !r.waited && r.read === 0 && !r.killed} onClick={() => dispatch({ type: "restart" })}>Again</PgButton>
      </div>

      {(hang || done) && <div className="pg-result" aria-live="polite">
        <span className="label">What happened</span>
        <p className="pg-takeaway">
          {hang
            ? `The child has ${r.size - r.written} KB left and no room. The parent will read as soon as the child exits. No error, no CPU, no end. Press Again and read first, or kill the child.`
            : r.killed
              ? `The kill ended it. You got ${r.read} of ${r.size} KB, and the child never finished its work.`
              : r.size <= CAPACITY
                ? `${r.size} KB fit into the pipe, so the order did not matter. That is why this passes every test with short messages.`
                : `You read ${r.read} KB through a pipe of ${CAPACITY} KB. While you read, there was always room for the next piece.`}
        </p>
      </div>}

      {st.hung && <section className="lip-part">
        <span className="label">The same rule, in your favour</span>
        <p className="lip-p">A program produces {WRITER} MB a second for 10 seconds. How fast is the one that reads?</p>
        <PgChoice label="Speed of the reader" value={String(st.reader)} onChange={(v) => dispatch({ type: "reader", value: Number(v) })} options={READERS.map((x) => ({ value: String(x), label: `${x} MB/s` }))} />
        <table className="lip-table" aria-live="polite">
          <thead><tr><th></th><th>Through a pipe</th><th>Through a list in memory</th></tr></thead>
          <tbody>
            <tr><td>Writer runs at</td><td>{f.writer} MB/s</td><td>{WRITER} MB/s</td></tr>
            <tr><td>Held in between</td><td>{f.pipeKb} KB</td><td className={f.listMb ? "bad" : ""}>{f.listMb} MB and growing</td></tr>
            <tr><td>Writer waits</td><td>{f.waiting} of the time</td><td>never</td></tr>
          </tbody>
        </table>
        <p className="lip-p">{f.fullAfterMs === null ? "The reader keeps up, so the pipe is nearly empty and nobody waits long." : `The pipe is full after ${f.fullAfterMs} ms. From then on the writer runs at the reader's speed, and nobody wrote code for that.`}</p>
      </section>}

      {st.hung && <section className="lip-part">
        <span className="label">Pick a channel for each job</span>
        {(Object.keys(JOBS) as JobId[]).map((j) => {
          const pick = st.picks[j];
          return (
            <div key={j} className={"lip-job" + (pick ? (pick === JOBS[j].best ? " right" : " wrong") : "")}>
              <p className="lip-p"><b>{JOBS[j].text}</b></p>
              <PgChoice<Channel> label={JOBS[j].text} value={pick ?? ("" as Channel)} onChange={(value) => dispatch({ type: "pick", job: j, value })} options={(Object.keys(CHANNELS) as Channel[]).map((c) => ({ value: c, label: CHANNELS[c] }))} />
              {pick && <p className="lip-p" aria-live="polite">{pick === JOBS[j].best ? "A good fit. " : "There is a better fit. "}{JOBS[j].why[pick]} <small>Copied: {copied(j, pick)} MB a second.</small></p>}
            </div>
          );
        })}
        {picked.length === 3 && <p className="pg-takeaway">A stream, a conversation, and data that is too large to copy. {picked.filter((j) => st.picks[j] === JOBS[j].best).length} of your 3 picks fit. {st.finished ? "And you now read before you wait." : ""}</p>}
      </section>}

      <p className="pg-note">1 MB is taken as 1,000 KB here, and a KB in the pipe is 1,024 bytes. The model counts bytes. A real pipe has 16 pages, and many odd-sized writes can fill it a little earlier.</p>

      <PgSources links={[
        { title: "man7: pipe(7)", href: "https://man7.org/linux/man-pages/man7/pipe.7.html" },
        { title: "Python documentation: Popen.wait and full pipes", href: "https://docs.python.org/3/library/subprocess.html#subprocess.Popen.wait" },
        { title: "Why Your Child Process Hangs", href: "https://braindetox.kr/en/posts/pipe_buffer_deadlock.html" },
      ]} />

      <style>{`
        .lip-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .lip-row { display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 8px; border: 1px solid var(--line); background: var(--bg); padding: 10px; }
        .lip-row.hang { border-color: var(--pain); background: var(--pain-bg); }
        .lip-row > div { display: grid; gap: 4px; align-content: start; min-width: 0; }
        .lip-row p { margin: 0; font-size: .88rem; }
        .lip-tank { height: 18px; border: 1px solid var(--ink-2); background: var(--surface); }
        .lip-tank i { display: block; height: 100%; background: var(--accent); transition: width .3s var(--ease); }
        .lip-row.hang .lip-tank i { background: var(--pain); }
        .lip-part { border-top: 1px solid var(--line); padding-top: 12px; display: grid; gap: 10px; justify-items: start; }
        .lip-p { margin: 0; font-size: .95rem; }
        .lip-table { width: 100%; border-collapse: collapse; font-size: .88rem; }
        .lip-table th, .lip-table td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--line); }
        .lip-table .bad { color: var(--pain); font-weight: 600; }
        .lip-job { display: grid; gap: 6px; justify-items: start; border-left: 3px solid var(--line); padding-left: 10px; }
        .lip-job.right { border-left-color: var(--good); }
        .lip-job.wrong { border-left-color: var(--pain); }
        @media (max-width: 520px) { .lip-row { grid-template-columns: 1fr; } }
        @media (prefers-reduced-motion: reduce) { .lip-tank i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
