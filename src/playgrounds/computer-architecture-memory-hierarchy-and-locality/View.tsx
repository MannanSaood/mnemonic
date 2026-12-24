"use client";
import { useEffect, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ELEM, GUESSES, NS, ORDERS, PER_LINE, VALUES,
  compare, init, lineOf, solved, step, time,
  type Machine, type Order, type Prediction, type State,
} from "./model";

const orderName = (o: Order) => (o === "shuffled" ? "Shuffled index" : o === "1" ? "Step 1" : `Step ${o}`);
const us = (ns: number) => `${(ns / 1000).toFixed(1)} µs`;

function Table({ st }: { st: State }) {
  return (
    <div className="mhl-mem" role="img"
      aria-label={`The table: ${VALUES} values. ${st.l1.length * PER_LINE[st.machine]} values are in L1 and ${st.l2.length * PER_LINE[st.machine]} in L2.`}>
      {Array.from({ length: VALUES }, (_, v) => {
        const line = lineOf(st.machine, v);
        const cls = ["mhl-cell", st.l1.includes(line) ? "l1" : st.l2.includes(line) ? "l2" : "", st.last?.value === v ? "cur" : ""].join(" ");
        return <span key={v} className={cls} />;
      })}
    </div>
  );
}

function lastLine(st: State): string {
  if (!st.last) return "Press Read one and watch how many cells light up, or press Run to end.";
  const { value, level } = st.last;
  if (level === "RAM") return `Read value ${value}: not in a cache, ${NS.RAM} ns. RAM sent the whole block around it.`;
  return `Read value ${value}: already in ${level}, ${NS[level]} ns.`;
}

export default function LineSizePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [playing, setPlaying] = useState(false);
  const runs = st.runs[st.machine];
  const guess = st.guess[st.machine];
  const c = compare(st);

  useEffect(() => {
    if (!playing) return;
    if (st.pos >= VALUES) { setPlaying(false); return; }
    const t = setTimeout(() => dispatch({ type: "step", n: 2 }), 40);
    return () => clearTimeout(t);
  }, [playing, st.pos, dispatch]);

  const act = (a: Parameters<typeof dispatch>[0]) => { setPlaying(false); dispatch(a); };
  const play = () => {
    if (reduced) { dispatch({ type: "run" }); return; }
    dispatch({ type: "step", n: 1 });
    setPlaying(true);
  };

  return (
    <PgFrame title="Find the line size" onReset={() => act({ type: "reset" })}>
      <PgPredict<Prediction>
        question={`Machine A reads ${VALUES} values, each once. In step 1 it goes to RAM 32 times, in step 2 64 times, in step 4 128, in step 8 256. What does step 16 do?`}
        options={[{ value: "double", label: "Doubles again" }, { value: "same", label: "Stays at 256" }, { value: "fewer", label: "Falls" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={!!st.runs.A["16"]}
        answer="same"
        explain="There are only 256 reads, and at step 8 every one of them already goes to RAM. Each read lands in a new line there, so jumping further cannot make it worse. The step where the count goes flat is the size of a line."
      />

      <div className="pg-req">
        <span className="label">Read every balance once, in this order</span>
        <div className="mhl-row">
          <span className="pg-place">Machine</span>
          <PgChoice<Machine> label="Machine" value={st.machine} onChange={(v) => act({ type: "machine", value: v })}
            options={[{ value: "A", label: "Machine A" }, { value: "B", label: "Machine B" }]} />
        </div>
        <div className="mhl-orders" role="radiogroup" aria-label="Read order">
          {ORDERS.map((o) => {
            const r = runs[o];
            return (
              <button key={o} role="radio" aria-checked={st.order === o} className="mhl-order" onClick={() => act({ type: "order", value: o })}>
                <span>{orderName(o)}</span>
                <span className="mhl-bar" aria-hidden="true"><i style={{ width: r ? `${(r.RAM / VALUES) * 100}%` : 0 }} /></span>
                <span className="mhl-n">{r ? `${r.RAM} from RAM` : "not run"}</span>
              </button>
            );
          })}
        </div>
        <div className="pg-actions">
          <PgButton onClick={() => act({ type: "step", n: 1 })}>Read one</PgButton>
          <PgButton onClick={play} disabled={playing}>Play</PgButton>
          <PgButton primary onClick={() => act({ type: "run" })}>Run to end</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The table · {VALUES} balances of {ELEM} bytes · read {st.pos}</span>
        <Table st={st} />
        <p className="mhl-legend"><span className="l1">in L1</span><span className="l2">in L2 only</span><span>in RAM only</span></p>
        <p className="mhl-last" aria-live="polite">{lastLine(st)}</p>
      </div>

      <dl className="pg-stats">
        <div><dt>From L1 · {NS.L1} ns</dt><dd>{st.counts.L1}</dd></div>
        <div><dt>From L2 · {NS.L2} ns</dt><dd>{st.counts.L2}</dd></div>
        <div className={st.counts.RAM > VALUES / 2 ? "bad" : ""}><dt>From RAM · {NS.RAM} ns</dt><dd>{st.counts.RAM}</dd></div>
        <div><dt>Time (model)</dt><dd>{us(time(st.counts))}</dd></div>
      </dl>

      <div className="pg-req">
        <span className="label">Your finding</span>
        <p>How many values arrive together on machine {st.machine}?</p>
        <PgChoice<string> label={`Line size of machine ${st.machine}`} value={guess ? String(guess) : ""} onChange={(v) => dispatch({ type: "guess", value: Number(v) as 4 | 8 | 16 })}
          options={GUESSES.map((g) => ({ value: String(g), label: `${g} values (${g * ELEM} B)` }))} />
        <p className="muted" aria-live="polite">
          {guess === null ? "Read one value from a cold start, or find the step where the bars stop growing."
            : solved(st) ? `Yes. One trip to RAM brings ${guess * ELEM} bytes, so ${guess} neighbours cost one trip.${st.machine === "A" ? " Now measure machine B." : ""}`
              : "Not on this machine. Press Read one from a cold start and count the cells that light up."}
        </p>
      </div>

      {c && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs show</span>
          <p>
            On machine {st.machine}, {orderName(c.best).toLowerCase()} went to RAM {c.a.RAM} times and {orderName(c.worst).toLowerCase()} {c.b.RAM} times.
            Both read the same {VALUES} values once: {us(time(c.a))} against {us(time(c.b))}.
          </p>
          <p className="pg-takeaway">Memory arrives a line at a time. Finish with a line before you leave it, and its neighbours are nearly free.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Igor Ostrovsky's Gallery of Processor Cache Effects", href: "http://igoro.com/archive/gallery-of-processor-cache-effects/" },
        { title: "Colin Scott's Latency Numbers Every Programmer Should Know", href: "https://colin-scott.github.io/personal_website/research/interactive_latency.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mhl-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.mhl-orders { display: grid; gap: 3px; }
.mhl-order { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) 7.5em; gap: 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .84rem; text-align: left; color: var(--ink); }
.mhl-order[aria-checked="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.mhl-bar { height: 10px; background: var(--surface-2); }
.mhl-bar i { display: block; height: 100%; background: var(--pain); transition: width .3s var(--ease); }
.mhl-n { font-family: var(--f-code); font-size: .68rem; text-align: right; font-variant-numeric: tabular-nums; }
.mhl-mem { display: grid; grid-template-columns: repeat(32, minmax(0, 1fr)); gap: 1px; }
.mhl-cell { height: 14px; background: var(--surface-2); }
.mhl-cell.l1 { background: var(--accent); }
.mhl-cell.l2 { background: color-mix(in srgb, var(--accent) 40%, var(--surface)); }
.mhl-cell.cur { outline: 2px solid var(--ink); position: relative; z-index: 1; }
.mhl-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 0; font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); text-transform: uppercase; letter-spacing: .05em; }
.mhl-legend span::before { content: ""; display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; background: var(--surface-2); }
.mhl-legend .l1::before { background: var(--accent); }
.mhl-legend .l2::before { background: color-mix(in srgb, var(--accent) 40%, var(--surface)); }
.mhl-last { margin: 0; font-size: .92rem; min-height: 2.8em; }
@media (max-width: 520px) {
  .mhl-order { grid-template-columns: 1fr auto; }
  .mhl-order .mhl-bar { grid-column: 1 / -1; grid-row: 2; }
  .mhl-cell { height: 11px; }
}
@media (prefers-reduced-motion: reduce) { .mhl-bar i { transition: none; } }
`;
