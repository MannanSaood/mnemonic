"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ALERTS, BEFORE, CUSTOMERS_TELL, FREE_HOURS, INCIDENT_HOURS, NEEDED, NUMB, QUICK, REPAIR, TOTAL,
  init, isNight, live, misplaced, step,
  type Route, type State, type Week,
} from "./model";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ROUTES: { value: Route; label: string }[] = [{ value: "page", label: "Page" }, { value: "ticket", label: "Ticket" }, { value: "delete", label: "Delete" }];
const clock = (t: number) => `${DAYS[Math.floor(t / 24)]} ${String(Math.floor(t % 24)).padStart(2, "0")}:${String(Math.round((t % 1) * 60)).padStart(2, "0")}`;

function Strip({ marks, label }: { marks: { t: number; tone: string }[]; label: string }) {
  return (
    <span className="ocs-strip" role="img" aria-label={label}>
      {DAYS.map((d, i) => <i key={d} className="night" style={{ left: `${((i * 24 - 2) / 168) * 100}%`, width: `${(9 / 168) * 100}%` }} />)}
      {marks.map((m, i) => <b key={i} className={m.tone} style={{ left: `${(m.t / 168) * 100}%` }} title={clock(m.t)} />)}
    </span>
  );
}

const hours = (n: number) => `${Math.abs(n)} ${Math.abs(n) === 1 ? "hour" : "hours"}`;

function takeaway(st: State, w: Week): string {
  const real = ALERTS.filter((a) => a.need === "now");
  if (real.some((a) => st.routes[a.id] !== "page")) return `A quiet pager is no use if it is silent about customers. Without a page, they had to tell you themselves after ${CUSTOMERS_TELL} minutes.`;
  if (w.missed.length) return `${w.missed.join(" ")} It did not need a page at night, but it did need a person. That is what tickets are for.`;
  if (w.quiet === 0 && misplaced(st.routes).length === 0) return `The pager now rings ${w.pages} times, and every time someone is needed. The person on call is still on call for all 168 hours. What changed is what the hours are made of: the real pages are answered at once and there is time to remove their causes.`;
  if (w.quiet === 0) return "The pager is clean. Some alerts still make tickets that need nothing. They cost less than a page, and closing them teaches people to close tickets unread.";
  return `${w.quiet} of ${w.pages} pages needed nobody right away. Each one costs little. Together they teach whoever is on call that a page can wait, so the real one waits too${st.people > 4 ? ". More people share the nights, but every one of them learns the same lesson" : ""}.`;
}

export default function OnCallPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const w = live(st.routes);
  const marks = ALERTS.filter((a) => st.routes[a.id] === "page").flatMap((a) => a.fired.map((t) => ({ t, tone: !st.started ? "" : a.need === "now" ? "real" : "noise" })));
  const nightsPer = (n: number) => Math.round(((n * 8) / st.people) * 10) / 10;
  return (
    <PgFrame title="One week on call" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`Last week the payments pager rang ${TOTAL} times. How many of those needed a person right away?`}
        options={[{ value: "few", label: `${NEEDED}` }, { value: "some", label: "About 15" }, { value: "most", label: "About 30" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.started} answer="few"
        explain={`${NEEDED}. The other ${TOTAL - NEEDED} fixed themselves, meant nothing, or could wait for working hours. They all rang the same way.`}
      />

      <div className="pg-card">
        <span className="label">The pager, Monday to Sunday · {w.pages} pages</span>
        <Strip marks={marks} label={`${w.pages} pages in the week, on ${w.nights} nights`} />
        <span className="ocs-days" aria-hidden="true">{DAYS.map((d) => <span key={d}>{d}</span>)}</span>
        <span className="ocs-legend"><span><i className="night" />Night</span>{st.started && <><span><i className="real" />Someone was needed</span><span><i className="noise" />Nobody was needed right away</span></>}</span>
        {!st.started && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Live the week as it is</PgButton></div>}
      </div>

      <div className="pg-card">
        <span className="label">Sort the alerts</span>
        <ul className="ocs-alerts">
          {ALERTS.map((a) => (
            <li key={a.id}>
              <div><b>{a.name}</b> <span className="pg-place">{a.fired.length}×{a.fired.some(isNight) ? `, ${a.fired.filter(isNight).length} at night` : ""}</span>
                <p className="pg-note">{a.did}</p></div>
              <PgChoice<Route> label={`Where should "${a.name}" go?`} value={st.routes[a.id]} options={ROUTES} onChange={(route) => dispatch({ type: "route", id: a.id, route })} />
            </li>
          ))}
        </ul>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "all", route: "page" })}>Page on everything</PgButton>
          <PgButton onClick={() => dispatch({ type: "all", route: "delete" })}>Break it: delete everything</PgButton>
        </div>
        <div className="ocs-ctl"><span className="pg-place">People taking turns</span>
          <PgChoice<string> label="People taking turns" value={String(st.people)} onChange={(v) => dispatch({ type: "people", n: Number(v) })} options={["4", "6", "8"].map((v) => ({ value: v, label: v }))} />
        </div>
      </div>

      {st.started && (
        <>
          <dl className="pg-stats ocs-stats">
            <div className={w.nights > 2 ? "bad" : ""}><dt>Nights woken</dt><dd>{w.nights} of 7</dd></div>
            <div className={w.look === null || w.look > 10 ? "bad" : ""}><dt>Real page seen after</dt><dd>{w.look === null ? "never paged" : `${w.look} min`}</dd></div>
            <div className={w.hurt > 100 ? "bad" : ""}><dt>Customers affected</dt><dd>{w.hurt} min</dd></div>
            <div className={w.spare < 0 ? "bad" : ""}><dt>{w.spare < 0 ? "Work left undone" : "Time to fix causes"}</dt><dd>{hours(w.spare)}</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">What your week looked like</span>
            <p>The pager rang {w.pages} times and {w.quiet} of those needed nobody right away. The work asked for {hours(w.needed)} out of {FREE_HOURS}, so {w.spare < 0 ? `${hours(w.spare)} of it did not get done` : `${hours(w.spare)} were left to remove causes`}. In the week as it was, {BEFORE.quiet} pages needed nobody and {hours(BEFORE.spare)} did not get done.</p>
            <p>With {st.people} people taking turns, each is woken on about {nightsPer(w.nights)} nights in eight weeks like this one.</p>
            <p className="pg-takeaway">{takeaway(st, w)}</p>
          </div>
        </>
      )}
      <p className="pg-note">Our assumptions: one person is on call for the whole week. A page that needs nothing costs half an hour, a real incident {INCIDENT_HOURS} hours with its follow-up, and {FREE_HOURS} working hours are free of meetings. A trusted pager is answered in {QUICK} minutes. The more pages need nothing, the longer it takes, up to {QUICK + NUMB}. Repairs take {REPAIR} minutes.</p>
      <PgSources links={[
        { title: "the SRE book's chapter on being on-call", href: "https://sre.google/sre-book/being-on-call/" },
        { title: "the SRE workbook on pager load", href: "https://sre.google/workbook/on-call/" },
        { title: "GitLab's guide to deleting alerts", href: "https://runbooks.gitlab.com/monitoring/deleting-alerts/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ocs-strip { position: relative; display: block; height: 34px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.ocs-strip .night { position: absolute; top: 0; bottom: 0; background: var(--surface-2); }
.ocs-strip b { position: absolute; top: 9px; bottom: 9px; width: 3px; margin-left: -1px; background: var(--ink-2); }
.ocs-strip b.noise { background: var(--pain); }
.ocs-strip b.real { top: 2px; bottom: 2px; width: 5px; margin-left: -2px; background: var(--good); outline: 1px solid var(--surface); }
.ocs-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); }
.ocs-legend { display: flex; flex-wrap: wrap; gap: 3px 12px; font-size: .8rem; color: var(--ink-2); }
.ocs-legend i { display: inline-block; width: 11px; height: 11px; margin-right: 5px; border: 1px solid var(--line); vertical-align: -1px; }
.ocs-legend .night { background: var(--surface-2); } .ocs-legend .real { background: var(--good); } .ocs-legend .noise { background: var(--pain); }
.ocs-alerts { list-style: none; margin: 0; padding: 0; display: grid; }
.ocs-alerts li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; align-items: center; padding: 7px 0; border-top: 1px solid var(--line); }
.ocs-alerts p { margin: 0; line-height: 1.4; }
.ocs-ctl { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
@media (max-width: 560px) {
  .ocs-alerts li { grid-template-columns: minmax(0, 1fr); } .ocs-alerts .pg-choice { justify-self: start; }
  .ocs-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;
