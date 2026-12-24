"use client";
import { Fragment, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DESIGNS, DESIGN_IDS, explain, gaps, init, keyOf, opText, step, whoRuns, type Design, type Goal, type Outcome } from "./model";

const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "lost", title: "Lose an event", note: "saved, and never announced" },
  { id: "invented", title: "Announce an order that does not exist", note: "announced, and never saved" },
  { id: "repeated", title: "Find the one gap that troubles the outbox", note: "sent, and not yet written down as sent" },
  { id: "proof", title: "Survive a crash in every gap of the outbox design", note: "at least once, plus a consumer that recognises repeats" },
];
const OUT: Record<Outcome, string> = { fine: "Consistent", lost: "Event lost", invented: "Event invented", repeated: "Event repeated" };
const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;

export default function OutboxPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<"sent" | "undone" | "never" | null>(null);
  const r = s.last, steps = DESIGNS[s.design].steps, gs = gaps(s.design);
  const crashes = Object.values(s.seen).filter((x) => x!.gap !== null).map((x) => x!);
  const bad = (d: Design) => crashes.filter((x) => x.design === d && x.outcome !== "fine");
  const row = r?.world.row ?? "none";
  const tried = DESIGN_IDS.filter((d) => crashes.some((x) => x.design === d));

  return (
    <PgFrame title="Crash between two lines" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"sent" | "undone" | "never">
        question="A service saves an order, commits, and then publishes OrderPlaced. The process dies right after the commit and restarts a second later. What happens to the event?"
        options={[{ value: "sent", label: "It is sent after the restart" }, { value: "undone", label: "The order is rolled back" }, { value: "never", label: "It is never sent" }]}
        value={guess} onChange={setGuess} revealed={s.done.includes("lost")} answer="never"
        explain="The commit is final, so the order stays. The intention to publish existed only in the memory of the process that died."
      />

      <div className="pg-req">
        <span className="label">Design</span>
        <PgChoice<Design> label="Design" value={s.design} onChange={(design) => dispatch({ type: "design", design })}
          options={DESIGN_IDS.map((d) => ({ value: d, label: DESIGNS[d].label }))} />
        <label className="dsout-small"><input type="checkbox" checked={s.dedupe} onChange={() => dispatch({ type: "dedupe" })} /> Billing stores each message ID with its invoice and skips repeats</label>
      </div>

      <div className="pg-card">
        <span className="label">One order, step by step · put a crash in a gap</span>
        <ol className="dsout-steps">{steps.map((op, i) => {
          const done = r && (r.gap === null || i < r.gap), again = r?.again.includes(op);
          return (
            <Fragment key={op}>
              <li className={(done ? "done" : r ? "skipped" : "") + (again ? " again" : "")}>
                <span className="dsout-who">{whoRuns(s.design, op)}</span>
                <span>{opText(s.design, op)}</span>
                <span className="dsout-mark">{!r ? "" : again ? (done ? "done, then again" : "after restart") : done ? "done" : "never ran"}</span>
              </li>
              {i < steps.length - 1 && (
                <li className="dsout-gap">
                  <button className={r?.gap === i + 1 ? "on" : ""} aria-pressed={r?.gap === i + 1} aria-label={`Crash after: ${opText(s.design, op)}`}
                    onClick={() => dispatch({ type: "run", gap: i + 1 })}>{r?.gap === i + 1 ? "crashed here" : "crash here"}</button>
                </li>
              )}
            </Fragment>
          );
        })}</ol>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "run", gap: null })}>Run without a crash</PgButton>
          <PgButton onClick={() => dispatch({ type: "all" })} disabled={!gs.some((g) => s.seen[keyOf(s.design, s.dedupe, g)])} title="Crash once yourself first">Crash in every gap, one by one</PgButton>
        </div>
      </div>

      <div className={"dsout-world" + (reduced ? "" : " move")} key={s.runs}>
        <section className={"dsout-box" + (r ? (r.world.order ? " ok" : "") : "")}><span className="label">Orders database</span>
          <p>{!r ? "nothing yet" : r.world.order ? "order 1042" : "no order"}</p>
          {s.design === "outbox" && <p className="muted">{row === "none" ? "outbox: empty" : `outbox: 1 row, ${row}`}</p>}
        </section>
        <section className="dsout-box"><span className="label">Broker</span>
          <p>{!r ? "nothing yet" : r.world.messages ? `${"■".repeat(r.world.messages)} ${n(r.world.messages, "message")}` : "no message"}</p>
        </section>
        <section className={"dsout-box" + (r && r.outcome !== "fine" ? " bad" : "")}><span className="label">Billing</span>
          <p>{!r ? "nothing yet" : r.world.invoices ? `${"■".repeat(r.world.invoices)} ${n(r.world.invoices, "invoice")}` : "no invoice"}</p>
        </section>
      </div>
      <p className={"dsout-say" + (r ? ` ${r.outcome}` : "")} aria-live="polite">{r ? <><b>{OUT[r.outcome]}.</b> {explain(r)}</> : "Choose a gap. The restart is automatic, and you see what is left behind."}</p>

      <div className="pg-card">
        <span className="label">Your crash map{s.dedupe ? " · billing skips repeats" : ""}</span>
        <ul className="dsout-map">{DESIGN_IDS.map((d) => (
          <li key={d}><span>{DESIGNS[d].label}</span><span className="dsout-cells">{gaps(d).map((g) => {
            const x = s.seen[keyOf(d, s.dedupe, g)];
            return <i key={g} className={x?.outcome ?? ""}>{x ? (x.outcome === "fine" ? "ok" : x.outcome) : `gap ${g}`}</i>;
          })}</span></li>
        ))}</ul>
      </div>

      <div className="pg-req">
        <span className="label">Try to: {s.done.length} of {GOALS.length}</span>
        <ul className="dsout-list">{GOALS.map((g) => {
          const got = s.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {tried.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>You tried {crashes.length} different {crashes.length === 1 ? "crash" : "crashes"}. {tried.map((d) => {
            const b = bad(d), all = crashes.filter((x) => x.design === d).length;
            return `${DESIGNS[d].label}: ${b.length ? `${b.length} of ${all} left a problem (${[...new Set(b.map((x) => x.outcome))].join(", ")})` : `none of ${all} left a problem`}.`;
          }).join(" ")}</p>
          <p className="pg-takeaway">Two systems cannot be changed in one step, so some gap always lies between them. Changing the order only changes what the gap does. The outbox makes the event part of the commit, and what remains is a repeat, which a consumer can recognise. A missing event cannot be recognised by anyone.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the transactional outbox pattern on microservices.io", href: "https://microservices.io/patterns/data/transactional-outbox.html" },
        { title: "Confluent's lesson on the dual write problem", href: "https://developer.confluent.io/courses/microservices/the-dual-write-problem/" },
      ]} />
      <style>{`
        .dsout-small { font-size: .88rem; }
        .dsout-steps { list-style: none; margin: 0; padding: 0; display: grid; }
        .dsout-steps > li:not(.dsout-gap) { display: grid; grid-template-columns: 4.6em minmax(0, 1fr) auto; gap: 8px; align-items: baseline; border: 1px solid var(--line); background: var(--surface); padding: 6px 9px; font-size: .92rem; }
        .dsout-steps > li.done { border-left: 3px solid var(--good); }
        .dsout-steps > li.skipped { opacity: .55; border-left: 3px dashed var(--line); }
        .dsout-steps > li.again { opacity: 1; border-left: 3px solid var(--accent); }
        .dsout-who, .dsout-mark { font-family: var(--f-code); font-size: .64rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
        .dsout-gap { display: grid; justify-items: center; position: relative; padding: 2px 0; }
        .dsout-gap button { border: 1px dashed var(--line); background: var(--bg); font-family: var(--f-code); font-size: .66rem; padding: 3px 12px; color: var(--ink-2); }
        .dsout-gap button:hover { border-color: var(--pain); color: var(--pain); }
        .dsout-gap button.on { border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); }
        .dsout-world { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; }
        .dsout-box { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 4px; align-content: start; }
        .dsout-box p { margin: 0; }
        .dsout-box.bad { border-color: var(--pain); background: var(--pain-bg); }
        .dsout-world.move .dsout-box { animation: pg-hop .3s var(--ease) both; }
        .dsout-world.move .dsout-box:nth-child(2) { animation-delay: .12s; }
        .dsout-world.move .dsout-box:nth-child(3) { animation-delay: .24s; }
        .dsout-say { margin: 0; border-left: 3px solid var(--line); padding: 4px 10px; min-height: 4.2em; }
        .dsout-say.fine { border-color: var(--good); }
        .dsout-say.lost, .dsout-say.invented, .dsout-say.repeated { border-color: var(--pain); }
        .dsout-map { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; font-size: .88rem; }
        .dsout-map li { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 4px; }
        .dsout-cells { display: flex; flex-wrap: wrap; gap: 3px; }
        .dsout-cells i { font: 500 .62rem/1.7 var(--f-code); border: 1px dashed var(--line); padding: 1px 6px; color: var(--ink-2); }
        .dsout-cells i.fine { border-style: solid; background: var(--good-bg); color: var(--good); }
        .dsout-cells i.lost, .dsout-cells i.invented, .dsout-cells i.repeated { border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); }
        .dsout-list { list-style: none; padding-left: 0 !important; }
        .dsout-list li.got { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .dsout-world.move .dsout-box { animation: none; } }
      `}</style>
    </PgFrame>
  );
}
