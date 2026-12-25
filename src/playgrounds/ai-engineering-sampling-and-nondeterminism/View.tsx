"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { EXACT, RUNS, exactOk, factOk, firstSplit, init, near, odds, step, type State } from "./model";

const pct = (p: number) => (p < 0.0005 ? "0%" : p < 0.01 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`);

function Warm({ s, dispatch }: { s: State; dispatch: (a: Parameters<typeof step>[1]) => void }) {
  const o = odds(s.temperature, s.topP);
  const different = s.hits?.filter((h) => h > 0).length ?? 0;
  return (
    <>
      <div className="pg-card">
        <span className="label">The next word</span>
        <p className="aisn-text">Your refund will arrive in <b>…</b></p>
        <label className="aisn-slide"><span>Temperature <b>{s.temperature.toFixed(1)}</b></span><input type="range" min={0} max={2} step={0.1} value={s.temperature} onChange={(e) => dispatch({ type: "temperature", value: Number(e.target.value) })} /></label>
        <label className="aisn-slide"><span>Top-p <b>{s.topP.toFixed(2)}</b></span><input type="range" min={0.1} max={1} step={0.05} value={s.topP} onChange={(e) => dispatch({ type: "topP", value: Number(e.target.value) })} /></label>
        <ul className="aisn-odds">
          {o.map((x, i) => (
            <li key={x.token} className={x.kept ? "" : "cut"}>
              <code>{x.token}</code><span className="aisn-bar"><i style={{ width: `${x.p * 100}%` }} /></span><b>{x.kept ? pct(x.p) : "cut"}</b><em>{s.hits ? `drawn ${s.hits[i]}` : ""}</em>
            </li>
          ))}
        </ul>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "draw" })}>Draw 100 times</PgButton></div>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">What you drew</span>
        <p>{s.hits ? `At temperature ${s.temperature.toFixed(1)} and top-p ${s.topP.toFixed(2)}, 100 draws gave ${different} different next word${different === 1 ? "" : "s"}. “${o[0].token}” came ${s.hits[0]} times.` : "Set the two sliders, then draw."}</p>
        <p className="pg-takeaway">{s.temperature === 0 ? "At 0 the largest score always wins, so this step no longer varies. Open the other tab to see why whole answers still can." : "Temperature stretches or flattens the odds. The scores behind them never change, and one different word sends the rest of the answer another way."}</p>
      </div>
    </>
  );
}

function Zero({ s, dispatch }: { s: State; dispatch: (a: Parameters<typeof step>[1]) => void }) {
  const a = s.answers;
  const exact = a?.reduce((n, x) => n + (exactOk(x.text) ? x.runs : 0), 0) ?? 0, fact = a?.reduce((n, x) => n + (factOk(x.text) ? x.runs : 0), 0) ?? 0;
  const at = a ? firstSplit(a) : -1;
  const shown = [1, 5, 21].map((b) => { const x = near(b); return { b, a: x.a, b1: x.b }; });
  return (
    <>
      <PgPredict
        question={`Temperature 0 always takes the word with the highest score. You send the same request ${RUNS} times. How many different answers come back?`}
        options={[{ value: "one", label: "Always one" }, { value: "few", label: "Sometimes more than one" }, { value: "all", label: `${RUNS} different ones` }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.revealed} answer="few"
        explain="Sometimes more than one. A server adds the numbers behind each score in an order that depends on how many requests it handles together. Two words with almost equal scores can then change places." />
      <div className="pg-card">
        <span className="label">Send it {RUNS} times at temperature 0</span>
        <PgChoice<string> label="How the server runs your request" value={s.alone ? "alone" : "shared"} onChange={(v) => dispatch({ type: "alone", alone: v === "alone" })}
          options={[{ value: "shared", label: "Together with other requests" }, { value: "alone", label: "Always alone" }]} />
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "send" })}>Send {RUNS} times</PgButton></div>
        {a && (
          <ol className="aisn-answers">
            {a.map((x) => <li key={x.text}><b>{x.runs}×</b><span>{x.text.split(" ").map((w, i) => <span key={i} className={at > 0 && i >= at - 1 ? "after" : ""}>{w} </span>)}</span></li>)}
          </ol>
        )}
        {a && at > 0 && <p className="pg-note">The first difference is at word {at}. Everything after it is written on top of a different beginning.</p>}
      </div>
      {a && (
        <>
          <div className="pg-card">
            <span className="label">The scores behind word 6</span>
            <div className="aisn-scroll"><table className="aisn-table">
              <thead><tr><th>Requests together</th><th>“5”</th><th>“five”</th><th>Winner</th></tr></thead>
              <tbody>{shown.map((r) => <tr key={r.b}><td>{r.b}</td><td>{r.a.toFixed(7)}</td><td>{r.b1.toFixed(7)}</td><td>{r.a === r.b1 ? "tie, first wins" : r.a > r.b1 ? "5" : "five"}</td></tr>)}</tbody>
            </table></div>
            <p className="pg-note">Both scores add up the same 96 numbers, in two orders. With exact arithmetic they would be equal. These sums were done with real 32-bit rounding in your browser.</p>
          </div>
          <div className="pg-card">
            <span className="label">Two ways to test the answers</span>
            <dl className="pg-stats aisn-two">
              <div className={exact < RUNS ? "bad" : ""}><dt>Same text as last week</dt><dd>{exact} of {RUNS} pass</dd></div>
              <div><dt>Says 5 or five business days</dt><dd>{fact} of {RUNS} pass</dd></div>
            </dl>
            <p className="pg-note">Last week’s text: “{EXACT}”</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">What came back</span>
            <p>{RUNS} identical requests at temperature 0 gave {a.length} different answer{a.length === 1 ? "" : "s"}. The exact-text test passed {exact} times, the test of the fact {fact} times.</p>
            <p className="pg-takeaway">{s.alone ? "With the same work done in the same order, the answer repeats. You rarely control that on a shared service, so do not build on it." : "Every answer is right and most differ. Test what the answer must say, and do not compare the wording."}</p>
          </div>
        </>
      )}
    </>
  );
}

export default function SamplingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  return (
    <PgFrame title="Same prompt, other answer" onReset={() => dispatch({ type: "reset" })}
      toolbar={<PgChoice<State["tab"]> label="Experiment" value={s.tab} onChange={(tab) => dispatch({ type: "tab", tab })} options={[{ value: "zero", label: "Temperature 0" }, { value: "warm", label: "Above 0" }]} />}>
      <style>{CSS}</style>
      {s.tab === "warm" ? <Warm s={s} dispatch={dispatch} /> : <Zero s={s} dispatch={dispatch} />}
      <p className="pg-note">A small simulation. The scores were written by hand, no model is called. The sampling and the rounding are real.</p>
      <PgSources links={[
        { title: "Defeating nondeterminism in LLM inference", href: "https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/" },
        { title: "the paper that introduced top-p sampling", href: "https://arxiv.org/abs/1904.09751" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aisn-text { margin: 0; font-size: 1.05rem; }
.aisn-slide { display: grid; gap: 2px; font-size: .9rem; } .aisn-slide input { width: 100%; min-width: 0; accent-color: var(--accent); }
.aisn-odds { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.aisn-odds li { display: grid; grid-template-columns: 58px minmax(0, 1fr) 42px 66px; gap: 6px; align-items: center; font-size: .82rem; }
.aisn-odds li.cut { opacity: .5; } .aisn-odds b { text-align: right; font-variant-numeric: tabular-nums; } .aisn-odds em { font-style: normal; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.aisn-bar { height: 12px; background: var(--surface); border: 1px solid var(--line); } .aisn-bar i { display: block; height: 100%; background: var(--accent); transition: width .2s; }
.aisn-answers { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; } .aisn-answers li { display: grid; grid-template-columns: 2.6em minmax(0, 1fr); gap: 6px; border-left: 3px solid var(--accent); padding-left: 8px; }
.aisn-answers .after { background: var(--hl); }
.aisn-scroll { overflow-x: auto; } .aisn-table { border-collapse: collapse; width: 100%; font-size: .8rem; } .aisn-table th, .aisn-table td { text-align: left; border-bottom: 1px solid var(--line); padding: 4px 6px; font-variant-numeric: tabular-nums; } .aisn-table td { font-family: var(--f-code); }
.pg-stats.aisn-two { grid-template-columns: 1fr 1fr; }
@media (prefers-reduced-motion: reduce) { .aisn-bar i { transition: none; } }
`;
