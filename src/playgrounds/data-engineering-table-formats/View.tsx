"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { EUROS, TRUE_TOTALS, current, init, label, step, total, type Job, type Mode } from "./model";

const JOBS: { id: Job; name: string; does: string }[] = [
  { id: "load", name: "Load", does: "adds file d with €120" },
  { id: "fix", name: "Correction", does: "replaces b (€200) by b2 (€180)" },
];

export default function TableFormats() {
  const { state: s, dispatch } = useModel(step, () => init());
  const folder = s.mode === "folder", both = s.at.load === 2 && s.at.fix === 2;
  const seen = s.look && s.snaps.some((x) => x.id === s.look) ? s.look : current(s).id, sum = total(s, seen);
  const live = folder ? s.disk : s.snaps.find((x) => x.id === seen)!.files;
  const lost = both && !folder && (s.mode === "last") && total(s) !== 550;
  const odd = sum !== null && !TRUE_TOTALS.includes(sum);
  return (
    <PgFrame title="Two jobs, one table" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Two jobs look at version 1 of a table. The load finishes first and makes version 2. Then the correction wants to finish. What should happen?"
        options={[{ value: "over", label: "It replaces version 2 by its own" }, { value: "no", label: "It is refused and tries again" }, { value: "wait", label: "It was locked out from the start" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.refused > 0 || s.wrong || both} answer="no"
        explain="Its list was made from version 1 and does not know the new file. It looks again, adds its change to version 2, and makes version 3." />

      <div className="pg-req">
        <span className="label">What the table is</span>
        <PgChoice<Mode> label="What the table is" value={s.mode} options={[{ value: "swap", label: "a list, swapped if unchanged" }, { value: "last", label: "a list, the last one wins" }, { value: "folder", label: "all files in the folder" }]} onChange={(value) => dispatch({ type: "mode", value })} />
        <div className="detf-jobs">
          {JOBS.map((j) => (
            <div key={j.id}>
              <b>{j.name}</b><small>{j.does}</small>
              <PgButton primary={s.at[j.id] < 2} disabled={s.at[j.id] === 2} onClick={() => dispatch({ type: "next", job: j.id })}>{label(s, j.id)}</PgButton>
            </div>
          ))}
        </div>
      </div>

      <div className="detf-table">
        <div>
          <span className="label">On the disk</span>
          <ul className="detf-files">{s.disk.map((f) => <li key={f} className={live.includes(f) ? "in" : ""}>{f}<small>€{EUROS[f]}</small></li>)}</ul>
          <p className="muted">{folder ? "Every file here counts." : "Filled files are in the version that the query reads."}</p>
        </div>
        {!folder && (
          <div>
            <span className="label">Versions, the current one last</span>
            <div className="detf-snaps">{s.snaps.map((x) => <button key={x.id} aria-pressed={x.id === seen} onClick={() => dispatch({ type: "look", id: x.id })}>{x.id}: {x.files.join(" ")}{x.id === current(s).id ? " ←" : ""}</button>)}</div>
            <p className="muted">Click a version to read it.</p>
          </div>
        )}
      </div>
      <div className={"detf-query" + (sum === null || odd || lost ? " bad" : "")} aria-live="polite">
        <span>A query that starts now{!folder && seen !== current(s).id ? `, on version ${seen},` : ""}</span>
        <b>{sum === null ? "fails: a file is gone" : `€${sum}`}</b>
        <small>{sum === null ? "The list names a file that is no longer on the disk." : odd ? "This total was never true." : lost ? "€120 from the load are gone." : "A complete state."}</small>
      </div>
      {!folder && <div className="pg-actions"><PgButton disabled={s.snaps.length < 2} onClick={() => dispatch({ type: "expire" })}>Expire old versions</PgButton><PgButton disabled={!s.disk.includes("b")} onClick={() => dispatch({ type: "hand" })}>Delete file b by hand</PgButton></div>}
      {s.log.length > 0 && <ol className="detf-log" aria-live="polite">{s.log.map((l, i) => <li key={s.log.length - i}>{l}</li>)}</ol>}

      {(both || s.wrong || sum === null) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your order of steps</span>
          <p>{sum === null ? "The file looked old, and a version still needs it. Only the lists know which files are in use."
            : folder ? `${s.wrong ? "On the way a query could read a total that was never true" : "You were lucky with the order"}. ${both ? "At the end the folder is right." : "Go on, or start again."}`
              : lost ? "Both jobs say that they are done, and one of the two changes is not in the table."
                : `Both changes are in the table, after ${s.refused === 0 ? "no refused commit" : s.refused === 1 ? "one refused commit" : `${s.refused} refused commits`}. Every query on the way saw a complete state.`}</p>
          <p className="pg-takeaway">Write next to what is there, then move one pointer, and only if it has not moved since you looked.</p>
        </div>
      )}
      <PgSources links={[{ title: "The Iceberg table specification", href: "https://iceberg.apache.org/spec/" }]} />
      <p className="pg-note">A small simulation with files of one letter. Real formats keep statistics for each file and check more kinds of conflict.</p>
    </PgFrame>
  );
}

const CSS = `
.pg-req > .pg-choice { justify-self: start; }
.detf-jobs, .detf-table { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.detf-jobs > div { display: grid; gap: 4px; justify-items: start; align-content: start; }
.detf-table > div { border: 1px solid var(--line); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.detf-files { list-style: none; margin: 0 !important; padding: 0 !important; display: flex; flex-wrap: wrap; gap: 6px; }
.detf-files li { display: grid; justify-items: center; min-width: 52px; margin: 0; padding: 4px 8px; border: 1px dashed var(--ink-2); font-family: var(--f-code); color: var(--ink-2); }
.detf-files li.in { border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); }
.detf-files small { font-size: .68rem; }
.detf-snaps { display: grid; gap: 4px; }
.detf-snaps button { text-align: left; padding: 5px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .8rem; cursor: pointer; overflow-wrap: anywhere; }
.detf-snaps button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.detf-query { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; padding: 8px 12px; border: 1px solid var(--line); border-left: 3px solid var(--good); }
.detf-query b { font-family: var(--f-code); font-size: 1.1rem; }
.detf-query.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.detf-log { margin: 0 !important; padding-left: 1.3em !important; font-size: .88rem; list-style: "– "; display: grid; gap: 2px; }
@media (max-width: 640px) { .detf-table { grid-template-columns: minmax(0, 1fr); } }
`;
