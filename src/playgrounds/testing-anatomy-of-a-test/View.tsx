"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BEHAVIOURS, CI_MINUTES, INFO, LOOK_MINUTES, PREDICT_ANSWER, canRunCi, comparable, init, isRed, pending, predictRevealed, step,
  type Action, type Behaviour, type Line, type Mode, type Predict, type State,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

const SUITES: Record<Mode, { label: string; note: string }> = {
  long: { label: "One long test", note: "Four actions in a row on one invoice. The first failed check ends the test." },
  soft: { label: "Long, keep going", note: "The same test, but a failed check is recorded and the next action still runs." },
  focused: { label: "Four tests", note: "Each test arranges its own invoice, performs one action and checks it." },
};

const WORD: Record<Line["result"], string> = { pass: "✓ pass", fail: "✗ fail", error: "✗ error", "not-run": "never ran" };

function Bugs({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const running = st.ciRuns > 0 && !st.green;
  return (
    <div className="pg-card">
      <span className="label">This merge · {n(st.planted.length, "bug")}</span>
      <ul className="aot-bugs">
        {BEHAVIOURS.map((b) => {
          const on = st.planted.includes(b);
          const fixed = on && !st.open.includes(b);
          return (
            <li key={b}>
              <button className={"aot-bug" + (on ? " on" : "") + (fixed ? " fixed" : "")} aria-pressed={on} disabled={running}
                onClick={() => dispatch({ type: "bug", behaviour: b })}>
                <b>{INFO[b].name}</b>
                <span>{fixed ? "fixed" : on ? INFO[b].bug : "works"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="aot-note">{running ? "Get this merge green, or press Reset." : "Press a behaviour to break it or mend it."}</p>
    </div>
  );
}

function Suite({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const line = (b: Behaviour) => st.report?.find((l) => l.behaviour === b) ?? null;
  const focused = st.mode === "focused";
  return (
    <div className="pg-card">
      <span className="label">{focused ? "invoice tests · 4 tests" : "invoice lifecycle · 1 test"}</span>
      {!focused && <p className="aot-arr"><i>arrange</i><code>invoice = new Invoice($100.00)</code></p>}
      <ol className={"aot-lines" + (focused ? " split" : "")}>
        {BEHAVIOURS.map((b) => {
          const l = line(b);
          const look = st.looks.find((k) => k.behaviour === b);
          return (
            <li key={b} className={l ? l.result : ""}>
              {focused && <p className="aot-name">{INFO[b].testName}</p>}
              <p><i>act</i><code>{INFO[b].act}</code></p>
              <p><i>assert</i><code>{INFO[b].check}</code></p>
              {l && (
                <div className="aot-out">
                  <span className="aot-word">{WORD[l.result]}</span>
                  {l.message && <span>{l.message}</span>}
                  {isRed(l) && !look && <PgButton onClick={() => dispatch({ type: "open", behaviour: b })}>Open the {INFO[b].name.toLowerCase()} code</PgButton>}
                  {look && <span className={look.found ? "aot-found" : "aot-waste"}>{look.found ? "Bug found and fixed." : `This is damage from an earlier step. ${LOOK_MINUTES} minutes gone.`}</span>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function status(st: State): string {
  if (!st.report) return `${SUITES[st.mode].note} Run CI to see what it reports.`;
  if (st.green) return st.planted.length ? `Green after ${n(st.ciRuns, "CI run")}.` : "Green. Nothing was broken.";
  const skipped = st.report.filter((l) => l.result === "not-run").length;
  const left = pending(st).length;
  const reds = st.report.filter(isRed).length;
  const head = `${n(reds, "failure")} reported.`;
  const gap = skipped ? ` ${n(skipped, "check")} after it never ran, so the report says nothing about ${skipped === 1 ? "it" : "them"}.` : "";
  return left ? `${head}${gap} Open the code the report names.` : `${head}${gap} Run CI again.`;
}

function Outcome({ st }: { st: State }) {
  const rows = comparable(st);
  const last = st.history[st.history.length - 1];
  if (!last) return null;
  const long = rows.find((r) => r.mode === "long");
  const foc = rows.find((r) => r.mode === "focused");
  const soft = rows.find((r) => r.mode === "soft");
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your merge, by your numbers</span>
      <table className="aot-table">
        <thead><tr><th>Suite</th><th>CI runs</th><th>Hidden at first</th><th>Wrong places</th><th>Minutes</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.mode}><td>{SUITES[r.mode].label}</td><td>{r.ciRuns}</td><td>{r.hiddenFirst}</td><td>{r.wasted}</td><td>{r.minutes}</td></tr>)}
        </tbody>
      </table>
      {long && foc && last.shipped > 1 ? (
        <p className="pg-takeaway">With {n(last.shipped, "bug")} in the merge, the long test needed {n(long.ciRuns, "CI run")} because it hid {n(long.hiddenFirst, "bug")} behind the first one. The four tests named all {last.shipped} in one run and were green after {foc.ciRuns}.{soft && soft.wasted ? ` Carrying on after a failure sent you to ${n(soft.wasted, "place")} where nothing was wrong.` : ""} One action per test keeps every red test about one behaviour.</p>
      ) : last.shipped < 2 ? (
        <p className="pg-takeaway">With {n(last.shipped, "bug")} there is little to hide. Ship two or more and compare the suites.</p>
      ) : (
        <p className="pg-takeaway">{SUITES[last.mode].label}: {n(last.ciRuns, "CI run")}, {last.minutes} minutes. Now ship the same {n(last.shipped, "bug")} with {last.mode === "focused" ? "one long test" : "the four tests"}.</p>
      )}
    </div>
  );
}

export default function AnatomyPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  return (
    <PgFrame title="Get the merge green" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={"aot" + (reduced ? " still" : "")}>
        <div className="pg-req">
          <span className="label">The setup</span>
          <p>A merge to the invoicing service breaks three behaviours, marked below. You know that; the team only sees what the test report says. Run CI, open the code it names, and run CI again until it is green.</p>
        </div>
        <PgPredict<Predict>
          question="Three bugs, one long test. How many CI runs until it is green?"
          options={[{ value: "2", label: "2 runs" }, { value: "3", label: "3 runs" }, { value: "4", label: "4 runs" }]}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={predictRevealed(st)} answer={PREDICT_ANSWER}
          explain="Each red run shows one bug, because the test stops there. Three bugs take three red runs, then a green one."
        />
        <PgChoice<Mode> label="Which suite" value={st.mode} onChange={(m) => dispatch({ type: "mode", mode: m })}
          options={(Object.keys(SUITES) as Mode[]).map((m) => ({ value: m, label: SUITES[m].label, note: SUITES[m].note }))} />
        <div className="pg-grid">
          <Bugs st={st} dispatch={dispatch} />
          <Suite st={st} dispatch={dispatch} />
        </div>
        <p className="aot-status" aria-live="polite">{status(st)}</p>
        <div className="pg-actions">
          {st.green
            ? <PgButton primary onClick={() => dispatch({ type: "again" })}>Ship this merge again</PgButton>
            : <PgButton primary disabled={!canRunCi(st)} onClick={() => dispatch({ type: "ci" })}>Run CI ({CI_MINUTES} min)</PgButton>}
          {!st.green && st.ciRuns > 0 && <PgButton onClick={() => dispatch({ type: "finish" })}>Finish for me</PgButton>}
        </div>
        <dl className="pg-stats">
          <div><dt>CI runs</dt><dd>{st.ciRuns}</dd></div>
          <div className={st.open.length ? "bad" : ""}><dt>Bugs left</dt><dd>{st.open.length}</dd></div>
          <div className={st.wasted ? "bad" : ""}><dt>Wrong places</dt><dd>{st.wasted}</dd></div>
          <div><dt>Time spent</dt><dd>{st.ciRuns * CI_MINUTES + st.wasted * LOOK_MINUTES} min</dd></div>
        </dl>
        <Outcome st={st} />
        <p className="aot-note">The tests really run against the code above. The {CI_MINUTES} minutes per CI run and {LOOK_MINUTES} minutes per wrong place are example figures.</p>
      </div>
      <PgSources links={SOURCES.map(([title, href]) => ({ title, href }))} />
    </PgFrame>
  );
}

const SOURCES = [
  ["xUnit Patterns: Assertion Roulette and the eager test", "http://xunitpatterns.com/Assertion%20Roulette.html"],
  ["pytest: Anatomy of a test", "https://docs.pytest.org/en/stable/explanation/anatomy.html"],
];

const CSS = `
.aot { display: grid; gap: 12px; }
.aot-bugs, .aot-lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.aot-bug { width: 100%; text-align: left; display: grid; gap: 1px; padding: 6px 9px; border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); font-size: .88rem; }
.aot-bug span { font-size: .82rem; color: var(--ink-2); }
.aot-bug.on { border-left-color: var(--pain); background: var(--pain-bg); }
.aot-bug.fixed { border-left-color: var(--good); background: var(--good-bg); }
.aot-bug:disabled { cursor: default; }
.aot-note { margin: 0; font-size: .85rem; color: var(--ink-2); }
.aot-arr, .aot-lines p { margin: 0; display: grid; grid-template-columns: 4.6em minmax(0, 1fr); align-items: baseline; font-size: .84rem; }
.aot-lines p.aot-name { display: block; font-weight: 600; }
.aot-arr i, .aot-lines i { font-style: normal; font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
.aot code { font-size: .74rem; overflow-wrap: anywhere; }
.aot-lines { gap: 0; border: 1px solid var(--line); background: var(--surface); }
.aot-lines li { border-left: 3px solid var(--line); padding: 6px 8px; display: grid; gap: 3px; transition: background .25s var(--ease), border-color .25s var(--ease); }
.aot-lines.split { gap: 8px; border: 0; background: none; }
.aot-lines.split li { border: 1px solid var(--line); border-left-width: 3px; background: var(--surface); }
.aot-lines li.pass { border-left-color: var(--good); }
.aot-lines li.fail, .aot-lines li.error { border-left-color: var(--pain); background: var(--pain-bg); }
.aot-lines li.not-run { border-left-style: dashed; background: repeating-linear-gradient(135deg, transparent 0 6px, var(--line) 6px 7px); }
.aot-lines li.not-run code { opacity: .6; }
.aot-out { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-size: .85rem; }
.aot-word { font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; background: var(--surface); padding: 0 4px; }
.aot-found { color: var(--good); font-weight: 600; }
.aot-waste { color: var(--pain); font-weight: 600; }
.aot-status { margin: 0; font-weight: 600; }
.aot-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.aot-table th, .aot-table td { border-bottom: 1px solid var(--line); padding: 3px 4px; text-align: right; }
.aot-table th:first-child, .aot-table td:first-child { text-align: left; }
@media (max-width: 760px) { .aot .pg-grid { grid-template-columns: 1fr; } .aot .pg-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.aot.still * { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .aot-lines li { transition: none; } }
`;
