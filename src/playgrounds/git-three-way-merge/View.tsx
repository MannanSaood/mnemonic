"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PROGRAM, counts, init, programLines, rows, runProgram, step, type Verdict } from "./model";

const WHY: Record<Verdict, string> = {
  same: "both sides equal", ours: "only we changed it", theirs: "only they changed it", conflict: "both changed it: you decide", unknown: "different, and nobody knows why",
};

export default function MergePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = rows(s), n = counts(s), lines = programLines(s), run = runProgram(lines);
  return (
    <PgFrame title="Who changed it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Both branches started with timeout 5s. We still have 5s, and they have 8s. What does the merge give?"
        options={[{ value: "ours", label: "5s" }, { value: "theirs", label: "8s" }, { value: "conflict", label: "A conflict" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.seenOneSided} answer="theirs"
        explain="Our value equals the base, so we had no wish. Their value is the only change, and it wins."
      />
      <div className="pg-card">
        <span className="label">Part one · a settings file</span>
        <p className="pg-note">Press a value on either side to change it.</p>
        <div className="gmerge-table" role="table" aria-label="Settings in three versions">
          <div role="row" className="head"><span role="columnheader">Setting</span><span role="columnheader">Ours</span><span role="columnheader">Base</span><span role="columnheader">Theirs</span><span role="columnheader">Result</span></div>
          {r.map((x, i) => (
            <div role="row" key={x.key}>
              <b role="cell">{x.key}</b>
              <span role="cell"><button aria-label={`Our ${x.key}: ${x.ours}`} className={x.ours !== x.base ? "changed" : ""} onClick={() => dispatch({ type: "change", side: "ours", at: i })}>{x.ours}</button></span>
              <span role="cell"><code>{s.useBase ? x.base : "?"}</code></span>
              <span role="cell"><button aria-label={`Their ${x.key}: ${x.theirs}`} className={x.theirs !== x.base ? "changed" : ""} onClick={() => dispatch({ type: "change", side: "theirs", at: i })}>{x.theirs}</button></span>
              <span role="cell" className={"res " + (s.merged ? x.verdict : "")}>{s.merged ? <><code>{x.value ?? "?"}</code><small>{WHY[x.verdict]}</small></> : <small>not merged</small>}</span>
            </div>
          ))}
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "merge" })}>git merge</PgButton>
          <button className="pg-btn" aria-pressed={!s.useBase} onClick={() => dispatch({ type: "base" })}>{s.useBase ? "Hide the base" : "Show the base"}</button>
        </div>
        {s.merged && <p className="pg-explain" aria-live="polite">{n.changed} of 4 settings changed since the base, and {n.asked} {n.asked === 1 ? "needs" : "need"} your answer.{!s.useBase && n.asked > 0 ? " With the base, only settings that both sides changed would be left." : ""}</p>}
      </div>

      <div className="pg-card">
        <span className="label">Part two · a small program</span>
        <div className="gmerge-prog">
          <div><small>Ours renamed the function</small>{PROGRAM.ours.map((l, i) => l && <code key={i}>{l}</code>)}</div>
          <div><small>Theirs added a call</small>{PROGRAM.theirs.map((l, i) => l && <code key={i}>{l}</code>)}</div>
        </div>
        {s.program !== "apart" && (
          <div className="gmerge-out">
            <small>The result, without a conflict</small>
            {lines.map((l, i) => <code key={i} className={s.program === "ran" && run.line === i ? "bad" : ""}>{l}</code>)}
          </div>
        )}
        <div className="pg-actions">
          <PgButton disabled={s.program !== "apart"} onClick={() => dispatch({ type: "mergeProgram" })}>git merge</PgButton>
          <PgButton disabled={s.program !== "merged"} onClick={() => dispatch({ type: "run" })}>Run it</PgButton>
          <PgButton disabled={s.program !== "ran"} onClick={() => dispatch({ type: "fix" })}>Call the new name</PgButton>
        </div>
        <p className="pg-explain" aria-live="polite">
          {s.program === "apart" ? "Each branch works on its own." : s.program === "merged" ? "Each block was changed on one side only, so Git had nothing to ask."
            : s.program === "ran" ? <><code>{run.error}</code> Both branches worked. The combination had never run.</> : "It runs. The repair is part of the merge commit, where the next reader will look for it."}
        </p>
      </div>

      {(s.merged || s.program !== "apart") && (
        <div className="pg-result">
          <span className="label">What you saw</span>
          <p>{s.merged ? `${n.oneSided} of your changes were on one side only${s.useBase ? " and needed no question" : ", and without the base each became a question"}.` : "You have not merged the settings yet."} {s.program === "ran" || s.program === "fixed" ? "The program merged with 0 conflicts and 1 error." : ""}</p>
          <p className="pg-takeaway">The base turns "different" into "who changed it". A merge without conflicts says that nobody touched the same lines. Only the tests can say that it works.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Pro Git, Advanced Merging", href: "https://git-scm.com/book/en/v2/Git-Tools-Advanced-Merging" },
        { title: "Git documentation, merge strategies", href: "https://git-scm.com/docs/merge-strategies" },
      ]} />
      <p className="pg-note">A small simulation. Each setting is its own part here. In a real file, two changes on neighbouring lines count as one part.</p>
    </PgFrame>
  );
}

const CSS = `
.gmerge-table { display: grid; gap: 3px; }
.gmerge-table > div { display: grid; grid-template-columns: 4rem 3.7rem 2.6rem 3.7rem minmax(0, 1fr); gap: 6px; align-items: center; border-bottom: 1px solid var(--line); padding: 3px 0; font-size: .86rem; }
.gmerge-table .head { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); }
.gmerge-table b { font-family: var(--f-code); font-size: .76rem; }
.gmerge-table button { width: 100%; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .76rem; padding: 5px 2px; }
.gmerge-table button.changed { background: var(--hl); border-color: var(--accent); color: var(--accent); }
.gmerge-table .res { display: grid; padding: 2px 6px; border-left: 3px solid var(--line); }
.gmerge-table .res code { background: none; padding: 0; font-weight: 600; }
.gmerge-table small, .gmerge-prog small, .gmerge-out small { font-size: .76rem; color: var(--ink-2); line-height: 1.25; }
.gmerge-table .res.ours, .gmerge-table .res.theirs { border-left-color: var(--good); }
.gmerge-table .res.conflict, .gmerge-table .res.unknown { border-left-color: var(--pain); background: var(--pain-bg); }
.gmerge-prog { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.gmerge-prog > div, .gmerge-out { display: grid; gap: 3px; min-width: 0; align-content: start; }
.gmerge-prog code, .gmerge-out code { font-size: .72rem; overflow-wrap: anywhere; padding: 2px 6px; }
.gmerge-out code { background: var(--good-bg); }
.gmerge-out code.bad { background: var(--pain-bg); color: var(--pain); }
@media (max-width: 620px) { .gmerge-prog { grid-template-columns: 1fr; } .gmerge-table > div { grid-template-columns: 3.5rem 3rem 2.3rem 3rem minmax(0, 1fr); gap: 4px; } }
`;
