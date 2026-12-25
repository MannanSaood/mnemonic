"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { RANGE, START, init, step, times, type Name } from "./model";

const sec = (x: number) => `${x < 10 ? x.toFixed(1) : Math.round(x)} s`;

export default function LatencyPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const t = times(s), base = times(START), full = Math.max(t.total, base.total), saved = base.total - t.total;
  const slider = (name: Name, label: string, unit: string) => (
    <label className="ailt-s"><span>{label}</span><input type="range" min={RANGE[name][0]} max={RANGE[name][1]} step={RANGE[name][2]} value={s[name]} onChange={(e) => dispatch({ type: "set", name, value: Number(e.target.value) })} /><b>{s[name].toLocaleString("en")} {unit}</b></label>
  );
  const bar = (label: string, x: typeof t, stream: boolean) => (
    <div className="ailt-bar"><span className="ailt-k">{label}</span>
      <div className="ailt-track" role="img" aria-label={`${sec(x.read)} reading, ${sec(x.write)} writing`}>
        <i className="read" style={{ width: `${x.read / full * 100}%` }} /><i className="write" style={{ width: `${x.write / full * 100}%` }} />
        <u style={{ left: `${(stream ? x.read : x.total) / full * 100}%` }} />
      </div><b>{sec(x.total)}</b></div>
  );
  return (
    <PgFrame title="Ten seconds of silence" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A call reads 2,000 tokens and writes 500. It takes 10.4 seconds. You can halve the prompt or halve the answer. What does each save?"
        options={[{ value: "same", label: "Each about half the time" }, { value: "prompt", label: "The prompt more, it is longer" }, { value: "answer", label: "The answer nearly everything" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.ran} answer="answer"
        explain="Half the prompt saves 0.2 seconds, half the answer saves 5. The prompt is read all at once. The answer is written one token after another." />
      <div className="pg-actions">
        <PgButton primary={!s.ran} onClick={() => dispatch({ type: "try", what: "prompt" })}>Halve the prompt</PgButton>
        <PgButton primary={!s.ran} onClick={() => dispatch({ type: "try", what: "answer" })}>Halve the answer</PgButton>
        {s.ran && <PgButton onClick={() => dispatch({ type: "try", what: "none" })}>Back to the start</PgButton>}
      </div>
      <div className="pg-card">
        <span className="label">Where the seconds go</span>
        {bar("At the start", base, false)}
        {s.ran && bar("Now", t, s.stream)}
        <p className="pg-note"><span className="ailt-key read" /> reading the prompt <span className="ailt-key write" /> writing the answer <span className="ailt-key mark" /> first word on the screen</p>
      </div>
      {s.ran && (
        <>
          <div className="pg-card">
            <span className="label">Your call</span>
            {slider("prompt", "Prompt", "tokens")}
            {slider("answer", "Answer", "tokens")}
            {slider("readSpeed", "Reading speed", "tokens/s")}
            {slider("share", "Requests that share the machine", "")}
            <div className="ailt-row"><span className="ailt-k">The screen shows</span>
              <PgChoice<string> label="The screen shows" value={s.stream ? "on" : "off"} onChange={(v) => dispatch({ type: "stream", on: v === "on" })} options={[{ value: "off", label: "The finished answer" }, { value: "on", label: "Each word as it comes" }]} /></div>
          </div>
          <dl className="pg-stats">
            <div><dt>First word</dt><dd>{sec(t.seen)}</dd></div>
            <div><dt>Last word</dt><dd>{sec(t.total)}</dd></div>
            <div><dt>For one user</dt><dd>{Math.round(t.perUser)} tokens/s</dd></div>
            <div><dt>Whole machine</dt><dd>{Math.round(t.machine).toLocaleString("en")} tokens/s</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your call</span>
            <p>{Math.round(t.write / t.total * 100)}% of the time is writing. Compared with the start, the last word comes {Math.abs(saved) < 0.05 ? "at the same time" : saved > 0 ? `${sec(saved)} earlier` : `${sec(-saved)} later`}, and the first word appears after {sec(t.seen)}.</p>
            <p className="pg-takeaway">{s.share > 1 ? `The machine now writes ${Math.round(t.machine / times({ ...s, share: 1 }).machine)} times as much in total, and each user gets ${Math.round(t.perUser)} tokens a second instead of ${Math.round(times({ ...s, share: 1 }).perUser)}. Cheaper answers are slower answers.`
              : s.stream ? "Streaming does not make the call faster. It ends the silence, and people can read while the model writes."
              : t.read > t.write ? "Here reading is the slow part. That happens with very long prompts and short answers, such as sorting a long document."
              : "Ask for less text first. It is the largest part of the wait, and output tokens usually cost more, too."}</p>
          </div>
        </>
      )}
      <p className="pg-note">Plain arithmetic, no model is called. The speeds belong to an invented machine and there is no queue. Measure your own two times and enter them here.</p>
      <PgSources links={[
        { title: "the metrics page of a serving engine", href: "https://docs.vllm.ai/en/latest/design/metrics.html" },
        { title: "the paper on paged memory for serving", href: "https://arxiv.org/abs/2309.06180" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ailt-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.ailt-bar { display: grid; grid-template-columns: 90px minmax(0, 1fr) 50px; gap: 8px; align-items: center; } .ailt-bar b { font-family: var(--f-code); font-size: .8rem; text-align: right; }
.ailt-track { position: relative; display: flex; height: 22px; border: 1px solid var(--line); background: var(--surface); } .ailt-track i { display: block; height: 100%; transition: width .25s; } .ailt-track .read, .ailt-key.read { background: var(--ink-2); } .ailt-track .write, .ailt-key.write { background: var(--accent); }
.ailt-track u { position: absolute; top: -5px; bottom: -5px; width: 3px; margin-left: -1px; background: var(--pain); transition: left .25s; }
.ailt-key { display: inline-block; width: 11px; height: 11px; margin: 0 2px 0 8px; vertical-align: -1px; } .ailt-key:first-child { margin-left: 0; } .ailt-key.mark { width: 3px; height: 14px; background: var(--pain); }
.ailt-s { display: grid; grid-template-columns: 210px minmax(0, 1fr) 120px; gap: 10px; align-items: center; font-size: .9rem; } .ailt-s input { width: 100%; accent-color: var(--accent); } .ailt-s b { font-family: var(--f-code); font-size: .76rem; text-align: right; }
.ailt-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
@media (max-width: 560px) { .ailt-s { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; } .ailt-s input { grid-column: 1 / -1; grid-row: 2; } .ailt-bar { grid-template-columns: minmax(0, 1fr) 50px; } .ailt-bar .ailt-k { grid-column: 1 / -1; } }
@media (prefers-reduced-motion: reduce) { .ailt-track i, .ailt-track u { transition: none; } }
`;
