"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BLOCKS, CHANNELS, DEPTHS, GOALS, init, step, type Buffers, type Depth, type Disk, type Notice } from "./model";

type Guess = "same" | "fast" | "mixed";
const time = (us: number) => (us < 1000 ? `${Math.round(us)} µs` : `${(us / 1000).toFixed(us < 100000 ? 1 : 0)} ms`);

export default function QueueDepthPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const ran = st.ran, one = st.rows.find((r) => r.disk === "ssd" && r.depth === 1), best = st.rows.filter((r) => r.disk === "ssd" && !r.wrong).sort((a, b) => a.total - b.total)[0];

  return (
    <PgFrame title="How many reads at once?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A program sends 32 reads at once and gives all of them the same buffer. It uses the buffer each time one of them is done. What happens?"
        options={[{ value: "same", label: "Same speed as one at a time" }, { value: "fast", label: "Faster, and all blocks right" }, { value: "mixed", label: "Faster, with wrong blocks" }]}
        value={guess} onChange={setGuess} revealed={st.goals.mixed} answer="mixed"
        explain="The drive works on several reads at the same time and finishes them in its own order. The buffer holds whatever came last."
      />

      <div className="iodma-set">
        <PgChoice<Disk> label="Drive" value={st.disk} onChange={(disk) => dispatch({ type: "set", setup: { disk } })} options={[{ value: "ssd", label: "SSD, 8 channels" }, { value: "hdd", label: "hard disk, one arm" }]} />
        <PgChoice<string> label="Reads under way" value={`${st.depth}`} onChange={(d) => dispatch({ type: "set", setup: { depth: Number(d) as Depth } })} options={DEPTHS.map((d) => ({ value: `${d}`, label: `${d}` }))} />
        <PgChoice<Buffers> label="Buffers" value={st.buffers} onChange={(buffers) => dispatch({ type: "set", setup: { buffers } })} options={[{ value: "one", label: "one for all" }, { value: "own", label: "one for each read" }]} />
        <PgChoice<Notice> label="The CPU learns about it by" value={st.notice} onChange={(notice) => dispatch({ type: "set", setup: { notice } })} options={[{ value: "interrupt", label: "interrupts" }, { value: "poll", label: "looking all the time" }]} />
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Load {BLOCKS} blocks</PgButton></div>

      {ran && (
        <>
          <div className="pg-card">
            <span className="label">What each {st.disk === "ssd" ? "channel" : "arm"} did, {time(ran.total)} in all</span>
            <div className="iodma-lanes" role="img" aria-label={`The drive was busy ${Math.round(ran.used * 100)} percent of the time`}>
              {Array.from({ length: CHANNELS[st.disk] }, (_, c) => (
                <div key={c}>{ran.jobs.filter((j) => j.channel === c).map((j) => <i key={j.block} style={{ left: `${(100 * j.begun) / ran.total}%`, width: `${(100 * (j.ended - j.begun)) / ran.total}%` }} />)}</div>
              ))}
            </div>
            <p className="iodma-order">Finished in this order: {ran.order.slice(0, 12).join(", ")} ...</p>
          </div>
          <dl className="pg-stats">
            <div><dt>Reads a second</dt><dd>{ran.perSecond.toLocaleString("en-US")}</dd></div>
            <div><dt>Drive in use</dt><dd>{Math.round(ran.used * 100)}%</dd></div>
            <div><dt>One read, on average</dt><dd>{time(ran.waitAvg)}</dd></div>
            <div><dt>One core busy</dt><dd>{ran.busy < 0.01 ? "under 1" : Math.round(ran.busy * 100)}%</dd></div>
            <div className={ran.wrong ? "bad" : ""}><dt>Wrong blocks</dt><dd>{ran.wrong} of {BLOCKS}</dd></div>
          </dl>
        </>
      )}

      {st.rows.length > 1 && (
        <div className="iodma-scroll"><table className="iodma-table">
          <thead><tr><th>Drive</th><th>Under way</th><th>All blocks</th><th>One read</th></tr></thead>
          <tbody>{st.rows.map((r) => <tr key={r.disk + r.depth}><td>{r.disk === "ssd" ? "SSD" : "hard disk"}</td><td>{r.depth}</td><td>{time(r.total)}</td><td>{time(r.waitAvg)}</td></tr>)}</tbody>
        </table></div>
      )}

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="iodma-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {one && best && best.depth > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            With {best.depth} reads under way, your 64 blocks took {time(best.total)}, and one at a time {time(one.total)}. That is {(one.total / best.total).toFixed(1)} times faster on a drive with 8 channels. More reads than the drive can work on only wait in line, and each of them needs a buffer of its own.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Emmanuel Goossaert, Coding for SSDs, architecture and benchmarks", href: "https://codecapsule.com/2014/02/12/coding-for-ssds-part-2-architecture-of-an-ssd-and-benchmarking/" },
        { title: "Linux kernel, DMA API how-to", href: "https://docs.kernel.org/core-api/dma-api-howto.html" },
      ]} />

      <style>{`
        .iodma-set { display: grid; gap: 8px; }
        .iodma-lanes { display: grid; gap: 3px; margin: 4px 0; }
        .iodma-lanes div { position: relative; height: 13px; background: var(--bg); border: 1px solid var(--line); overflow: hidden; }
        .iodma-lanes i { position: absolute; top: 0; bottom: 0; background: var(--accent); border-right: 1px solid var(--bg); }
        .iodma-order { margin: 6px 0 0; font-family: var(--f-code); font-size: .78rem; color: var(--ink-2); overflow-wrap: anywhere; }
        .iodma-scroll { overflow-x: auto; }
        .iodma-table { border-collapse: collapse; width: 100%; font-size: .84rem; margin: 0; }
        .iodma-table th, .iodma-table td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; }
        .iodma-goals { list-style: none !important; padding-left: 0 !important; }
        .iodma-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
