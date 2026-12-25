"use client";
import { Fragment } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, MOVES_PER_S, N, ORDERS_PER_S, SHARE,
  count, init, left, lockOf, oneLock, revealed, run, step, verdict, type Guess, type Order, type Settings, type State, type Traffic,
} from "./model";

const CSS = `
.clg-list { display: grid; border: 1px solid var(--line); background: var(--surface); padding: 8px; }
.clg-lock { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-family: var(--f-code); font-size: .7rem; padding: 3px 8px; background: var(--surface-2); border: 1px solid var(--accent); border-bottom: 0; }
.clg-lock.hot { background: var(--pain-bg); border-color: var(--pain); }
.clg-w { display: grid; grid-template-columns: 26px minmax(0, 1fr) 40px; gap: 8px; align-items: center; padding: 2px 8px; border: 1px solid var(--accent); border-width: 0 1px; font-family: var(--f-code); font-size: .74rem; }
.clg-w.hot { border-color: var(--pain); }
.clg-w.last { border-bottom-width: 1px; }
.clg-w i { display: block; height: 10px; background: var(--accent); transition: width .25s var(--ease); }
.clg-w.hot i { background: var(--pain); }
.clg-w span:last-child { text-align: right; }
.clg-cut { display: block; width: 100%; border: 0; background: transparent; color: var(--ink-2); font-size: .72rem; min-height: 24px; text-align: center; cursor: pointer; }
.clg-cut.join { border: 1px solid var(--accent); border-width: 0 1px; }
.clg-cut.join.hot { border-color: var(--pain); }
.clg-cut span { border-bottom: 1px dashed var(--ink-2); }
.clg-cut.on { color: var(--accent); font-weight: 700; }
.clg-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.clg-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.clg-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.clg-row > div { display: grid; gap: 4px; justify-items: start; }
.clg-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.clg-tab th, .clg-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.clg-tab th:first-child, .clg-tab td:first-child { text-align: left; }
.clg-tab th { font-family: var(--f-code); font-size: .58rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.clg-tab .bad { color: var(--pain); font-weight: 700; }
.clg-tab .good { color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .clg-w i { transition: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "two", label: "2" }, { value: "four", label: "4" }, { value: "eight", label: "8, one each" },
];
const ms = (v: number) => `${v < 1 ? v.toFixed(2) : v.toFixed(1)} ms`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const where = (cuts: boolean[]) => cuts.flatMap((c, i) => (c ? [`${i + 1}|${i + 2}`] : [])).join(" ");
const label = (t: Settings) => `${count(t.cuts)} ${count(t.cuts) === 1 ? "lock" : "locks"}${count(t.cuts) > 1 && count(t.cuts) < N ? `, ${where(t.cuts)}` : ""}${t.hold < 1 ? ", short" : ""}${t.traffic === "flash" ? ", flash sale" : ""}`;

function Warehouses({ st, onCut }: { st: State; onCut: (at: number) => void }) {
  const r = run(st), of = lockOf(st.cuts), share = SHARE[st.traffic];
  const hot = (w: number) => r.locks[of[w]].wait > 1 || r.locks[of[w]].busy > 0.9;
  return (
    <div className="clg-list">
      {share.map((s, w) => {
        const l = r.locks[of[w]], h = hot(w) ? " hot" : "";
        return (
          <Fragment key={w}>
            {(w === 0 || st.cuts[w - 1]) && (
              <div className={"clg-lock" + h}><b>Lock {of[w] + 1}</b><span>held {pct(l.busy)} of the time · line {ms(l.wait)}</span></div>
            )}
            <div className={"clg-w" + h + (w === N - 1 || st.cuts[w] ? " last" : "")}>
              <span>W{w + 1}</span><span><i style={{ width: `${s}%` }} /></span><span>{s}%</span>
            </div>
            {w < N - 1 && (
              <button className={"clg-cut" + (st.cuts[w] ? " on" : " join" + h)} aria-pressed={st.cuts[w]} onClick={() => onCut(w)}>
                <span>{st.cuts[w] ? `cut between ${w + 1} and ${w + 2} · undo` : `cut between ${w + 1} and ${w + 2}`}</span>
              </button>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

function Tried({ tried }: { tried: Settings[] }) {
  return (
    <table className="clg-tab">
      <thead><tr><th scope="col">You tried</th><th scope="col">Average wait</th><th scope="col">Two-lock moves</th><th scope="col">Locks for a full count</th></tr></thead>
      <tbody>
        {tried.map((t) => {
          const r = run(t);
          return (
            <tr key={label(t) + t.order}>
              <td>{label(t)}</td>
              <td className={r.stuckAt !== null ? "bad" : left(t) < 0.2 ? "good" : ""}>{r.stuckAt !== null ? "stuck" : ms(r.wait)}</td>
              <td>{Math.round(r.twoLocks)} a second</td>
              <td>{count(t.cuts)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const good = st.tried.filter((t) => t.hold === 1 && t.traffic === "normal" && run(t).stuckAt === null && count(t.cuts) > 1);
  const best = [...good].sort((a, b) => count(a.cuts) - count(b.cuts) || run(a).wait - run(b).wait)[0];
  const most = [...good].sort((a, b) => count(b.cuts) - count(a.cuts))[0];
  if (!best) return null;
  const base = oneLock("normal").wait;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        Your split into {count(best.cuts)} locks{count(best.cuts) < N ? ` (${where(best.cuts)})` : ""} took the average wait from {ms(base)} to {ms(run(best).wait)}, which is {pct(1 - run(best).wait / base)} of the waiting.
        {count(most.cuts) > count(best.cuts) && <> {count(most.cuts)} locks brought it to {ms(run(most).wait)}, for {count(most.cuts) - count(best.cuts)} more locks to take in order.</>}
      </p>
      <p className="pg-takeaway">Start with one lock. Split it beside the part people wait for, and stop when the waiting is gone. Every further lock is one more that a move or a full count must take in the agreed order.</p>
    </div>
  );
}

export default function LockingGranularity() {
  const { state: st, dispatch } = useModel(step, init);
  const v = verdict(st);
  return (
    <PgFrame title="Where do orders wait?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        {ORDERS_PER_S} orders a second reserve stock in eight warehouses, and {MOVES_PER_S} a second move stock between warehouses 2 and 3. Each holds its lock for 1 ms. All eight share one lock.{" "}
        <b>Cut the list into parts with a lock each, and get rid of the waiting.</b>
      </p>
      <PgPredict<Guess>
        question="The one lock is held about 90% of the time. How many locks do you need to remove four fifths of the waiting?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="One cut close to the busy warehouses is enough. A lock that is held 90% of the time has a long line, and one held 60% of the time has a short one."
      />
      <Warehouses st={st} onCut={(at) => dispatch({ type: "cut", at })} />
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "all", on: true })} disabled={count(st.cuts) === N}>One lock each</PgButton>
        <PgButton onClick={() => dispatch({ type: "all", on: false })} disabled={count(st.cuts) === 1}>Back to one lock</PgButton>
      </div>
      <p className={"clg-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>
      <div className="clg-row">
        <div><span className="label">A move locks first</span>
          <PgChoice<Order> label="A move locks first" value={st.order} options={[{ value: "named", label: "the sender" }, { value: "agreed", label: "the lower number" }]} onChange={(order) => dispatch({ type: "order", order })} /></div>
        <div><span className="label">Traffic</span>
          <PgChoice<Traffic> label="Traffic" value={st.traffic} options={[{ value: "normal", label: "normal day" }, { value: "flash", label: "flash sale in 1" }]} onChange={(traffic) => dispatch({ type: "traffic", traffic })} /></div>
        <div><span className="label">Lock held for</span>
          <PgChoice<"1" | "0.2"> label="Lock held for" value={st.hold === 1 ? "1" : "0.2"} options={[{ value: "1", label: "1 ms" }, { value: "0.2", label: "0.2 ms" }]} onChange={(h) => dispatch({ type: "hold", hold: h === "1" ? 1 : 0.2 })} /></div>
      </div>
      {st.tried.length > 0 && <Tried tried={st.tried} />}
      <Result st={st} />
      <p className="pg-note">A model of 10 seconds. Orders arrive at random moments, each lock serves its line in order, and there are always enough threads and cores. Taking a lock is free here. In real code it costs a little, so a very short critical section gains less.</p>
      <PgSources links={[
        { title: "Sam Rose's queueing article", href: "https://encore.dev/blog/queueing" },
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
