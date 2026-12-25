"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PLACES, PROMISE, gone, holds, init, result, step, type Design } from "./model";

const DESIGN: Record<Design, string> = { copies: "Names in every copy", home: "One home for names", key: "One key for each person" };
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export default function Forgetting() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  return (
    <PgFrame title="Ana wants to be forgotten" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Every event in the shop carries the customer's name. Ana asks to be deleted, and someone deletes her row from the customers table. In how many of the eight places below can her name still be read?"
        options={[{ value: "0", label: "None" }, { value: "2", label: "One or two" }, { value: "7", label: "All seven others" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="7"
        explain="Each place got its own copy, and none of them hears about the deletion. The newsletter will write to her again." />

      {s.ran && (
        <div className="pg-req">
          <span className="label">The design</span>
          <PgChoice<Design> label="The design" value={s.design} options={(Object.keys(DESIGN) as Design[]).map((value) => ({ value, label: DESIGN[value] }))} onChange={(value) => dispatch({ type: "design", value })} />
          <label className="defo-slide"><span>Backups are kept <b>{days(s.backupDays)}</b></span><input type="range" min={5} max={120} step={5} value={s.backupDays} onChange={(e) => dispatch({ type: "backupDays", value: Number(e.target.value) })} /></label>
          {s.design === "copies" && <label className="defo-slide"><span>Old snapshots are kept <b>{days(s.snapshotDays)}</b></span><input type="range" min={1} max={60} value={s.snapshotDays} onChange={(e) => dispatch({ type: "snapshotDays", value: Number(e.target.value) })} /></label>}
          <label className="defo-slide"><span><b>{s.people}</b> {s.people === 1 ? "person asks" : "people ask"} each month</span><input type="range" min={1} max={100} value={s.people} onChange={(e) => dispatch({ type: "people", value: Number(e.target.value) })} /></label>
        </div>
      )}

      <ul className="defo-places" aria-label="The eight places">
        {PLACES.map((p) => {
          const has = holds(s.design, p.id), day = gone(s, p.id), open = has && day === null;
          return (
            <li key={p.id} className={open ? "open" : has ? "done" : "none"}>
              <b>{p.name}</b>
              <span className="defo-name">{has ? "Ana Ruiz" : s.design === "key" ? "x7#q…" : "4711"}</span>
              <small>{open ? (s.ran ? `To do: ${p.how}` : "has her name") : has ? (day! > 1 ? `gone on day ${day}` : "gone on day 1") : s.design === "key" ? "encrypted, no use without the key" : "only ever had the number"}</small>
              {s.ran && open && <button type="button" onClick={() => dispatch({ type: "clear", place: p.id })}>Do it<span className="defo-sr"> for {p.name}</span></button>}
            </li>
          );
        })}
      </ul>
      <div className="pg-actions">
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Delete her from the customers table</PgButton>}
        {s.ran && r.left.length > 0 && <PgButton onClick={() => dispatch({ type: "all" })}>Do all {r.left.length} that are left</PgButton>}
      </div>

      {s.ran && (
        <>
          <dl className="pg-stats" aria-live="polite">
            <div className={r.left.length ? "bad" : ""}><dt>Places with her name</dt><dd>{r.left.length}</dd></div>
            <div className={r.inTime ? "" : "bad"}><dt>Last copy gone</dt><dd>{r.last === null ? "never" : `day ${r.last}`}</dd></div>
            <div><dt>Work for one person</dt><dd>{r.minutes} min</dd></div>
            <div className={r.hours > 8 ? "bad" : ""}><dt>Work each month</dt><dd>{r.hours} h</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your answer to Ana</span>
            <p>{r.last === null ? `“We have deleted your data” would not be true. Her name can still be read in ${r.left.length} ${r.left.length === 1 ? "place" : "places"}.`
              : r.inTime ? `All of it is gone within ${days(r.last - 1 || 1)}, so you can promise ${PROMISE} days. For ${s.people} ${s.people === 1 ? "person" : "people"} a month this is ${r.hours} hours of work.${s.design === "copies" ? " Would another design make it less?" : ""}`
                : `The last copy is gone on day ${r.last}, later than the ${PROMISE} days you promised. ${s.design === "copies" && s.snapshotDays > PROMISE && s.snapshotDays >= s.backupDays ? "Old snapshots are kept too long." : "Keep backups for a shorter time, or use a key for each person."}`}</p>
            <p className="pg-takeaway">Decide on the first day where names may be. Keep them in one home, and keep a list of every place that needs a copy.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "The right to erasure, article 17 of the GDPR", href: "https://gdpr-info.eu/art-17-gdpr/" }]} />
      <p className="pg-note">A small simulation, and no legal advice. The {PROMISE} days are our promise in this example, and the minutes are our assumption. The keys are kept out of the backups.</p>
    </PgFrame>
  );
}

const CSS = `
.pg-req > .pg-choice { justify-self: start; }
.defo-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.defo-slide input { width: 100%; accent-color: var(--accent); }
.defo-places { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.defo-places li { display: grid; gap: 4px; align-content: start; margin: 0; padding: 9px 10px; border: 1px solid var(--line); border-top: 3px solid var(--line); min-width: 0; font-size: .88rem; }
.defo-places .open { border-top-color: var(--pain); }
.defo-places .done { border-top-color: var(--good); }
.defo-name { justify-self: start; padding: 2px 7px; font-family: var(--f-code); font-size: .8rem; background: var(--surface); color: var(--ink-2); transition: background-color .25s; }
.defo-places .open .defo-name { background: var(--pain-bg); color: var(--ink); }
.defo-places .done .defo-name { background: var(--good-bg); text-decoration: line-through; }
.defo-places small { color: var(--ink-2); font-size: .77rem; }
.defo-places button { justify-self: start; padding: 5px 11px; border: 1px solid var(--accent); background: var(--bg); color: var(--ink); font: inherit; font-size: .82rem; cursor: pointer; }
.defo-places button:hover { background: var(--accent); color: var(--accent-ink); }
.defo-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (max-width: 760px) { .defo-places { grid-template-columns: repeat(2, minmax(0, 1fr)); } .defo-slide { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .defo-name { transition: none; } }
`;
