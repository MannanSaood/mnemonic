"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHANGES, CHECKS, UNSEEN, found, init, step, total, type Place } from "./model";

const STOPS: { id: Place; name: string; who: string }[] = [
  { id: "build", name: "Producer's build", who: "the author, before it ships" },
  { id: "entrance", name: "Entrance", who: "both teams, the same day" },
  { id: "nightly", name: "Warehouse", who: "the data team, next morning" },
  { id: "report", name: "Report", who: `finance, after ${UNSEEN} days` },
];
const num = (n: number) => n.toLocaleString("en");

export default function Contracts() {
  const { state: s, dispatch } = useModel(step, init);
  const t = total(s), missed = CHANGES.filter((c) => found(s, c.id).place === "report").length;
  const early = CHANGES.filter((c) => found(s, c.id).place === "build").length;
  return (
    <PgFrame title="Four changes from another team" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The payments team changes amounts from euros to cents. The field keeps its name and is still a number. Their build compares names and types. Who finds the change?"
        options={[{ value: "build", label: "The build" }, { value: "load", label: "The load, with an error" }, { value: "report", label: "A reader of the report" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="report"
        explain="25 and 2500 are both numbers. Every check of names and types is content, and the revenue is a hundred times too high." />

      <div className="pg-req">
        <span className="label">Where you check</span>
        <div className="dedc-checks">
          {CHECKS.map((c) => (
            <label key={c.id}><input type="checkbox" checked={s.on.includes(c.id)} onChange={() => dispatch({ type: "toggle", check: c.id })} /><span><b>{STOPS.find((p) => p.id === c.place)!.name}</b>{c.name}</span></label>
          ))}
        </div>
        <label className="dedc-slide"><span><b>{num(s.perDay)}</b> payments a day</span><input type="range" min={1000} max={100000} step={1000} value={s.perDay} onChange={(e) => dispatch({ type: "perDay", value: Number(e.target.value) })} /></label>
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Ship the four changes</PgButton>}
      </div>

      {s.ran && (
        <>
          <ul className="dedc-changes" aria-live="polite">
            {CHANGES.map((c) => {
              const f = found(s, c.id), at = STOPS.findIndex((p) => p.id === f.place);
              return (
                <li key={c.id}>
                  <div className="dedc-what"><b>{c.name}</b><small>{c.does}</small></div>
                  <div className="dedc-track" aria-hidden="true">{STOPS.map((p, i) => <span key={p.id} className={i < at ? "past" : i === at ? (p.id === "report" ? "hit bad" : p.id === "nightly" ? "hit late" : "hit") : ""}>{i === at ? (p.id === "report" ? "✗ " : "■ ") : ""}{p.name}</span>)}</div>
                  <small className={f.wrong ? "dedc-end bad" : "dedc-end"}>{f.place === "report" ? "Not stopped. " : ""}Found by {STOPS[at].who}. {f.wrong ? `${num(f.wrong)} wrong rows.` : f.held ? `${num(f.held)} rows wait, none is wrong.` : "No row was sent."}</small>
                </li>
              );
            })}
          </ul>
          <dl className="pg-stats">
            <div className={t.wrong ? "bad" : ""}><dt>Wrong rows</dt><dd>{num(t.wrong)}</dd></div>
            <div><dt>Rows that wait</dt><dd>{num(t.held)}</dd></div>
            <div><dt>Stopped in the build</dt><dd>{early} of 4</dd></div>
            <div className={missed ? "bad" : ""}><dt>Not stopped</dt><dd>{missed}</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your checks</span>
            <p>{t.wrong === 0
              ? `With ${s.on.length} ${s.on.length === 1 ? "check" : "checks"}, no wrong row reaches a report. ${early ? `${early} of the changes never left the producer's build.` : "All four changes were shipped first, and half a day of rows waits for each."}${t.held > s.perDay / 2 ? " A check in the build would let fewer rows wait." : ""}`
              : `${num(t.wrong)} rows are wrong before anyone knows. ${missed ? `${missed} of the four ${missed === 1 ? "change was" : "changes were"} found by a reader.` : "All were found, a day late."}`}</p>
            <p className="pg-takeaway">Names and types are only half of the agreement. Write down what a value means, and test it where the data is made.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "The Open Data Contract Standard", href: "https://bitol-io.github.io/open-data-contract-standard/latest/" }, { title: "Confluent on schema evolution", href: "https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html" }]} />
      <p className="pg-note">A small simulation. The checks run on the rows that each change produces. How long people need to notice is our assumption.</p>
    </PgFrame>
  );
}

const CSS = `
.pg-req > .pg-btn { justify-self: start; }
.dedc-checks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.dedc-checks label { display: flex; gap: 8px; align-items: start; padding: 7px 9px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; font-size: .88rem; }
.dedc-checks label:has(input:checked) { border-color: var(--accent); }
.dedc-checks input { accent-color: var(--accent); margin-top: 3px; }
.dedc-checks span { display: grid; min-width: 0; }
.dedc-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.dedc-slide input { width: 100%; accent-color: var(--accent); }
.dedc-changes { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 8px; }
.dedc-changes li { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: 4px 12px; margin: 0; padding: 8px 10px; border: 1px solid var(--line); }
.dedc-what { display: grid; align-content: center; }
.dedc-what small, .dedc-end { color: var(--ink-2); font-size: .8rem; }
.dedc-end { grid-column: 2; }
.dedc-end.bad { color: var(--pain); }
.dedc-track { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; }
.dedc-track span { padding: 6px 5px; border: 1px solid var(--line); font-size: .74rem; text-align: center; color: var(--ink-2); min-width: 0; overflow-wrap: anywhere; }
.dedc-track .past { background: var(--surface); border-color: var(--ink-2); }
.dedc-track .hit { background: var(--good-bg); border-color: var(--good); color: var(--ink); font-weight: 600; }
.dedc-track .hit.late, .dedc-track .hit.bad { background: var(--pain-bg); border-color: var(--pain); }
@media (max-width: 640px) { .dedc-checks, .dedc-slide, .dedc-changes li { grid-template-columns: minmax(0, 1fr); } .dedc-end { grid-column: 1; } .dedc-track { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;
