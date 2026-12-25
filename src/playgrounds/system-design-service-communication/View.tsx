"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DOWN_FROM, DOWN_TO, MESSAGE_MS, ORDERS, STEPS, hour, init, pageMs, solved, step, type Fate, type Fault, type Mode, type Text } from "./model";

const FATE: Record<Fate, { mark: string; name: string }> = {
  ok: { mark: "✓", name: "done, page was right" },
  told: { mark: "–", name: "refused at once, with the reason" },
  owed: { mark: "…", name: "finished later, as the page said" },
  lost: { mark: "✕", name: "error page, order lost" },
  untrue: { mark: "!", name: "the page said something untrue" },
  cancelled: { mark: "c", name: "cancelled after the customer left" },
};
const FATES = Object.keys(FATE) as Fate[];
const BAD: Fate[] = ["lost", "untrue", "cancelled"];
const sec = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export default function WaitOrMessagePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const h = hour(s), first = hour(init()), full = first.pageMs;
  const changed = STEPS.some((x) => s.modes[x.id] === "later") || s.text === "honest";
  const later = STEPS.filter((x) => s.modes[x.id] === "later");
  const done = solved(s);
  const next = h.count.lost ? (s.down === "queue" ? "The orders now depend on the queue being up. Something always has to be there to say yes."
      : `Orders are lost because the customer waits for a service that is down${h.refunds ? `, and ${h.refunds} of them had already paid` : ""}.`)
    : h.count.untrue ? "Nobody saw an error. Some customers read a promise that was not kept, or not yet. Look at what the page says, and at what the customer should have heard at once."
    : h.count.cancelled ? `The page is honest now. Still, ${h.count.cancelled} customers left before a no reached them. Which of the calls can say no?`
    : s.down !== "parcel" ? "Now try the outage of the parcel service with the same settings."
    : "No order lost, nobody misled. The customer waits only for the answers that can be no.";

  return (
    <PgFrame title="Wait for it, or send a message" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You turn all four calls into messages, so the page answers at once and never shows an error. In this hour the bank declines 6 of the 60 cards. What do those 6 customers read on the page?"
        options={[{ value: "declined", label: "Your card was declined" }, { value: "confirmed", label: "Order confirmed" }, { value: "error", label: "An error page" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="confirmed"
        explain="The page was sent before the bank was asked. Accepted means that the message is safe in the queue. It says nothing about the outcome, and the old text still does."
      />

      <div className="sc-main">
        <div className="pg-card">
          <span className="label">Behind the button &quot;Place order&quot;</span>
          <ol className="sc-steps">
            {STEPS.map((x) => (
              <li key={x.id} className={s.down === x.id ? "down" : ""}>
                <span><b>{x.name}</b> <small>{sec(x.ms)}{s.down === x.id ? " · down 20 min" : ""}</small></span>
                <PgChoice<Mode> label={x.name} value={s.modes[x.id]} onChange={(mode) => dispatch({ type: "mode", step: x.id, mode })}
                  options={[{ value: "wait", label: "Wait" }, { value: "later", label: "Message" }]} />
              </li>
            ))}
          </ol>
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "all", mode: "wait" })}>Wait for all</PgButton>
            <PgButton onClick={() => dispatch({ type: "all", mode: "later" })}>All as messages</PgButton>
          </div>
          <span className="label">When the order is taken, the page says</span>
          <PgChoice<Text> label="Text on the page" value={s.text} onChange={(text) => dispatch({ type: "text", text })}
            options={[{ value: "confirmed", label: "Order confirmed, parcel booked" }, { value: "honest", label: "What is done and what is to come" }]} />
          <span className="label">Down from minute {DOWN_FROM} to {DOWN_TO}</span>
          <PgChoice<Fault> label="What is down" value={s.down} onChange={(down) => dispatch({ type: "down", down })}
            options={[{ value: "parcel", label: "Parcel" }, { value: "payment", label: "Payment" }, { value: "stock", label: "Stock" }, { value: "invoice", label: "Invoice" }, { value: "queue", label: "The queue" }, { value: "none", label: "Nothing" }]} />
        </div>

        <div className="pg-card">
          <span className="label">The customer waits {sec(h.pageMs)}</span>
          <div className="sc-bar" role="img" aria-label={`${sec(h.pageMs)} of the ${sec(full)} when every call is waited for`}>
            {STEPS.map((x) => <i key={x.id} className={s.modes[x.id]} style={{ width: `${((s.modes[x.id] === "wait" ? x.ms : MESSAGE_MS) / full) * 100}%` }} />)}
          </div>
          <span className="label">One hour, one order a minute</span>
          <div className="sc-rows">
            {[0, 20, 40].map((from) => (
              <div key={from} className={from === DOWN_FROM && s.down !== "none" ? "out" : ""}>
                <small>min {from}</small>
                <div className="sc-cells" role="img" aria-label={`Minutes ${from} to ${from + 19}: ` + FATES.map((f) => [f, h.orders.slice(from, from + 20).filter((o) => o.fate === f).length] as const).filter(([, k]) => k).map(([f, k]) => `${k} ${FATE[f].name}`).join(", ")}>
                  {h.orders.slice(from, from + 20).map((o, i) => <span key={i} className={o.fate}>{FATE[o.fate].mark}</span>)}
                </div>
              </div>
            ))}
          </div>
          <ul className="sc-legend" aria-live="polite">
            {FATES.map((f) => (
              <li key={f} className={h.count[f] === 0 ? "none" : BAD.includes(f) ? "bad" : ""}>
                <span className={`sc-key ${f}`} aria-hidden="true">{FATE[f].mark}</span><b>{h.count[f]}</b> {FATE[f].name}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="sc-next" aria-live="polite">{next}</p>

      {changed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your hour</span>
          <p>
            With every call waited for and the parcel service down, a customer waited {sec(first.pageMs)} and {n(first.count.lost, "order")} of {ORDERS} were lost, all of them after the card was charged.
            In yours, a customer waits {sec(h.pageMs)}, {n(h.count.lost, "order")} {h.count.lost === 1 ? "is" : "are"} lost, {h.count.untrue} read something untrue and {h.count.cancelled} hear a no too late.
            {h.longest > 0 && ` The oldest message waited ${h.longest} minutes and was still done.`}
          </p>
          <p className="pg-takeaway">
            {done
              ? `Wait for the calls whose no the customer must hear. Send ${later.map((x) => x.name.toLowerCase()).join(" and ")} as a message, and say on the page that it is still to come.`
              : "A message removes the wait and the shared outage. It also removes the answer, so somebody has to tell the customer later."}
          </p>
        </div>
      )}
      <p className="sc-note">Assumed: the times above, one order a minute, 3 sold-out items and 6 declined cards. Handing over a message takes {MESSAGE_MS} ms, so four of them take {pageMs({ stock: "later", payment: "later", parcel: "later", invoice: "later" })} ms with the shop&apos;s own work.</p>

      <PgSources links={[
        { title: "an interactive article on queues in front of a web server", href: "https://encore.dev/blog/queueing" },
        { title: "the asynchronous request-reply pattern", href: "https://learn.microsoft.com/en-us/azure/architecture/patterns/asynchronous-request-reply" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sc-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 12px; align-items: start; }
.sc-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line); }
.sc-steps li { background: var(--surface); padding: 6px 8px; display: flex; flex-wrap: wrap; gap: 4px 8px; justify-content: space-between; align-items: center; border-left: 3px solid transparent; }
.sc-steps li.down { border-left-color: var(--pain); }
.sc-steps b { font-size: .95rem; }
.sc-steps small { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); white-space: nowrap; }
.sc-steps li.down small { color: var(--pain); }
.sc-bar { display: flex; height: 16px; border: 1px solid var(--line); background: var(--surface); }
.sc-bar i { display: block; border-right: 1px solid var(--bg); transition: width .25s var(--ease); }
.sc-bar i.wait { background: var(--ink-2); }
.sc-bar i.later { background: var(--accent); }
.sc-rows { display: grid; gap: 4px; }
.sc-rows > div { display: grid; grid-template-columns: 3.6em minmax(0, 1fr); gap: 4px; align-items: center; border-left: 3px solid transparent; padding-left: 3px; }
.sc-rows > div.out { border-left-color: var(--pain); }
.sc-rows small { font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); }
.sc-cells { display: grid; grid-template-columns: repeat(20, minmax(0, 1fr)); gap: 1px; }
.sc-cells span, .sc-key { display: grid; place-items: center; height: 22px; font-family: var(--f-code); font-size: .68rem; font-weight: 600; background: var(--good-bg); color: var(--good); }
.sc-key { width: 18px; height: 18px; }
.sc-cells .told, .sc-key.told { background: var(--surface-2); color: var(--ink-2); }
.sc-cells .owed, .sc-key.owed { background: var(--hl); color: var(--accent); }
.sc-cells .lost, .sc-key.lost { background: var(--pain); color: var(--bg); }
.sc-cells .untrue, .sc-key.untrue, .sc-cells .cancelled, .sc-key.cancelled { background: var(--pain-bg); color: var(--pain); }
.sc-legend { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .9rem; }
.sc-legend li { display: flex; gap: 7px; align-items: center; }
.sc-legend li.none { opacity: .55; }
.sc-legend li.bad b { color: var(--pain); }
.sc-legend b { min-width: 1.3em; text-align: right; font-variant-numeric: tabular-nums; }
.sc-next { margin: 0; font-weight: 600; }
.sc-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (max-width: 760px) { .sc-main { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 420px) { .sc-cells span { font-size: .56rem; } }
@media (prefers-reduced-motion: reduce) { .sc-bar i { transition: none; } }
`;
