"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AUDIT, BURSTS, CANCEL_AT, DESIGNS, LIMIT, POOL, WORK, connectionsOf, freezesAt, init, removes, simulate, step,
  type Burst, type Condition, type Design, type Guess, type Kind, type Req, type State,
} from "./model";

const CSS = `
.osdl-ctl { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.osdl-conds { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.osdl-conds li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; font-size: .92rem; border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 3px 8px; }
.osdl-conds li.off { border-left-color: var(--good); background: var(--good-bg); }
.osdl-conds b { font-family: var(--f-code); font-size: .72rem; font-weight: 600; padding-top: 3px; }
.osdl-lanes { display: grid; gap: 6px; }
.osdl-lane { display: grid; grid-template-columns: 2.4em minmax(0, 1fr) 6.6em; gap: 8px; align-items: center; font-size: .82rem; }
.osdl-lane > span { font-family: var(--f-code); font-size: .7rem; }
.osdl-lane .bad { color: var(--pain); }
.osdl-lane .ok { color: var(--good); }
.osdl-track { position: relative; height: 18px; background: var(--surface-2); overflow: hidden; }
.osdl-track i, .osdl-key i { background: var(--accent); }
.osdl-track i { position: absolute; top: 0; bottom: 0; border-right: 1px solid var(--surface); }
.osdl-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; }
.osdl-track i.audit, .osdl-key i.audit { background: var(--good); }
.osdl-track i.wait1, .osdl-key i.wait1 { background: transparent; border: 1px dashed var(--ink-2); }
.osdl-track i.wait2, .osdl-key i.wait2 { background: repeating-linear-gradient(135deg, var(--pain) 0 2px, var(--pain-bg) 2px 7px); }
.osdl-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); margin: 0 calc(6.6em * 1.24 + 8px) 0 calc(2.4em * 1.24 + 8px); }
.osdl-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.osdl-t { border-collapse: collapse; width: 100%; font-size: .86rem; }
.osdl-t th, .osdl-t td { border-top: 1px solid var(--line); padding: 4px 5px; text-align: left; vertical-align: top; font-variant-numeric: tabular-nums; }
.osdl-t th { font-weight: 500; color: var(--ink-2); }
.osdl-t .bad { color: var(--pain); font-weight: 600; }
`;

const NAMES: Record<Design, string> = {
  asis: "As it is", five: "One more connection", both: "Take both at once", limit: `Give up after ${LIMIT} ms`, own: "Own pool for the audit",
};
const WORDS: Record<Design, string> = {
  asis: `One pool of ${POOL}. A refund takes a connection, works, and asks for a second one.`,
  five: `One pool of ${POOL + 1}. Nothing else changes.`,
  both: "A refund asks for two connections at the start, and waits with empty hands until it can have both.",
  limit: `Whoever has waited ${LIMIT} ms for a connection gets an error, and gives back what it holds.`,
  own: `The pool of ${POOL} is for refunds. One extra connection does nothing but write audit entries.`,
};
const CONDS: { id: Condition; text: string }[] = [
  { id: "exclusive", text: "A connection serves one request at a time" },
  { id: "hold", text: "A request keeps one while it asks for another" },
  { id: "nopreempt", text: "Nobody takes a connection back" },
  { id: "circle", text: "The waiting closes into a circle" },
];
const GUESSES: { value: Guess; label: string }[] = [
  { value: "2", label: "2" }, { value: "4", label: "4" }, { value: "8", label: "8" },
];
const SPAN = 140;
const fmt = (n: number) => n.toLocaleString("en-US");
const KIND: Record<Kind, string> = { wait1: "waits for a first connection", work: "works", wait2: "holds one, waits for a second", audit: "writes the audit entry" };

function Lane({ r, onCancel }: { r: Req; onCancel: () => void }) {
  const said = r.bars.map((b) => `${KIND[b.kind]} from ${b.from} ms`).join(", ");
  return (
    <div className="osdl-lane">
      <span>R{r.id + 1}</span>
      <div className="osdl-track" role="img" aria-label={`Request ${r.id + 1}: ${said}`}>
        {r.bars.filter((b) => b.from < SPAN).map((b) => (
          <i key={b.from + b.kind} className={b.kind} style={{ left: `${(b.from / SPAN) * 100}%`, width: `${((Math.min(b.to, SPAN) - b.from) / SPAN) * 100}%` }} />
        ))}
      </div>
      {r.fate === "stuck" ? <PgButton onClick={onCancel} title={`Cancel request ${r.id + 1}`}>Cancel R{r.id + 1}</PgButton>
        : <span className={r.fate === "done" ? "ok" : "bad"}>{r.fate === "done" ? `${fmt(r.end)} ms` : r.fate}</span>}
    </div>
  );
}

function Verdict({ s }: { s: State }) {
  const o = simulate(s.design, s.burst, s.cancels);
  const holding = o.reqs.filter((r) => r.fate === "stuck" && r.held > 0).length;
  if (o.stuck) return (
    <p role="status">
      <b>{s.cancels.length ? "Frozen again." : "Frozen."}</b> {holding} requests hold one connection each and want a second. None is free, and none will be.{" "}
      {s.cancels.length > 0 ? "The connection you freed went to the request that had asked first, and that one was still waiting to start. Cancel one more."
        : <>Look for one request that can still finish. There is none, so somebody has to end one: <b>cancel a request.</b></>}
    </p>
  );
  if (s.cancels.length) return <p role="status"><b>Moving again.</b> {s.cancels.length === 1 ? "One cancelled request" : `${s.cancels.length} cancelled requests`} freed {o.done} others. The first one took the free connection, finished, and gave back two.</p>;
  if (o.errors) return <p role="status">Nothing freezes. {o.errors} of {s.burst} customers get an error, and the other {o.done} had to wait until that happened.</p>;
  const spare = s.design === "asis" || s.design === "five" ? connectionsOf(s.design) - s.burst : 0;
  return <p role="status"><b>All {s.burst} finished</b> after {o.last} ms.{spare === 1 && " One connection was left. A request took it, finished, and gave back two, and so the rest got theirs."}</p>;
}

export default function DeadlockPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const o = simulate(s.design, s.burst, s.cancels);
  const first = simulate(s.design, s.burst);
  const gone = removes(s.design);
  const rows = DESIGNS.filter((d) => s.tried.some((t) => t.design === d));
  const fixes = rows.filter((d) => removes(d) !== null);
  const fix = fixes.at(-1);
  return (
    <PgFrame title="Take one condition away" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A refund holds a database connection for {WORK} ms. Then it needs a second one for {AUDIT} ms to write the audit entry, and gives both back at the end. The pool has {POOL}. <b>Freeze the service, get it moving again, and then change the design so that it cannot happen.</b>
      </p>

      <PgPredict<Guess>
        question={`${POOL} connections, and each refund needs 2. How many refunds have to arrive together to stop the service for good?`}
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.froze !== null} answer="4"
        explain={`With ${POOL} refunds each one gets its first connection, and then no second one is left. With ${POOL - 1} there is still one to go round.`}
      />

      <div className="osdl-ctl"><span className="label">Refunds that arrive together</span>
        <PgChoice label="Refunds that arrive together" value={String(s.burst)} onChange={(v) => dispatch({ type: "burst", burst: Number(v) as Burst })}
          options={BURSTS.map((b) => ({ value: String(b), label: String(b) }))} /></div>
      <div className="osdl-ctl"><span className="label">Design</span>
        <PgChoice<Design> label="Design" value={s.design} onChange={(design) => dispatch({ type: "design", design })}
          options={DESIGNS.map((d) => ({ value: d, label: NAMES[d] }))} />
        <p className="pg-note">{WORDS[s.design]}</p></div>

      <div className="pg-card">
        <span className="label">The four conditions</span>
        <ul className="osdl-conds">
          {CONDS.map((c) => {
            const met = c.id === "circle" ? first.stuck > 0 : gone !== c.id;
            return <li key={c.id} className={met ? "" : "off"}><span>{c.text}</span><b>{met ? "YES" : c.id !== "circle" || gone === "circle" ? "REMOVED" : "NOT NOW"}</b></li>;
          })}
        </ul>
        <p className="pg-note">{first.stuck ? "Four times yes. That is a deadlock." : gone ? "One is gone for good, so no number of refunds can freeze this design." : "The first three are part of the design. The fourth depends on how many arrive together."}</p>
      </div>

      <div className="pg-card">
        <span className="label">What each refund does</span>
        <div className="osdl-lanes">{o.reqs.map((r) => <Lane key={r.id} r={r} onCancel={() => dispatch({ type: "cancel", id: r.id })} />)}</div>
        <div className="osdl-axis" aria-hidden="true"><span>0 ms</span><span>{SPAN / 2}</span><span>{SPAN} ms</span></div>
        <div className="osdl-key">
          <span><i />holds one, works</span><span><i className="audit" />holds two, writes the entry</span>
          <span><i className="wait2" />holds one, waits</span><span><i className="wait1" />holds none, waits</span>
        </div>
        <Verdict s={s} />
      </div>

      {rows.length > 1 && (
        <table className="osdl-t">
          <thead><tr><th scope="col">{s.burst} at once</th><th scope="col">Finished</th><th scope="col">Last one</th><th scope="col">Freezes from</th></tr></thead>
          <tbody>
            {rows.map((d) => {
              const q = simulate(d, s.burst), at = freezesAt(d);
              return <tr key={d}><td>{NAMES[d]}</td><td className={q.done < s.burst ? "bad" : ""}>{q.done} of {s.burst}</td><td className={q.stuck ? "bad" : ""}>{q.last === null ? "never" : `${q.last} ms`}</td><td>{at === null ? "never" : `${at} at once`}</td></tr>;
            })}
          </tbody>
        </table>
      )}

      {s.froze && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            <b>{s.froze.burst} refunds froze {connectionsOf(s.froze.design)} connections</b>, and nothing in the program was slow or broken.
            {s.freed && <> Cancelling {s.freed.cancelled} let the other {s.freed.done} finish.</>}
            {fix && <> With “{NAMES[fix]}”, {simulate(fix, s.froze.burst).done} of the same {s.froze.burst} finish and nobody waits for ever.</>}
          </p>
          <p className="pg-takeaway">
            {fix ? "All four conditions have to hold at once, so you need to break only one. Pick the one whose price you can pay."
              : rows.includes("five") ? "One more connection breaks none of the four conditions. It only takes one more refund to freeze it."
              : "Now try the other designs with the same burst, and watch which of the four conditions goes away."}
          </p>
        </div>
      )}
      <p className="pg-note">A model: the refunds arrive 3 ms apart, whoever asked first is served first, and you look at the frozen service {fmt(CANCEL_AT)} ms after it started.</p>

      <PgSources links={[
        { title: "the deadlock simulator of an operating systems course", href: "https://www.cs.hmc.edu/courses/2024/fall/cs134/lessons/w06/l02/deadlock-avoidance/" },
        { title: "Deadlocks Illustrated", href: "https://deadlocks.pages.dev" },
        { title: "HikariCP on pool-locking", href: "https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing" },
      ]} />
    </PgFrame>
  );
}
