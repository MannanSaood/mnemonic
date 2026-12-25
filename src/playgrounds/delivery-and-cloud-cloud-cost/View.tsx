"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { bill, FIXES, init, per1000, regret, running, step, total, type Fix, type LineId, type Prices } from "./model";

type Guess = "now" | "later";
const LINE: Record<LineId, string> = { machines: "Machines", storage: "Storage", internet: "Traffic to customers", gateway: "Translation gateway", zones: "Traffic between zones" };
const FIX: Record<Fix, { name: string; price: string }> = {
  idle: { name: "Turn off 5 idle test machines", price: "Somebody starts them when they are needed." },
  small: { name: "Send photos in the size of the screen", price: "A few days of work, and more files to keep." },
  cache: { name: "Put a delivery network in front", price: "A changed photo can stay old for a while." },
  direct: { name: "Give machines a direct way to the storage", price: "One setting in the network." },
  near: { name: "Call the copy in the same zone first", price: "The load can be uneven between zones." },
  cold: { name: "Move old photos to cold storage", price: "Reading them costs extra." },
};
const PRICE: Record<keyof Prices, string> = { machine: "Machine, per hour", hot: "Storage, GB and month", cold: "Cold storage, GB and month", read: "Reading cold storage, GB", out: "To the internet, GB", cdn: "Through the delivery network, GB", gateway: "Through the gateway, GB", zone: "Between zones, GB, both sides", discount: "Discount of the contract, %" };
const n = (x: number) => Math.round(x).toLocaleString("en-US");

export default function CloudCostPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [start] = useState(() => ({ total: total(init()), top: Math.max(...bill(init()).map((l) => l.cost)) }));
  const lines = bill(s), sum = total(s), top = Math.max(start.top, ...lines.map((l) => l.cost)), lost = regret(s);
  const base = total({ ...init(), customers: s.customers, prices: s.prices });
  return (
    <PgFrame title="The bill of a photo service" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="The provider offers a lower price if you promise to pay for today's machines for a year. When do you sign?"
        options={[{ value: "now", label: "Today, the discount starts at once" }, { value: "later", label: "After cleaning up" }]}
        value={guess} onChange={setGuess} revealed={s.signed !== null} answer="later"
        explain="The contract counts the machines that run on that day. Idle ones are then paid for a year, with a discount."
      />
      <div className="dcb-top" aria-live="polite">
        <div><span className="label">Bill per month</span><strong>{n(sum)}</strong></div>
        <div><span className="label">Per 1,000 customers</span><strong>{per1000(s).toFixed(2)}</strong></div>
        <label><span className="label">Customers per month</span><input type="number" min={1000} step={50000} value={s.customers} onChange={(e) => dispatch({ type: "customers", value: e.target.valueAsNumber })} /></label>
        <PgButton onClick={() => dispatch({ type: "customers", value: s.customers * 2 })}>Double the customers</PgButton>
      </div>
      <ul className="dcb-lines" aria-live="polite">
        {lines.map((l) => <li key={l.id}><span><b>{LINE[l.id]}</b><small>{l.use}</small></span><div aria-hidden="true"><i style={{ width: `${top ? (l.cost / top) * 100 : 0}%` }} /></div><b>{n(l.cost)}</b></li>)}
      </ul>
      <div className="dcb-fixes" role="group" aria-label="What you can do">
        {FIXES.map((f) => {
          const on = s.done.includes(f), saves = Math.abs(total(step(s, { type: "fix", id: f })) - sum);
          return <button key={f} aria-pressed={on} onClick={() => dispatch({ type: "fix", id: f })}><b>{on ? "✓ " : ""}{FIX[f].name}</b><span>{on ? "saves" : "would save"} {n(saves)} a month</span><small>{FIX[f].price}</small></button>;
        })}
        <button className="sign" disabled={s.signed !== null} onClick={() => dispatch({ type: "sign" })}><b>{s.signed !== null ? `✓ Signed for ${s.signed} machines` : `Sign for ${running(s)} machines for a year`}</b><span>{s.prices.discount}% less for each of them</span><small>You cannot take it back. Only Start over does.</small></button>
      </div>
      <details className="pg-card"><summary>Prices. The numbers are examples, enter your own</summary>
        <div className="dcb-prices">{(Object.keys(PRICE) as (keyof Prices)[]).map((k) => <label key={k}><span>{PRICE[k]}</span><input type="number" min={0} step="any" value={s.prices[k]} onChange={(e) => dispatch({ type: "price", key: k, value: e.target.valueAsNumber })} /></label>)}</div>
      </details>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your bill</span>
        <p>One thousand customers cost <b>{per1000(s).toFixed(2)}</b> a month. {base > sum ? <>Your decisions save <b>{n(base - sum)}</b> of {n(base)}, which is <b>{Math.round((1 - sum / base) * 100)}%</b>.</> : "You have not changed anything yet."}{lost > 0 && <> The contract pays for machines you turned off: <b>{n(lost)}</b> in a year.</>}</p>
        <p className="pg-takeaway">{lost > 0 ? "First remove what you do not need, then promise the rest. A discount on waste is still waste." : s.signed !== null && s.signedFirst ? "The contract includes the idle machines. Turn them off now, and see what you keep paying." : s.signed !== null ? "This is the right order: see it, stop it, shrink it, move it less, and only then promise it." : s.done.length === 0 ? "Behind each line is a decision in the design. Pick the one that saves the most for the least work." : "Some measures share the same gigabytes. After one, the next saves less, so look again before each step."}</p>
      </div>
      <PgSources links={[{ title: "which data transfer is charged", href: "https://docs.aws.amazon.com/cur/latest/userguide/cur-data-transfers-charges.html" }, { title: "unit economics", href: "https://www.finops.org/framework/capabilities/unit-economics/" }]} />
      <style>{`
        .dcb-top { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); align-items: end; }
        .dcb-top > div, .dcb-top > label { display: grid; gap: 2px; }
        .dcb-top strong { font-size: 1.5rem; }
        .dcb-top input, .dcb-prices input { width: 100%; font: inherit; font-family: var(--f-code); padding: 4px 6px; border: 1px solid var(--line); background: var(--surface); color: inherit; }
        .dcb-lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .dcb-lines li { display: grid; grid-template-columns: minmax(130px, 1.2fr) minmax(60px, 2fr) 56px; gap: 8px; align-items: center; font-size: .86rem; }
        .dcb-lines li > b { text-align: right; font-family: var(--f-code); }
        .dcb-lines small { display: block; color: var(--muted); font-size: .74rem; }
        .dcb-lines div { height: 12px; background: var(--bg); border: 1px solid var(--line); }
        .dcb-lines i { display: block; height: 100%; background: var(--accent); }
        .dcb-fixes { display: grid; gap: 6px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); }
        .dcb-fixes button { text-align: left; display: grid; gap: 2px; align-content: start; border: 1px solid var(--line); background: var(--surface); padding: 7px 10px; font-size: .84rem; }
        .dcb-fixes button[aria-pressed="true"] { border-color: var(--good); border-left-width: 4px; }
        .dcb-fixes .sign { border-style: dashed; }
        .dcb-fixes small { color: var(--muted); font-size: .74rem; }
        .dcb-prices { display: grid; gap: 8px; margin-top: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); align-items: end; }
        .dcb-prices label { display: grid; gap: 3px; font-size: .8rem; }
      `}</style>
    </PgFrame>
  );
}
