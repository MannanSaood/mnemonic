"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SCRIPTS, TAGS, init, original, revealed, simulate, step, touched, type Id, type Mode, type ScriptId, type State } from "./model";

const isScript = (id: Id): id is ScriptId => TAGS[id].kind === "js";
const source = (id: Id, mode?: Mode) => {
  const t = TAGS[id];
  if (t.kind === "css") return `<link rel="stylesheet" href="${t.name}">`;
  if (t.kind === "js") return `<script ${mode && mode !== "plain" ? mode + " " : ""}src="${t.name}">`;
  if (t.kind === "img") return `<img src="${t.name}">`;
  return `<h1>${t.name}</h1>`;
};

function TagRow({ s, id, i, onMove, onMode }: { s: State; id: Id; i: number; onMove: (by: -1 | 1) => void; onMode: (m: Mode) => void }) {
  const t = TAGS[id];
  return (
    <li className={"wpx-tag " + t.kind}>
      <span className="wpx-move">
        <button aria-label={`Move ${t.name} up`} disabled={i === 0} onClick={() => onMove(-1)}>↑</button>
        <button aria-label={`Move ${t.name} down`} disabled={i === s.order.length - 1} onClick={() => onMove(1)}>↓</button>
      </span>
      <code>{source(id, isScript(id) ? s.modes[id] : undefined)}</code>
      {isScript(id) && (
        <PgChoice<Mode> label={`How ${t.name} loads`} value={s.modes[id]} onChange={onMode}
          options={[{ value: "plain", label: "plain" }, { value: "defer", label: "defer" }, { value: "async", label: "async" }]} />
      )}
    </li>
  );
}

export default function PixelsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const run = simulate(s), was = original(s.rtt);
  const max = Math.max(run.end, was.end) + 10;
  const pc = (v: number) => `${(v / max) * 100}%`;
  const saved = was.paint - run.paint;
  const names = run.waits.map((id) => TAGS[id].name).join(", ");
  const both = revealed(s);

  return (
    <PgFrame title="What the first text waits for" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The text of this order page stands below three scripts. vendor.js is the largest file. What makes the text appear sooner?"
        options={[{ value: "smaller", label: "Halve vendor.js" }, { value: "defer", label: "Let the scripts load in the background" }, { value: "same", label: "Both the same" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={both} answer="defer"
        explain={`Half the file saved ${s.tried.smaller} ms. Changing how or where the scripts load saved ${s.tried.moved} ms, with every file at its original size.`}
      />

      <div className="pg-card">
        <span className="label">The page, top to bottom</span>
        <ol className="wpx-tags">
          {s.order.map((id, i) => (
            <TagRow key={id} s={s} id={id} i={i} onMove={(by) => dispatch({ type: "move", id, by })} onMode={(mode) => isScript(id) && dispatch({ type: "mode", id, mode })} />
          ))}
        </ol>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "allDefer" })}>defer on all three</PgButton>
          <button className="pg-btn" aria-pressed={s.half} onClick={() => dispatch({ type: "half" })}>{s.half ? "vendor.js is halved · undo" : "Halve vendor.js"}</button>
        </div>
        <label className="wpx-rtt">
          <span>Your round trip: <b>{s.rtt} ms</b></span>
          <input type="range" min={10} max={400} step={10} value={s.rtt} onChange={(e) => dispatch({ type: "rtt", rtt: Number(e.target.value) })} aria-valuetext={`${s.rtt} milliseconds`} />
        </label>
      </div>

      <div className="pg-card">
        <span className="label">Timeline</span>
        <div className="wpx-lanes" role="img" aria-label={`First text at ${run.paint} ms. ${s.order.filter((id) => id !== "text").map((id) => `${TAGS[id].name} arrives at ${run.bars[id].loaded} ms`).join(", ")}`}>
          <div className="wpx-lane"><b>HTML</b><span><i className="load" style={{ left: 0, width: pc(run.html) }} /></span></div>
          {s.order.filter((id) => id !== "text").map((id) => {
            const b = run.bars[id];
            return (
              <div key={id} className="wpx-lane">
                <b>{TAGS[id].name}</b>
                <span>
                  <i className={"load " + TAGS[id].kind} style={{ left: pc(b.from), width: pc(b.loaded - b.from) }} />
                  {b.runFrom !== null && <i className={"run" + (b.failed ? " failed" : "")} style={{ left: pc(b.runFrom), width: pc(b.runTo! - b.runFrom) }} />}
                </span>
              </div>
            );
          })}
          <div className="wpx-lane"><b>parser stops</b><span>{run.stops.map((x) => <i key={x.id} className="stop" style={{ left: pc(x.from), width: pc(x.to - x.from) }} />)}</span></div>
          <div className="wpx-marks" aria-hidden="true">
            <i className="was" style={{ left: pc(was.paint) }} />
            <i className="now" style={{ left: pc(run.paint) }} />
          </div>
        </div>
        <p className="wpx-key"><span><i className="load js" />fetch</span><span><i className="run" />script runs</span><span><i className="stop" />parser stands still</span><span><i className="now" />first text</span><span><i className="was" />first text before your changes</span></p>
        <dl className="pg-stats">
          <div><dt>First text</dt><dd>{run.paint} ms</dd></div>
          <div><dt>Saved</dt><dd>{saved} ms</dd></div>
          <div><dt>Scripts done</dt><dd>{run.ready} ms</dd></div>
          <div className={run.bars.app.failed ? "bad" : ""}><dt>app.js</dt><dd>{run.bars.app.failed ? "failed" : "works"}</dd></div>
        </dl>
        <p className="pg-explain" aria-live="polite">
          The first text waited for {names || "the HTML only"}.
          {run.bars.app.failed && " app.js ran before vendor.js, which it needs, and stopped with an error."}
        </p>
      </div>

      {(touched(s) || s.half) && (
        <div className="pg-result">
          <span className="label">What your changes did</span>
          <p>With a round trip of {s.rtt} ms, your page shows its text at {run.paint} ms. It was {was.paint} ms.</p>
          <p className="pg-takeaway">
            {run.bars.app.failed ? "async gives up the order. Scripts that need each other should use defer."
              : run.waits.some((id) => SCRIPTS.includes(id as ScriptId)) ? `The text still waits for ${names}. As long as a plain script stands above it, a smaller file only shortens the wait.`
              : "No script is in the way of the text any more. Only the stylesheets above it are, and it needs those."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "web.dev, Don't fight the preload scanner", href: "https://web.dev/articles/preload-scanner" },
        { title: "MDN, Critical rendering path", href: "https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Critical_rendering_path" },
      ]} />
      <p className="pg-note">A small simulation, not a recording. The files share no bandwidth, layout takes no time, and all files are requested as soon as the HTML is there.</p>
    </PgFrame>
  );
}

const CSS = `
.wpx-tags { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.wpx-tag { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 4px 8px; }
.wpx-tag.js { border-left-color: var(--pain); }
.wpx-tag.css { border-left-color: var(--accent); }
.wpx-tag.text { border-left-color: var(--good); background: var(--good-bg); }
.wpx-tag code { flex: 1 1 12em; min-width: 0; background: none; padding: 0; font-size: .74rem; overflow-wrap: anywhere; }
.wpx-move { display: inline-flex; gap: 2px; }
.wpx-move button { border: 1px solid var(--line); background: var(--bg); min-width: 28px; min-height: 28px; padding: 0; }
.wpx-move button:disabled { opacity: .35; }
.wpx-rtt { display: grid; gap: 4px; font-size: .92rem; }
.wpx-lanes { position: relative; display: grid; gap: 3px; }
.wpx-lane { display: grid; grid-template-columns: 4.6rem minmax(0, 1fr); gap: 6px; align-items: center; font-family: var(--f-code); font-size: .64rem; color: var(--ink-2); }
.wpx-lane b { font-weight: 500; overflow-wrap: anywhere; }
.wpx-lane span { position: relative; height: 15px; background: var(--surface); }
.wpx-lane i { position: absolute; top: 3px; height: 9px; min-width: 1px; }
.wpx-lanes .load, .wpx-key .load { background: var(--surface-2); border: 1px solid var(--ink-2); }
.wpx-lanes .load.css { background: var(--hl); border-color: var(--accent); }
.wpx-lanes .run, .wpx-key .run { background: var(--pain); }
.wpx-lanes .run.failed { background: repeating-linear-gradient(45deg, var(--pain) 0 3px, var(--pain-bg) 3px 6px); outline: 1px solid var(--pain); }
.wpx-lanes .stop, .wpx-key .stop { background: var(--pain-bg); border: 1px dashed var(--pain); }
.wpx-marks { position: absolute; top: 0; bottom: 0; right: 0; left: calc(4.6rem + 6px); pointer-events: none; }
.wpx-marks i { position: absolute; top: 0; bottom: 0; width: 0; }
.wpx-marks .now { border-left: 2px solid var(--good); }
.wpx-marks .was { border-left: 1px dashed var(--ink-2); }
.wpx-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .82rem; color: var(--ink-2); }
.wpx-key span { display: inline-flex; align-items: center; gap: 6px; }
.wpx-key i { display: inline-block; width: 16px; height: 9px; }
.wpx-key .now, .wpx-key .was { width: 0; height: 12px; border-left: 2px solid var(--good); }
.wpx-key .was { border-left: 1px dashed var(--ink-2); }
`;
