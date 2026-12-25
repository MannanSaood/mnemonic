"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUGS, CASES, CLOCK_ERROR, LINES, PREDICT_ANSWER, RULES, badNight, init, planFirst, reading, revealed, rulesInCore, step, suite,
  type Action, type How, type Predict, type Side, type State,
} from "./model";

const HOW: Record<How, { mark: string; text: string }> = {
  plain: { mark: "✓", text: "1 ms, plain values" },
  doubles: { mark: "◐", text: "1 ms, with stand-ins" },
  real: { mark: "▣", text: "4 s, real storage" },
  none: { mark: "✗", text: "no time left" },
};
const secs = (ms: number) => (ms % 1000 ? (ms / 1000).toFixed(3) : String(ms / 1000)) + " s";

function Column({ side, st, dispatch }: { side: Side; st: State; dispatch: (a: Action) => void }) {
  const lines = LINES.filter((l) => st.place[l.id] === side);
  const core = side === "core";
  return (
    <section className={"tfc-col " + side} aria-label={core ? "Core, decides" : "Shell, does"}>
      <header><b>{core ? "Core · decides" : "Shell · does"}</b><span className="muted">{core ? "values in, a plan out" : "runs only with real storage"}</span></header>
      {lines.length === 0 && <p className="muted tfc-empty">{core ? "Empty. Click a line to move it here." : "Empty. Something has to do the work."}</p>}
      {lines.map((l) => (
        <button key={l.id} className={"tfc-line" + (l.touches ? " out" : " rule") + (core && l.touches ? " warn" : "")} onClick={() => dispatch({ type: "move", line: l.id })}
          aria-label={`${l.code}, ${l.what}. Move to the ${core ? "shell" : "core"}`}>
          <code>{l.code}</code>
          <span>{l.what} <i aria-hidden="true">{core ? "→" : "←"}</i></span>
        </button>
      ))}
    </section>
  );
}

export default function FunctionalCorePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const k = suite(st.place);
  const start = suite(init().place);
  const night = badNight(st.place);
  const done = revealed(st) && k.doubles.length === 0;

  return (
    <PgFrame title="Split the backup job" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The job</span>
        <p>Every night a job deletes old database backups. It has five rules, and four lines that touch the clock, storage and alerts. All nine sit in one function today, so all of them start in the shell.</p>
        <p className="pg-rule"><b>Click a line to move it to the other side.</b> The build gives this job&apos;s tests 20 seconds. A test with real storage takes 4 seconds and a test in memory takes 1 ms.</p>
      </div>

      <PgPredict<Predict>
        question="There are 13 cases to test. If all five rules move to the core, how long does the whole suite take?"
        options={[{ value: "4", label: "About 4 s" }, { value: "20", label: "About 20 s" }, { value: "56", label: "About 56 s" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={revealed(st)}
        answer={PREDICT_ANSWER}
        explain={<>Your split takes {secs(k.ms)}. The 13 cases run in memory, 1 ms each. One test with real storage is still needed, and it takes nearly all of the time.</>}
      />

      <div className="tfc-cols">
        <Column side="core" st={st} dispatch={dispatch} />
        <Column side="shell" st={st} dispatch={dispatch} />
      </div>
      <p className="tfc-read" aria-live="polite">{reading(st)}</p>

      <dl className="pg-stats">
        <div className={k.untested ? "bad" : ""}><dt>Cases tested</dt><dd>{CASES.length - k.untested} of {CASES.length}</dd></div>
        <div><dt>Time</dt><dd>{secs(k.ms)}</dd></div>
        <div className={k.doubles.length ? "bad" : ""}><dt>Stand-ins in core tests</dt><dd>{k.doubles.length}</dd></div>
        <div className={k.missed.length ? "bad" : ""}><dt>Bugs that get through</dt><dd>{k.missed.length} of {BUGS.length}</dd></div>
      </dl>

      <div className="tfc-two">
        <div>
          <span className="label">The 13 cases</span>
          <ul className="tfc-cases">
            {CASES.map((q, i) => (
              <li key={q.name} className={k.how[i]}><b aria-hidden="true">{HOW[k.how[i]].mark}</b><span>{q.name}</span><i>{HOW[k.how[i]].text}</i></li>
            ))}
          </ul>
        </div>
        <div>
          <span className="label">Six bugs, planted one at a time</span>
          <ul className="tfc-cases">
            {BUGS.map((b) => {
              const hit = k.caught.includes(b.id);
              return <li key={b.id} className={hit ? "plain" : "none"}><b aria-hidden="true">{hit ? "✓" : "✗"}</b><span>{b.what}</span><i>{hit ? "caught" : "ships"}</i></li>;
            })}
          </ul>
          <div className="tfc-night">
            <PgButton onClick={() => dispatch({ type: "night" })}>Run a bad night: the clock is {CLOCK_ERROR} days ahead</PgButton>
            {st.night && (
              <p aria-live="polite" className={night.removed ? "bad" : "good"}>
                <b>{night.removed} of {night.total} backups deleted, then the job stopped.</b>{" "}
                {planFirst(st.place)
                  ? "The whole plan existed before the first delete, so the job saw that it was too big and deleted nothing."
                  : "Deciding and deleting share a loop, so the job found out that it was deleting too much by doing it."}
              </p>
            )}
          </div>
        </div>
      </div>

      {st.moves > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your split</span>
          <p>{rulesInCore(st)} of {RULES.length} rules are in the core. {CASES.length - k.untested} of {CASES.length} cases are tested in {secs(k.ms)}, and {k.missed.length} of {BUGS.length} bugs get through. As one function it was {CASES.length - start.untested} cases in {secs(start.ms)}, and {start.missed.length} bugs.</p>
          <p className="pg-takeaway">{done
            ? "Decisions that take values and return a plan can be tested by the dozen. What is left does the work, and one test shows that it is connected."
            : "A rule is cheap to test once nothing around it touches the outside."}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Gary Bernhardt: Boundaries", href: "https://www.destroyallsoftware.com/talks/boundaries" },
        { title: "Google Testing Blog: Functional Core, Imperative Shell", href: "https://testing.googleblog.com/2025/10/simplify-your-code-functional-core.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tfc-cols, .tfc-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.tfc-col { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 4px; align-content: start; min-height: 180px; }
.tfc-col.core { border: 1px dashed var(--accent); }
.tfc-col header { display: grid; gap: 1px; }
.tfc-empty { padding: 8px 0; }
.tfc-line { display: grid; gap: 1px; text-align: left; border: 1px solid var(--line); border-left: 3px solid var(--accent); background: var(--surface); color: var(--ink); padding: 5px 8px; }
.tfc-line.out { border-left-color: var(--ink-2); }
.tfc-line.warn { border-color: var(--pain); background: var(--pain-bg); }
.tfc-line code { font-size: .78rem; overflow-wrap: anywhere; }
.tfc-line span { display: flex; justify-content: space-between; font-size: .76rem; color: var(--ink-2); }
.tfc-line i { font-style: normal; color: var(--accent); }
.tfc-line:hover { border-color: var(--accent); }
.tfc-read { margin: 0; border-left: 3px solid var(--accent); padding-left: 10px; min-height: 3em; }
.tfc-cases { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 2px; }
.tfc-cases li { display: grid; grid-template-columns: 1.4em minmax(0, 1fr) auto; gap: 6px; align-items: baseline; font-size: .84rem; border-bottom: 1px solid var(--line); padding: 2px 0; }
.tfc-cases i { font-style: normal; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.tfc-cases li.plain b { color: var(--good); }
.tfc-cases li.none b, .tfc-cases li.none i, .tfc-cases li.doubles b { color: var(--pain); }
.tfc-night { display: grid; gap: 6px; justify-items: start; margin-top: 12px; }
.tfc-night p { margin: 0; padding-left: 10px; border-left: 3px solid var(--good); font-size: .92rem; }
.tfc-night p.bad { border-left-color: var(--pain); }
@media (max-width: 760px) { .tfc-cols, .tfc-two { grid-template-columns: 1fr; } .tfc-col { min-height: 0; } }
`;
