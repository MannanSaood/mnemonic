"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX_NODES, ORDERS, PARTS, breakEven, init, nodeOfPart, partCount, percent, sizes, step, visits, type Goal, type Index, type Op, type Parts, type Place } from "./model";

const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "most", title: "Move more than half of the orders by adding one node", note: "the number of nodes is part of the hash rule" },
  { id: "blocks", title: "Add a node that takes over whole partitions", note: "only the map changes for them" },
  { id: "wide", title: "Make one search ask at least 12 partitions", note: "a local index is spread like the rows" },
  { id: "three", title: "Make one changed email touch three partitions", note: "the order, the old entry and the new entry" },
  { id: "empty", title: "Add a node that gets nothing", note: "there are no spare partitions, and their number is fixed" },
];
const OPS: { op: Op; label: string }[] = [
  { op: "search", label: "Search by email" }, { op: "save", label: "Save a new order" }, { op: "email", label: "Change an email" },
];
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export default function RebalancingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<"25" | "50" | "75" | null>(null);
  const size = sizes(s), a = s.asked, m = s.moved, v = visits(s), even = breakEven(s);
  const cheap: Index = v.local <= v.global ? "local" : "global";
  const both = s.best.mod && s.best.fixed;
  const searched = s.seen["local:search"] !== undefined && s.seen["global:search"] !== undefined;

  const say = m
    ? m.parts.length
      ? `Node ${m.nodes} took over ${n(m.parts.length, "partition")} with ${m.orders} orders, ${percent(m.orders)}% of the data. Nothing moved between old nodes.`
      : s.place === "fixed"
        ? `Node ${m.nodes} got nothing. There are ${s.parts} partitions, and every other node has one already.`
        : `${m.orders} of ${ORDERS} orders moved, ${percent(m.orders)}% of the data. Only ${m.toNew} of them went to node ${m.nodes}. The rest moved between old nodes.`
    : a
      ? a.op === "search"
        ? a.index === "local" ? `Every partition was asked, ${a.of} in all. None can know that another one holds the email.` : `One partition holds the entries for this email. They name 3 orders, so ${n(a.total, "partition")} took part.`
        : a.index === "local" ? "One partition did all the work. The order and its index entry are in the same place."
          : a.op === "save" ? `The order went to one partition and its index entry ${a.total === 1 ? "happened to belong to the same one" : "to another"}.`
            : `The order was changed, the old entry removed and a new one added. ${n(a.total, "partition")} took part.`
      : "Each box below is a partition with the number of orders in it.";

  return (
    <PgFrame title="Add a node, then search" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"25" | "50" | "75">
        question="An order lives on node hash % 3. The three nodes are nearly full, so you add a fourth and use hash % 4. How much of the data has to move?"
        options={[{ value: "25", label: "A quarter" }, { value: "50", label: "Half" }, { value: "75", label: "Three quarters" }]}
        value={guess} onChange={setGuess} revealed={!!s.best.mod} answer="75"
        explain="An order stays only if its hash has the same remainder for 3 and for 4. That holds for 3 of every 12 hash values."
      />

      <div className="pg-req">
        <span className="label">Which node holds an order?</span>
        <div className="pg-actions">
          <PgChoice<Place> label="Placement" value={s.place} onChange={(place) => dispatch({ type: "place", place })}
            options={[{ value: "mod", label: "hash % nodes" }, { value: "fixed", label: "fixed partitions" }]} />
          {s.place === "fixed" && <PgChoice<`${Parts}`> label="Number of partitions" value={`${s.parts}`} onChange={(p) => dispatch({ type: "parts", parts: Number(p) as Parts })}
            options={PARTS.map((p) => ({ value: `${p}` as `${Parts}`, label: `${p} partitions` }))} />}
        </div>
        <div className="pg-actions">
          <PgButton primary={!m} disabled={s.nodes >= MAX_NODES} onClick={() => dispatch({ type: "add" })}>Add node {Math.min(s.nodes + 1, MAX_NODES)}</PgButton>
          <PgButton disabled={s.nodes === 3} onClick={() => dispatch({ type: "nodes" })}>Back to 3 nodes</PgButton>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Index on email</span>
        <PgChoice<Index> label="Index on email" value={s.index} onChange={(index) => dispatch({ type: "index", index })}
          options={[{ value: "local", label: "local: with the orders" }, { value: "global", label: "global: by email" }]} />
        <div className="pg-actions">{OPS.map((o) => <PgButton key={o.op} onClick={() => dispatch({ type: "do", op: o.op })}>{o.label}</PgButton>)}</div>
      </div>

      <p className="dsreb-say" aria-live="polite">{say}</p>
      <div className="dsreb-nodes">
        {Array.from({ length: s.nodes }, (_, node) => {
          const parts = size.map((_, p) => p).filter((p) => nodeOfPart(s, p) === node);
          return (
            <section key={node} className={"dsreb-node" + (m && node === s.nodes - 1 ? " new" : "")} aria-label={`Node ${node + 1}`}>
              <span className="label">Node {node + 1} · {parts.reduce((t, p) => t + size[p], 0)}</span>
              <div className="dsreb-parts">
                {parts.length === 0 && <span className="muted">empty</span>}
                {parts.map((p) => {
                  const row = a?.rows.includes(p), entry = a?.entries.includes(p);
                  const what = [row && (a?.op === "search" ? "asked" : "order"), entry && "index"].filter(Boolean).join(", ");
                  return <span key={p} className={"dsreb-part" + (row || entry ? " on" : "") + (m?.parts.includes(p) ? " moved" : "")}>
                    <b>{s.place === "fixed" ? `P${p}` : "all"}</b>{size[p]}<small>{what || (m?.parts.includes(p) ? "moved" : "\u00a0")}</small></span>;
                })}
              </div>
            </section>
          );
        })}
      </div>

      <div className="pg-card">
        <span className="label">Your mix · for every 100 saves</span>
        <label className="dsreb-mix"><span>{n(s.searches, "search")} by email</span>
          <input type="range" min={0} max={100} step={5} value={s.searches} onChange={(e) => dispatch({ type: "searches", n: Number(e.target.value) })} /></label>
        {(["local", "global"] as const).map((k) => (
          <div key={k} className={"dsreb-bar" + (k === cheap ? " good" : "")}>
            <span>{k}</span><span className="dsreb-track" aria-hidden="true"><i style={{ width: `${(100 * v[k]) / Math.max(v.local, v.global)}%` }} /></span><b>{v[k]}</b>
          </div>
        ))}
        <p className="muted dsreb-small">Partition visits with {partCount(s)} partitions, when a search finds 3 orders on different partitions. {even === null ? "With so few partitions the global index never pays off." : `The global index needs fewer visits from about ${Math.ceil(even)} searches per 100 saves.`}</p>
      </div>

      <div className="pg-req">
        <span className="label">Try to: {s.done.length} of {GOALS.length}</span>
        <ul className="dsreb-list">{GOALS.map((g) => {
          const got = s.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {(both || searched) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>{both && `Adding node ${s.best.mod!.nodes} moved ${s.best.mod!.percent}% of the orders with hash % nodes, and adding node ${s.best.fixed!.nodes} moved ${s.best.fixed!.percent}% with fixed partitions. `}
            {searched && `A search by email took ${n(s.seen["local:search"]!, "partition")} with the local index and ${s.seen["global:search"]} with the global one. `}
            {searched && `With ${n(s.searches, "search")} for every 100 saves, the ${cheap} index is the cheaper one here.`}</p>
          <p className="pg-takeaway">Keep the number of nodes out of the hash, and a new node takes over whole partitions. A second index is paid for on every search if it is local, and on every write if it is global.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Arpit Bhayani's article on indexes in partitioned databases", href: "https://arpitbhayani.me/blogs/how-indexes-work-on-partitioned-and-sharded-data" },
        { title: "the Redis Cluster specification", href: "https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/" },
        { title: "the DynamoDB guide to secondary indexes", href: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/SecondaryIndexes.html" },
      ]} />
      <style>{`
        .dsreb-small { font-size: .85rem; margin: 0; }
        .dsreb-say { margin: 0; min-height: 3em; }
        .dsreb-nodes { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
        .dsreb-node { border: 1px solid var(--line); background: var(--bg); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
        .dsreb-node.new { border-color: var(--good); }
        .dsreb-parts { display: grid; grid-template-columns: repeat(auto-fill, minmax(42px, 1fr)); gap: 4px; }
        .dsreb-part { border: 1px solid var(--line); background: var(--surface); display: grid; justify-items: center; font: .72rem/1.35 var(--f-code); padding: 3px 0; transition: background-color .25s; }
        .dsreb-part b { font-size: .62rem; color: var(--ink-2); }
        .dsreb-part small { font-size: .56rem; white-space: nowrap; overflow: hidden; max-width: 100%; }
        .dsreb-part.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .dsreb-part.on b { color: inherit; }
        .dsreb-part.moved { background: var(--good-bg); color: var(--good); border-color: var(--good); }
        .dsreb-mix { display: grid; grid-template-columns: 10.5em minmax(0, 1fr); gap: 8px; align-items: center; font-size: .9rem; }
        .dsreb-mix input { width: 100%; accent-color: var(--accent); }
        .dsreb-bar { display: grid; grid-template-columns: 4em minmax(0, 1fr) 3.5em; gap: 8px; align-items: center; font: .78rem/1 var(--f-code); }
        .dsreb-bar b { text-align: right; }
        .dsreb-track { height: 12px; background: var(--surface-2); }
        .dsreb-track i { display: block; height: 100%; background: var(--pain); transition: width .25s var(--ease); }
        .dsreb-bar.good .dsreb-track i { background: var(--good); }
        .dsreb-list { list-style: none; padding-left: 0 !important; }
        .dsreb-list li.got { color: var(--good); }
        @media (max-width: 480px) { .dsreb-nodes { grid-template-columns: 1fr 1fr; } .dsreb-mix { grid-template-columns: 1fr; } }
        @media (prefers-reduced-motion: reduce) { .dsreb-part, .dsreb-track i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
