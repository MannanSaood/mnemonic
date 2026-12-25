"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CULPRIT, N, done, found, init, next, step, testsFor } from "./model";

const time = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${(minutes / 60).toFixed(minutes < 600 ? 1 : 0)} h`);

export default function BisectPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const end = done(s), answer = found(s), right = answer === CULPRIT, mid = next(s), mine = testsFor(s.commits);
  return (
    <PgFrame title="Find the bad one in 1,000" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Commit 0 works, commit 1000 is broken. You always test the middle of what is left. How many tests until you know the first bad commit?"
        options={[{ value: "10", label: "About 10" }, { value: "50", label: "About 50" }, { value: "500", label: "About 500" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={end} answer="10"
        explain="1,000 halved ten times is about 1. A few extra tries come on top for commits that cannot be tested."
      />
      <p className="pg-explain">When a commit does not build, the script says</p>
      <PgChoice label="When a commit does not build" value={s.policy} onChange={(value) => dispatch({ type: "policy", value })}
        options={[{ value: "bad", label: "bad (exit 1)" }, { value: "skip", label: "cannot tell, skip it (exit 125)" }]} />

      <div className="gbis-bar" role="img" aria-label={`Still possible: commits ${s.good + 1} to ${s.bad}`}>
        <i className="left" style={{ left: `${(s.good / N) * 100}%`, width: `${Math.max(0.5, ((s.bad - s.good) / N) * 100)}%` }} />
        {s.tries.map((t, i) => <span key={i} className={t.result} style={{ left: `${(t.commit / N) * 100}%` }} />)}
      </div>
      <p className="gbis-range" aria-live="polite">{end ? `The search ended at commit ${answer}.` : `${s.bad - s.good} commits are possible: ${s.good + 1} to ${s.bad}.`}</p>

      <div className="pg-actions">
        <PgButton primary disabled={end} onClick={() => dispatch({ type: "test" })}>{mid === null ? "Test the middle" : `Test the middle: ${mid}`}</PgButton>
        <PgButton disabled={end} onClick={() => dispatch({ type: "finish" })}>Let the script finish</PgButton>
      </div>
      {s.tries.length > 0 && (
        <ol className="gbis-tries">
          {s.tries.map((t, i) => <li key={i} className={t.result}><b>{t.commit}</b> {t.result === "unbuildable" ? (s.policy === "skip" ? "skipped" : "no build: bad") : t.result}</li>)}
        </ol>
      )}

      {end && (
        <>
          <div className={"gbis-end" + (right ? " ok" : "")}>
            {right ? `Right. Commit ${CULPRIT} broke the refund, found in ${s.tries.length} tests.` : `Wrong. Commit ${answer} only does not build. The refund broke in ${CULPRIT}, in the half that was thrown away.`}
          </div>
          <div className="pg-result">
            <span className="label">Your own history</span>
            <label className="gbis-in">Commits since it last worked: {s.commits.toLocaleString("en")}<input type="range" min={2} max={14} step={1} value={Math.round(Math.log2(s.commits / 1000 * 1024))} onChange={(e) => dispatch({ type: "commits", value: Math.max(4, Math.round((2 ** Number(e.target.value)) / 1024 * 1000)) })} /></label>
            <label className="gbis-in">Minutes per test: {s.minutes}<input type="range" min={1} max={30} value={s.minutes} onChange={(e) => dispatch({ type: "minutes", value: Number(e.target.value) })} /></label>
            <p>By halves: {mine} tests, {time(mine * s.minutes)}. One by one: {Math.round(s.commits / 2).toLocaleString("en")} tests on average, {time(Math.round(s.commits / 2) * s.minutes)}.</p>
            <p className="pg-takeaway">{right ? "Let the script do the walking. Your work is a sharp question, and an honest answer when the question cannot be answered." : "One false answer was enough. Switch to skip and run it again: it costs a few tests and names the right commit."}</p>
          </div>
        </>
      )}
      <PgSources links={[
        { title: "Git documentation, git bisect", href: "https://git-scm.com/docs/git-bisect" },
        { title: "Pro Git, Debugging with Git", href: "https://git-scm.com/book/en/v2/Git-Tools-Debugging-with-Git" },
      ]} />
      <p className="pg-note">A small simulation. After a skip, Git picks another commit by its own rule. Here it is the nearest one.</p>
    </PgFrame>
  );
}

const CSS = `
.gbis-bar { position: relative; height: 34px; border: 1px solid var(--line); background: var(--surface-2); overflow: hidden; }
.gbis-bar .left { position: absolute; top: 0; bottom: 0; background: var(--hl); border-inline: 2px solid var(--accent); transition: left .25s, width .25s; }
.gbis-bar span { position: absolute; top: 7px; bottom: 7px; width: 3px; margin-left: -1px; background: var(--good); }
.gbis-bar .bad { background: var(--pain); }
.gbis-bar .unbuildable { background: var(--ink-2); }
.gbis-range { margin: 0; font-variant-numeric: tabular-nums; }
.gbis-tries { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 5px; font-size: .84rem; }
.gbis-tries li { margin: 0; border: 1px solid var(--line); border-left: 3px solid var(--good); padding: 2px 7px; }
.gbis-tries .bad { border-left-color: var(--pain); }
.gbis-tries .unbuildable { border-left-color: var(--ink-2); }
.gbis-end { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 6px 10px; }
.gbis-end.ok { border-left-color: var(--good); background: var(--good-bg); }
.gbis-in { display: grid; gap: 3px; font-size: .9rem; }
.gbis-in input { width: 100%; accent-color: var(--accent); }
@media (prefers-reduced-motion: reduce) { .gbis-bar .left { transition: none; } }
`;
