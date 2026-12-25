"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { IDS, INFO, choices, init, minutes, outlook, schedule, step, type Id } from "./model";

type Guess = "six" | "three" | "zero";
const n1 = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

export default function PipelineDesignPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const { bars, total, path } = schedule(s), out = outlook(s), plain = schedule({ after: s.after, fast: null }).total;
  const scale = Math.max(total, 24), saved = plain - total;
  return (
    <PgFrame title="Build your own graph" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<><PgButton onClick={() => dispatch({ type: "preset", value: "list" })}>One long list</PgButton><PgButton primary onClick={() => dispatch({ type: "preset", value: "graph" })}>Side by side</PgButton></>}>
      <PgPredict<Guess>
        question="Integration tests (12 min) and browser tests (18 min) both start after the build. You make the integration tests twice as fast. How much sooner is the pipeline done?"
        options={[{ value: "six", label: "6 minutes" }, { value: "three", label: "3 minutes" }, { value: "zero", label: "Not at all" }]}
        value={guess} onChange={setGuess} revealed={s.tried.offPath} answer="zero"
        explain="The browser tests run next to them and take longer. The pipeline waits for its longest path, and that path did not change."
      />
      <div className="pg-card">
        <span className="label">Time in minutes. The marked bars are the longest path</span>
        <div className="dpd-rows">
          {bars.map((b) => (
            <div key={b.id} className={"dpd-row" + (b.critical ? " crit" : "")}>
              <div className="dpd-head"><b>{INFO[b.id].name}</b><span>{n1(minutes(s, b.id))} min, fails {Math.round(INFO[b.id].fail * 100)}%</span></div>
              <div className="dpd-lane"><i style={{ left: `${(b.start / scale) * 100}%`, width: `${((b.end - b.start) / scale) * 100}%` }} /><em style={{ left: `${Math.min(88, (b.end / scale) * 100)}%` }}>{n1(b.end)}</em></div>
              <div className="dpd-ctl">
                <label>waits for <select value={s.after[b.id] ?? ""} onChange={(e) => dispatch({ type: "after", id: b.id, value: (e.target.value || null) as Id | null })}>
                  {choices(s.after, b.id).map((c) => <option key={c ?? "-"} value={c ?? ""}>{c ? INFO[c].name.toLowerCase() : "nothing"}</option>)}
                </select></label>
                <button className={"dpd-fast" + (s.fast === b.id ? " on" : "")} aria-pressed={s.fast === b.id} onClick={() => dispatch({ type: "fast", id: b.id })}>twice as fast</button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <dl className="pg-stats">
        <div className={total > 30 ? "bad" : ""}><dt>Green light after</dt><dd>{n1(total)} min</dd></div>
        <div className={out.firstNews > 15 ? "bad" : ""}><dt>First bad news, average</dt><dd>{n1(out.firstNews)} min</dd></div>
        <div><dt>Lint error known after</dt><dd>{n1(bars[IDS.indexOf("lint")].end)} min</dd></div>
        <div><dt>Machine time per change</dt><dd>{out.machine.toFixed(0)} min</dd></div>
      </dl>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your pipeline</span>
        <p>The longest path is <b>{path.map((p) => INFO[p].name.toLowerCase()).join(", then ")}</b>: {n1(total)} minutes. A bad change is reported after {n1(out.firstNews)} minutes on average.</p>
        {s.fast && <p>You made the {INFO[s.fast].name.toLowerCase()} {n1(INFO[s.fast].minutes / 2)} minutes faster, and the pipeline <b>{saved ? `${n1(saved)} minutes` : "no minute"}</b> faster.</p>}
        <p className="pg-takeaway">{s.fast && !saved ? "Work on a step off the longest path does not reach anybody. Look for the marked bars first."
          : s.fast && saved < INFO[s.fast].minutes / 2 ? "You saved less than you put in, because another path took over as the longest."
          : total > 30 ? "In a list, every step is on the longest path. Ask of each one what it really needs."
          : "Each step waits only for what it uses. The rest of the time is in the marked bars."}</p>
      </div>
      <PgSources links={[
        { title: "the staged builds in Continuous Integration", href: "https://martinfowler.com/articles/continuousIntegration.html" },
        { title: "the timing charts of Cargo", href: "https://doc.rust-lang.org/cargo/reference/timings.html" },
      ]} />
      <style>{`
        .dpd-rows { display: grid; gap: 9px; }
        .dpd-row { display: grid; gap: 4px; }
        .dpd-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; font-size: .86rem; }
        .dpd-head span { color: var(--ink-2); font-size: .8rem; }
        .dpd-lane { position: relative; height: 18px; background: var(--surface-2); }
        .dpd-lane i { position: absolute; top: 0; bottom: 0; background: var(--line); border: 1px solid var(--ink-2); transition: left .35s var(--ease), width .35s var(--ease); }
        .dpd-row.crit .dpd-lane i { background: var(--accent); border-color: var(--accent); }
        .dpd-lane em { position: absolute; top: 1px; padding-left: 4px; font-style: normal; font-family: var(--f-code); font-size: .72rem; }
        .dpd-ctl { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; font-size: .82rem; color: var(--ink-2); }
        .dpd-ctl select { font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); padding: 2px 4px; max-width: 100%; }
        .dpd-fast { border: 1px solid var(--line); background: var(--surface); padding: 2px 8px; font-size: .8rem; }
        .dpd-fast.on { background: var(--accent); color: var(--accent-ink); }
        @media (prefers-reduced-motion: reduce) { .dpd-lane i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
