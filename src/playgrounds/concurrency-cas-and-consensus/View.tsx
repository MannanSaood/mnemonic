"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CAP, DONE, LETTERS, LINES, NAMES, PROGS, broken, init, mine, over, replica, revealed, step,
  type Guess, type Prog, type Size, type State,
} from "./model";

const CSS = `
.cac-ths { display: grid; grid-template-columns: repeat(auto-fit, minmax(148px, 1fr)); gap: 8px; }
.cac-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.cac-th header { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.cac-name { font-family: var(--f-code); font-size: .72rem; letter-spacing: .06em; text-transform: uppercase; font-weight: 700; }
.cac-code { margin: 0; padding: 0; list-style: none; font-family: var(--f-code); font-size: .7rem; display: grid; gap: 2px; }
.cac-code li { padding: 2px 5px; border-left: 3px solid transparent; color: var(--ink-2); white-space: pre-wrap; overflow-wrap: anywhere; }
.cac-code li.next { border-left-color: var(--accent); background: var(--hl); color: var(--ink); font-weight: 600; }
.cac-res { font-family: var(--f-code); font-size: .74rem; border: 1px dashed var(--line); padding: 3px 6px; color: var(--ink-2); }
.cac-res.good { border: 1px solid var(--good); background: var(--good-bg); color: var(--good); font-weight: 700; }
.cac-res.bad { border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.cac-mem { border: 2px solid var(--accent); background: var(--surface); padding: 8px 10px; display: flex; flex-wrap: wrap; gap: 4px 18px; align-items: baseline; font-family: var(--f-code); font-size: .86rem; }
.cac-mem b { font-variant-numeric: tabular-nums; }
.cac-trace { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; min-height: 1.8em; }
.cac-trace li { font-family: var(--f-code); font-size: .68rem; border: 1px solid var(--line); padding: 2px 6px; background: var(--surface); }
.cac-trace li.fail { border-color: var(--pain); color: var(--pain); }
.cac-trace li.win { border-color: var(--good); background: var(--good-bg); }
.cac-fresh { animation: pg-hop .3s var(--ease) both; }
.cac-note { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 8px; background: var(--surface); }
.cac-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cac-note.good { border-left-color: var(--good); }
.cac-row { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
.cac-row > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.cac-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.cac-tab th, .cac-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.cac-tab th:first-child, .cac-tab td:first-child { text-align: left; }
.cac-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cac-tab td.bad { color: var(--pain); font-weight: 700; }
.cac-tab td.good { color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .cac-fresh { animation: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "any", label: "Yes, for any number" },
  { value: "two", label: "Only for two threads" },
  { value: "none", label: "Not even for two" },
];
const n = (x: number) => x.toLocaleString("en-US");

function ThreadCard({ st, i, onStep }: { st: State; i: number; onStep: () => void }) {
  const t = st.w.th[i];
  const done = t.pc === DONE;
  const split = over(st.w) && broken(st.prog, st.w);
  const result = t.result === null ? "undecided"
    : st.prog === "loop" ? (t.result ? "got a slot" : "refused, pool full") : `uses ${replica(t.result)}`;
  return (
    <div className="cac-th">
      <header>
        <span className="cac-name">Check {LETTERS[i]}</span>
        <PgButton primary={!done} disabled={done} onClick={onStep} title={done ? `${LETTERS[i]} is done` : `Run ${LETTERS[i]}'s next line`}>{done ? "done" : `Step ${LETTERS[i]}`}</PgButton>
      </header>
      {st.prog !== "loop" && <span className="muted">mine = {replica(mine(i))}</span>}
      <ol className="cac-code" aria-label={`Check ${LETTERS[i]}'s code`}>
        {LINES[st.prog].map((l, j) => <li key={j} className={j === t.pc ? "next" : ""} aria-current={j === t.pc ? "step" : undefined}>{l}</li>)}
      </ol>
      <span className={"cac-res" + (done ? (split ? " bad" : " good") : "")}>{result}</span>
    </div>
  );
}

function Memory({ st }: { st: State }) {
  const { w, prog } = st;
  return (
    <div className="cac-mem" aria-live="polite">
      <span className="label">Shared memory</span>
      {prog === "loop" ? <span>used = <b>{w.used}</b> of {CAP}</span>
        : prog === "tas" ? <><span>flag = <b>{String(w.flag)}</b></span><span>offers = <b>[{w.offers.map((o) => o || "·").join(", ")}]</b></span></>
          : <span>chosen = <b>{w.chosen ? replica(w.chosen) : "none"}</b></span>}
    </div>
  );
}

function Rows({ st, onEvery, onExample }: { st: State; onEvery: () => void; onExample: () => void }) {
  const row = st.rows.find((r) => r.prog === st.prog && r.n === st.n);
  return (
    <div className="pg-card">
      <span className="label">Every order, counted</span>
      <div className="cac-row">
        <PgButton onClick={onEvery} disabled={!!row}>Try every order: {NAMES[st.prog]}, {st.n} threads</PgButton>
        {row && row.bad > 0 && <PgButton onClick={onExample}>Play one that fails</PgButton>}
      </div>
      {st.rows.length > 0 && (
        <table className="cac-tab">
          <thead><tr><th scope="col">Code</th><th scope="col">Threads</th><th scope="col">Orders</th><th scope="col">Go wrong</th></tr></thead>
          <tbody>
            {st.rows.map((r) => (
              <tr key={r.prog + r.n}><td>{NAMES[r.prog]}</td><td>{r.n}</td><td>{n(r.total)}</td><td className={r.bad ? "bad" : "good"}>{n(r.bad)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Result({ st }: { st: State }) {
  const badRow = [...st.rows].reverse().find((r) => r.bad > 0);
  const cas = [...st.rows].reverse().find((r) => r.prog === "cas");
  if (!badRow && !cas && st.hand.bad === 0) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {st.hand.runs > 0 && <>You finished {st.hand.runs} run{st.hand.runs === 1 ? "" : "s"} by hand, and {st.hand.bad} ended with two primaries. </>}
        {badRow && <>With {NAMES[badRow.prog]} and {badRow.n} threads, {n(badRow.bad)} of {n(badRow.total)} orders disagree. </>}
        {cas && <>With compare-and-swap and {cas.n} threads, {cas.bad} of {n(cas.total)}. </>}
        {st.hand.failedCas > 0 && <>{st.hand.failedCas} of your CAS steps failed, and each one told its thread that somebody else had moved first.</>}
      </p>
      <p className="pg-takeaway">
        Compare-and-swap has one winner and leaves the winner&apos;s value for everyone to read, so any number of threads agree without waiting.
        {cas ? " The retry loop is the same idea every day: read, compute, swap if nothing changed, otherwise start again." : " Switch to compare-and-swap and try every order."}
      </p>
    </div>
  );
}

export default function CasAndConsensus() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const end = over(st.w);
  const bad = end && broken(st.prog, st.w);
  return (
    <PgFrame title="One winner" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        The primary database is down. Each health check proposes a different replica, and all of them must end up using the same one.{" "}
        <b>You are the scheduler: step the checks in any order and try to make them disagree.</b>
      </p>

      <PgPredict<Guess>
        question="A test-and-set flag tells exactly one thread that it was first. Each thread posts its replica, then tries the flag. Is that enough for everyone to agree?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="With two threads, a loser knows the winner must be the other one. With three, the flag says only that somebody was first, so two losers can pick the wrong offer."
      />

      <div className="cac-row">
        <div><span className="label">Code</span><PgChoice<Prog> label="How the checks decide" value={st.prog} options={PROGS.map((p) => ({ value: p, label: NAMES[p] }))} onChange={(prog) => dispatch({ type: "prog", prog })} /></div>
        <div><span className="label">Threads</span><PgChoice<"2" | "3" | "4"> label="Number of threads" value={String(st.n) as "2"} options={[{ value: "2", label: "2" }, { value: "3", label: "3" }, { value: "4", label: "4" }]} onChange={(v) => dispatch({ type: "size", n: Number(v) as Size })} /></div>
      </div>

      <Memory st={st} />
      <div className="cac-ths">
        {st.w.th.map((_, i) => <ThreadCard key={i} st={st} i={i} onStep={() => dispatch({ type: "step", i })} />)}
      </div>

      <p className={"cac-note" + (bad ? " bad" : end ? " good" : "")} role="status">{st.note}</p>
      <ol className="cac-trace" aria-label="Steps so far">
        {st.trace.length === 0 && <li>no steps yet</li>}
        {st.trace.map((x, i) => <li key={x.id} className={x.kind + (i === st.trace.length - 1 && !reduced ? " cac-fresh" : "")}>{x.text}</li>)}
      </ol>
      {st.trace.length > 0 && <div className="pg-actions"><PgButton primary={end} onClick={() => dispatch({ type: "again" })}>Start again</PgButton></div>}

      <Rows st={st} onEvery={() => dispatch({ type: "every" })} onExample={() => dispatch({ type: "example" })} />
      <Result st={st} />
      <p className="pg-note">
        A model: each line is one atomic step. It shows that these programs fail, not that every program would. That needs a proof, which Maurice Herlihy published in 1991.
      </p>

      <PgSources links={[
        { title: "Wait-Free Synchronization by Maurice Herlihy", href: "https://cs.brown.edu/~mph/Herlihy91/p124-herlihy.pdf" },
        { title: "The Deadlock Empire (you play the scheduler)", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
