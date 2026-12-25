"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { USES, best, cost, euro, init, lost, price, step, sum, type Actor, type Speed } from "./model";

const SPEED: Record<Speed, string> = { day: "each night", ten: "10 min", sec: "seconds" };
const ACTOR: Record<Actor, string> = { program: "a program, at once", hour: "a person, once an hour", morning: "a person, next morning", week: "a weekly meeting", month: "once a month" };

export default function BatchOrStream() {
  const { state: s, dispatch } = useModel(step, init);
  const now = sum(s), low = sum(s, (i) => best(s, i)), live = sum(s, () => "sec");
  const right = USES.filter((_, i) => cost(s, i) === cost(s, i, best(s, i))).length, done = right === USES.length;
  const needs = USES.filter((_, i) => best(s, i) === "sec").length, top = Math.max(now.total, live.total);
  return (
    <PgFrame title="Six uses, three speeds" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Six teams want their data in real time: stolen cards, sold-out products, support staff, ad budget, a weekly report and monthly invoices. For how many is it worth the money?"
        options={[{ value: "1", label: "One" }, { value: "3", label: "Three" }, { value: "6", label: "All six" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran && done} answer="1"
        explain="Only the check for stolen cards acts at once and loses much money in ten minutes. For the others, ten minutes or a night is soon enough." />
      {!s.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Make everything live</PgButton></div>}

      {s.ran && (
        <>
          <ul className="debs-uses">
            {USES.map((u, i) => {
              const r = s.rows[i], c = cost(s, i), ok = c === cost(s, i, best(s, i));
              return (
                <li key={u.id} className={ok ? "ok" : ""}>
                  <div className="debs-name"><b>{u.name}</b><small>an hour of delay costs {euro(u.loss)} a month</small></div>
                  <label className="debs-actor"><span className="label">Who acts</span>
                    <select value={r.actor} onChange={(e) => dispatch({ type: "actor", use: i, value: e.target.value as Actor })}>{(Object.keys(ACTOR) as Actor[]).map((a) => <option key={a} value={a}>{ACTOR[a]}</option>)}</select></label>
                  <PgChoice<Speed> label={`How often: ${u.name}`} value={r.speed} options={(["day", "ten", "sec"] as Speed[]).map((v) => ({ value: v, label: SPEED[v] }))} onChange={(value) => dispatch({ type: "speed", use: i, value })} />
                  <div className="debs-cost"><b>{euro(c)}</b><small>run {euro(price(s, r.speed))}{lost(i, r.actor, r.speed) ? `, delay ${euro(lost(i, r.actor, r.speed))}` : ""}{ok ? " ✓" : ""}</small></div>
                </li>
              );
            })}
          </ul>
          <div className="pg-req">
            <label className="debs-slide"><span>A stream costs <b>{euro(s.sec)}</b> a month, with the work of people</span><input type="range" min={200} max={8000} step={200} value={s.sec} onChange={(e) => dispatch({ type: "sec", value: Number(e.target.value) })} /></label>
            <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "all", value: "day" })}>All each night</PgButton><PgButton onClick={() => dispatch({ type: "all", value: "ten" })}>All every 10 min</PgButton><PgButton onClick={() => dispatch({ type: "all", value: "sec" })}>All live</PgButton></div>
          </div>
          <div className="debs-bars" role="img" aria-label={`Your choice costs ${euro(now.total)} a month. All live costs ${euro(live.total)}.`}>
            {[["Your choice", now], ["All live", live]].map(([name, v]) => { const x = v as typeof now; return <div key={name as string}><span>{name as string}</span><div><i className="run" style={{ width: `${(x.running / top) * 100}%` }} /><i className="delay" style={{ width: `${(x.delay / top) * 100}%` }} /></div><b>{euro(x.total)}</b></div>; })}
          </div>
          <p className="muted">Teal is the cost of running it, orange is what is lost because data comes late. Per month.</p>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your plan</span>
            <p>{done ? `This is the cheapest plan: ${euro(now.total)} a month${live.total > now.total ? `, ${euro(live.total - now.total)} less than making everything live` : ""}. ${needs === 0 ? "No use needs" : needs === 1 ? "One use needs" : `${needs} uses need`} seconds.`
              : `Your plan costs ${euro(now.total)} a month. ${right} of 6 uses have their cheapest speed. The best plan would cost ${euro(low.total)}.`}</p>
            <p className="pg-takeaway">Ask who acts and how soon. Data that is fresher than that costs money and changes nothing.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "The Dataflow Model paper, on correctness, delay and cost", href: "https://research.google/pubs/the-dataflow-model-a-practical-approach-to-balancing-correctness-latency-and-cost-in-massive-scale-unbounded-out-of-order-data-processing/" }]} />
      <p className="pg-note">All amounts are our assumptions. Each use pays for its own pipeline here. If one stream already runs, the next use of it is cheaper.</p>
    </PgFrame>
  );
}

const CSS = `
.debs-uses { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 6px; }
.debs-uses li { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto 9.5rem; gap: 6px 12px; align-items: center; margin: 0; padding: 8px 10px; border: 1px solid var(--line); border-left: 3px solid var(--pain); }
.debs-uses li.ok { border-left-color: var(--good); }
.debs-name, .debs-cost, .debs-actor { display: grid; gap: 1px; min-width: 0; font-size: .9rem; }
.debs-uses small { color: var(--ink-2); font-size: .74rem; }
.debs-cost b { font-family: var(--f-code); }
.debs-actor select { width: 100%; min-width: 0; padding: 5px; background: var(--bg); color: var(--ink); border: 1px solid var(--line); font: inherit; font-size: .84rem; }
.debs-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.debs-slide input { width: 100%; accent-color: var(--accent); }
.debs-bars { display: grid; gap: 6px; font-size: .88rem; }
.debs-bars > div { display: grid; grid-template-columns: 6rem minmax(0, 1fr) 5.5rem; gap: 8px; align-items: center; }
.debs-bars > div > div { display: flex; height: 16px; background: var(--surface); border: 1px solid var(--line); }
.debs-bars i { transition: width .25s; }
.debs-bars .run { background: var(--accent); }
.debs-bars .delay { background: var(--pain); }
.debs-bars b { font-family: var(--f-code); text-align: right; }
@media (max-width: 760px) { .debs-uses li { grid-template-columns: minmax(0, 1fr); } .debs-uses .pg-choice { justify-self: start; } .debs-slide { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .debs-bars i { transition: none; } }
`;
