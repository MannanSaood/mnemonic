"use client";
import { useState } from "react";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BLOCKS, callsPerMonth, cheapest, connections, copies, cost, crossover, HOURS, init, PRESETS, step, WAYS, type Block, type Prices, type Way } from "./model";

const NAME: Record<Way, string> = { machine: "Machines", container: "Containers", fn: "Function" };
const NEW: Record<Way, string> = { machine: "minutes, so the peak is always on", container: "seconds to minutes", fn: "under a second to a few seconds, and a caller waits for it" };
const CARE: Record<Way, string> = { machine: "system, runtime and program", container: "image and program", fn: "program" };
const BLOCK: Record<Block, string> = { night: "Night", day: "Day", peak: "Peak" };
const PRICE: Record<keyof Prices, string> = { machine: "One machine, per hour", container: "One container, per hour", million: "Function, per million calls", busy: "Function, per busy hour", hour: "One hour of your time", care: "Hours of care for machines, per month" };
const money = (n: number) => (n > 0 && n < 10 ? n.toFixed(2) : Math.round(n).toLocaleString("en-US"));

export default function ChoosingComputePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Way | null>(null);
  const [asked, setAsked] = useState(true);
  const top = Math.max(...WAYS.map((w) => cost(s, w))), best = cheapest(s), cross = crossover(s);
  const over = connections(s, best) > s.limit;
  const preset = (id: string) => { if (guess) setAsked(false); dispatch({ type: "preset", id }); };
  return (
    <PgFrame title="One load, three bills" onReset={() => { setGuess(null); setAsked(true); dispatch({ type: "reset" }); }}>
      {asked && <PgPredict<Way>
        question="A shop has a quiet night, a normal day and two busy hours in the evening. Which way is the cheapest with the example prices?"
        options={WAYS.map((w) => ({ value: w, label: NAME[w] }))}
        value={guess} onChange={setGuess} revealed={guess !== null} answer="container"
        explain="Containers follow the load, so the evening costs two hours and not a whole day. The function is paid for every busy second, and this shop is busy."
      />}
      <div className="pg-actions" role="group" aria-label="Example loads">
        {PRESETS.map((p) => <button key={p.id} className="pg-btn" aria-pressed={p.load === s.load} onClick={() => preset(p.id)}>{p.name}</button>)}
      </div>
      <fieldset className="dcc-set"><legend className="label">Your load, in calls per second</legend>
        {BLOCKS.map((b) => <label key={b}><span>{BLOCK[b]}, {HOURS[b]} h</span><input type="number" min={0} step="any" value={s.load[b]} onChange={(e) => dispatch({ type: "load", key: b, value: e.target.valueAsNumber })} /></label>)}
        <label><span>One call takes, in ms</span><input type="number" min={0} step="any" value={s.load.ms} onChange={(e) => dispatch({ type: "load", key: "ms", value: e.target.valueAsNumber })} /></label>
      </fieldset>
      {guess === null ? <p className="pg-note">Choose an answer above to see the bills.</p> : <>
        <div className="dcc-ways" aria-live="polite">
          {WAYS.map((w) => {
            const c = cost(s, w), con = connections(s, w);
            return (
              <section key={w} className={w === best ? "best" : ""}>
                <b>{NAME[w]}{w === best ? ", cheapest" : ""}</b>
                <strong>{money(c)}<small> per month</small></strong>
                <div className="dcc-bar" aria-hidden="true"><i style={{ width: `${top ? Math.max(1, (c / top) * 100) : 0}%` }} /></div>
                <dl>
                  <dt>Copies</dt><dd>{w === "machine" ? `${Math.max(...BLOCKS.map((b) => copies(s, b)))} all day` : w === "container" ? BLOCKS.map((b) => copies(s, b)).join(" / ") : `up to ${con}, or none`}</dd>
                  <dt>Connections</dt><dd className={con > s.limit ? "bad" : ""}>{con} of {s.limit}{con > s.limit ? ", too many" : ""}</dd>
                  <dt>A new copy takes</dt><dd>{NEW[w]}</dd>
                  <dt>You look after</dt><dd>{CARE[w]}</dd>
                </dl>
              </section>
            );
          })}
        </div>
        <details className="pg-card"><summary>Prices and limits. The numbers are examples, enter your own</summary>
          <div className="dcc-set">
            {(Object.keys(PRICE) as (keyof Prices)[]).map((k) => <label key={k}><span>{PRICE[k]}</span><input type="number" min={0} step="any" value={s.prices[k]} onChange={(e) => dispatch({ type: "price", key: k, value: e.target.valueAsNumber })} /></label>)}
            <label><span>Connections the database allows</span><input type="number" min={0} value={s.limit} onChange={(e) => dispatch({ type: "limit", value: e.target.valueAsNumber })} /></label>
          </div>
          <p className="pg-note">A server copy works on {s.perCopy} calls at a time with {s.pool} connections, and at least two copies run.</p>
        </details>
        <div className="pg-result" aria-live="polite">
          <span className="label">Your load</span>
          <p>With <b>{money(callsPerMonth(s.load) / 1e6)}</b> million calls a month, the cheapest way is <b>{NAME[best]}</b> at <b>{money(cost(s, best))}</b>. {cross === null ? "" : cross >= 1 ? <>The function stays cheaper than containers until the load is about <b>{money(cross)}</b> times as high.</> : <>The function would be cheaper than containers only with less than <b>{money(cross * 100)}%</b> of this load.</>}</p>
          <p className="pg-takeaway">{over ? "The cheapest way needs more connections than the database has. Limit the copies, or put a proxy or a queue in between." : best === "fn" ? "You pay for work and not for waiting. Set a limit for the copies before the first burst." : best === "machine" ? "A flat load suits machines. Add the hours for updates and repairs before you decide." : "The load changes, and something always runs. That is where containers fit."}</p>
        </div>
      </>}
      <PgSources links={[{ title: "copies at the same time, and how to limit them", href: "https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html" }, { title: "the life of a function copy", href: "https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html" }]} />
      <style>{`
        .dcc-set { border: 0; margin: 0; padding: 0; display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); align-items: end; }
        .dcc-set label { display: grid; gap: 3px; font-size: .82rem; }
        .dcc-set input { width: 100%; font: inherit; font-family: var(--f-code); padding: 4px 6px; border: 1px solid var(--line); background: var(--surface); color: inherit; }
        .dcc-ways { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); }
        .dcc-ways section { border: 1px solid var(--line); border-top: 4px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; align-content: start; }
        .dcc-ways .best { border-top-color: var(--good); }
        .dcc-ways strong { font-size: 1.3rem; }
        .dcc-ways small { font-size: .76rem; font-weight: 400; }
        .dcc-bar { height: 8px; background: var(--bg); border: 1px solid var(--line); }
        .dcc-bar i { display: block; height: 100%; background: var(--accent); }
        .dcc-ways dl { margin: 0; display: grid; gap: 1px; font-size: .82rem; }
        .dcc-ways dt { color: var(--muted); font-size: .74rem; }
        .dcc-ways dd { margin: 0 0 4px; }
        .dcc-ways .bad { color: var(--pain); font-weight: 700; }
      `}</style>
    </PgFrame>
  );
}
