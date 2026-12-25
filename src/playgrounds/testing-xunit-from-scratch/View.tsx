"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, PARTS, challengeDone, count, honest, init, run, step, type Part, type Verdict } from "./model";

const WORD: Record<Verdict, string> = { ok: "passed", bug: "failed, a real bug", false: "failed, a false alarm", skipped: "never ran" };

export default function XunitPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = run(s.on, s.backwards), wrong = count(r, "false"), skipped = count(r, "skipped"), good = honest(r);
  return (
    <PgFrame title="Build the runner" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Five tests run one after another. The third finds a real bug and throws. The runner is a plain loop. What does the report tell you about the last two tests?"
        options={[{ value: "pass", label: "They passed" }, { value: "fail", label: "They failed" }, { value: "none", label: "Nothing" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.ran} answer="none"
        explain="Nothing. The failure is an exception, and it ends the loop as well. The last two tests never ran." />
      <div className="pg-card">
        <span className="label">Parts of your runner</span>
        <div className="xun-parts">
          {(Object.keys(PARTS) as Part[]).map((p) => <button key={p} aria-pressed={s.on[p]} onClick={() => dispatch({ type: "toggle", part: p })}><b>{s.on[p] ? "✓ " : ""}{PARTS[p].name}</b><span>{PARTS[p].note}</span></button>)}
        </div>
        {!s.ran ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the tests</PgButton></div>
          : <PgChoice<string> label="Order of the tests" value={s.backwards ? "back" : "normal"} onChange={(v) => { if ((v === "back") !== s.backwards) dispatch({ type: "order" }); }} options={[{ value: "normal", label: "Normal order" }, { value: "back", label: "Backwards" }]} />}
      </div>
      {s.ran && <>
        <div className="pg-card" aria-live="polite">
          <span className="label">The report. The code has one real bug</span>
          <ol className="xun-lines">
            {r.lines.map((l) => <li key={l.name} className={l.verdict}><span>{l.name}</span><b>{WORD[l.verdict]}</b>{l.verdict !== "skipped" && l.message && <small>{l.message}</small>}</li>)}
          </ol>
          <dl className="pg-stats">
            <div><dt>Passed</dt><dd>{count(r, "ok")}</dd></div>
            <div className={wrong ? "bad" : ""}><dt>False alarms</dt><dd>{wrong}</dd></div>
            <div className={skipped ? "bad" : ""}><dt>Never ran</dt><dd>{skipped}</dd></div>
            <div className={r.folderLeft ? "bad" : ""}><dt>Folders left</dt><dd>{r.folderLeft ? 1 : 0}</dd></div>
          </dl>
        </div>
        <div className="pg-card"><span className="label">Challenges</span>
          <ol className="xun-ch">{CHALLENGES.map((c) => { const ok = challengeDone(s, c.id); return <li key={c.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{c.text}</li>; })}</ol></div>
        <div className="pg-result" aria-live="polite">
          <span className="label">What your report is worth</span>
          <p>{good ? "One failure, and it is the real bug. The other four results can be trusted." : `One real bug is in the code. Your report shows ${count(r, "bug") + wrong} ${count(r, "bug") + wrong === 1 ? "failure" : "failures"}, and ${skipped} of 5 tests never ran.`}</p>
          <p className="pg-takeaway">{good ? "A red line now has one meaning, whatever ran before it."
            : skipped ? "One failure costs you all results after it. Start by catching each failure."
            : !s.on.cleanup ? "The failing test skipped its own clean-up, and the next ones paid for it. Clean-up belongs where it always runs."
            : "The tests share one queue, so an old job shows up in a test that never added it. A new object for each test ends that."}</p>
        </div>
      </>}
      <PgSources links={[{ title: "the unittest documentation", href: "https://docs.python.org/3/library/unittest.html" }, { title: "Martin Fowler on Xunit", href: "https://martinfowler.com/bliki/Xunit.html" }]} />
    </PgFrame>
  );
}

const CSS = `
.xun-parts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 6px; }
.xun-parts button { text-align: left; display: grid; gap: 2px; padding: 7px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .9rem; }
.xun-parts span { font-size: .8rem; color: var(--ink-2); } .xun-parts button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.xun-lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.xun-lines li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; padding: 5px 10px; border-left: 3px solid var(--good); background: var(--surface); font-size: .93rem; }
.xun-lines b { font-size: .82rem; color: var(--good); } .xun-lines small { width: 100%; font-family: var(--f-code); font-size: .76rem; color: var(--ink-2); overflow-wrap: anywhere; }
.xun-lines .bug, .xun-lines .false { border-color: var(--pain); background: var(--pain-bg); } .xun-lines .bug b, .xun-lines .false b { color: var(--pain); } .xun-lines .false { border-left-style: dashed; }
.xun-lines .skipped { border-color: var(--line); opacity: .75; } .xun-lines .skipped b { color: var(--ink-2); }
.xun-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .xun-ch li.done { color: var(--good); }
`;
