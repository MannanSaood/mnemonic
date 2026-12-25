"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BANK, HANDOVERS, MORNINGS, MORNING_IDS, STAGES, WRONG_GUESS, init, minutes, rowsAt, step, summary, total, type Stage } from "./model";

export default function DataLifecycle() {
  const { state: s, dispatch } = useModel(step, init);
  const m = MORNINGS[s.morning], report = total(rowsAt(s.morning, 4)), line = summary(s);
  const rows = s.open === null ? null : rowsAt(s.morning, s.open);
  return (
    <PgFrame title="Follow a wrong number back" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The revenue report is wrong, and every job shows a green tick. Where did the number most likely go wrong?"
        options={[{ value: "tool", label: "In the report tool" }, { value: "job", label: "Inside a job that hides its error" }, { value: "join", label: "Where one team hands data to another" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })}
        revealed={line !== null} answer="join"
        explain="Each job did what it was built to do. What had changed was something that one team knew and the next one did not." />

      <div className="pg-req">
        <PgChoice label="Which morning" value={s.morning} options={MORNING_IDS.map((id) => ({ value: id, label: (s.solved[id] ? "✓ " : "") + MORNINGS[id].label }))} onChange={(value) => dispatch({ type: "morning", value })} />
        <p>The report says <b className="detl-bad">€{report}</b>. The bank received <b>€{BANK}</b>.</p>
        <span className="label">Open a stage to see its rows. Each look takes time.</span>
        <ol className="detl-stages">
          {STAGES.map((x, i) => {
            const t = total(rowsAt(s.morning, i as Stage)), seen = s.seen.includes(i as Stage) || (s.found && s.open === i);
            return (
              <li key={x.name}>
                <button className={"detl-stage" + (s.open === i ? " open" : "")} aria-pressed={s.open === i} onClick={() => dispatch({ type: "look", stage: i as Stage })}>
                  <b>{x.name}</b><span>{x.team}</span>
                  <em>{seen ? `€${t}` : `look: ${x.minutes} min`}</em>
                  <i>✓ job ok</i>
                </button>
              </li>
            );
          })}
        </ol>
        {rows && s.open !== null && (
          <div className="detl-rows" aria-live="polite">
            <p className="muted">{STAGES[s.open].name}: {STAGES[s.open].does.toLowerCase()}. {rows.length} rows, €{total(rows)} in all.</p>
            <ul>{rows.map((r, i) => <li key={r.id + i} className={s.found && r.odd ? "odd" : ""}><code>{r.id}</code><code>€{r.euros}</code><span>{r.note}</span></li>)}</ul>
          </div>
        )}
      </div>

      <div className="pg-req">
        <span className="label">Which hand-over is at fault? A wrong answer costs {WRONG_GUESS} minutes.</span>
        <div className="pg-actions">
          {HANDOVERS.map((h, i) => {
            const miss = s.misses.includes(i), hit = s.found && m.fault === i;
            return <button key={h} className={"pg-btn" + (miss ? " detl-miss" : hit ? " detl-hit" : "")} disabled={s.found || miss} onClick={() => dispatch({ type: "blame", handover: i })}>{hit ? "✓ " : miss ? "✕ " : ""}{h}</button>;
          })}
        </div>
        <p className="muted" aria-live="polite">Time used this morning: {minutes(s)} min.{s.misses.length > 0 && !s.found && " Both sides of that hand-over agree. Compare the rows on another one."}</p>
        {s.found && <p aria-live="polite"><b>Found.</b> {m.cause} {m.known}</p>}
      </div>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your mornings</span>
          <p>{line}</p>
          <p className="pg-takeaway">A tick says that a job ended. It says nothing about what the rows mean. Know who reads your table, and tell them before you change it.</p>
        </div>
      )}
      <PgSources links={[{ title: "Fundamentals of Data Engineering", href: "https://www.oreilly.com/library/view/fundamentals-of-data/9781098108298/" }]} />
      <p className="pg-note">A small simulation. The minutes are our own round numbers.</p>
    </PgFrame>
  );
}

const CSS = `
.detl-bad { color: var(--pain); }
.detl-stages { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.detl-stage { width: 100%; border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 2px; text-align: left; }
.detl-stage.open { border-color: var(--accent); outline: 1px solid var(--accent); }
.detl-stage span { font-size: .78rem; color: var(--ink-2); }
.detl-stage em { font-family: var(--f-code); font-style: normal; font-size: .82rem; }
.detl-stage i { font-family: var(--f-code); font-style: normal; font-size: .64rem; color: var(--good); }
.detl-rows { display: grid; gap: 4px; }
.detl-rows ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.detl-rows li { display: grid; grid-template-columns: 4em 4em minmax(0, 1fr); gap: 8px; padding: 3px 8px; background: var(--surface); border-left: 3px solid var(--line); font-size: .86rem; }
.detl-rows li.odd { border-left-color: var(--pain); background: var(--pain-bg); }
.detl-rows code { background: none; padding: 0; font-size: .78rem; }
.pg-btn.detl-miss { border-color: var(--pain); color: var(--pain); }
.pg-btn.detl-hit { border-color: var(--good); color: var(--good); opacity: 1; }
@media (max-width: 640px) { .detl-stages { grid-template-columns: minmax(0, 1fr); } .detl-stage { grid-template-columns: 4.5em minmax(0, 1fr) auto; align-items: baseline; } .detl-stage i { grid-column: 2 / -1; } }
`;
