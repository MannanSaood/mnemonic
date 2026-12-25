"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, EVENTS, LETTERS, MINE, MODES, MODE_NAMES, NONE, PATIENCE, TAKES,
  chain, everyOrder, finished, init, linesOf, lost, over, revealed, step, type Guess, type Mode, type State, type World,
} from "./model";

const CSS = `
.lfq-mem { border: 2px solid var(--accent); background: var(--surface); padding: 10px; display: grid; gap: 8px; min-width: 0; }
.lfq-chain { display: flex; flex-wrap: wrap; gap: 6px 4px; align-items: end; font-family: var(--f-code); font-size: .8rem; }
.lfq-node { display: grid; gap: 2px; justify-items: center; }
.lfq-node b { border: 1px solid var(--accent); padding: 3px 8px; background: var(--hl); font-weight: 600; }
.lfq-node.first b { border-style: dashed; background: transparent; color: var(--ink-2); }
.lfq-node.lost b { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.lfq-mark { min-height: 1.1em; font-size: .64rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); font-weight: 700; }
.lfq-mark.behind { color: var(--pain); }
.lfq-arrow { padding-bottom: 4px; }
.lfq-ths { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
.lfq-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.lfq-name { font-family: var(--f-code); font-size: .72rem; letter-spacing: .06em; text-transform: uppercase; font-weight: 700; }
.lfq-op { margin: 0; padding: 0; list-style: none; font-family: var(--f-code); font-size: .7rem; display: grid; gap: 1px; }
.lfq-op li { padding: 1px 5px; border-left: 3px solid transparent; color: var(--ink-2); overflow-wrap: anywhere; }
.lfq-op li.next { border-left-color: var(--accent); background: var(--hl); color: var(--ink); font-weight: 600; }
.lfq-row { display: flex; flex-wrap: wrap; gap: 6px; }
.lfq-note { margin: 0; font-size: .95rem; border-left: 3px solid var(--accent); padding: 4px 8px; background: var(--surface); }
.lfq-note.bad, .lfq-note.fail { border-left-color: var(--pain); background: var(--pain-bg); }
.lfq-note.win, .lfq-note.help { border-left-color: var(--good); }
.lfq-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.lfq-tab th, .lfq-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.lfq-tab th:first-child, .lfq-tab td:first-child { text-align: left; }
.lfq-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.lfq-tab td.bad { color: var(--pain); font-weight: 700; }
.lfq-tab td.good { color: var(--good); font-weight: 700; }
.lfq-fresh { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .lfq-fresh { animation: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "wait", label: "Wait until A moves it" }, { value: "help", label: "Move it for A, then add" }, { value: "over", label: "Link its event behind the old tail" },
];
const num = (n: number) => n.toLocaleString("en-US");
const label = (k: number) => EVENTS[k] || "empty";

function Memory({ w }: { w: World }) {
  const list = chain(w), missing = lost(w), behind = w.next[w.tail] !== NONE;
  return (
    <div className="lfq-mem">
      <span className="label">The queue in memory</span>
      <div className="lfq-chain">
        {list.map((k, j) => [
          j > 0 && <span key={`a${k}`} className="lfq-arrow" aria-hidden="true">→</span>,
          <span key={k} className={"lfq-node" + (j === 0 ? " first" : "")}>
            <span className={"lfq-mark" + (w.tail === k && behind ? " behind" : "")}>{[j === 0 && "head", w.tail === k && (behind ? "tail, behind" : "tail")].filter(Boolean).join(" · ")}</span>
            <b>{j === 0 ? "first" : label(k)}</b>
          </span>,
        ])}
        {missing.map((e) => [<span key={`g${e}`} className="lfq-arrow" aria-hidden="true">&nbsp;&nbsp;</span>, <span key={e} className="lfq-node lost"><span className="lfq-mark behind">lost</span><b>{e}</b></span>])}
      </div>
      <span className="muted">{w.out.length ? `Shipped: ${w.out.join(", ")}` : "Nothing shipped yet"}{missing.length ? `. ${missing.join(", ")} will never be shipped, and no thread got an error` : ""}</span>
    </div>
  );
}

function ThreadCard({ st, i, act }: { st: State; i: number; act: (type: "step" | "run") => void }) {
  const t = st.w.th[i], done = finished(st.w, i), who = LETTERS[i];
  return (
    <div className="lfq-th">
      <span className="lfq-name">{who} · {i === 2 ? `ships ${TAKES} events` : `adds ${EVENTS[MINE[i]]}`}</span>
      <ol className="lfq-op" aria-label={`Program of thread ${who}`}>
        {linesOf(st.w, i).map((l, k) => <li key={k} className={!done && k === t.pc ? "next" : ""} aria-current={!done && k === t.pc ? "step" : undefined}>{l}</li>)}
      </ol>
      <div className="lfq-row">
        <PgButton primary={!done} disabled={done} onClick={() => act("step")}>{done ? "done" : `Step ${who}`}</PgButton>
        {!done && <PgButton onClick={() => act("run")}>Finish {who}</PgButton>}
      </div>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!st.helped && !st.rows.length) return null;
  const reuse = st.rows.find((r) => r.mode === "reuse"), help = st.rows.find((r) => r.mode === "help");
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {st.waited > 0 && <>While they waited for a stopped thread, the others looked at the tail {st.waited} times in vain. </>}
        {st.helped > 0 && <>With helping, somebody moved the tail for another thread {st.helped} {st.helped === 1 ? "time" : "times"}, one step each, and went on. </>}
        {help && <>In all {num(help.total)} orders, no event was lost. </>}
        {reuse && <>With nodes that are used again at once, {num(reuse.bad)} of {num(reuse.total)} orders lose an event. </>}
      </p>
      <p className="pg-takeaway">
        An add is two writes, so any thread can find the queue half done. Whoever finds it finishes the job. {reuse || st.lost ? "And a node may be used again only when no thread can still remember it." : "Now try it with nodes that are reused."}
      </p>
    </div>
  );
}

export default function LockFreeQueue() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const { w, last } = st, mode = w.mode, row = st.rows.find((r) => r.mode === mode);
  return (
    <PgFrame title="Stopped between two writes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Request threads A and B add audit events to a queue, and C ships them.{" "}
        <b>Step A twice and leave it there. Then try to finish B, first with waiting and then with helping.</b>
      </p>
      <PgPredict<Guess>
        question="A has linked its event and stopped before it moved the tail. B wants to add an event. What should B do, if one stopped thread must never hold up the others?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="Everything that is needed to finish A's add is there to see: the node behind the tail. So B moves the tail with one swap. If A wakes up later, its own swap fails, and that is fine."
      />
      <PgChoice<Mode> label="What a thread does when the tail is behind" value={mode} options={MODES.map((m) => ({ value: m, label: MODE_NAMES[m] }))} onChange={(m) => dispatch({ type: "mode", mode: m })} />
      <Memory w={w} />
      <div className="lfq-ths">{LETTERS.map((_, i) => <ThreadCard key={i} st={st} i={i} act={(type) => dispatch({ type, i })} />)}</div>
      <p key={last?.id ?? 0} className={"lfq-note" + (last ? ` ${last.kind}` : "") + (last && !reduced ? " lfq-fresh" : "")} role="status">
        {last ? `${last.text}.` : "Nothing has run yet. One event is in the queue."}
        {over(w) && !lost(w).length && " Everybody is done, and no event is lost."}
      </p>
      <div className="pg-actions">
        {last && <PgButton onClick={() => dispatch({ type: "again" })}>Start again</PgButton>}
        {mode !== "wait" && <PgButton onClick={() => dispatch({ type: "every" })} disabled={!!row}>Try every order</PgButton>}
        {row && mode !== "wait" && everyOrder(mode).example && <PgButton onClick={() => dispatch({ type: "example" })}>Play one that loses an event</PgButton>}
      </div>
      {st.rows.length > 0 && (
        <table className="lfq-tab">
          <thead><tr><th scope="col">Version</th><th scope="col">Orders</th><th scope="col">Event lost</th></tr></thead>
          <tbody>{st.rows.map((r) => <tr key={r.mode}><td>{MODE_NAMES[r.mode]}</td><td>{num(r.total)}</td><td className={r.bad ? "bad" : "good"}>{num(r.bad)}</td></tr>)}</tbody>
        </table>
      )}
      <Result st={st} />
      <p className="pg-note">
        A model. Each line is one atomic step, and reading two or three pointers counts as one. Real code reads them one by one and checks that they still fit together. Finish gives up after {PATIENCE} steps. The first node is always a used one, so the queue never has zero nodes.
      </p>
      <PgSources links={[
        { title: "Michael and Scott's queue algorithms", href: "https://www.cs.rochester.edu/research/synchronization/pseudocode/queues.html" },
        { title: "The Deadlock Empire (you play the scheduler)", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
