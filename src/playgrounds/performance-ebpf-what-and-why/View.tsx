"use client";
import { useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  PROGS, RATES,
  copyOut, countInKernel, crashed, crashes, fmtBytes, fmtCpu, init, prog, rejected, revealed, step,
  type Guess, type Outcome, type Rate,
} from "./model";

const num = (n: number) => n.toLocaleString("en");
const LABEL: Record<Rate, string> = { 200: "File opens, 200 a second", 20000: "Writes, 20,000", 400000: "Reads, 400,000", 2000000: "Packets, 2 million" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "busy", label: "It keeps up, only busier" }, { value: "loses", label: "It misses part of the events" }, { value: "waits", label: "Reads slow down to wait for it" },
];

/** Kernel on the left, tool on the right. Dots stand for what crosses the boundary in this second. */
function Side({ title, code, o, rate }: { title: string; code: string; o: Outcome; rate: number }) {
  const dots = Math.max(1, Math.round((Math.log10(o.crossed) / Math.log10(250_000)) * 24));
  return (
    <div className={"pew-side" + (o.lost ? " bad" : "")}>
      <span className="label">{title}</span>
      <code className="pew-code">{code}</code>
      <div className="pew-flow" role="img" aria-label={`${num(rate)} events in the kernel, ${num(o.crossed)} records cross to your tool, ${num(o.lost)} lost`}>
        <span className="pew-box">kernel<b>{num(rate)}</b></span>
        <span className="pew-pipe">{Array.from({ length: 24 }, (_, i) => <i key={i} className={i < dots ? "on" : ""} />)}</span>
        <span className="pew-box">your tool<b>{num(o.crossed)}</b></span>
      </div>
      <dl className="pg-stats">
        <div><dt>Copied out</dt><dd>{fmtBytes(o.bytes)}</dd></div>
        <div className={o.lost ? "bad" : ""}><dt>Events lost</dt><dd>{num(o.lost)}</dd></div>
        <div className={o.kernelCpu + o.toolCpu > 0.5 ? "bad" : ""}><dt>CPU, of one core</dt><dd>{fmtCpu(o.kernelCpu + o.toolCpu)}</dd></div>
      </dl>
    </div>
  );
}

export default function CountWhereItHappensPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [checked, setChecked] = useState(true);
  const a = copyOut(st.rate), b = countInKernel(st.rate);
  const p = st.load && prog(st.load.id);
  const reset = () => { setChecked(true); dispatch({ type: "reset" }); };
  const worst = [...st.ran].sort((x, y) => y - x)[0], wa = copyOut(worst), wb = countInKernel(worst);

  return (
    <PgFrame title="Count where it happens" onReset={reset}>
      <style>{CSS}</style>
      <p className="pg-rule">Your question is <b>which process makes the most calls?</b> Two tools watch the same host for one second. Both run a small program inside the kernel at each event. They differ in what that program sends out.</p>

      <PgPredict<Guess>
        question="Copying every event out works well for 200 file opens a second. You point the same tool at reads, 400,000 a second. What happens?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="loses"
        explain="The buffer between the kernel and the tool fills up. The kernel does not wait for a slow reader, so new records are dropped. The tool still prints a table, and its numbers are too small."
      />

      <div className="pg-card">
        <span className="label">1 · Pick an event to count</span>
        <PgChoice label="Event" value={String(st.rate)} onChange={(x) => dispatch({ type: "rate", value: Number(x) as Rate })}
          options={RATES.map((r) => ({ value: String(r), label: LABEL[r] }))} />
        <div className="pew-sides">
          <Side title="Copy each event out" code="send(record)" o={a} rate={st.rate} />
          <Side title="Count in the kernel" code="count[process] += 1" o={b} rate={st.rate} />
        </div>
        <div className="pew-scroll">
          <table className="pew-table">
            <thead><tr><th>Process</th><th>copied out</th><th>counted</th></tr></thead>
            <tbody>{b.counts.map((c, i) => <tr key={c.name}><td>{c.name}</td><td className={a.lost ? "bad" : ""}>{num(a.counts[i].n)}</td><td>{num(c.n)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="pew-small">Time per event is a round figure picked for this model. The shape is what carries over. One cost grows with events and the other with the number of answers.</p>
      </div>

      <div className="pg-card">
        <span className="label">2 · Break it · load a program into the kernel</span>
        <PgChoice label="How it is loaded" value={checked ? "yes" : "no"} onChange={(x) => setChecked(x === "yes")}
          options={[{ value: "yes", label: "As eBPF, checked first" }, { value: "no", label: "As a kernel module, no check" }]} />
        <div className="pew-progs">
          {PROGS.map((x) => (
            <button key={x.id} className={"pew-prog" + (st.load?.id === x.id ? " on" : "")} aria-pressed={st.load?.id === x.id} onClick={() => dispatch({ type: "load", id: x.id, checked })}>
              <b>{x.name}</b><code>{x.line}</code>
            </button>
          ))}
        </div>
        <div aria-live="polite">
          {st.load && p ? (
            <p className={"pew-verdict " + (crashed(st.load) ? "crash" : st.load.checked && !p.passes ? "stop" : "ok")}>
              <b>{p.name}, {st.load.checked ? "checked" : "not checked"}. </b>{st.load.checked ? p.check : p.unchecked.text}
            </p>
          ) : <p className="pg-empty">Press a program to load it.</p>}
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your second on this host</span>
        <p>
          For {num(worst)} events, copying them out sent {num(wa.crossed)} records and lost {num(wa.lost)}. Counting in the kernel sent {wb.crossed} and lost none.
          {st.loads.length > 0 && ` The check stopped ${rejected(st)} bad program${rejected(st) === 1 ? "" : "s"}, and ${crashes(st)} unchecked one${crashes(st) === 1 ? "" : "s"} broke the kernel.`}
        </p>
        <p className="pg-takeaway">Do the adding up where the events are, and only the answer has to travel. The kernel allows it because it checked the program first. The check makes it safe, and leaves being right to you.</p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, eBPF: one small step", href: "https://www.brendangregg.com/blog/2015-05-15/ebpf-one-small-step.html" },
        { title: "ebpf.io, What is eBPF?", href: "https://ebpf.io/what-is-ebpf/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pew-sides { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pew-side { border: 1px solid var(--line); border-top: 3px solid var(--good); background: var(--surface); padding: 10px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.pew-side.bad { border-top-color: var(--pain); }
.pew-code { font-size: .78rem; }
.pew-flow { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px; align-items: center; }
.pew-box { border: 1px solid var(--line); padding: 4px 8px; font-size: .74rem; color: var(--ink-2); display: grid; text-align: center; }
.pew-box b { font-family: var(--f-code); color: var(--ink); font-variant-numeric: tabular-nums; }
.pew-pipe { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; }
.pew-pipe i { height: 6px; border: 1px solid var(--line); }
.pew-pipe i.on { background: var(--accent); border-color: var(--accent); }
.pew-side.bad .pew-pipe i.on { background: var(--pain); border-color: var(--pain); }
.pew-scroll { overflow-x: auto; }
.pew-table { width: 100%; border-collapse: collapse; font-size: .88rem; }
.pew-table th { text-align: left; font-family: var(--f-code); font-size: .66rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.pew-table th, .pew-table td { border-bottom: 1px solid var(--line); padding: 4px 6px; }
.pew-table th + th, .pew-table td + td { text-align: right; font-variant-numeric: tabular-nums; }
.pew-table td + td { font-family: var(--f-code); }
.pew-table td.bad { color: var(--pain); }
.pew-small { margin: 0; font-size: .84rem; color: var(--ink-2); }
.pew-progs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.pew-prog { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 8px 10px; display: grid; gap: 4px; text-align: left; align-content: start; }
.pew-prog.on { border-color: var(--accent); box-shadow: inset 0 3px 0 var(--accent); }
.pew-prog code { font-size: .7rem; overflow-wrap: anywhere; }
.pew-verdict { margin: 0; padding: 6px 10px; border-left: 3px solid var(--good); }
.pew-verdict.stop { border-left-color: var(--accent); }
.pew-verdict.crash { border-left-color: var(--pain); background: var(--pain-bg); }
@media (max-width: 620px) { .pew-sides { grid-template-columns: 1fr; } .pew-progs { grid-template-columns: 1fr 1fr; } }
`;
