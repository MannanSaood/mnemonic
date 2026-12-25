"use client";
import type { ReactNode } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DEPTHS, LOADS, READS, SLOTS, WAYS, cost, full, init, reordered, show, step, type Guess, type Load, type Way } from "./model";

const NAME: Record<Way, (d: number) => string> = {
  one: () => "One read at a time",
  pool: (d) => `Pool of ${d} thread${d === 1 ? "" : "s"}`,
  ring: (d) => `Ring, ${d} read${d === 1 ? "" : "s"} per call`,
};

export default function IoUringPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = Object.fromEntries(WAYS.map((w) => [w, cost(w, st.load, st.depth)])) as Record<Way, ReturnType<typeof cost>>;
  const max = Math.max(...WAYS.map((w) => c[w].time));
  const ring = st.ring, sent = ring.next - 1;
  const slots = (ids: number[], label: string, empty: string) => (
    <div className="liu-box"><span className="label">{label}</span>
      <div className="liu-slots">{ids.length === 0 ? <small>{empty}</small> : ids.map((id) => <b key={id}>{id}</b>)}</div>
    </div>
  );

  return (
    <PgFrame title="What the ring saves" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question={`A page needs ${READS} blocks of 4 KB from a disk. A pool of 64 threads makes ${READS} system calls and takes about 0.8 ms. A shared ring hands over 64 reads per call, so it makes 4. How long does the ring take?`}
        options={[{ value: "much", label: "About a 60th of it" }, { value: "little", label: "About the same" }, { value: "slower", label: "Much longer" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.ran}
        answer="little"
        explain="Both keep 64 reads going at once, and the time is mostly the disk's. What shrinks is the CPU time spent on asking."
      />
      {!st.ran && <div className="pg-actions"><PgButton primary disabled={!st.prediction} onClick={() => dispatch({ type: "run" })}>Read the {READS} blocks</PgButton></div>}

      {st.ran && <>
        <div className="liu-set">
          <div><span className="label">Each read</span>
            <PgChoice<Load> label="Each read" value={st.load} onChange={(value) => dispatch({ type: "load", value })} options={(Object.keys(LOADS) as Load[]).map((l) => ({ value: l, label: LOADS[l].label }))} /></div>
          <div><span className="label">Reads at a time</span>
            <PgChoice label="Reads at a time" value={String(st.depth)} onChange={(v) => dispatch({ type: "depth", value: Number(v) })} options={DEPTHS.map((d) => ({ value: String(d), label: String(d) }))} /></div>
        </div>

        <div className="liu-ways" aria-live="polite">
          {WAYS.map((w) => (
            <div key={w} className="liu-way">
              <b>{NAME[w](st.depth)}</b>
              <div className="liu-bar" aria-hidden="true"><i className={w} style={{ width: `${Math.max(0.5, (100 * c[w].time) / max)}%` }} /></div>
              <dl>
                <div><dt>finished after</dt><dd>{show(c[w].time)}</dd></div>
                <div><dt>system calls</dt><dd>{c[w].calls}</dd></div>
                <div><dt>CPU for asking</dt><dd>{show(c[w].asking)}</dd></div>
              </dl>
            </div>
          ))}
        </div>

        <div className="pg-result" aria-live="polite">
          <span className="label">What it bought here</span>
          <p className="pg-takeaway">
            {st.depth === 1
              ? `With one read per call the ring makes ${c.ring.calls} system calls, the same as before, and takes ${show(c.ring.time)}. A ring helps only if you hand over several requests at once.`
              : st.load === "large"
                ? `All of ${READS} MB has to come off the disk, and that takes ${show(c.ring.time)} with a pool or a ring. ${c.pool.calls - c.ring.calls} saved calls do not show next to it.`
                : st.load === "cached"
                  ? `Nothing waits for a disk here. The ring takes ${show(c.ring.time)} and the plain loop ${show(c.one.time)}, because copying the data is most of the work. A pool is slower than the loop, since waking threads costs more than the reads.`
                  : `${st.depth} reads at a time cut ${show(c.one.time)} to ${show(c.pool.time)} with threads and ${show(c.ring.time)} with a ring. The ring needed ${c.ring.calls} calls and not ${c.pool.calls}, and ${show(c.ring.asking)} of CPU for asking and not ${show(c.pool.asking)}. It changed how you ask. The disk is as fast as before.`}
          </p>
        </div>
        <p className="pg-note">Round numbers for a fast NVMe disk, not measurements: 0.3 µs per system call, 5 µs to put a thread to sleep and wake it, 80 µs per small read, 3 GB a second.</p>
      </>}

      <ByHand title="The two rings, by hand">
        <div className="liu-rings">
          {slots(ring.sq, "Submission ring", "empty")}
          <div className="liu-box"><span className="label">Disk is working on</span>
            <div className="liu-slots">{ring.disk.length === 0 ? <small>nothing</small> : ring.disk.map((id) => <button key={id} type="button" onClick={() => dispatch({ type: "finish", id })} aria-label={`Let the disk finish read ${id}`}>{id}</button>)}</div>
          </div>
          {slots(ring.cq, "Completion ring", "empty")}
        </div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "queue" })} disabled={full(ring)}>Queue a read</PgButton>
          <PgButton onClick={() => dispatch({ type: "enter" })} disabled={ring.sq.length === 0}>Call io_uring_enter</PgButton>
          <PgButton onClick={() => dispatch({ type: "collect" })} disabled={ring.cq.length === 0}>Collect the results</PgButton>
        </div>
        <p className="liu-line" aria-live="polite">
          {sent === 0
            ? "Queue a few reads. This only writes to memory."
            : `${sent} read${sent === 1 ? "" : "s"} queued, ${ring.got.length} collected, ${ring.calls} system call${ring.calls === 1 ? "" : "s"}. ${ring.disk.length ? "Click a number to let the disk finish it, in any order." : ring.cq.length ? "Collecting reads shared memory, so it needs no call." : ring.sq.length ? "The kernel has not looked at the ring yet." : ""}${reordered(ring) ? " The results came in another order than the requests, so each carries its number." : ""}${full(ring) ? ` All ${SLOTS} slots are in use.` : ""}`}
        </p>
      </ByHand>

      <PgSources links={[
        { title: "Jens Axboe: Efficient IO with io_uring", href: "https://kernel.dk/io_uring.pdf" },
        { title: "Unseel: io_uring animation", href: "https://unseel.pages.dev/cs/io-uring" },
        { title: "man7: io_uring(7)", href: "https://man7.org/linux/man-pages/man7/io_uring.7.html" },
      ]} />

      <style>{`
        .liu-set { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
        .liu-set > div { display: grid; gap: 4px; min-width: 0; align-content: start; }
        .liu-ways { display: grid; gap: 10px; }
        .liu-way { display: grid; gap: 4px; }
        .liu-way > b { font-size: .88rem; }
        .liu-bar { height: 12px; border: 1px solid var(--line); background: var(--bg); }
        .liu-bar i { display: block; height: 100%; background: var(--ink-2); transition: width .3s var(--ease); }
        .liu-bar i.ring { background: var(--accent); }
        .liu-way dl { margin: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
        .liu-way dl div { display: grid; }
        .liu-way dt { font-size: .74rem; color: var(--ink-2); }
        .liu-way dd { margin: 0; font-family: var(--f-code); font-size: .82rem; font-weight: 600; }
        .liu-hand { border-top: 1px solid var(--line); padding-top: 12px; display: grid; gap: 10px; }
        .liu-rings { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
        .liu-box { border: 1px solid var(--line); background: var(--bg); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; min-height: 74px; }
        .liu-slots { display: flex; flex-wrap: wrap; gap: 4px; }
        .liu-slots b, .liu-slots button { font-family: var(--f-code); font-size: .8rem; font-weight: 600; min-width: 28px; padding: 3px 5px; text-align: center; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 0; }
        .liu-slots button { border-color: var(--accent); cursor: pointer; }
        .liu-slots small { color: var(--ink-2); }
        .liu-line { margin: 0; font-size: .88rem; }
        @media (max-width: 520px) { .liu-rings { grid-template-columns: 1fr; } .liu-box { min-height: 0; } }
        @media (prefers-reduced-motion: reduce) { .liu-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}

function ByHand({ title, children }: { title: string; children: ReactNode }) {
  return <section className="liu-hand"><span className="label">{title}</span>{children}</section>;
}
