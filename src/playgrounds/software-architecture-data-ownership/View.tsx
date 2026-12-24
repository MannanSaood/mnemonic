"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, EVENTS, PREDICT_ANSWER, SERVICES, START, SVCS, WAY_LABEL,
  callsPerDay, challengeDone, init, outcome, score, step, tooManyCalls,
  type Action, type EventId, type State, type Svc, type Way, type Wiring,
} from "./model";

const EVENT_LABEL: Record<EventId, string> = {
  split: "Split the address column",
  race: "Two edits at once",
  move: "A customer moves house",
  outage: "Accounts goes down",
};
const EVENT_TEXT: Record<EventId, string> = {
  split: "Accounts replaces address with street, city and postcode.",
  race: "A customer renames the account on the profile page while Billing corrects the address.",
  move: "A customer saves a new address, then each service uses it when it needs to.",
  outage: "The Accounts service is down for 10 minutes. Its database is fine.",
};
const EVENT_SHORT: Record<EventId, string> = { split: "Column split", race: "Two edits", move: "Moves house", outage: "Outage" };
const num = (n: number) => n.toLocaleString("en-US");

/* ---------------- who reaches the data, and how ---------------- */

const Y: Record<Svc, number> = { billing: 8, shipping: 58, support: 108, analytics: 158 };
function Wires({ st }: { st: State }) {
  const { wiring: w, event } = st;
  return (
    <svg className="dow-svg" viewBox="0 0 360 200" role="img"
      aria-label={`Accounts writes the customers table. ${SVCS.map((s) => `${SERVICES[s].name}: ${WAY_LABEL[w[s]]}`).join(". ")}.`}>
      <rect className={"dow-box own" + (event === "outage" ? " down" : "")} x={256} y={24} width={98} height={40} />
      <text x={305} y={41} textAnchor="middle">Accounts</text>
      <text x={305} y={56} textAnchor="middle" className="dow-sub">{event === "outage" ? "down" : "owner"}</text>
      <rect className="dow-box" x={256} y={124} width={98} height={40} />
      <text x={305} y={141} textAnchor="middle">customers</text>
      <text x={305} y={156} textAnchor="middle" className="dow-sub">{event === "split" ? "3 new columns" : "table"}</text>
      <line className="dow-line" x1={305} x2={305} y1={64} y2={124} />
      {SVCS.map((s) => {
        const y = Y[s] + 17, way = w[s];
        const bad = event !== null && !outcome(w, event, s).ok;
        const copy = way === "copy1m" || way === "copy1h";
        const [ty, x1] = way === "sql" ? [130 + SVCS.indexOf(s) * 9, 92] : [32 + SVCS.indexOf(s) * 8, copy ? 162 : 92];
        return (
          <g key={s}>
            <line className={`dow-line ${way === "sql" ? "sql" : copy ? "copy" : "ask"}`} x1={x1} y1={y} x2={256} y2={ty} />
            <rect className={"dow-box" + (bad ? " bad" : "")} x={4} y={Y[s]} width={88} height={34} />
            <text x={48} y={y + 4} textAnchor="middle">{SERVICES[s].name}</text>
            {copy && <>
              <line className="dow-line" x1={92} x2={104} y1={y} y2={y} />
              <rect className="dow-box copybox" x={104} y={Y[s] + 3} width={58} height={28} />
              <text x={133} y={y + 4} textAnchor="middle" className="dow-sub">copy −{way === "copy1m" ? "1m" : "1h"}</text>
            </>}
          </g>
        );
      })}
    </svg>
  );
}

function Service({ s, st, dispatch }: { s: Svc; st: State; dispatch: (a: Action) => void }) {
  const svc = SERVICES[s], way = st.wiring[s];
  const o = st.event ? outcome(st.wiring, st.event, s) : null;
  return (
    <div className={"dow-svc" + (o ? (o.ok ? " ok" : " bad") : "")}>
      <b>{svc.name}</b>
      <p>{svc.need}</p>
      <PgChoice<Way> label={`How ${svc.name} reaches customer data`} value={way}
        options={svc.ways.map((v) => ({ value: v, label: WAY_LABEL[v] }))}
        onChange={(v) => dispatch({ type: "wire", svc: s, way: v })} />
      {tooManyCalls(st.wiring, s) && <p className="dow-bad">{num(callsPerDay(st.wiring, s))} calls to Accounts a day. It was not built for that.</p>}
      {o && <p className={o.ok ? "dow-ok" : "dow-bad"}>{o.ok ? "✓" : "✗"} {o.text}</p>}
    </div>
  );
}

function Board({ w }: { w: Wiring }) {
  const sc = score(w);
  return (
    <table className="dow-table">
      <caption className="label">Your wiring in every event</caption>
      <thead><tr><th scope="col">Event</th><th scope="col">What goes wrong</th></tr></thead>
      <tbody>
        {EVENTS.map((e) => {
          const bad = sc.failures.filter((f) => f.event === e).map((f) => SERVICES[f.svc].name);
          return (
            <tr key={e}><th scope="row">{EVENT_SHORT[e]}</th>
              <td className={bad.length ? "bad" : "good"}>{bad.length ? (e === "split" ? `${sc.releasesAtOnce} teams release at once` : bad.join(", ")) : "nothing"}</td></tr>
          );
        })}
        <tr><th scope="row">Calls a day</th>
          <td className={sc.overloaded.length ? "bad" : "good"}>{num(SVCS.reduce((n, s) => n + callsPerDay(w, s), 0))}</td></tr>
      </tbody>
    </table>
  );
}

export default function DataOwnershipPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const sc = score(st.wiring), first = score(START);
  const copies = SVCS.filter((s) => st.wiring[s].startsWith("copy"));
  const asks = SVCS.filter((s) => st.wiring[s] === "ask");
  return (
    <PgFrame title="Five services, one customers table" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Accounts keeps the customers table. Four other services need the addresses in it, and today all four run SQL on that table. Choose how each one gets its data, then see what happens.</p>
      </div>

      <PgPredict
        question="Everyone uses the table directly. Accounts wants to split the address column into street, city and postcode. How many teams must release at the same moment?"
        options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "5", label: "5" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>Five. Reading the column is enough to depend on it, so the three readers are stuck as well as the two writers. Now rewire them one at a time and split the column again.</>}
      />

      <div className="pg-actions" role="group" aria-label="Events">
        {EVENTS.map((e) => <PgButton key={e} primary={st.event === e} onClick={() => dispatch({ type: "event", event: e })}>{EVENT_LABEL[e]}</PgButton>)}
      </div>
      <p className="dow-line-text" aria-live="polite">{st.event ? EVENT_TEXT[st.event] : "Press an event. The result shows on each service."}</p>

      <div className="pg-grid">
        <Wires st={st} />
        <Board w={st.wiring} />
      </div>

      <div className="dow-svcs">{SVCS.map((s) => <Service key={s} s={s} st={st} dispatch={dispatch} />)}</div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="dow-ch">
          {CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}
        </ol>
      </div>

      {st.changes > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your wiring</span>
          <p>
            Splitting the column now takes {sc.releasesAtOnce === 1 ? "one release, by Accounts alone" : `${sc.releasesAtOnce} releases at once`} instead of {first.releasesAtOnce}.
            {" "}{asks.length ? `${asks.map((s) => SERVICES[s].name).join(" and ")} ${asks.length === 1 ? "asks" : "ask"} and always ${asks.length === 1 ? "sees" : "see"} the latest value.` : "Nobody asks Accounts."}
            {" "}{copies.length ? `${copies.map((s) => `${SERVICES[s].name} accepts data up to ${st.wiring[s] === "copy1m" ? "a minute" : "an hour"} old`).join(", and ")}, and works without Accounts.` : "Nobody keeps a copy."}
            {" "}{sc.problems ? `${sc.problems} ${sc.problems === 1 ? "problem is" : "problems are"} left in the table above.` : "Nothing goes wrong in any of the four events."}
          </p>
          <p className="pg-takeaway">Give each table one writer. Everyone else chooses per use: ask, and be stuck when the owner is down, or keep a copy, and be late by an amount you picked on purpose.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Chris Richardson's Database per service", href: "https://microservices.io/patterns/data/database-per-service" },
        { title: "AWS's shared-database pattern page", href: "https://docs.aws.amazon.com/prescriptive-guidance/latest/modernization-data-persistence/shared-database.html" },
        { title: "Microsoft's data sovereignty guide", href: "https://learn.microsoft.com/en-us/dotnet/architecture/microservices/architect-microservice-container-applications/data-sovereignty-per-microservice" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dow-svcs { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px; }
.dow-svc { border: 1px solid var(--line); border-left-width: 3px; background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; align-content: start; justify-items: start; }
.dow-svc.ok { border-left-color: var(--good); }
.dow-svc.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.dow-svc p { margin: 0; font-size: .9rem; line-height: 1.4; }
.dow-svc .dow-bad { color: var(--pain); font-weight: 600; }
.dow-svc .dow-ok { color: var(--good); }
.dow-line-text { margin: 0; font-size: .95rem; }
.dow-svg { width: 100%; height: auto; display: block; border: 1px solid var(--line); background: var(--bg); }
.dow-svg text { font-family: var(--f-code); font-size: 12px; fill: var(--ink); }
.dow-svg .dow-sub { font-size: 10px; fill: var(--ink-2); }
.dow-box { fill: var(--surface); stroke: var(--ink-2); }
.dow-box.own { stroke: var(--accent); stroke-width: 2; }
.dow-box.down, .dow-box.bad { stroke: var(--pain); stroke-width: 2; fill: var(--pain-bg); }
.dow-box.copybox { stroke-dasharray: 4 3; }
.dow-line { stroke: var(--ink-2); stroke-width: 1.5; }
.dow-line.sql { stroke: var(--pain); stroke-width: 2; }
.dow-line.ask { stroke: var(--accent); stroke-width: 2; }
.dow-line.copy { stroke: var(--accent); stroke-width: 1.5; stroke-dasharray: 5 4; }
.dow-table { border-collapse: collapse; width: 100%; font-size: .88rem; align-self: start; }
.dow-table caption { text-align: left; padding-bottom: 6px; }
.dow-table th, .dow-table td { border: 1px solid var(--line); padding: 5px 7px; text-align: left; vertical-align: top; }
.dow-table thead th { font-family: var(--f-code); font-size: .62rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); background: var(--surface-2); font-weight: 500; }
.dow-table tbody th { font-weight: 500; }
.dow-table td.bad { color: var(--pain); font-weight: 600; }
.dow-table td.good { color: var(--good); }
.dow-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.dow-ch li.done { color: var(--good); }
`;
