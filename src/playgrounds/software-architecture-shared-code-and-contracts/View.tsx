"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CHANGES, CHANGE_LABEL, CONSUMERS, DESIGNS, DESIGN_LABEL, PREDICT_ANSWER, SERVICES, START,
  broken, canChange, challengeDone, init, problem, reads, replay, show, step,
  type Action, type Consumer, type Design, type State, type World,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const names = (cs: Consumer[]) => cs.map((c) => SERVICES[c].name).join(", ").replace(/, ([^,]*)$/, " and $1");

/** Today's message, and who takes which field from it. */
function Message({ w }: { w: World }) {
  return (
    <div className="scc-msg">
      <span className="label">What Orders sends</span>
      <ul>
        {w.now.fields.map((f) => {
          const who = CONSUMERS.filter((c) => reads(c, w.built[c]).includes(f));
          return (
            <li key={f} className={START.fields.includes(f) ? "" : "new"}>
              <code>{f}: {show(f, w.now)}</code>
              <span>{who.length ? who.map((c) => SERVICES[c].name).join(", ") : "nobody reads it"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Service({ c, w, dispatch }: { c: Consumer; w: World; dispatch: (a: Action) => void }) {
  const s = SERVICES[c], why = problem(w, c), old = w.built[c] !== w.now;
  return (
    <div className={"scc-svc " + (why ? "bad" : "ok")}>
      <header><b>{s.name}</b><span className={"pg-status" + (why ? "" : " done")}>{why ? "stopped" : "works"}</span></header>
      <p>{s.job}</p>
      <p className={why ? "scc-bad" : "scc-quiet"} aria-live="polite">{why ? `✗ ${why}` : old ? "✓ Reads today's message with the code it had." : "✓ Built for today's message."}</p>
      <PgButton primary={!!why} disabled={!old} onClick={() => dispatch({ type: "move", move: { type: "release", consumer: c } })}>{old ? `Release ${s.name}` : "Up to date"}</PgButton>
    </div>
  );
}

function Board({ st }: { st: State }) {
  return (
    <div className="scc-scroll">
      <table className="scc-table">
        <caption className="label">Your {plural(st.moves.length, "step")}, replayed under each design</caption>
        <thead><tr><th scope="col">How reading code is shared</th><th scope="col">Times a consumer stopped</th><th scope="col">Stopped now</th></tr></thead>
        <tbody>{DESIGNS.map((d) => {
          const w = replay(d, st.moves), now = broken(w);
          return <tr key={d} className={d === st.world.design ? "on" : ""}><th scope="row">{DESIGN_LABEL[d]}</th>
            <td className={w.breaks ? "bad" : ""}>{w.breaks}</td><td className={now.length ? "bad" : ""}>{now.length ? names(now) : "nobody"}</td></tr>;
        })}</tbody>
      </table>
    </div>
  );
}

export default function SharedCodePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const w = st.world, down = broken(w), all = Object.fromEntries(DESIGNS.map((d) => [d, replay(d, st.moves).breaks])) as Record<Design, number>;
  const changes = st.moves.filter((m) => m.type === "change").length;
  return (
    <PgFrame title="Change a message that three services read" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Orders sends one message per order to Email, Billing and Warehouse. All three read it with the same shared library, which knows every field and rejects a message that does not match. You own Orders.</p>
      </div>

      <PgPredict
        question="Orders adds a gift_note. Only Warehouse will ever use it. How many of the three consumers stop until they are released with the new library?"
        options={[{ value: "0", label: "None" }, { value: "1", label: "1, Warehouse" }, { value: "3", label: "All 3" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>All three. The library describes the whole message, so a field that Email and Billing never use still concerns them. Now switch to the contract and look at the same change.</>}
      />

      <div className="scc-bar"><span className="label">How the consumers read it</span>
        <PgChoice<Design> label="Design" value={w.design} options={DESIGNS.map((d) => ({ value: d, label: DESIGN_LABEL[d] }))} onChange={(d) => dispatch({ type: "design", design: d })} /></div>

      <div className="scc-bar"><span className="label">Change what Orders sends</span>
        <div className="pg-actions" role="group" aria-label="Changes to the message">
          {CHANGES.map((c) => <PgButton key={c} disabled={!canChange(w.now, c)} onClick={() => dispatch({ type: "move", move: { type: "change", change: c } })}>{CHANGE_LABEL[c]}</PgButton>)}
        </div></div>
      <p className="scc-text" aria-live="polite">
        {w.last ? `${CHANGE_LABEL[w.last.change]}: ${w.last.broke.length ? `${names(w.last.broke)} stopped.` : "nobody stopped."}` : "Orders and its consumers agree. Make a change."}
      </p>

      <div className="scc-main">
        <Message w={w} />
        <div className="scc-svcs">{CONSUMERS.map((c) => <Service key={c} c={c} w={w} dispatch={dispatch} />)}</div>
      </div>
      <div className="pg-actions">
        <PgButton primary disabled={!down.length} onClick={() => dispatch({ type: "releaseAll" })}>{down.length ? `Release ${names(down)}` : "Everyone works"}</PgButton>
        <PgButton disabled={!st.moves.length} onClick={() => dispatch({ type: "again" })}>Start the series over</PgButton>
      </div>

      <div className="pg-grid">
        <Board st={st} />
        <div className="pg-card">
          <span className="label">Challenges</span>
          <ol className="scc-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
        </div>
      </div>

      {changes > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your series of changes</span>
          <p>
            {plural(changes, "change")} to one message stopped a working consumer {plural(all.strict, "time")} with the strict library, {plural(all.loose, "time")} with the one that ignores new fields, and {plural(all.contract, "time")} with a contract and own readers.
            {" "}{all.contract ? "What still breaks an own reader is a field it uses, taken away too early, or a new value it has to decide on." : "The own readers noticed none of it so far."}
          </p>
          <p className="pg-takeaway">Share the description of the message, and let each service read only what it uses. Then add freely, and before you take something away, wait until its last reader has moved.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Martin Fowler's Tolerant Reader", href: "https://martinfowler.com/bliki/TolerantReader.html" },
        { title: "Ian Robinson's Consumer-Driven Contracts", href: "https://martinfowler.com/articles/consumerDrivenContracts.html" },
        { title: "the Pact documentation", href: "https://docs.pact.io/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.scc-bar { display: grid; gap: 4px; justify-items: start; }
.scc-text { margin: 0; font-size: .95rem; font-weight: 600; }
.scc-main { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); }
@media (max-width: 800px) { .scc-main { grid-template-columns: minmax(0, 1fr); } }
.scc-msg { border: 1px solid var(--accent); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.scc-msg ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.scc-msg li { display: grid; gap: 1px; min-width: 0; }
.scc-msg code { font-size: .78rem; overflow-wrap: anywhere; justify-self: start; }
.scc-msg li.new code { background: var(--good-bg); color: var(--good); }
.scc-msg li span { font-size: .8rem; color: var(--ink-2); }
.scc-svcs { display: grid; gap: 8px; align-content: start; }
.scc-svc { border: 1px solid var(--line); border-left-width: 3px; background: var(--bg); padding: 8px 10px; display: grid; gap: 5px; justify-items: start; }
.scc-svc.ok { border-left-color: var(--good); }
.scc-svc.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.scc-svc header { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; width: 100%; }
.scc-svc p { margin: 0; font-size: .9rem; line-height: 1.4; }
.scc-svc .scc-bad { color: var(--pain); font-weight: 600; }
.scc-quiet { color: var(--ink-2); }
.scc-scroll { overflow-x: auto; min-width: 0; }
.scc-table { border-collapse: collapse; width: 100%; font-size: .84rem; }
.scc-table caption { text-align: left; padding-bottom: 6px; }
.scc-table th, .scc-table td { border: 1px solid var(--line); padding: 5px 7px; text-align: left; vertical-align: top; }
.scc-table thead th { font-family: var(--f-code); font-size: .62rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); background: var(--surface-2); font-weight: 500; }
.scc-table tbody th { font-weight: 500; }
.scc-table tr.on th[scope="row"] { color: var(--accent); font-weight: 600; }
.scc-table td.bad { color: var(--pain); font-weight: 600; }
.scc-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.scc-ch li.done { color: var(--good); }
`;
