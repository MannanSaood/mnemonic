"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUGS, GOAL_SECONDS, PREDICT_ANSWER, SUITE, best, hint, init, memoryRun, predictRevealed, same, step, why, wins,
  type Config, type Engine, type Isolation, type Predict, type Verdict,
} from "./model";

const ISOLATION: Record<Isolation, { label: string; note: string }> = {
  none: { label: "Nothing", note: "Every test leaves its rows in the tables." },
  rollback: { label: "Roll back", note: "The test and the service share one transaction, and it is undone at the end." },
  clean: { label: "Empty the tables", note: "Each test deletes all rows first. The service commits on its own connections." },
  schema: { label: "One schema per worker", note: "Each worker has its own copy of the tables, and each test empties that copy first." },
};
const MARK: Record<Verdict, { sign: string; text: string }> = {
  caught: { sign: "✓", text: "Bug caught" },
  missed: { sign: "–", text: "Bug missed" },
  noise: { sign: "✗", text: "False alarm" },
};
const engineName = (c: Config) => (c.engine === "memory" ? "SQLite in memory" : "Postgres");
const nameOf = (c: Config) => (c.engine === "memory" ? engineName(c) : `Postgres, ${ISOLATION[c.isolation].label.toLowerCase()}`) + (c.workers === 4 ? ", 4 workers" : "");
const alarms = (k: number) => `${k} false alarm${k === 1 ? "" : "s"}`;

export default function DatabaseTestsPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const { cfg, last } = st;
  const top = best(st), memory = memoryRun(st);
  return (
    <PgFrame title="Which database, and who cleans up?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={"tdb" + (reduced ? " still" : "")}>
        <div className="pg-req">
          <span className="label">The setup</span>
          <p>Production runs on Postgres. A refund service has five tests, and somebody has put five bugs into it, one for each test. Choose where the tests run and how they are kept apart. Each test runs twice, once on the correct code and once with its bug in.</p>
        </div>
        <PgPredict<Predict>
          question="The tests run against SQLite in memory, with its default settings. How many of the five bugs turn a test red?"
          options={[{ value: "none", label: "None" }, { value: "two", label: "Two" }, { value: "all", label: "All five" }]}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={predictRevealed(st)} answer={PREDICT_ANSWER}
          explain="Each of these bugs is something Postgres refuses or something two connections do to each other. The stand-in has loose rules and one connection, so it accepts all five."
        />
        <div className="tdb-set">
          <div><span className="label">Database</span>
            <PgChoice<Engine> label="Database" value={cfg.engine} options={[{ value: "memory", label: "SQLite in memory" }, { value: "postgres", label: "Postgres" }]} onChange={(v) => dispatch({ type: "engine", value: v })} />
          </div>
          {cfg.engine === "postgres" ? (
            <div><span className="label">Between tests</span>
              <PgChoice<Isolation> label="Between tests" value={cfg.isolation} options={(Object.keys(ISOLATION) as Isolation[]).map((i) => ({ value: i, label: ISOLATION[i].label }))} onChange={(v) => dispatch({ type: "isolation", value: v })} />
              <p className="tdb-note">{ISOLATION[cfg.isolation].note}</p>
            </div>
          ) : <p className="tdb-note">Every test gets a new, empty database, so there is nothing to clean.</p>}
          <div><span className="label">Tests at the same time</span>
            <PgChoice label="Tests at the same time" value={String(cfg.workers)} options={[{ value: "1", label: "1 worker" }, { value: "4", label: "4 workers" }]} onChange={(v) => dispatch({ type: "workers", value: v === "4" ? 4 : 1 })} />
          </div>
          <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={!!last}>Run the tests</PgButton>
        </div>
        <ul className="tdb-lines" aria-live="polite">
          {BUGS.map((b) => {
            const l = last?.lines.find((x) => x.id === b.id);
            return (
              <li key={b.id} className={l ? l.verdict : ""}>
                <b className="tdb-mark">{l ? <><span aria-hidden="true">{MARK[l.verdict].sign}</span> {MARK[l.verdict].text}</> : "Not run"}</b>
                <span className="tdb-test">Test: {b.test}</span>
                <span className="tdb-bug">Bug: {b.bug}</span>
                {l && <span className="tdb-why">{why(l, last!.cfg)}</span>}
              </li>
            );
          })}
        </ul>
        {top && (
          <div className="pg-result" aria-live="polite">
            <span className="label">What this setup tells you</span>
            {last ? <p>{last.caught} of {BUGS.length} bugs caught, {alarms(last.noise)}, {last.seconds} s for {SUITE.toLocaleString("en-US")} tests. {hint(last)}</p> : <p>Setup changed. Run the tests again.</p>}
            {st.history.length > 1 && (
              <table className="tdb-table">
                <thead><tr><th>Setup</th><th>Caught</th><th>False</th><th>Time</th></tr></thead>
                <tbody>{st.history.map((r) => <tr key={nameOf(r.cfg)} className={r === top ? "best" : ""}><td>{nameOf(r.cfg)}</td><td>{r.caught}</td><td>{r.noise}</td><td>{r.seconds} s</td></tr>)}</tbody>
              </table>
            )}
            {memory && !same(top.cfg, memory.cfg) && (
              <p className="pg-takeaway">The stand-in was green with {memory.missed} bugs in the code. Your best setup ({nameOf(top.cfg)}) caught {top.caught} in {top.seconds} s, with {alarms(top.noise)}. Test against the database you run, and choose how to keep tests apart by asking which bugs that choice can no longer show you.</p>
            )}
          </div>
        )}
        <p>{st.history.some(wins) ? "✓ " : "○ "}Challenge: catch all five with no false alarm, in under {GOAL_SECONDS} seconds.</p>
        <p className="tdb-note">The times are example figures. SQLite can check foreign keys and column types if you ask it to. The model uses its defaults. SQLite has no FOR UPDATE, so the correct code skips the row lock there.</p>
      </div>
      <PgSources links={[
        { title: "The Hazards of Transactional Test Isolation", href: "https://spin.atomicobject.com/transactional-test-isolation-problems/" },
        { title: "Testcontainers: Replace H2 with a real database", href: "https://testcontainers.com/guides/replace-h2-with-real-database-for-testing" },
        { title: "SQLite: Quirks, Caveats, and Gotchas", href: "https://www.sqlite.org/quirks.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tdb { display: grid; gap: 12px; }
.tdb p { margin: 0; }
.tdb-set { display: grid; gap: 10px; justify-items: start; border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; }
.tdb-set > div { display: grid; gap: 4px; justify-items: start; }
.tdb-lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.tdb-lines li { display: grid; grid-template-columns: 8em minmax(0, 1fr); gap: 1px 10px; border: 1px solid var(--line); border-left-width: 3px; background: var(--surface); padding: 6px 10px; font-size: .88rem; transition: border-color .2s var(--ease); }
.tdb-lines li > span { grid-column: 2; }
.tdb-mark { grid-row: 1 / span 3; color: var(--ink-2); }
.tdb-bug { color: var(--ink-2); }
.tdb-why { font-size: .84rem; }
.tdb-lines li.caught { border-left-color: var(--good); }
.tdb-lines li.caught .tdb-mark { color: var(--good); }
.tdb-lines li.missed { border-left-color: var(--pain); }
.tdb-lines li.missed .tdb-mark, .tdb-lines li.noise .tdb-mark { color: var(--pain); }
.tdb-lines li.noise { border-left-color: var(--pain); background: var(--pain-bg); }
.tdb-note { font-size: .85rem; color: var(--ink-2); }
.tdb-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.tdb-table th, .tdb-table td { border-bottom: 1px solid var(--line); padding: 3px 4px; text-align: right; }
.tdb-table th:first-child, .tdb-table td:first-child { text-align: left; }
.tdb-table tr.best td { font-weight: 700; color: var(--good); }
@media (max-width: 520px) { .tdb-lines li { grid-template-columns: minmax(0, 1fr); } .tdb-lines li > span { grid-column: 1; } .tdb-mark { grid-row: auto; } }
.tdb.still * { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .tdb-lines li { transition: none; } }
`;
