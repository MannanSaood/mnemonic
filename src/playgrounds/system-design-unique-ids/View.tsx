"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  MACHINES, MAX_ORDERS, SCHEMES, SCHEME_NAME, TRIP_MS, duplicates, init, machineNumber, misplaced, step, waited,
  type Order, type Scheme,
} from "./model";

const hex = (x: number) => x.toString(16).padStart(6, "0");
const show = (o: Order, k: Scheme) => (k === "random" ? hex(o.ids.random) : String(o.ids[k]));
const count = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export default function UniqueIdsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const dup = Object.fromEntries(SCHEMES.map((k) => [k, duplicates(s.orders, k)])) as Record<Scheme, Set<number>>;
  const mis = Object.fromEntries(SCHEMES.map((k) => [k, misplaced(s.orders, k)])) as Record<Scheme, Set<number>>;
  const recent = s.orders.slice(-9).reverse();
  const full = s.orders.length >= MAX_ORDERS;
  const wait = waited(s.orders);
  const td = dup.time.size, tm = mis.time.size;
  const firstDup = s.orders.find((o) => dup.time.has(o.n));
  const twin = firstDup && s.orders.find((o) => o.ids.time === firstDup.ids.time);

  let time: string;
  if (firstDup && twin) time = twin.machine === firstDup.machine
    ? `Order ${firstDup.n} got the same time-ordered ID as order ${twin.n}. Machine ${firstDup.machine}'s clock went back and it used the same millisecond twice.`
    : `Orders ${twin.n} and ${firstDup.n} got the same time-ordered ID from machines ${twin.machine} and ${firstDup.machine}, because both use machine number ${firstDup.parts.m}.`;
  else if (tm) time = `No time-ordered ID was repeated, but ${count(tm, "order")} ${tm === 1 ? "sorts" : "sort"} before an order that was placed earlier, because the machines' clocks disagree.`;
  else time = `Time-ordered IDs have no duplicates and sort in the order the orders were placed${wait ? `, at the price of ${wait} ms of waiting` : ""}.`;

  return (
    <PgFrame title="Three order servers" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Machine A numbered orders at 100 and 103 ms. Its clock is then corrected 4 ms back and it takes one more order. Which scheme can hand out an ID it already used?"
        options={[{ value: "shared", label: "Shared counter" }, { value: "random", label: "Random" }, { value: "time", label: "Time + machine + sequence" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.sawBack}
        answer="time"
        explain="A's clock shows a millisecond it has already used, and its sequence starts at 0 again, so all three parts of the ID can be the same. The other two never look at a clock."
      />

      <div className="ui-machines">
        {MACHINES.map((m) => {
          const g = s.gens[m];
          return (
            <div key={m} className="pg-card">
              <span className="label">Machine {m} · number {machineNumber(s, m)}</span>
              <p className={"ui-clock" + (g.offset ? " off" : "")}>
                clock {s.now + g.offset} ms<small>{g.offset === 0 ? "correct" : `${Math.abs(g.offset)} ms ${g.offset < 0 ? "behind" : "ahead"}`}</small>
              </p>
              <div className="pg-actions">
                <PgButton primary title={`Place an order on machine ${m}`} onClick={() => dispatch({ type: "order", machine: m })} disabled={full}>Order on {m}</PgButton>
                <PgButton title={`Set machine ${m}'s clock back 4 ms`} onClick={() => dispatch({ type: "clock", machine: m, by: -4 })} disabled={g.offset <= -12}>−4 ms</PgButton>
                <PgButton title={`Set machine ${m}'s clock forward 4 ms`} onClick={() => dispatch({ type: "clock", machine: m, by: 4 })} disabled={g.offset >= 12}>+4 ms</PgButton>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pg-card">
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "all" })} disabled={full}>One order on each, same ms</PgButton>
          <PgButton onClick={() => dispatch({ type: "burst", machine: "C" })} disabled={full}>6 orders on C, same ms</PgButton>
        </div>
        <label className="ui-check"><input type="checkbox" checked={s.guard} onChange={() => dispatch({ type: "guard" })} /> Wait when the clock is behind the last ID</label>
        <label className="ui-check"><input type="checkbox" checked={s.sameNumber} onChange={() => dispatch({ type: "sameNumber" })} /> Start C with B&apos;s machine number by mistake</label>
        {full && <p className="ui-note">That is all the orders this run holds. Press Reset to start again.</p>}
      </div>

      <div className="pg-card">
        <span className="label">Four schemes, the same {s.orders.length} orders</span>
        <div className="ui-scroll" role="region" aria-label="Score of each scheme" tabIndex={0}>
          <table className="ui-table">
            <thead><tr><th scope="col">Scheme</th><th scope="col">Repeated</th><th scope="col">Out of order</th><th scope="col">Cost</th></tr></thead>
            <tbody>
              {SCHEMES.map((k) => (
                <tr key={k}>
                  <th scope="row">{SCHEME_NAME[k]}</th>
                  <td className={dup[k].size ? "bad" : "ok"}>{dup[k].size}</td>
                  <td className={mis[k].size ? "bad" : "ok"}>{mis[k].size}</td>
                  <td>{k === "shared" ? `${s.orders.length} calls, ${TRIP_MS} ms each` : k === "time" ? `${wait} ms waited` : "none"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Latest orders, newest first · filled: repeated · edge: sorts too early</span>
        <div className="ui-scroll" role="region" aria-label="Latest orders and their IDs" tabIndex={0}>
          <table className="ui-table ui-ids">
            <thead><tr><th scope="col">Order</th><th scope="col">Shared</th><th scope="col">Local</th><th scope="col">Random</th><th scope="col">Time · machine · seq</th></tr></thead>
            <tbody>
              {recent.map((o) => (
                <tr key={o.n}>
                  <th scope="row">{o.n} on {o.machine}<small> at {o.at}</small></th>
                  {SCHEMES.map((k) => (
                    <td key={k} className={(dup[k].has(o.n) ? "dup " : "") + (mis[k].has(o.n) ? "mis" : "")}>
                      {k === "time" ? `${o.parts.t} · ${o.parts.m} · ${o.parts.s}` : show(o, k)}
                      {dup[k].has(o.n) && <span className="ui-sr"> repeated</span>}
                      {mis[k].has(o.n) && <span className="ui-sr"> out of order</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">After {s.orders.length} orders</span>
        <p>{time} The machines&apos; own counters repeated {count(dup.local.size, "ID")}. The shared counter was called {s.orders.length} times.</p>
        <p className="pg-takeaway">
          {td ? "A time-ordered ID is unique only while the clock never repeats and every machine number is different."
            : tm ? "Waiting protects one machine from itself. No machine can see that another one's clock is wrong, so the order is only as good as the clocks."
              : "Time-ordered IDs avoid the call to a shared counter. In return they depend on the clock and on the machine number."}
        </p>
      </div>
      <p className="ui-note">The layout here is tiny so you can fill it: 2 machine bits and 2 sequence bits, 4 IDs per ms. Orders on A, B and C are 1 ms apart unless you send them together.</p>

      <PgSources links={[
        { title: "the original Snowflake README", href: "https://github.com/twitter-archive/snowflake/tree/b3f6a3c6ca8e1b6847baa6ff42bf72201e2c2231" },
        { title: "RFC 9562 on UUIDs", href: "https://www.rfc-editor.org/rfc/rfc9562.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ui-machines { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.ui-clock { margin: 0; font-family: var(--f-code); font-size: .92rem; font-variant-numeric: tabular-nums; display: grid; }
.ui-clock small { font-size: .72rem; color: var(--ink-2); }
.ui-clock.off small { color: var(--pain); }
.ui-check { display: flex; gap: 8px; align-items: center; font-size: .92rem; }
.ui-check input { accent-color: var(--accent); width: 16px; height: 16px; flex: none; }
.ui-note { margin: 0; font-size: .84rem; color: var(--ink-2); }
.ui-scroll { overflow-x: auto; }
.ui-table { border-collapse: collapse; width: 100%; font-size: .84rem; font-variant-numeric: tabular-nums; }
.ui-table th, .ui-table td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--line); }
.ui-table thead th { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); font-weight: 500; }
.ui-table tbody th { font-weight: 500; }
.ui-table .bad { color: var(--pain); font-weight: 700; }
.ui-table .ok { color: var(--good); }
.ui-ids td { font-family: var(--f-code); font-size: .76rem; white-space: nowrap; }
.ui-ids th { white-space: nowrap; }
.ui-ids small { color: var(--ink-2); }
.ui-ids .mis { box-shadow: inset 3px 0 0 var(--pain); }
.ui-ids .dup { background: var(--pain); color: var(--bg); font-weight: 700; }
.ui-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (max-width: 720px) { .ui-machines { grid-template-columns: 1fr; } }
@media (max-width: 480px) { .ui-table th, .ui-table td { padding: 4px 5px; } }
`;
