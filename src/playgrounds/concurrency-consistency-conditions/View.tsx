"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CONDS, IDS, LEN, SCOPES, SPAN, THREAD, canMove, crash, everyHistory, explain, init, opText, step,
  type Cond, type Guess, type Scope, type State, type Thread,
} from "./model";

const CSS = `
.ccond-line { border: 1px solid var(--line); background: var(--surface); padding: 10px; display: grid; gap: 8px; min-width: 0; width: 100%; }
.ccond-lane { display: grid; gap: 3px; min-width: 0; }
.ccond-name { font-family: var(--f-code); font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.ccond-track { position: relative; height: 50px; width: 100%; background: repeating-linear-gradient(90deg, var(--line) 0 1px, transparent 1px calc(100% / ${SPAN})); border-right: 1px solid var(--line); }
.ccond-op { position: absolute; top: 4px; height: 42px; width: calc(100% / ${SPAN} * ${LEN}); border: 1px solid var(--ink-2); background: var(--bg); color: var(--ink); font-family: var(--f-code); font-size: .7rem; line-height: 1.15; padding: 0 2px; cursor: pointer; transition: left .2s var(--ease); overflow-wrap: anywhere; }
.ccond-op.flag { border-style: dashed; }
.ccond-op[aria-pressed="true"] { border: 2px solid var(--accent); background: var(--hl); font-weight: 700; }
.ccond-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ccond-tab { width: 100%; border-collapse: collapse; font-size: .84rem; table-layout: fixed; }
.ccond-tab th, .ccond-tab td { border: 1px solid var(--line); padding: 5px 6px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.ccond-tab thead th { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.ccond-tab td.no { background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.ccond-tab td.yes { color: var(--good); font-weight: 700; }
.ccond-tab small { display: block; font-weight: 400; color: var(--ink-2); }
.ccond-state { margin: 0; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); font-size: .95rem; }
.ccond-state.bad { border-left-color: var(--pain); background: var(--pain-bg); }
@media (prefers-reduced-motion: reduce) { .ccond-op { transition: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "yes", label: "Yes: two correct parts, one correct whole" },
  { value: "linear", label: "Only if both parts follow the clock" },
  { value: "no", label: "No, that is never safe" },
];
const RULE: Record<Cond, { name: string; keeps: string }> = {
  quiescent: { name: "Quiescent", keeps: "keeps order only across idle moments" },
  sequential: { name: "Sequential", keeps: "keeps each thread's own order" },
  linearizable: { name: "Linearizable", keeps: "keeps the order of the clock" },
};
const COL: Record<Scope, string> = { gauge: "Gauge alone", flag: "Flag alone", both: "Both together" };
const LANES: { t: Thread; name: string }[] = [{ t: "request", name: "Request thread" }, { t: "shutdown", name: "Shutdown thread" }];
const SHORT = { add: "add", look: "look at flag", close: "set flag", count: "look at gauge" };

function Timeline({ st, pick }: { st: State; pick: (id: (typeof IDS)[number]) => void }) {
  return (
    <div className="ccond-line">
      {LANES.map(({ t, name }) => (
        <div className="ccond-lane" key={t}>
          <span className="ccond-name">{name}</span>
          <div className="ccond-track">
            {IDS.filter((o) => THREAD[o] === t).map((o) => (
              <button key={o} className={"ccond-op" + (o === "look" || o === "close" ? " flag" : "")} aria-pressed={st.pick === o}
                aria-label={`${name}: ${opText(st.h, o)}, from ${st.h.start[o]} to ${st.h.start[o] + LEN}`} style={{ left: `${(st.h.start[o] / SPAN) * 100}%` }} onClick={() => pick(o)}>
                {opText(st.h, o)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <span className="ccond-name">time → · solid: gauge · dashed: flag</span>
    </div>
  );
}

function Verdicts({ st }: { st: State }) {
  return (
    <table className="ccond-tab" aria-live="polite">
      <thead><tr><th scope="col">Condition</th>{SCOPES.map((x) => <th scope="col" key={x}>{COL[x]}</th>)}</tr></thead>
      <tbody>
        {CONDS.map((c) => (
          <tr key={c}>
            <th scope="row">{RULE[c].name}<small>{RULE[c].keeps}</small></th>
            {SCOPES.map((x) => {
              const order = explain(c, st.h, x);
              return <td key={x} className={order ? "yes" : "no"}>{order ? "allowed" : "impossible"}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  if (!st.judged) return null;
  const pass = (c: Cond) => [explain(c, st.h, "gauge"), explain(c, st.h, "flag"), explain(c, st.h, "both")];
  const [sg, sf, sb] = pass("sequential");
  const gap = sg && sf && !sb;
  const all = st.tried ? everyHistory(st.h.busy) : null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {gap && "In your history each part passes the sequential check alone, and no single order explains both. "}
        {!gap && sb && `One sequential order that explains your history: ${sb.map((o) => SHORT[o]).join(", ")}. `}
        {st.moves > 0 && `You moved the calls ${st.moves} time${st.moves === 1 ? "" : "s"}. `}
        {all && `${st.h.busy ? "With many other requests, of" : "Of"} all ${all.total.toLocaleString("en-US")} histories, sequential parts let ${all.crashes.sequential} close the database under a request. Quiescent parts allow ${all.crashes.quiescent}. Linearizable parts allow ${all.crashes.linearizable}.`}
      </p>
      <p className="pg-takeaway">
        {all
          ? "Linearizable parts can be checked one at a time, and the whole is linearizable too. Sequentially consistent parts give you no such promise."
          : "That is one history. Try every history to see whether better timing would have helped."}
      </p>
    </div>
  );
}

export default function ConsistencyConditions() {
  const { state: st, dispatch } = useModel(step, init);
  const bad = crash(st.h);
  return (
    <PgFrame title="Two correct parts" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A request adds itself to a gauge and looks at a closing flag. A shutdown sets the flag and looks at the gauge.{" "}
        <b>Here both looks missed the other thread, so the database closed under a running request.</b>
      </p>
      <PgPredict<Guess>
        question="You test the gauge alone and the flag alone, and each one is correct. Is a shutdown that uses both safe?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.judged}
        answer={ANSWER}
        explain="It depends on what correct means. If each part only keeps every thread's own order, both looks may miss. If each part follows the clock, one of the looks has to see the other thread."
      />
      <Timeline st={st} pick={(id) => dispatch({ type: "pick", id })} />
      <div className="ccond-row">
        <span className="ccond-name">Move “{opText(st.h, st.pick)}”</span>
        <PgButton onClick={() => dispatch({ type: "move", by: -1 })} disabled={!canMove(st, -1)}>← Earlier</PgButton>
        <PgButton onClick={() => dispatch({ type: "move", by: 1 })} disabled={!canMove(st, 1)}>Later →</PgButton>
      </div>
      <div className="ccond-row">
        <span className="ccond-name">Change an answer</span>
        <PgButton onClick={() => dispatch({ type: "answer", id: "look" })}>closing? {st.h.sawClose ? "yes → no" : "no → yes"}</PgButton>
        <PgButton onClick={() => dispatch({ type: "answer", id: "count" })}>in flight? {st.h.sawAdd ? "1 → 0" : "0 → 1"}</PgButton>
        <PgButton onClick={() => dispatch({ type: "busy" })}>Other requests: {st.h.busy ? "many → none" : "none → many"}</PgButton>
      </div>
      <p className={"ccond-state" + (bad ? " bad" : "")} role="status">
        {bad ? "The request runs, and the shutdown closes the database." : st.h.sawClose ? "The request sees the flag and is refused. Nothing breaks." : "The shutdown sees one request in flight and waits for it. Nothing breaks."}
      </p>
      <div className="pg-actions">
        <PgButton primary={!st.judged} disabled={st.judged} onClick={() => dispatch({ type: "judge" })}>Judge this history</PgButton>
        {st.judged && <PgButton primary={!st.tried} disabled={st.tried} onClick={() => dispatch({ type: "every" })}>Try every history</PgButton>}
      </div>
      {st.judged && <Verdicts st={st} />}
      <Result st={st} />
      <p className="pg-note">
        “Impossible” means that no order of the calls keeps the rule and gives these answers. Every history is every place that these four calls can have on this timeline, with every answer. Real programs do not produce them equally often.
      </p>
      <PgSources links={[
        { title: "Visualizing Linearizability by Michael Whittaker", href: "https://mwhittaker.github.io/blog/visualizing_linearizability" },
        { title: "Consistency Models at Jepsen", href: "https://jepsen.io/consistency/models" },
      ]} />
    </PgFrame>
  );
}
