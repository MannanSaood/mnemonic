"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, LINKS, NAME, PREDICT_ANSWER, SERVICES,
  challengeDone, changes, init, onMain, step, stops, touchedByTable, units, type Service,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const list = (s: Service[]) => s.map((x) => NAME[x]).join(", ").replace(/, ([^,]*)$/, " and $1");

export default function QuantumPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const d = st.design, us = units(d), down = st.down ? stops(d, st.down) : [], main = onMain(d);
  const biggest = Math.max(...us.map((u) => u.length));
  return (
    <PgFrame title="Five services. How many units?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A shop runs five services from five repositories. All of them use the main database, and every call waits for its answer. A frame around services marks a unit: parts that can only be up, and only be changed, together.</p>
      </div>

      <PgPredict
        question="Five services, five teams, one shared database. How many parts of this system can work when the rest is down?"
        options={[{ value: "5", label: "5" }, { value: "2", label: "2" }, { value: "1", label: "Only the whole thing" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>One unit. You took the main database down and all five stopped. Separate repositories do not make separate parts.</>}
      />

      <div className="saqc-units" aria-live="polite">
        {us.map((u) => (
          <div className="saqc-unit" key={u.join()}>
            <span className="label">Unit of {u.length}</span>
            <div>{u.map((s) => {
              const own = d.own.includes(s), dead = down.includes(s);
              return (
                <div key={s} className={"saqc-svc" + (dead ? " dead" : "")}>
                  <b>{NAME[s]}</b>
                  <span>{dead ? "✗ stopped" : st.down ? "✓ still works" : own ? "own database" : "main database"}</span>
                  <PgButton onClick={() => dispatch({ type: "data", service: s })}>{own ? "Move to main" : "Own database"}</PgButton>
                </div>
              );
            })}</div>
          </div>
        ))}
      </div>

      <div className="saqc-two">
        <div className="pg-card">
          <span className="label">Calls between them</span>
          <ul className="saqc-links">{LINKS.map((l) => {
            const msg = d.message.includes(l.id);
            return (
              <li key={l.id} className={msg ? "msg" : ""}>
                <p><b>{NAME[l.from]} → {NAME[l.to]}</b> {l.what}, {msg ? "by message." : "and waits."}</p>
                {msg && <p className="saqc-cost">The price: {l.cost}</p>}
                <PgButton onClick={() => dispatch({ type: "link", link: l.id })}>{msg ? "Wait for the answer" : "Send a message"}</PgButton>
              </li>
            );
          })}</ul>
        </div>
        <div className="pg-card">
          <span className="label">Take a part down</span>
          <div className="pg-actions" role="group" aria-label="Take a part down">
            {(["main", ...SERVICES] as const).filter((p) => p !== "main" || main.length > 0).map((p) => <PgButton key={p} primary={st.down === p} onClick={() => dispatch({ type: "down", part: p })}>{NAME[p]}</PgButton>)}
          </div>
          <p className={"saqc-say " + (down.length > 1 ? "bad" : "ok")} aria-live="polite">
            {!st.down ? "Everything is up." : down.length === 0 ? "Nobody uses it any more." : `${list(down)} ${down.length === 1 ? "stops" : "stop"}. ${SERVICES.length - down.length} of ${SERVICES.length} keep working.`}
          </p>
          <span className="label">Change a table in the main database</span>
          <p className="saqc-say">{touchedByTable(d).length ? `${plural(touchedByTable(d).length, "service")} may break and must be checked before it goes out.` : "Nobody reads it any more."}</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="saqc-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.steps > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your system</span>
          <p>Five services make {plural(us.length, "unit")} after {plural(changes(d), "change")}. The largest contains {biggest}. If the main database goes down, {stops(d, "main").length} of 5 stop.</p>
          <p className="pg-takeaway">Count units, and not services. A shared database and a call that waits both tie parts together. Untie them where a team needs to move alone, and pay the price of being late only there.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Building Evolutionary Architectures, which introduced the architecture quantum", href: "https://evolutionaryarchitecture.com/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.saqc-units { display: flex; flex-wrap: wrap; gap: 10px; }
.saqc-unit { border: 2px solid var(--accent); padding: 8px 10px; display: grid; gap: 8px; min-width: 0; align-content: start; }
.saqc-unit > div { display: flex; flex-wrap: wrap; gap: 8px; }
.saqc-svc { border: 1px solid var(--line); border-top: 3px solid var(--good); background: var(--bg); padding: 7px 9px; display: grid; gap: 5px; justify-items: start; width: 138px; }
.saqc-svc.dead { border-top-color: var(--pain); background: var(--pain-bg); }
.saqc-svc span { font-size: .8rem; color: var(--ink-2); }
.saqc-svc.dead span { color: var(--pain); font-weight: 600; }
.saqc-two { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); }
.saqc-links { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.saqc-links li { border-left: 3px solid var(--pain); padding-left: 9px; display: grid; gap: 4px; justify-items: start; }
.saqc-links li.msg { border-left-color: var(--good); }
.saqc-links p, .saqc-say { margin: 0; font-size: .92rem; }
.saqc-links .saqc-cost { color: var(--ink-2); font-size: .86rem; }
.saqc-say.bad { color: var(--pain); font-weight: 600; }
.saqc-say.ok { font-weight: 600; }
.saqc-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.saqc-ch li.done { color: var(--good); }
@media (max-width: 420px) { .saqc-unit { width: 100%; } .saqc-svc { width: 100%; } }
`;
