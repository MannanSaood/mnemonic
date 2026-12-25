"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CORES, HEAD, NVME_MAX, PAGES, PLACES, SCHEDS, complete, count, hddMs, init, ms, nvmeMs, orderOf, rate, requests, step, sweep, type Disk, type Guess, type Req, type Sched } from "./model";

const name = (r: Req) => (r.from === r.to ? `${r.from}` : `${r.from} to ${r.to}`);

export default function BlockLayerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const all = requests(st.merge), order = orderOf(st), done = complete(st);
  const at = order.length ? order[order.length - 1].to : HEAD;
  const rows = [
    { label: "As they came, not merged", rs: requests(false) },
    { label: "As they came, neighbours merged", rs: requests(true) },
    { label: "Scheduler: one way, then back to the start", rs: sweep(requests(true)) },
    ...(done ? [{ label: "Your order", rs: order }] : []),
  ];
  const rates = (Object.keys(SCHEDS) as Sched[]).map((k) => ({ k, ...rate(st.disk, k, st.cores) }));
  const top = Math.max(...rates.map((r) => r.perSecond));
  const [none, , bfq] = rates;
  const limit = { cores: "The cores cannot ask faster", lock: "The cores wait for the lock", disk: "The disk is busy all the time" };

  return (
    <PgFrame title="You are the scheduler" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="A good order saves a hard disk a third of its time or more. The same requests go to an NVMe disk, in the same good order. What does the order save there?"
        options={[{ value: "same", label: "About as much" }, { value: "some", label: "Half as much" }, { value: "none", label: "Nothing" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.finished}
        answer="none"
        explain="The hard disk saves travel. An NVMe disk has no arm, and it works on all of these requests side by side."
      />

      <div className="lbl-top">
        <p className="lbl-p"><b>{PAGES.length} missing pages are waiting. The arm is at place {at}. Choose what it reads next.</b></p>
        <PgChoice label="Neighbours" value={st.merge ? "on" : "off"} onChange={(v) => dispatch({ type: "merge", value: v === "on" })} options={[{ value: "on", label: "Merge neighbours" }, { value: "off", label: "Keep them apart" }]} />
      </div>
      <div className="lbl-strip" aria-hidden="true">
        {all.map((r) => <span key={r.id} className={st.picked.includes(r.id) ? "read" : ""} style={{ left: `${(100 * r.from) / PLACES}%`, width: `calc(${(100 * (r.to - r.from + 1)) / PLACES}% + 3px)` }} />)}
        <i style={{ left: `${(100 * at) / PLACES}%` }} />
      </div>
      <div className="pg-actions">
        {all.map((r) => {
          const n = st.picked.indexOf(r.id);
          return <button key={r.id} type="button" className="pg-btn lbl-req" disabled={n >= 0} onClick={() => dispatch({ type: "pick", id: r.id })} aria-label={`Read ${name(r)}`}>{name(r)}{n >= 0 && <small> · {n + 1}.</small>}</button>;
        })}
      </div>
      <p className="lbl-p" aria-live="polite">
        {order.length === 0 ? `${all.length} requests, listed in the order in which programs asked.` : `${order.length} of ${all.length} read. The hard disk has needed ${ms(hddMs(order))} so far.`}
        {" "}{order.length > 0 && <button type="button" className="pg-btn ghost" onClick={() => dispatch({ type: "again" })}>Start over</button>}
      </p>

      {st.finished && <>
        <table className="lbl-table">
          <thead><tr><th>Order</th><th>Hard disk</th><th>NVMe</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.label} className={r.label === "Your order" ? "you" : ""}><td>{r.label}</td><td>{ms(hddMs(r.rs))}</td><td>{ms(nvmeMs(r.rs))}</td></tr>)}</tbody>
        </table>
        {done && st.merge && hddMs(order) < hddMs(sweep(requests(true))) && <p className="pg-note">You beat the scheduler. It always goes one way, so that a request at the far end is never passed over again and again.</p>}

        <section className="lbl-load">
          <span className="label">Now with many cores that read all day</span>
          <div className="lbl-set">
            <PgChoice<Disk> label="Disk" value={st.disk} onChange={(value) => dispatch({ type: "disk", value })} options={[{ value: "nvme", label: "NVMe" }, { value: "hdd", label: "Hard disk" }]} />
            <PgChoice label="Cores" value={String(st.cores)} onChange={(v) => dispatch({ type: "cores", value: Number(v) })} options={CORES.map((c) => ({ value: String(c), label: `${c} core${c === 1 ? "" : "s"}` }))} />
          </div>
          <div className="lbl-bars" aria-live="polite">
            {rates.map((r) => (
              <div key={r.k}>
                <p><code>{SCHEDS[r.k].label}</code><b>{count(r.perSecond)} reads a second</b></p>
                <div className="lbl-bar" aria-hidden="true"><i className={r.limit} style={{ width: `${(100 * r.perSecond) / top}%` }} /></div>
                <small>{limit[r.limit]}</small>
              </div>
            ))}
          </div>
        </section>

        <div className="pg-result" aria-live="polite">
          <span className="label">What the scheduler was worth</span>
          <p className="pg-takeaway">
            {done && `Your order took ${ms(hddMs(order))} on the hard disk, and ${ms(hddMs(requests(false)))} would have passed without any help. On NVMe both take ${ms(nvmeMs(order))}. `}
            {st.disk === "hdd"
              ? `With ${st.cores} core${st.cores === 1 ? "" : "s"}, sorting lifts the hard disk from ${count(none.perSecond)} to ${count(bfq.perSecond)} reads a second. A lock held for a microsecond is lost in a move of ten milliseconds.`
              : none.limit === "cores"
                ? `One core cannot fill this disk, with or without a scheduler. The extra work costs something, and there is nothing to win.`
                : `With ${st.cores} cores, bfq delivers ${count(bfq.perSecond)} reads a second and none delivers ${count(none.perSecond)}. Sorting saves travel, and here nothing travels. What is left is the price.`}
          </p>
        </div>
        <p className="pg-note">Round numbers, not measurements. The disk&apos;s limit is {count(NVME_MAX)} small reads a second, and a core needs 2 µs per read. The time under the lock, 0.7 µs for mq-deadline and 1.9 µs for bfq, is what the kernel&apos;s own document reports for one older laptop CPU. Real locks get slower when many cores fight for them.</p>
      </>}

      <PgSources links={[
        { title: "Kernel documentation: blk-mq", href: "https://docs.kernel.org/block/blk-mq.html" },
        { title: "Harvey Mudd College: disk scheduling exercises", href: "https://www.cs.hmc.edu/courses/2026/spring/cs105/lectures/lec19-storage/disk-sched/" },
        { title: "Ren et al.: Linux storage schedulers in the NVMe era", href: "https://doi.org/10.1145/3629526.3645053" },
      ]} />

      <style>{`
        .lbl-top { display: grid; gap: 8px; justify-items: start; }
        .lbl-p { margin: 0; }
        .lbl-strip { position: relative; height: 40px; border: 1px solid var(--line); background: var(--bg); overflow: hidden; }
        .lbl-strip span { position: absolute; bottom: 0; height: 20px; background: var(--accent); }
        .lbl-strip span.read { background: var(--line); }
        .lbl-strip i { position: absolute; top: 0; width: 3px; height: 100%; background: var(--pain); transition: left .35s var(--ease); }
        .lbl-req { font-family: var(--f-code); font-size: .82rem; }
        .lbl-table { width: 100%; border-collapse: collapse; font-size: .88rem; }
        .lbl-table th, .lbl-table td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--line); }
        .lbl-table td + td { font-family: var(--f-code); white-space: nowrap; }
        .lbl-table .you td { font-weight: 600; color: var(--accent); }
        .lbl-load { border-top: 1px solid var(--line); padding-top: 12px; display: grid; gap: 10px; }
        .lbl-set { display: flex; flex-wrap: wrap; gap: 8px; }
        .lbl-bars { display: grid; gap: 10px; }
        .lbl-bars p { margin: 0; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px; font-size: .88rem; }
        .lbl-bars small { color: var(--ink-2); }
        .lbl-bar { height: 12px; border: 1px solid var(--line); background: var(--bg); }
        .lbl-bar i { display: block; height: 100%; background: var(--accent); transition: width .3s var(--ease); }
        .lbl-bar i.lock { background: var(--pain); }
        .lbl-bar i.cores { background: var(--ink-2); }
        @media (prefers-reduced-motion: reduce) { .lbl-strip i, .lbl-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
