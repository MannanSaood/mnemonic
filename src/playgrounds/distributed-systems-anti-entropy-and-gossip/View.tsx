"use client";
import { useMemo, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DEPTHS, FANOUT, ROWS, SIZES, compare, informed, init, oneByOne, spreadDone, step, totalKB, trees, type Size } from "./model";

const n = (k: number, one: string) => `${k.toLocaleString("en")} ${one}${k === 1 ? "" : "s"}`;
const kb = (v: number) => (v >= 1024 ? `${(v / 1024).toFixed(1)} MB` : v >= 10 ? `${Math.round(v)} KB` : `${v.toFixed(1)} KB`);
const ALL_KB = ROWS;

type Guess = "many" | "twice" | "same";

export default function GossipPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const sp = st.spread, know = informed(sp), done = spreadDone(sp);
  const cols = sp.n === 32 ? 8 : sp.n === 256 ? 32 : 64;
  const clean = st.finished.filter((f) => !f.lossy);
  const small = clean.find((f) => f.n === 32), big = clean.find((f) => f.n === 1024);

  const t = useMemo(() => trees(st.stale), [st.stale]);
  const costs = useMemo(() => DEPTHS.map((d) => ({ d, c: compare(t.a, t.b, d, st.stale.length) })), [t, st.stale.length]);
  const fine = costs[2].c;
  const levels = useMemo(() => [0, 1, 2, 3, 4].map((d) => Array.from({ length: 2 ** d }, (_, k) => {
    const i = 2 ** d + k;
    return { i, k, differ: t.a[i] !== t.b[i], seen: i === 1 || t.a[i >> 1] !== t.b[i >> 1] };
  })), [t]);

  return (
    <PgFrame title="Spread the news, then find the gaps" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question={`One machine has news. In every round, each machine that knows it tells ${FANOUT} others at random. How many more rounds does a cluster of 1,024 need than a cluster of 32?`}
        options={[{ value: "many", label: "About 32 times as many" }, { value: "twice", label: "About twice as many" }, { value: "same", label: "The same" }]}
        value={guess} onChange={setGuess} revealed={!!small && !!big} answer="twice"
        explain={<>32 machines took {small?.rounds} rounds and 1,024 took {big?.rounds}. Early on, the number of machines that know nearly triples in each round. A cluster 32 times as large is only a few such steps away.</>}
      />

      <div className="pg-req">
        <span className="label">1 · Gossip</span>
        <PgChoice<string> label="Machines in the cluster" value={String(sp.n)} options={SIZES.map((s) => ({ value: String(s), label: `${s.toLocaleString("en")} machines` }))} onChange={(v) => dispatch({ type: "size", n: Number(v) as Size })} />
        <div className="pg-actions">
          <PgButton primary disabled={done} onClick={() => dispatch({ type: "finish" })}>Run until everybody knows</PgButton>
          <PgButton disabled={done} onClick={() => dispatch({ type: "round" })}>One round</PgButton>
          <PgButton disabled={know < 2 || done || sp.originDead} onClick={() => dispatch({ type: "crash" })}>Crash the first machine</PgButton>
          <PgButton onClick={() => dispatch({ type: "loss" })}>{st.lossy ? "Lose no messages" : "Lose half of all messages"}</PgButton>
          {sp.round > 0 && <PgButton onClick={() => dispatch({ type: "again" })}>Again, other luck</PgButton>}
        </div>
        <svg className={"dsag-grid" + (reduced ? "" : " move")} viewBox={`0 0 ${cols * 10} ${(sp.n / cols) * 10}`} style={{ maxWidth: sp.n === 32 ? 260 : 640 }} role="img" aria-label={`${know} of ${sp.n} machines know the news after ${sp.round} rounds.`}>
          {sp.told.map((r, i) => (
            <rect key={i} x={(i % cols) * 10 + 1} y={Math.floor(i / cols) * 10 + 1} width={8} height={8}
              className={i === 0 && sp.originDead ? "dead" : r < 0 ? "no" : r === sp.round && r > 0 ? "new" : "yes"} />
          ))}
        </svg>
        <p className="dsag-small" aria-live="polite">Round {sp.round}: {n(know, "machine")} of {sp.n.toLocaleString("en")} {know === 1 ? "knows" : "know"}. {n(sp.sent, "message")} sent.{sp.originDead && " The first machine is down, and the news travels on without it."}{st.lossy && " Half of the messages get lost."}</p>
        {st.finished.length > 0 && (
          <table className="dsag-table">
            <thead><tr><th>Machines</th><th>Gossip</th><th>One machine tells all</th></tr></thead>
            <tbody>{st.finished.map((f) => <tr key={`${f.n}${f.lossy}`}><td>{f.n.toLocaleString("en")}{f.lossy ? ", half lost" : ""}</td><td><b>{n(f.rounds, "round")}</b></td><td>{f.lossy ? "never knows who missed it" : n(oneByOne(f.n), "round")}</td></tr>)}</tbody>
          </table>
        )}
      </div>

      <div className="pg-req">
        <span className="label">2 · Find what a replica missed</span>
        <p className="dsag-small">Replica B was down for a moment. It should hold the same {ROWS.toLocaleString("en")} orders as replica A, at 1 KB each. Make it miss some.</p>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "miss", kind: "one" })}>Miss 1 order</PgButton>
          <PgButton onClick={() => dispatch({ type: "miss", kind: "scatter" })}>Miss 40, scattered</PgButton>
          <PgButton onClick={() => dispatch({ type: "miss", kind: "block" })}>Miss 40 neighbours</PgButton>
          <PgButton disabled={!st.stale.length} onClick={() => dispatch({ type: "repair" })}>Repair B</PgButton>
        </div>
        <div className="dsag-tree" role="group" aria-label="The top five levels of the hash tree. The lowest row can be pressed.">
          {levels.map((level, d) => (
            <div key={d} className="dsag-level" style={{ gridTemplateColumns: `repeat(${2 ** d}, 1fr)` }}>
              {level.map((x) => {
                const cls = "dsag-node" + (!x.seen ? " skip" : x.differ ? " differ" : " same");
                return d === 4
                  ? <button key={x.i} className={cls} onClick={() => dispatch({ type: "toggle", range: x.k })} aria-label={`Range ${x.k + 1} of 16, ${x.differ ? "differs" : "equal"}. Press to change.`} />
                  : <span key={x.i} className={cls} aria-hidden="true">{d === 0 ? (x.differ ? "root differs" : "root equal, stop") : ""}</span>;
              })}
            </div>
          ))}
        </div>
        <p className="dsag-small muted">Each box is a hash of everything below it. Orange was compared and differs. Teal outline was compared and is equal. Gray was never looked at. Press a box in the lowest row to break or fix that sixteenth of the data.</p>
        <table className="dsag-table">
          <thead><tr><th>Tree</th><th>Hashes</th><th>Rows sent</th><th>In total</th></tr></thead>
          <tbody>
            {costs.map(({ d, c }) => <tr key={d}><td>{(2 ** d).toLocaleString("en")} ranges</td><td>{c.hashes}</td><td>{c.rows.toLocaleString("en")}</td><td><b>{kb(totalKB(c))}</b></td></tr>)}
            <tr><td>No tree</td><td>0</td><td>{ROWS.toLocaleString("en")}</td><td>{kb(ALL_KB)}</td></tr>
          </tbody>
        </table>
        <p className="dsag-small" aria-live="polite">
          {st.repair ? `Repaired. ${n(st.repair.stale, "missed order")} came back for ${kb(totalKB(st.repair))}, with ${n(st.repair.hashes, "hash comparison")} on the finest tree. The roots are equal again.`
            : st.stale.length === 0 ? "Both roots are equal. One comparison proves that all orders are the same."
            : costs[0].c.ranges >= 12 ? `${n(st.stale.length, "missed order")} touched ${costs[0].c.ranges} of 16 ranges. The coarse tree now sends almost everything. The fine one sends ${kb(totalKB(fine))}.`
            : `${n(st.stale.length, "missed order")}. The walk skipped every branch whose hash was equal.`}
        </p>
      </div>

      {(st.finished.length > 0 || st.repair) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your cluster needed</span>
          <p>
            {st.finished.length > 0 && (() => { const f = st.finished[st.finished.length - 1]; return `The news reached all ${f.n.toLocaleString("en")} machines in ${f.rounds} rounds${f.lossy ? ", with half of the messages lost" : ""}, and nobody was in charge. `; })()}
            {st.repair && `Replica B got its ${n(st.repair.stale, "order")} back for ${kb(totalKB(st.repair))}. A full copy is ${kb(ALL_KB)}.`}
          </p>
          <p className="pg-takeaway">Random calls spread news fast, because everybody who hears it helps. Hash trees catch what was missed, because equal hashes let you skip whole branches. Gossip makes copies agree soon. Repair makes sure that they agree.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Félix López's gossip simulator", href: "https://flopezluis.github.io/gossip-simulator" },
        { title: "Alin Tomescu, What is a Merkle Tree?", href: "https://decentralizedthoughts.github.io/2020-12-22-what-is-a-merkle-tree" },
      ]} />
      <style>{`
        .dsag-small { font-size: .88rem; margin: 0; }
        .dsag-grid { width: 100%; height: auto; display: block; }
        .dsag-grid .no { fill: none; stroke: var(--line); }
        .dsag-grid .yes { fill: var(--accent); opacity: .45; }
        .dsag-grid .new { fill: var(--accent); }
        .dsag-grid .dead { fill: var(--pain); }
        .dsag-grid.move rect { transition: fill .2s, opacity .2s; }
        .dsag-table { width: 100%; border-collapse: collapse; font-size: .84rem; margin: 0; }
        .dsag-table th, .dsag-table td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--line); }
        .dsag-table th { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-2); }
        .dsag-tree { display: grid; gap: 4px; max-width: 640px; }
        .dsag-level { display: grid; gap: 3px; }
        .dsag-node { display: block; height: 22px; min-width: 0; padding: 0; border: 1px solid var(--line); background: none; border-radius: 0; font-family: var(--f-code); font-size: .7rem; line-height: 20px; text-align: center; color: var(--ink-2); }
        button.dsag-node { height: 30px; cursor: pointer; }
        .dsag-node.differ { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
        .dsag-node.same { border-color: var(--accent); }
        .dsag-node.skip { background: var(--line); opacity: .55; }
        button.dsag-node:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      `}</style>
    </PgFrame>
  );
}
