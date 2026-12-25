"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COUNTS, GOALS, LIMIT, SHOTS, STACK, init, step, type Count, type Shape, type Version } from "./model";

type Guess = "both" | "side" | "nested" | "none";
const num = (n: number) => n.toLocaleString("en-US");
const size = (b: number) => (b < 1024 ? `${b} bytes` : b < 1024 * 1024 ? `${num(Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export default function CallStackPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const shot = SHOTS[st.shot], last = st.shot === SHOTS.length - 1, ran = st.ran;

  return (
    <PgFrame title="What fills up a stack?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Total is called once for every part. Two bundles have 100,000 parts each, one with all parts side by side and one with each part inside the one before. Which one runs out of stack?"
        options={[{ value: "both", label: "Both" }, { value: "side", label: "Side by side" }, { value: "nested", label: "Nested" }, { value: "none", label: "Neither" }]}
        value={guess} onChange={setGuess} revealed={st.goals.crash && st.goals.wide} answer="nested"
        explain="Side by side, each call returns before the next one starts, so two frames are enough. Nested, no call can return until the innermost one has."
      />

      <div className="pg-card">
        <span className="label">A small bundle, call by call</span>
        <div className="procstk-two">
          <ul className="procstk-tree" aria-label="The bundle">
            <li>office set 5
              <ul><li>desk 200<ul><li>top 80</li><li>legs 40</li></ul></li><li>lamp 30<ul><li>bulb 6</li></ul></li><li>mat 10</li></ul>
            </li>
          </ul>
          <div className="procstk-stack">
            {[0, 1, 2].map((i) => {
              const f = shot.frames[i];
              return <div key={i} className={f ? "on" : ""}>{f ? <><code>0x{f.at.toString(16)}</code><b>Total({f.name})</b><span>sum {f.sum}</span></> : <small>free</small>}</div>;
            })}
          </div>
        </div>
        <p className="procstk-text" aria-live="polite">{shot.text}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "back" })} disabled={st.shot === 0}>Back</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "next" })} disabled={last}>Next</PgButton>
          <span className="procstk-count">{shot.calls} {shot.calls === 1 ? "call" : "calls"} so far, {shot.frames.length} open</span>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Now a large one, with a stack of 8 MB</span>
        <div className="procstk-controls">
          <PgChoice<Shape> label="Shape of the bundle" value={st.shape} onChange={(shape) => dispatch({ type: "shape", shape })} options={[{ value: "side", label: "side by side" }, { value: "nested", label: "nested" }]} />
          <PgChoice<string> label="Number of parts" value={`${st.count}`} onChange={(c) => dispatch({ type: "count", count: Number(c) as Count })} options={COUNTS.map((c) => ({ value: `${c}`, label: num(c) }))} />
          <PgChoice<Version> label="Version of Total" value={st.version} onChange={(version) => dispatch({ type: "version", version })} options={[{ value: "recursive", label: "calls itself" }, { value: "loop", label: "loop with a list" }]} />
          <PgChoice<"off" | "on"> label="Depth limit" value={st.limit ? "on" : "off"} onChange={(v) => { if ((v === "on") !== st.limit) dispatch({ type: "limit" }); }} options={[{ value: "off", label: "no limit" }, { value: "on", label: `limit ${num(LIMIT)} levels` }]} />
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Work out the total</PgButton></div>
        {ran && (
          <>
            <div className={"procstk-bar" + (ran.end === "overflow" ? " bad" : "")} role="img" aria-label={`${size(ran.stackBytes)} of 8 MB of stack used`}><i style={{ width: `${Math.max(0.5, (100 * ran.stackBytes) / STACK)}%` }} /></div>
            <dl className="pg-stats">
              <div><dt>Calls made</dt><dd>{num(ran.calls)}</dd></div>
              <div className={ran.end === "overflow" ? "bad" : ""}><dt>Open at once</dt><dd>{num(ran.depth)}</dd></div>
              <div><dt>Stack</dt><dd>{size(ran.stackBytes)}</dd></div>
              <div><dt>List on the heap</dt><dd>{size(ran.heapBytes)}</dd></div>
            </dl>
          </>
        )}
        <p className={"procstk-text" + (ran?.end === "overflow" ? " bad" : "")} aria-live="polite">
          {!ran ? "Not run yet."
            : ran.end === "overflow" ? `Out of stack at level ${num(ran.at)}. In Go or Rust the process ends here. Python and JavaScript throw an error, and long before this level.`
              : ran.end === "refused" ? `Refused at level ${num(ran.at)}, with an error for this request. Everything else goes on.`
                : ran.heapBytes ? "Done, with one frame. The open work was on the heap." : `Done. ${num(ran.calls)} calls shared ${num(ran.depth)} places on the stack.`}
        </p>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="procstk-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {(st.wideDepth !== null || st.crashDepth !== null) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            {st.wideDepth !== null ? `Side by side, your bundle never had more than ${st.wideDepth} calls open. ` : ""}
            {st.crashDepth !== null ? `Nested, it had ${num(st.crashDepth)} open when the stack was full. ` : ""}
            A stack fills up with calls that have not returned. If the depth comes from outside, set a limit yourself.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Python Tutor", href: "https://pythontutor.com/" },
        { title: "Eli Bendersky, Stack frame layout on x86-64", href: "https://eli.thegreenplace.net/2011/09/06/stack-frame-layout-on-x86-64" },
      ]} />

      <style>{`
        .procstk-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 12px; }
        .procstk-tree, .procstk-tree ul { list-style: none !important; margin: 0; padding: 0 !important; font-family: var(--f-code); font-size: .82rem; }
        .procstk-tree ul { margin-left: 12px; padding-left: 10px !important; border-left: 1px solid var(--line); }
        .procstk-tree li { margin: 2px 0; }
        .procstk-stack { display: grid; gap: 3px; align-content: start; }
        .procstk-stack div { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; min-height: 34px; padding: 5px 8px; border: 1px dashed var(--line); }
        .procstk-stack div.on { border: 1px solid var(--accent); border-left-width: 4px; background: var(--surface); }
        .procstk-stack code { background: none; padding: 0; font-size: .74rem; color: var(--ink-2); }
        .procstk-stack b { font-size: .86rem; }
        .procstk-stack span { margin-left: auto; font-family: var(--f-code); font-size: .78rem; }
        .procstk-stack small { color: var(--ink-2); }
        .procstk-text { margin: 8px 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; min-height: 2.6em; }
        .procstk-text.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .procstk-count { font-family: var(--f-code); font-size: .78rem; color: var(--ink-2); align-self: center; }
        .procstk-controls { display: grid; gap: 8px; }
        .procstk-bar { height: 14px; background: var(--bg); border: 1px solid var(--line); margin: 8px 0; }
        .procstk-bar i { display: block; height: 100%; background: var(--good); }
        .procstk-bar.bad i { background: var(--pain); }
        .procstk-goals { list-style: none !important; padding-left: 0 !important; }
        .procstk-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
