"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CPUS, QUEUES, RATES, cpus, init, outcome, pct, queueRate, step, type Guess, type Senders } from "./model";

const num = (n: number) => n.toLocaleString("en-US");

export default function InterruptsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const all = cpus(st), now = outcome(st), w = st.worst;

  return (
    <PgFrame title="Who does the rest of the work?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="A server with 4 CPUs receives 240,000 packets a second and loses one in six. Its CPUs are 40% busy on average. What is short?"
        options={[{ value: "buffer", label: "The receive buffer" }, { value: "cpu", label: "One CPU" }, { value: "wire", label: "The network" }]}
        value={st.guess}
        onChange={(value) => dispatch({ type: "guess", value })}
        revealed={st.touched}
        answer="cpu"
        explain="All four queues interrupt CPU 0, and the packet work runs where the interrupt arrived. CPU 0 is full while the other three have almost nothing to do."
      />
      <p className="pg-rule"><b>Send the interrupts of the four queues somewhere else.</b> Watch which CPU gets the work.</p>

      <div className="linux-irq-queues">
        {Array.from({ length: QUEUES }, (_, q) => (
          <div key={q}>
            <span className="label">Queue {q} · {num(queueRate(st, q))} packets/s</span>
            <PgChoice label={`Queue ${q} interrupts`} value={String(st.target[q])} onChange={(v) => dispatch({ type: "move", queue: q, cpu: Number(v) })} options={Array.from({ length: CPUS }, (_, c) => ({ value: String(c), label: `CPU ${c}` }))} />
          </div>
        ))}
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "spread" })}>One CPU for each queue</PgButton>
        <PgButton onClick={() => dispatch({ type: "together" })}>All to CPU 0</PgButton>
      </div>

      <ul className="linux-irq-cpus" aria-live="polite">
        {all.map((c, i) => (
          <li key={i} className={c.lost ? "full" : ""}>
            <div className="linux-irq-top"><b>CPU {i}</b><span>{pct(1 - c.idle)} busy</span></div>
            <div className="linux-irq-bar" aria-hidden="true"><i className="soft" style={{ width: `${c.soft * 100}%` }} /><i className="work" style={{ width: `${c.worker * 100}%` }} /></div>
            <small>
              {c.packets === 0 ? "No packets. Only its worker runs."
                : c.ksoftirqd ? <><b>{num(c.lost)} lost</b> a second. ksoftirqd has taken over, and its worker is {c.slowdown.toFixed(1)}× slower.</>
                : <>Packets take {pct(c.soft)}. {num(c.interrupts)} interrupts/s, worker {c.slowdown.toFixed(1)}× slower.</>}
            </small>
          </li>
        ))}
      </ul>
      <p className="linux-irq-key"><i className="soft" aria-hidden="true" /> packet work (softirq) <i className="work" aria-hidden="true" /> the worker of the service</p>

      <div className="linux-irq-load">
        <div><span className="label">Packets a second</span>
          <PgChoice label="Packets a second" value={String(st.rate)} onChange={(v) => { const r = RATES.find((x) => String(x) === v); if (r) dispatch({ type: "rate", value: r }); }} options={RATES.map((r) => ({ value: String(r), label: `${r / 1000}k` }))} /></div>
        <div><span className="label">They come from</span>
          <PgChoice<Senders> label="They come from" value={st.senders} onChange={(value) => dispatch({ type: "senders", value })} options={[{ value: "many", label: "Many connections" }, { value: "one", label: "One connection" }]} /></div>
      </div>

      <dl className="pg-stats">
        <div className={now.lost ? "bad" : ""}><dt>Lost a second</dt><dd>{num(now.lost)}</dd></div>
        <div><dt>Average CPU</dt><dd>{pct(now.busy)}</dd></div>
        <div className={now.fullest > 0.99 ? "bad" : ""}><dt>Fullest CPU</dt><dd>{pct(now.fullest)}</dd></div>
        <div><dt>CPUs with packets</dt><dd>{now.used} of {CPUS}</dd></div>
      </dl>

      {st.touched && (
        <div className="pg-result" aria-live="polite">
          <p className="pg-takeaway">
            {now.lost > 0 && st.senders === "one"
              ? <>{num(now.lost)} packets a second are lost wherever you send the interrupts. One connection always lands in one queue, and one queue keeps one CPU busy.</>
              : now.lost > 0
              ? <>{num(now.lost)} packets a second are lost at {pct(now.busy)} average CPU. The packet work stays on the {now.used === 1 ? "CPU" : "CPUs"} that took the interrupts.</>
              : w && w.lost > 0
              ? <>You went from {num(w.lost)} lost packets a second to none. The average CPU was {pct(w.busy)} before and is {pct(now.busy)} now, so it never showed the problem. You moved interrupts, and the work followed.</>
              : <>Nothing is lost at this load. Send more packets, or send all interrupts to one CPU.</>}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Linux kernel documentation, Scaling in the Linux networking stack", href: "https://docs.kernel.org/networking/scaling.html" },
        { title: "Linux networking stack from the ground up", href: "https://www.privateinternetaccess.com/blog/linux-networking-stack-from-the-ground-up-part-1/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.linux-irq-queues { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 8px 14px; }
.linux-irq-queues > div, .linux-irq-load > div { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.linux-irq-cpus { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 8px; }
.linux-irq-cpus li { border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; align-content: start; }
.linux-irq-cpus li.full { border-left-color: var(--pain); }
.linux-irq-top { display: flex; justify-content: space-between; gap: 8px; }
.linux-irq-top span { font-family: var(--f-code); font-size: .85rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.linux-irq-bar { display: flex; width: 100%; height: 20px; border: 1px solid var(--line); background: var(--surface); }
.linux-irq-bar i { display: block; height: 100%; transition: width .3s ease; }
.linux-irq-bar .soft, .linux-irq-key .soft { background: var(--pain); }
.linux-irq-bar .work, .linux-irq-key .work { background: var(--accent); }
.linux-irq-cpus small { font-size: .84rem; color: var(--ink-2); min-height: 2.8em; }
.linux-irq-key { margin: 0; font-size: .84rem; color: var(--ink-2); }
.linux-irq-key i { display: inline-block; width: 12px; height: 12px; vertical-align: -1px; margin-left: 6px; }
.linux-irq-load { display: flex; flex-wrap: wrap; gap: 8px 18px; }
@media (prefers-reduced-motion: reduce) { .linux-irq-bar i { transition: none; } }
`;
