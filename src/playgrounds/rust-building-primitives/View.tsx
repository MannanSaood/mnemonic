"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NAMES, WAYS, init, next, over, step } from "./model";

export default function LastOwnerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = st.run, end = over(r), n = r.threads.length;
  const last = st.tried.find((t) => t.way === r.way && t.n === n);
  const pct = (x: number, of: number) => `${Math.round((100 * x) / of)}%`;
  return (
    <PgFrame title="Who was the last one?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Two threads share one upload buffer, and the count is 2. Each does an atomic fetch_sub(1), and then loads the count. Whoever sees 0 gives the buffer back to the pool. How often can it go back?"
        options={[{ value: "once", label: "Always once" }, { value: "twice", label: "Sometimes twice" }, { value: "never", label: "Sometimes never" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="twice"
        explain="Both subtract first. Then both look, and both see 0. Each step is atomic, and the answer of the second one belongs to everybody."
      />

      <div className="pg-card">
        <span className="label">How a thread finds out</span>
        <PgChoice label="How a thread finds out" value={r.way} options={WAYS} onChange={(value) => dispatch({ type: "way", value })} />
        <span className="label">Threads that share the buffer</span>
        <PgChoice label="Threads" value={String(n)} options={["2", "3"].map((v) => ({ value: v, label: v }))} onChange={(v) => dispatch({ type: "threads", value: Number(v) })} />

        <div className="rbp-row">
          {r.threads.map((t, i) => (
            <div key={i} className={"rbp-thread" + (t.freed ? " freed" : t.done ? " done" : "")}>
              <b>{NAMES[i]}</b>
              <span>{next(r, i)}</span>
              <button className="pg-btn" disabled={t.done} onClick={() => dispatch({ type: "step", who: i })}>Next step</button>
            </div>
          ))}
          <div className="rbp-count"><span className="label">count</span><b>{r.count}</b></div>
        </div>
        <ol className="rbp-log" aria-live="polite">{r.log.map((l, i) => <li key={i}><b>{NAMES[l.who]}</b> {l.text}</li>)}</ol>

        <div className="rbp-pool">
          <span className="label">The next two uploads take a buffer from the pool</span>
          <p>{!end ? "Let all threads finish first."
            : r.freed === 0 ? "The buffer never came back. Each new upload needs fresh memory, and this one stays lost."
            : r.freed === 1 ? "One gets this buffer, the other gets another one."
            : "Both get this same buffer. The two customers now write into each other's file."}</p>
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "every" })}>Try every order</PgButton>
          <PgButton onClick={() => dispatch({ type: "again" })}>Start this one again</PgButton>
        </div>
      </div>

      {st.tried.length > 0 && (
        <div className="rbp-scroll"><table className="rbp-table">
          <thead><tr><th scope="col">Way</th><th scope="col">Threads</th><th scope="col">Orders</th><th scope="col">Never</th><th scope="col">Once</th><th scope="col">Twice or more</th></tr></thead>
          <tbody>{st.tried.map((t) => (
            <tr key={t.way + t.n}><th scope="row">{WAYS.find((w) => w.value === t.way)!.label}</th><td>{t.n}</td><td>{t.orders}</td>
              <td className={t.never ? "bad" : ""}>{t.never}</td><td>{t.once}</td><td className={t.more ? "bad" : ""}>{t.more}</td></tr>
          ))}</tbody>
        </table></div>
      )}

      <div className="pg-result" aria-live="polite">
        <span className="label">What you found</span>
        <p>{last ? `With "${WAYS.find((w) => w.value === r.way)!.label}" and ${n} threads there are ${last.orders} orders. ${last.once === last.orders ? "All of them give the buffer back exactly once." : `${last.orders - last.once} of them go wrong, or ${pct(last.orders - last.once, last.orders)}.`}`
          : end ? `This time the buffer went back ${r.freed === 1 ? "once" : r.freed === 0 ? "zero times" : `${r.freed} times`}.` : "Step the threads by hand, or try every order at once."}</p>
        <p className="pg-takeaway">{r.way === "answer"
          ? "Every thread gets a different number back from the subtraction. Only one of them can be 1, and that thread is the last."
          : r.way === "subLook" ? "The count tells you how it is now. It cannot tell you that you were the one who made it so."
          : "Looking first is no better. Both see 2, both think that somebody is left, and nobody gives the buffer back."}</p>
      </div>

      <PgSources links={[
        { title: "Mara Bos, Rust Atomics and Locks, chapter 6", href: "https://marabos.nl/atomics/building-arc.html" },
        { title: "The Rustonomicon, Implementing Arc", href: "https://doc.rust-lang.org/nomicon/arc-mutex/arc.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rbp-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); gap: 8px; margin-top: 10px; }
.rbp-thread, .rbp-count { border: 1.5px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 5px; align-content: space-between; font-size: .84rem; min-width: 0; }
.rbp-thread b { font-family: var(--f-code); font-size: .8rem; }
.rbp-thread.freed { border-color: var(--accent); }
.rbp-thread.done { opacity: .7; }
.rbp-thread button { justify-self: start; }
.rbp-count b { font-family: var(--f-code); font-size: 1.7rem; line-height: 1; }
.rbp-log { margin: 10px 0 0; padding-left: 1.6em; font-size: .86rem; min-height: 3em; }
.rbp-pool { border-top: 1px solid var(--line); margin-top: 8px; padding-top: 8px; }
.rbp-pool p { margin: 2px 0 0; }
.rbp-scroll { overflow-x: auto; }
.rbp-table { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .76rem; }
.rbp-table th, .rbp-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: right; font-weight: 400; }
.rbp-table th:first-child { text-align: left; }
.rbp-table .bad { color: var(--pain); font-weight: 600; }
`;
