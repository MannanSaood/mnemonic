"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, MAX_EXP, MIN_EXP, init, levels, ratio, seconds, shape, step, total, type Job, type State } from "./model";

/** 512 · 1.05 million · 2.2 trillion */
function num(n: number): string {
  for (const [size, name] of [[1e15, "quadrillion"], [1e12, "trillion"], [1e9, "billion"], [1e6, "million"]] as const)
    if (n >= size) return `${Number((n / size).toPrecision(3)).toLocaleString("en")} ${name}`;
  return Math.round(n).toLocaleString("en");
}
/** Short form for the narrow table: 524K · 1.05M · 1.1T */
function short(n: number): string {
  for (const [size, name] of [[1e15, "Q"], [1e12, "T"], [1e9, "B"], [1e6, "M"], [1e4, "K"]] as const)
    if (n >= size) return `${Number((n / (name === "K" ? 1e3 : size)).toPrecision(3))}${name}`;
  return String(Math.round(n));
}
function time(s: number): string {
  if (s < 0.001) return "under a millisecond";
  if (s < 1) return `${Number((s * 1000).toPrecision(2))} ms`;
  if (s < 120) return `${Number(s.toPrecision(2))} seconds`;
  if (s < 7200) return `${Math.round(s / 60)} minutes`;
  if (s < 172_800) return `${Number((s / 3600).toPrecision(2))} hours`;
  return s < 6.3e7 ? `${Math.round(s / 86_400)} days` : `${Math.round(s / 31_557_600)} years`;
}

function Tree({ st }: { st: State }) {
  const ls = levels(st), max = Math.max(...ls.map((l) => l.work));
  return (
    <ol className="mrc-levels" aria-label="Reads on each level of the call tree">
      {ls.map((l, k) => (
        <li key={k}>
          <span className="mrc-k">{k}</span>
          <span className="mrc-calls">{short(l.calls)} × {st.work === "scan" ? short(l.size) : "1"}</span>
          <span className="mrc-track" aria-hidden="true"><i className={l.work === max ? "max" : ""} style={{ width: `max(1px, ${(l.work / max) * 100}%)` }} /></span>
          <span className="mrc-work">{short(l.work)}</span>
        </li>
      ))}
    </ol>
  );
}

export default function RecurrencePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const ls = levels(st), sum = total(st), r = ratio(st), sh = shape(st), n = 2 ** st.exp;
  const other = total({ ...st, log: !st.log }), growth = total({ ...st, exp: st.exp + 2 }) / sum;
  const share = (x: number) => `${Math.round((x / sum) * 100)}%`;
  return (
    <PgFrame title="Which level pays?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A job compares two copies of a table with 2^20 rows (about a million) by splitting it in half again and again. Every row differs, and the job takes 22 seconds. Someone adds a log line that calls the function once more on each half to print a count. How long does it take now?"
        options={[{ value: "same", label: "About 22 seconds" }, { value: "double", label: "About 44 seconds" }, { value: "days", label: "About 25 days" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="days"
        explain={<>The extra call is added on every level, so the work doubles at each step down. Twenty doublings make the bottom level a million times more expensive than the top.</>}
      />

      <div className="pg-card">
        <span className="label">The function. Click the log line to add or remove it</span>
        <div className="mrc-code">
          <code>diff(range):</code>
          <code>  {st.work === "scan" ? "read every row in range" : "read 1 stored checksum"}</code>
          <code>  same on both sides? stop</code>
          <code>  for each of {st.parts} parts:</code>
          <button className={"mrc-line" + (st.log ? " on" : "")} aria-pressed={st.log} onClick={() => dispatch({ type: "log" })}>{st.log ? "−" : "+"}   log(count(diff(part)))</button>
          <code>    result += diff(part)</code>
        </div>
        <div className="mrc-controls">
          <div><span className="label">Damage</span>
            <PgChoice<Job["damage"]> label="Damage" value={st.damage} onChange={(value) => dispatch({ type: "damage", value })} options={[{ value: "every", label: "Every row" }, { value: "one", label: "One row" }]} /></div>
          <div><span className="label">Work in one call</span>
            <PgChoice<Job["work"]> label="Work in one call" value={st.work} onChange={(value) => dispatch({ type: "work", value })} options={[{ value: "scan", label: "Read the range" }, { value: "stored", label: "Read 1 checksum" }]} /></div>
          <div><span className="label">Split into</span>
            <PgChoice<string> label="Split into" value={String(st.parts)} onChange={(v) => dispatch({ type: "parts", value: Number(v) as Job["parts"] })} options={[{ value: "2", label: "2 parts" }, { value: "4", label: "4 parts" }]} /></div>
          <label className="mrc-range"><span className="label">{num(n)} rows</span>
            <input type="range" min={MIN_EXP} max={MAX_EXP} step={2} value={st.exp} aria-valuetext={`${num(n)} rows`} onChange={(e) => dispatch({ type: "exp", value: Number(e.target.value) })} /></label>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Level · calls × reads per call · reads on that level</span>
        <Tree st={st} />
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Who pays</span>
        <p><b>{num(sum)} reads, {time(seconds(sum))}</b> at a million reads a second. From level {st.damage === "one" ? 2 : 1} down, {sh === "equal" ? "each level costs the same as the one above." : `each level costs ${r === 0.5 ? "half" : r === 0.25 ? "a quarter" : r === 2 ? "twice" : `${r} times`} as much as the one above.`} Four times the rows would cost {Number(growth.toPrecision(3))} times as much.</p>
        <p className="pg-takeaway">
          {sh === "grows" ? <>The bottom level alone does {share(ls[ls.length - 1].work)} of the reads. {st.log ? `Without the log line the total is ${num(other)}, or ${time(seconds(other))}. ` : ""}When levels grow, the number of calls at the bottom decides, so remove a call.</>
            : sh === "equal" ? <>No level stands out, so the total is about one level times {ls.length} levels. {st.log ? "The log line took a job whose levels were shrinking and made them level." : `One more call per part would make it ${num(other)} reads, or ${time(seconds(other))}.`}</>
            : <>The first two levels do {share(ls[0].work + ls[1].work)} of the reads, and everything below adds little. When levels shrink, the top decides, so make the first call cheaper.</>}
        </p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mrc-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Recurrences and the master theorem (Instantcube)", href: "https://instantcube.vercel.app/algorithms/recurrences" },
        { title: "VisuAlgo's recursion tree", href: "https://visualgo.net/en/recursion" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mrc-code { display: grid; gap: 1px; border: 1px solid var(--line); background: var(--surface); padding: 8px; font-family: var(--f-code); font-size: .76rem; }
.mrc-code code { background: none; border: 0; padding: 1px 4px; white-space: pre-wrap; font-size: inherit; }
.mrc-line { text-align: left; white-space: pre-wrap; font: inherit; padding: 4px; border: 1px dashed var(--line); background: transparent; color: var(--ink-2); }
.mrc-line.on { border: 1px solid var(--pain); background: var(--pain-bg); color: var(--ink); }
.mrc-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px 14px; }
.mrc-controls > div { display: grid; gap: 4px; align-content: start; }
.mrc-range { display: grid; gap: 4px; align-content: start; }
.mrc-range input { width: 100%; accent-color: var(--accent); }
.mrc-levels { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 2px; font-family: var(--f-code); font-size: .68rem; font-variant-numeric: tabular-nums; }
.mrc-levels li { display: grid; grid-template-columns: 1.6em 9.5em minmax(0, 1fr) 4.4em; gap: 6px; align-items: center; margin: 0; }
.mrc-k { color: var(--ink-2); text-align: right; }
.mrc-calls { color: var(--ink-2); white-space: nowrap; }
.mrc-work { text-align: right; }
.mrc-track { height: 9px; background: var(--grid); }
.mrc-track i { display: block; height: 100%; background: var(--accent); transition: width .3s var(--ease); }
.mrc-track i.max { background: var(--pain); }
.mrc-list { list-style: none; padding-left: 0 !important; }
.mrc-list li.got { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .mrc-track i { transition: none; } }
`;
