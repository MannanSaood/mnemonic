"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUG_COUNT, CHANGES, CODE, FIX_MINUTES, PREDICT_ANSWER, REFACTOR_COUNT, SMOKE_ONLY, START, TESTS, WEEKS,
  canEdit, challenges, coverage, guessScore, init, ledger, predictRevealed, runOver, step, testById,
  type Action, type Guess, type Predict, type RunSummary, type State, type TestId, type WeekResult,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
const GATE = 90;

const OUTCOME_LABEL: Record<WeekResult["outcome"], string> = {
  caught: "Bug caught before merge",
  escaped: "Bug reached customers",
  "false-alarm": "False alarm",
  clean: "Refactoring merged cleanly",
};

function CodePanel({ st }: { st: State }) {
  const cov = coverage(st.suite);
  const shown = !runOver(st) ? WEEKS[st.week] : null;
  const lastPlayed = st.log[st.log.length - 1]?.change;
  const focus = shown ?? lastPlayed;
  const touched = focus ? CHANGES[focus].stmts : [];
  return (
    <div className="got-code" aria-label="quote(), with the lines the suite runs">
      <span className="label">quote.ts · gutter = lines the suite runs</span>
      <ol>
        {CODE.map((l, i) => {
          const state = l.stmt ? (cov.stmts.has(l.stmt) ? "run" : "miss") : "none";
          const hot = l.stmt && touched.includes(l.stmt);
          return (
            <li key={i} className={`got-line ${state}${hot ? " hot " + CHANGES[focus!].kind : ""}`}>
              <span className="got-ln" aria-hidden="true">{i + 1}</span>
              <code>{l.text || " "}</code>
              {state === "miss" && <span className="sr-only"> (never run by the suite)</span>}
            </li>
          );
        })}
      </ol>
      <div className="got-meters">
        <Meter label="Line coverage" value={cov.line} />
        <Meter label="Branch coverage" value={cov.branch} />
      </div>
    </div>
  );
}

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className={"got-meter" + (value >= GATE ? " pass" : "")}>
      <span className="label">{label}</span>
      <span className="got-bar" role="img" aria-label={`${label} ${value}%, gate ${GATE}%`}>
        <i style={{ width: `${value}%` }} />
        <b style={{ left: `${GATE}%` }} />
      </span>
      <span className="got-val">{value}%</span>
    </div>
  );
}

function SuitePanel({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const edit = canEdit(st);
  const played = st.log.length > 0;
  return (
    <div className="got-suite">
      <span className="label">The suite · {n(st.suite.length, "test")}</span>
      {!edit && <p className="muted got-note">Locked while the weeks run. Finish them or press Start over.</p>}
      <ul className="got-tests">
        {TESTS.filter((t) => st.suite.includes(t.id)).map((t) => {
          const last = st.log[st.log.length - 1];
          const r = last?.tests.find((x) => x.id === t.id);
          const l = ledger(st.log, t.id);
          return (
            <li key={t.id} className={r ? (r.red ? "red" : "green") : ""}>
              <div>
                <b>{r ? (r.red ? "✗ " : "✓ ") : ""}{t.name}</b>
                <code>{t.code}</code>
                {played && <span className="got-ledger">caught {l.caught} · false alarms {l.alarms}{l.alarms ? ` · ${l.minutes} min` : ""}</span>}
              </div>
              <button className="pg-btn ghost" disabled={!edit} onClick={() => dispatch({ type: "toggle", test: t.id })} aria-label={`Delete test: ${t.name}`}>Delete</button>
            </li>
          );
        })}
        {st.suite.length === 0 && <li className="muted">No tests. Every change ships unchecked.</li>}
      </ul>
      <span className="label">Tests you could write</span>
      <ul className="got-tests cand">
        {TESTS.filter((t) => !st.suite.includes(t.id)).map((t) => (
          <li key={t.id}>
            <div><b>{t.name}</b><code>{t.code}</code></div>
            <button className="pg-btn" disabled={!edit} onClick={() => dispatch({ type: "toggle", test: t.id })} aria-label={`Add test: ${t.name}`}>Add</button>
          </li>
        ))}
      </ul>
      <div className="pg-actions">
        <PgButton disabled={!edit} onClick={() => dispatch({ type: "preset", suite: START })}>Starting suite</PgButton>
        <PgButton disabled={!edit} onClick={() => dispatch({ type: "preset", suite: SMOKE_ONLY })}>Break it: smoke test only</PgButton>
      </div>
    </div>
  );
}

function Weeks({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const over = runOver(st);
  const next = over ? null : CHANGES[WEEKS[st.week]];
  const last = st.log[st.log.length - 1];
  return (
    <div className="got-weeks">
      <ol className="got-timeline" aria-label="Seven weeks">
        {WEEKS.map((w, i) => {
          const r = st.log[i];
          return (
            <li key={w} className={(r ? r.outcome : i === st.week ? "now" : "todo")} title={CHANGES[w].title}>
              <span>W{i + 1}</span>
              <i>{r ? (r.outcome === "caught" ? "caught" : r.outcome === "escaped" ? "shipped" : r.outcome === "false-alarm" ? "alarm" : "clean") : CHANGES[w].kind === "bug" ? "bug" : "refactor"}</i>
            </li>
          );
        })}
      </ol>

      {last && (
        <div className={"got-res " + last.outcome} aria-live="polite">
          <span className="label">Week {last.week + 1} · {OUTCOME_LABEL[last.outcome]}</span>
          <p><b>{CHANGES[last.change].title}.</b> {CHANGES[last.change].what}</p>
          <p className="got-why">{why(last, CHANGES[last.change].stmts.every((x) => coverage(st.suite).stmts.has(x)))}</p>
          <ul>
            {last.tests.filter((t) => t.red || CHANGES[last.change].kind === "bug").map((t) => (
              <li key={t.id} className={t.red ? "red" : ""}><b>{testById(t.id).name}:</b> {t.reason}</li>
            ))}
          </ul>
        </div>
      )}

      {next && (
        <div className={"got-next " + next.kind}>
          <span className="label">Week {st.week + 1} of {WEEKS.length} · {next.kind === "bug" ? "this pull request brings a bug" : "a refactoring: no amount changes"}</span>
          <p><b>{next.title}.</b> {next.what}</p>
          <PgChoice<Guess> label="Your guess for this week" value={st.guess ?? ("" as Guess)}
            options={[{ value: "red", label: "Suite goes red" }, { value: "green", label: "Suite stays green" }]}
            onChange={(v) => dispatch({ type: "guess", value: v })} />
          <div className="pg-actions">
            <PgButton primary onClick={() => dispatch({ type: "play" })}>Merge week {st.week + 1}</PgButton>
            <PgButton onClick={() => dispatch({ type: "playAll" })}>Play the rest</PgButton>
          </div>
        </div>
      )}
      {over && (
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "restart" })}>Start over with this suite</PgButton>
          <span className="muted">Or change the suite: that starts a new run.</span>
        </div>
      )}
    </div>
  );
}

function why(w: WeekResult, covered: boolean): string {
  switch (w.outcome) {
    case "caught": return "A test fed the broken case to quote() and checked the number that came out.";
    case "escaped": return `${covered ? "Every line of this bug was covered, and no test checked its result." : "No test even ran this line."} ${CHANGES[w.change].escape}`;
    case "false-alarm": return `Nothing a customer sees changed, yet ${n(w.failing, "test")} went red. Someone spends ${w.failing * FIX_MINUTES} minutes proving the code right and rewriting tests.`;
    case "clean": return "No test named the reshaped internals, so the refactoring merged with no test edits.";
  }
}

function Result({ st }: { st: State }) {
  if (!st.history.length) return null;
  const r = st.history[st.history.length - 1];
  const prev = st.history.length > 1 ? st.history[st.history.length - 2] : null;
  const g = guessScore(st);
  let take: string;
  if (r.caught === BUG_COUNT && r.falseAlarms === 0)
    take = r.line === 100
      ? "Every bug stopped, no time lost, and full coverage too. Notice the last tests added coverage, not catches: the number followed the checks, it did not cause them."
      : `Every bug stopped and no time lost, at the same ${r.line}% coverage as the suite that let bugs through. Coverage counts lines run. Value comes from what a test checks and what it leaves free to change.`;
  else if (r.caught === 0)
    take = `${r.line}% coverage and nothing caught. A test that runs code without checking it buys the number and nothing else.`;
  else if (r.falseAlarms > 0)
    take = "This suite costs time on every refactoring and still lets bugs through. Delete the tests that pin internals or check nothing, and write tests for the rules finance cares about.";
  else
    take = "No false alarms, but bugs still reached customers. Write a test for each rule that matters: the $500 boundary, the coupon cap, the rounding.";
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your seven weeks, by your numbers</span>
      <p>
        Your suite of {n(r.suite.length, "test")}, at {r.line}% line coverage, caught {r.caught} of {BUG_COUNT} bugs and let {r.escaped} reach customers.
        It went red on {r.falseAlarms} of {REFACTOR_COUNT} refactorings that changed nothing{r.minutes ? `, costing ${r.minutes} minutes of test fixes` : ""}.
        {g.made ? ` You called ${g.right} of ${g.made} weeks.` : ""}
      </p>
      {prev && <p className="muted">Previous run: {n(prev.suite.length, "test")}, {prev.line}% coverage, {prev.caught} caught, {prev.escaped} shipped, {prev.falseAlarms} false alarms, {prev.minutes} min.</p>}
      <p className="pg-takeaway">{take}</p>
    </div>
  );
}

function History({ h }: { h: RunSummary[] }) {
  if (h.length < 2) return null;
  return (
    <div className="got-hist">
      <span className="label">Your runs</span>
      <table>
        <thead><tr><th>Run</th><th>Tests</th><th>Lines</th><th>Caught</th><th>Shipped</th><th>Alarms</th><th>Min</th></tr></thead>
        <tbody>
          {h.map((r, i) => (
            <tr key={i}><td>{i + 1}</td><td>{r.suite.length}</td><td>{r.line}%</td><td>{r.caught}/{BUG_COUNT}</td><td>{r.escaped}</td><td>{r.falseAlarms}</td><td>{r.minutes}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function GoalOfTestingPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const cov = coverage(st.suite);
  const played = st.log;
  const caught = played.filter((w) => w.outcome === "caught").length;
  const escaped = played.filter((w) => w.outcome === "escaped").length;
  const alarms = played.filter((w) => w.outcome === "false-alarm").length;
  const minutes = played.reduce((m, w) => m + w.minutes, 0);
  const first = st.history.find((r) => r.suite.length === START.length && START.every((t) => r.suite.includes(t)));

  return (
    <PgFrame title="Seven weeks of pull requests" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={"got" + (reduced ? " still" : "")}>
        <div className="pg-req">
          <span className="label">The setup</span>
          <p>Every invoice goes through <code>quote(order)</code>: a 10% discount from $500, a coupon, then tax. Six tests pass and cover {coverage(START).line}% of the lines, above the team&apos;s {GATE}% gate. Each week one pull request merges: four bring a real bug, three are refactorings that change no amount.</p>
          <p className="pg-rule"><b>Guess each week whether the suite goes red, then merge it. A bug should turn it red. A refactoring should not.</b></p>
        </div>

        <PgPredict<Predict>
          question={`The starting suite covers ${coverage(START).line}% of the lines. How many of the four bugs will it catch before they ship?`}
          options={[{ value: "all", label: "All four" }, { value: "two", label: "Two" }, { value: "none", label: "None" }]}
          value={st.predict}
          onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={predictRevealed(st)}
          answer={PREDICT_ANSWER}
          explain={<>It caught {first?.caught ?? 2} and let {first?.escaped ?? 2} through, though every buggy line was covered. Coverage records that a line ran, not that any test checked what it computed. The smoke test runs almost everything and asserts nothing.</>}
        />

        <div className="got-grid">
          <CodePanel st={st} />
          <SuitePanel st={st} dispatch={dispatch} />
        </div>

        <Weeks st={st} dispatch={dispatch} />

        <dl className="pg-stats">
          <div><dt>Bugs caught</dt><dd>{caught} of {caught + escaped}</dd></div>
          <div className={escaped ? "bad" : ""}><dt>Reached customers</dt><dd>{escaped}</dd></div>
          <div className={alarms ? "bad" : ""}><dt>False alarms</dt><dd>{alarms}</dd></div>
          <div className={minutes ? "bad" : ""}><dt>Fixing tests</dt><dd>{minutes} min</dd></div>
          <div><dt>Line coverage</dt><dd>{cov.line}%</dd></div>
        </dl>

        <Result st={st} />
        <History h={st.history} />

        <div className="got-challenges">
          <span className="label">Challenges</span>
          <ul>{challenges(st).map((c) => <li key={c.id} className={c.done ? "done" : ""}>{c.done ? "✓ " : "○ "}{c.text}</li>)}</ul>
        </div>
      </div>

      <PgSources links={[
        { title: "Google Testing Blog: Code Coverage Best Practices", href: "https://testing.googleblog.com/2020/08/code-coverage-best-practices.html" },
        { title: "Martin Fowler: TestCoverage", href: "https://martinfowler.com/bliki/TestCoverage.html" },
        { title: "Stryker's mutation testing (killed and surviving mutants)", href: "https://stryker-mutator.io/docs/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.got { display: grid; gap: 12px; }
.got .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.got-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.got-code { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; min-width: 0; }
.got-code ol { list-style: none; margin: 0; padding: 0; overflow-x: auto; }
.got-line { display: grid; grid-template-columns: 2em minmax(0, 1fr); border-left: 3px solid transparent; transition: background .25s var(--ease); }
.got-line code { background: none; padding: 0 4px; white-space: pre; font-size: .72rem; }
.got-line.run { border-left-color: var(--good); }
.got-line.miss { border-left-color: var(--pain); background: var(--pain-bg); }
.got-line.hot.bug { background: var(--pain-bg); outline: 1px solid var(--pain); }
.got-line.hot.refactor { background: var(--hl); outline: 1px solid var(--accent); }
.got-ln { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); text-align: right; padding-right: 4px; }
.got-meters { display: grid; gap: 4px; }
.got-meter { display: grid; grid-template-columns: 9.5em minmax(0, 1fr) 3em; gap: 6px; align-items: center; }
.got-bar { position: relative; height: 10px; border: 1px solid var(--line); background: var(--bg); }
.got-bar i { position: absolute; inset: 0 auto 0 0; background: var(--ink-2); transition: width .3s var(--ease); }
.got-meter.pass .got-bar i { background: var(--accent); }
.got-bar b { position: absolute; top: -3px; bottom: -3px; width: 2px; background: var(--ink); }
.got-val { font-family: var(--f-code); font-size: .8rem; text-align: right; }
.got-suite { display: grid; gap: 6px; min-width: 0; }
.got-note { margin: 0; font-size: .85rem; }
.got-tests { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.got-tests li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: center; border-left: 3px solid var(--line); background: var(--surface); padding: 4px 6px; transition: border-color .2s var(--ease), background .2s var(--ease); }
.got-tests li.green { border-left-color: var(--good); }
.got-tests li.red { border-left-color: var(--pain); background: var(--pain-bg); }
.got-tests.cand li { border-left-style: dashed; }
.got-tests li > div { display: grid; gap: 2px; min-width: 0; font-size: .88rem; }
.got-tests code { font-size: .68rem; word-break: break-word; }
.got-ledger { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); text-transform: uppercase; letter-spacing: .04em; }
.got-weeks { display: grid; gap: 8px; }
.got-timeline { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; }
.got-timeline li { border: 1px solid var(--line); background: var(--surface); padding: 3px 2px; display: grid; justify-items: center; font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; }
.got-timeline li i { font-style: normal; color: var(--ink-2); font-size: .58rem; }
.got-timeline li.now { border-color: var(--accent); background: var(--hl); }
.got-timeline li.caught, .got-timeline li.clean { border-color: var(--good); background: var(--good-bg); }
.got-timeline li.escaped, .got-timeline li.false-alarm { border-color: var(--pain); background: var(--pain-bg); }
.got-res, .got-next { border: 1px solid var(--line); background: var(--surface); padding: 8px 12px; display: grid; gap: 6px; }
.got-res p, .got-next p { margin: 0; }
.got-res.caught, .got-res.clean { border-color: var(--good); }
.got-res.escaped, .got-res.false-alarm { border-color: var(--pain); background: var(--pain-bg); }
.got-next.bug { border-left: 3px solid var(--pain); }
.got-next.refactor { border-left: 3px solid var(--accent); }
.got-why { font-weight: 600; }
.got-res ul { margin: 0; padding-left: 1.1em; font-size: .88rem; display: grid; gap: 2px; }
.got-res li.red { color: var(--pain); }
.got-hist table { width: 100%; border-collapse: collapse; font-size: .82rem; }
.got-hist th, .got-hist td { border-bottom: 1px solid var(--line); padding: 2px 4px; text-align: right; }
.got-hist th:first-child, .got-hist td:first-child { text-align: left; }
.got-challenges ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.got-challenges li.done { color: var(--good); }
@media (max-width: 760px) { .got-grid { grid-template-columns: 1fr; } .got-meter { grid-template-columns: 7.5em minmax(0, 1fr) 3em; } }
.got.still *, .got.still *::before { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .got-line, .got-tests li, .got-bar i { transition: none; } }
`;
