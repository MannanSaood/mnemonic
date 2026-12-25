"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, DISTANCES, ERRORS, METHODS, METHOD_LABEL, METHOD_LIKE, PAIRS, PREDICT_ANSWER, SAVE,
  challengeDone, init, simulate, step, type Method, type Tx,
} from "./model";

const ms = (x: number) => `${Math.round(x)} ms`;

export default function OrderPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = useMemo(() => simulate(st.method, st.error, st.distance), [st.method, st.error, st.distance]);
  const { first, second, wrong } = r.worst;
  const from = Math.min(0, first.stamp, second.stamp), to = Math.max(second.done, first.stamp, second.stamp);
  const x = (t: number) => `${((t - from) / (to - from)) * 100}%`;
  const row = (name: string, tx: Tx) => (
    <div className="dssp-row">
      <b>{name}</b>
      <div className="dssp-line">
        <i style={{ left: x(tx.start), width: `${((tx.done - tx.start) / (to - from)) * 100}%` }} />
        <em style={{ left: x(tx.stamp) }} />
      </div>
      <span>runs {ms(tx.start)} to {ms(tx.done)}, place {ms(tx.stamp)}</span>
    </div>
  );
  return (
    <PgFrame title="Which came first?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A deposit is confirmed in one region. One millisecond later a payout starts in the other. The database needs one order for both, so that a report of any moment makes sense. Saving a commit takes {SAVE} ms in each region. All times are assumptions you can change or compare.</p>
      </div>

      <PgPredict
        question="Each machine stamps its transaction with its own clock, and a clock may be wrong by up to 7 ms. The payout starts after the deposit is confirmed. Can it get the earlier timestamp?"
        options={[{ value: "no", label: "No, it started later" }, { value: "yes", label: "Yes, in some of the pairs" }, { value: "always", label: "Yes, in most of the pairs" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>In some. If the first clock is ahead and the second behind by more than the {SAVE + 1} ms between them, the payout looks older than the deposit that paid for it. A report between the two stamps shows money going out that never came in.</>}
      />

      <div className="dssp-ctl">
        <div><span className="label">How the order is found</span><PgChoice<Method> label="How the order is found" value={st.method} options={METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] }))} onChange={(method) => dispatch({ type: "method", method })} /></div>
        <div><span className="label">A clock may be wrong by</span><PgChoice label="Clock error" value={String(st.error)} options={ERRORS.map((e) => ({ value: String(e), label: `${e} ms` }))} onChange={(v) => dispatch({ type: "error", error: Number(v) })} /></div>
        <div><span className="label">Round trip between the regions</span><PgChoice label="Round trip" value={String(st.distance)} options={DISTANCES.map((d) => ({ value: String(d), label: d < 10 ? `${d} ms, same city` : `${d} ms, two continents` }))} onChange={(v) => dispatch({ type: "distance", distance: Number(v) })} /></div>
        {!st.revealed && <PgButton primary onClick={() => dispatch({ type: "run" })}>Run {PAIRS.toLocaleString("en-US")} pairs</PgButton>}
      </div>

      {st.revealed && (
        <>
          <div className="dssp-box">
            <span className="label">The worst pair: first clock ahead, second behind</span>
            {row("Deposit", first)}
            {row("Payout", second)}
            <p className="dssp-key">Bar: from the start to the answer, in true time. Mark: the place in the database&apos;s order.</p>
            <p className={wrong ? "dssp-bad" : "dssp-ok"} aria-live="polite">{wrong ? `The payout is placed ${ms(first.stamp - second.stamp)} before the deposit.` : "The deposit is placed first, as it happened."}</p>
          </div>
          <dl className="pg-stats dssp-stats">
            <div className={r.wrong ? "bad" : ""}><dt>Wrong order</dt><dd>{r.wrong} of {PAIRS.toLocaleString("en-US")}</dd></div>
            <div><dt>Time to commit</dt><dd>{ms(r.latency)}</dd></div>
          </dl>
          <table className="dssp-t">
            <caption>All four, with clocks off by up to {st.error} ms and {st.distance} ms between the regions</caption>
            <thead><tr><th>Way</th><th>Wrong</th><th>Commit</th></tr></thead>
            <tbody>{METHODS.map((m) => { const o = simulate(m, st.error, st.distance); return <tr key={m} className={m === st.method ? "on" : ""}><td>{METHOD_LABEL[m]} <small>{METHOD_LIKE[m]}</small></td><td className={o.wrong ? "dssp-bad" : ""}>{o.wrong}</td><td>{ms(o.latency)}</td></tr>; })}</tbody>
          </table>
        </>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="dssp-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.seen.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your choice</span>
          <p>{METHOD_LABEL[st.method]}: {r.wrong} wrong pairs of {PAIRS.toLocaleString("en-US")}, {ms(r.latency)} for a commit.</p>
          <p className="pg-takeaway">A right order always costs something. Good clocks turn it into a short wait. A counter costs a trip to wherever it lives. Agreeing first costs one trip for a whole batch, and the transactions must say in advance what they touch.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Spanner: TrueTime and external consistency", href: "https://cloud.google.com/spanner/docs/true-time-external-consistency" },
        { title: "The Percolator paper", href: "https://research.google/pubs/large-scale-incremental-processing-using-distributed-transactions-and-notifications/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dssp-ctl { display: grid; gap: 10px; justify-items: start; }
.dssp-ctl > div { display: grid; gap: 4px; justify-items: start; }
.dssp-box { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 10px; min-width: 0; }
.dssp-box p { margin: 0; }
.dssp-row { display: grid; grid-template-columns: 5em minmax(0, 1fr); gap: 2px 10px; align-items: center; }
.dssp-row b { font-size: .88rem; }
.dssp-row span { grid-column: 2; font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); }
.dssp-line { position: relative; height: 22px; background: var(--surface-2); }
.dssp-line i { position: absolute; top: 5px; height: 12px; min-width: 3px; background: var(--accent); opacity: .55; }
.dssp-line em { position: absolute; top: 0; bottom: 0; width: 3px; margin-left: -1px; background: var(--ink); }
.dssp-key { font-size: .82rem; color: var(--ink-2); }
.dssp-bad { color: var(--pain); font-weight: 600; }
.dssp-ok { color: var(--good); font-weight: 600; }
.dssp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.dssp-t { width: 100%; border-collapse: collapse; font-size: .9rem; }
.dssp-t caption { text-align: left; font-size: .82rem; color: var(--ink-2); padding-bottom: 4px; }
.dssp-t th, .dssp-t td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
.dssp-t small { display: block; color: var(--ink-2); }
.dssp-t tr.on { background: var(--surface-2); }
.dssp-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.dssp-ch li.done { color: var(--good); }
`;
