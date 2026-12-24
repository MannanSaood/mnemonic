"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, MAX_MS, MIN_MS, PREDICT_ANSWER, WAY, WAYS, init, simulate, step,
  type Action, type Bar, type Fate, type Predict, type Run, type State, type Way,
} from "./model";

const FATE: Record<Fate, string> = {
  shown: "shown to the customer", unseen: "succeeded, nobody sees it", failed: "failed", notStarted: "never started", killed: "cut off, process ended",
};

function Lane({ st, i, bar, scale, answerAt, dispatch }: { st: State; i: number; bar: Bar; scale: number; answerAt: number; dispatch: (a: Action) => void }) {
  const c = st.calls[i];
  const pct = (ms: number) => `${(ms / scale) * 100}%`;
  return (
    <li className="tsa-lane">
      <div className="tsa-who">
        <b>{c.name}</b>
        <label>
          <input type="range" min={MIN_MS} max={MAX_MS} step={50} value={c.ms} aria-label={`${c.name}: response time in milliseconds`}
            onChange={(e) => dispatch({ type: "ms", index: i, value: Number(e.target.value) })} />
          <span>{c.ms} ms</span>
        </label>
        <button className={"tsa-fail" + (c.fails ? " on" : "")} aria-pressed={c.fails} aria-label={`Make ${c.name} fail`}
          onClick={() => dispatch({ type: "fails", index: i, value: !c.fails })}>{c.fails ? "fails" : "works"}</button>
      </div>
      <div className="tsa-track">
        {bar.fate !== "notStarted" && <i className={`tsa-bar ${bar.fate}`} style={{ left: pct(bar.start), width: pct(bar.end - bar.start) }} />}
        <u style={{ left: pct(answerAt) }} aria-hidden="true" />
      </div>
      <span className={`tsa-fate ${bar.fate}`}>
        {FATE[bar.fate]}{bar.fate !== "notStarted" && ` · ${bar.start} to ${bar.end} ms`}
      </span>
    </li>
  );
}

function answerText(r: Run): string {
  if (r.exitAt !== null) return `The page answers at 0 ms with no quotes. At ${r.exitAt} ms Node ends the process.`;
  if (r.error) return `The page answers at ${r.answerAt} ms with an error.`;
  return `The page answers at ${r.answerAt} ms with ${r.quotes} quote${r.quotes === 1 ? "" : "s"}.`;
}

function takeaway(way: Way, r: Run, st: State): string {
  const anyFail = st.calls.some((c) => c.fails);
  if (way === "loop") {
    const together = simulate("settled", st.calls).answerAt;
    if (r.error) return "The failure ended the loop, so later carriers were never asked. The quotes collected so far went away with the error.";
    return `Each call waits for the one before it. Started together, the same calls need ${together} ms, the time of the slowest one.`;
  }
  if (way === "all") {
    if (!anyFail) return "All four start at once, so the slowest one decides. Now make a carrier fail.";
    return r.running
      ? `Promise.all gave up at the first failure, and ${r.running === 1 ? "one call was" : `${r.running} calls were`} still running. A promise is only the result of work that has already begun; rejecting one does not stop another.`
      : "The failure came last, so nothing was left running. Every other quote was thrown away all the same.";
  }
  if (way === "settled") {
    if (!anyFail) return "Same speed as Promise.all. The difference appears when a carrier fails.";
    return "allSettled waits for every call and reports each one by itself. The failure is an entry in the list, where your code can log it.";
  }
  if (!anyFail) return "forEach ignores the promises it gets back. The function returned an empty list, and the quotes arrived in it after the page was sent.";
  return "By the time the call failed, the function had returned and its caller had moved on. No catch block was waiting, so Node treats it as an unhandled rejection and exits with code 1, along with every other request that process was serving.";
}

export default function AsyncPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = simulate(st.way, st.calls);
  const scale = Math.max(1, st.calls.reduce((n, c) => n + c.ms, 0));

  return (
    <PgFrame title="Four quotes for one checkout" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>The checkout asks four carriers for a delivery price. A carrier that answers also holds a delivery slot for this customer.</p>
        <p className="pg-rule"><b>Pick a way to wait, drag the response times, and click a carrier to make it fail.</b></p>
      </div>

      <PgPredict<Predict>
        question="You use Promise.all and Express fails after 200 ms. What are the other three calls doing at 201 ms?"
        options={[
          { value: "cancelled", label: "They are cancelled" },
          { value: "continue", label: "They keep running" },
          { value: "waits", label: "They run, and Promise.all waits for them" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.sawFailure}
        answer={PREDICT_ANSWER}
        explain={<>Promise.all rejects at once and stops listening. The calls started before it existed, and nobody told them to stop. Their slots are now held for a customer who saw an error page.</>}
      />

      <PgChoice<Way> label="Way of waiting" value={st.way} onChange={(value) => dispatch({ type: "way", value })}
        options={WAYS.map((w) => ({ value: w, label: WAY[w].label }))} />
      <pre className="tsa-code"><code>{WAY[st.way].code.join("\n")}</code></pre>

      <ol className="tsa-lanes" aria-label="The four calls on one time axis">
        {st.calls.map((c, i) => <Lane key={c.name} st={st} i={i} bar={run.bars[i]} scale={scale} answerAt={run.answerAt} dispatch={dispatch} />)}
      </ol>
      <p className="tsa-axis"><span>0 ms</span><span>the vertical line is the moment the page answers</span><span>{scale} ms</span></p>

      <div className={"pg-entry " + (run.error || run.exitAt !== null || run.quotes === 0 ? "fail" : "ok")} aria-live="polite"><p>{answerText(run)}</p></div>

      <dl className="pg-stats">
        <div><dt>Page answers at</dt><dd>{run.answerAt} ms</dd></div>
        <div className={run.quotes === 0 ? "bad" : ""}><dt>Quotes shown</dt><dd>{run.quotes}/4</dd></div>
        <div className={run.running ? "bad" : ""}><dt>Still running then</dt><dd>{run.running}</dd></div>
        <div className={run.unseen ? "bad" : ""}><dt>Slots held for nobody</dt><dd>{run.unseen}</dd></div>
      </dl>

      <div className="tsa-same">
        <span className="label">The same four calls, four ways</span>
        <ul>
          {WAYS.map((w) => {
            const r = simulate(w, st.calls);
            return (
              <li key={w} className={w === st.way ? "now" : ""}>
                <span>{WAY[w].label}</span>
                <b className={r.quotes ? "" : "bad"}>{r.exitAt !== null ? `0 quotes, exit at ${r.exitAt} ms` : r.error ? `error at ${r.answerAt} ms` : `${r.quotes} quotes at ${r.answerAt} ms`}</b>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="pg-result">
        <span className="label">What your run shows</span>
        <p>With {WAY[st.way].label}, {answerText(run).replace(/^The/, "the")} {run.unseen > 0 && `${run.unseen} successful quote${run.unseen === 1 ? " is" : "s are"} never seen.`}</p>
        <p className="pg-takeaway" aria-live="polite">{takeaway(st.way, run, st)}</p>
      </div>

      <div className="tsa-same">
        <span className="label">Challenges</span>
        <ul className="todo">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Flavio Copes' promise combinator visualizer", href: "https://flaviocopes.com/tools/promise-combinators/" },
        { title: "MDN on Promise.all", href: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/all" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsa-code { margin: 0; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; font-size: .76rem; overflow-x: auto; }
.tsa-lanes { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.tsa-lane { display: grid; gap: 3px; min-width: 0; }
.tsa-who { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.tsa-who b { font-family: var(--f-code); font-size: .74rem; min-width: 5em; }
.tsa-who label { display: flex; align-items: center; gap: 6px; font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.tsa-who input { width: 110px; accent-color: var(--accent); }
.tsa-who label span { min-width: 4.6em; font-variant-numeric: tabular-nums; }
.tsa-fail { border: 1px solid var(--line); background: var(--surface); color: var(--good); font-family: var(--f-code); font-size: .68rem; padding: 2px 9px; }
.tsa-fail.on { color: var(--pain); border-color: var(--pain); background: var(--pain-bg); }
.tsa-track { position: relative; height: 18px; border: 1px solid var(--line); background: var(--bg); }
.tsa-track u { position: absolute; top: -4px; bottom: -4px; width: 0; border-left: 2px solid var(--ink); margin-left: -1px; transition: left .25s var(--ease); }
.tsa-bar { position: absolute; top: 2px; bottom: 2px; background: var(--good); transition: left .25s var(--ease), width .25s var(--ease); }
.tsa-bar.failed { background: var(--pain); }
.tsa-bar.unseen, .tsa-bar.killed { background: repeating-linear-gradient(135deg, var(--ink-2) 0 3px, transparent 3px 7px); border: 1px solid var(--ink-2); }
.tsa-bar.killed { border-right: 3px solid var(--pain); }
.tsa-fate { font-size: .8rem; color: var(--ink-2); }
.tsa-fate.failed, .tsa-fate.killed { color: var(--pain); }
.tsa-fate.shown { color: var(--good); }
.tsa-axis { display: flex; justify-content: space-between; gap: 8px; margin: 0; font-family: var(--f-code); font-size: .64rem; color: var(--ink-2); text-align: center; }
.tsa-same ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsa-same ul:not(.todo) li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; border-left: 3px solid transparent; padding: 1px 8px; }
.tsa-same li.now { border-left-color: var(--accent) !important; }
.tsa-same li b { font-family: var(--f-code); font-size: .76rem; }
.tsa-same li b.bad { color: var(--pain); }
.tsa-same li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tsa-bar, .tsa-track u { transition: none; } }
`;
