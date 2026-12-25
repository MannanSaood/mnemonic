"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AMOUNTS, ANSWER, DESIGNS, NAMES, NEW, OLD, ORDERS, fee, init, left, mixedOrders, outcome, play, reader, step, writer,
  type Design, type Guess, type Kind, type Plan, type Who,
} from "./model";

const CSS = `
.gat-lane { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.gat-lane li { border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; font-family: var(--f-code); font-size: .74rem; overflow-wrap: anywhere; }
.gat-lane li.done { color: var(--ink-2); background: var(--bg); }
.gat-lane li.next { border-color: var(--accent); }
.gat-lane i { font-style: normal; color: var(--good); }
.gat-mem { display: flex; flex-wrap: wrap; gap: 8px; }
.gat-mem > div { border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; flex: 1 1 130px; min-width: 0; font-size: .86rem; }
.gat-mem > div.now { border-color: var(--accent); }
.gat-mem b { display: block; font-variant-numeric: tabular-nums; }
.gat-orders { display: grid; grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)); gap: 6px; }
.gat-orders button { border: 1px solid var(--good); background: var(--surface); padding: 5px 4px; display: grid; gap: 2px; justify-items: center; font-size: .78rem; }
.gat-orders button.mixed { border-color: var(--pain); background: var(--pain-bg); }
.gat-orders button[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: 1px; }
.gat-orders code { font-size: .68rem; }
.gat-fee.mixed { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 6px 10px; }
.gat-fee.whole { border-left: 3px solid var(--good); padding: 6px 10px; }
.gat-scroll { overflow-x: auto; }
.gat-sum { width: 100%; border-collapse: collapse; font-size: .84rem; }
.gat-sum th, .gat-sum td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; }
.gat-sum td.bad { color: var(--pain); }
.gat-sum td.ok { color: var(--good); }
`;

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const show = (p: Plan) => `${(p.rate / 100).toFixed(1)}% + ${p.fixed}¢`;
const KIND: Record<Kind, string> = { old: "old plan", new: "new plan", mixed: "neither" };
const WHO: Record<Who, string> = { w: "job", r: "payment" };
const WHY: Record<Design, string> = {
  fields: "Each load is atomic, and nothing ties the two loads together.",
  reversed: "Another order of the stores moves the gap. It does not close it.",
  pointer: "The payment loads the pointer once. Whatever plan it gets, it keeps, and nobody changes that plan.",
  twice: "The plan is swapped whole, but the payment asks for the current plan twice and can get two answers.",
  inplace: "The payment holds the pointer to the plan that the job is writing into. These plain writes are also a data race.",
};

function Lane({ title, lines, ran, onRun, label }: { title: string; lines: [string, string]; ran: number; onRun: () => void; label: string }) {
  return (
    <div className="pg-side">
      <header><h4>{title}</h4><span className={"pg-status" + (ran === 2 ? " done" : "")}>{ran === 2 ? "finished" : `line ${ran + 1} of 2`}</span></header>
      <ol className="gat-lane">
        {lines.map((l, i) => <li key={i} className={i < ran ? "done" : i === ran ? "next" : ""}>{i < ran && <i>done: </i>}{l}</li>)}
      </ol>
      <div className="pg-actions"><PgButton primary disabled={ran === 2} onClick={onRun}>{label}</PgButton></div>
    </div>
  );
}

export default function Atomics() {
  const { state: s, dispatch } = useModel(step, init);
  const m = play(s.design, s.order);
  const o = outcome(s.design, s.order, s.amount);
  const usesPointer = s.design !== "fields" && s.design !== "reversed";
  const seen = s.tried.includes(s.design);
  const bad = s.tried.filter((d) => mixedOrders(d) > 0), good = s.tried.filter((d) => mixedOrders(d) === 0);
  const wrong = fee(s.amount, { rate: NEW.rate, fixed: OLD.fixed }), low = fee(s.amount, { rate: OLD.rate, fixed: NEW.fixed });
  return (
    <PgFrame title="Swap the whole plan" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A finance job changes the fee plan from <b>{show(OLD)}</b> to <b>{show(NEW)}</b>. A payment reads the plan at the same moment. <b>You decide who runs next.</b>
      </p>

      <PgPredict<Guess>
        question="The rate and the fixed part are both atomics. Which fee can the payment be charged?"
        options={[{ value: "whole", label: "The old plan's or the new plan's" }, { value: "mixed", label: "Also one that neither plan has" }]}
        value={s.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.played}
        answer={ANSWER}
        explain="The job makes two stores and the payment makes two loads. If the stores fall between the loads, or the other way round, the payment gets half of each plan."
      />

      <div className="pg-card">
        <span className="label">How the plan is shared</span>
        <PgChoice<Design> label="How the plan is shared" value={s.design} options={DESIGNS.map((d) => ({ value: d, label: NAMES[d] }))} onChange={(design) => dispatch({ type: "design", design })} />
        <span className="label">The payment</span>
        <PgChoice<string> label="Amount of the payment" value={String(s.amount)} options={AMOUNTS.map((a) => ({ value: String(a), label: usd(a) }))} onChange={(a) => dispatch({ type: "amount", amount: AMOUNTS.find((x) => String(x) === a)! })} />
      </div>

      <div className="pg-sides">
        <Lane title="Finance job" lines={writer(s.design)} ran={2 - left(s, "w")} label="Run the job's next line" onRun={() => dispatch({ type: "run", who: "w" })} />
        <Lane title="Payment" lines={reader(s.design)} ran={2 - left(s, "r")} label="Run the payment's next line" onRun={() => dispatch({ type: "run", who: "r" })} />
      </div>

      <div className="gat-mem" aria-live="polite">
        <div className="now"><span className="label">{usesPointer ? "current points to" : "In memory now"}</span><b>{show(m.now)}</b></div>
        {m.built && <div><span className="label">Built, not stored</span><b>{show(m.built)}</b></div>}
        <div><span className="label">The payment has read</span><b>{m.rate === null ? "nothing yet" : `${(m.rate / 100).toFixed(1)}%`}{m.fixed !== null && ` + ${m.fixed}¢`}</b></div>
        {m.held && s.design === "pointer" && <div><span className="label">The payment holds</span><b>{show(m.held)}</b></div>}
      </div>

      {o && (
        <p className={"pg-note gat-fee " + (o.kind === "mixed" ? "mixed" : "whole")} aria-live="polite">
          Fee for {usd(s.amount)}: <b>{usd(o.cents)}</b>. {o.kind === "mixed"
            ? `The old plan says ${usd(fee(s.amount, OLD))} and the new one ${usd(fee(s.amount, NEW))}. ${WHY[s.design]}`
            : `That is the ${KIND[o.kind]}, whole.${s.design === "pointer" ? ` ${WHY.pointer}` : ""}`}
        </p>
      )}

      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "again" })} disabled={s.order.length === 0}>Start this again</PgButton>
        <PgButton primary onClick={() => dispatch({ type: "all" })} disabled={seen}>{seen ? "All six orders tried" : "Try all six orders"}</PgButton>
      </div>

      {seen && (
        <div className="pg-card">
          <span className="label">{NAMES[s.design]}: every order of the four lines</span>
          <div className="gat-orders">
            {ORDERS.map((ord) => {
              const x = outcome(s.design, ord, s.amount)!;
              return (
                <button key={ord.join("")} className={x.kind} aria-pressed={s.order.join("") === ord.join("")} onClick={() => dispatch({ type: "replay", order: ord })}
                  aria-label={`Replay ${ord.map((w) => WHO[w]).join(", ")}: ${usd(x.cents)}, ${KIND[x.kind]}`}>
                  <code>{ord.map((w) => (w === "w" ? "J" : "P")).join(" ")}</code><b>{usd(x.cents)}</b><span>{KIND[x.kind]}</span>
                </button>
              );
            })}
          </div>
          <p className="pg-note">J is a line of the job and P a line of the payment. Press an order to replay it above.</p>
        </div>
      )}

      {s.tried.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <div className="gat-scroll" tabIndex={0} role="group" aria-label="Table of the designs you tried">
            <table className="gat-sum">
              <thead><tr><th scope="col">Design</th><th scope="col">Orders with a fee nobody set</th></tr></thead>
              <tbody>{s.tried.map((d) => <tr key={d}><td>{NAMES[d]}</td><td className={mixedOrders(d) ? "bad" : "ok"}>{mixedOrders(d)} of 6</td></tr>)}</tbody>
            </table>
          </div>
          {bad.length > 0 && good.length > 0 ? (
            <p className="pg-takeaway">
              Your {usd(s.amount)} payment should cost {usd(fee(s.amount, OLD))} or {usd(fee(s.amount, NEW))}. Outside those, you found fees such as {usd(bad.includes("fields") ? wrong : low)} in {bad.map((d) => `${mixedOrders(d)} of 6 orders with ${NAMES[d]}`).join(" and ")}. One pointer, loaded once, gave 0 of 6. An atomic protects one word, so make the whole plan hang on one word.
            </p>
          ) : <p>{bad.length > 0 ? "Now find a design where no order goes wrong." : "Now find a design that does go wrong, although it uses atomics."}</p>}
        </div>
      )}

      <p className="pg-note">Go&apos;s atomics behave as if they ran in one order that all goroutines agree on, so these six are all the orders for the atomic designs. Changed in place, the fields are plain memory, and a data race can do more than these six.</p>
      <PgSources links={[
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
        { title: "the RCU picture in Rust Atomics and Locks", href: "https://marabos.nl/atomics/inspiration.html" },
        { title: "the Go memory model", href: "https://go.dev/ref/mem" },
      ]} />
    </PgFrame>
  );
}
