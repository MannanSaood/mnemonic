"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BIG, DAYS, KEYS, KEY_IDS, LIMIT, MAX_NODES, PER_CELL, RATE, SHOWN,
  init, nodeName, nodeOf, nodesFor, step, writeRates, type Goal, type Key, type Question,
} from "./model";

const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "export", title: "Export one day from a single node", note: "a day is one unbroken range of time" },
  { id: "split", title: "Split the hot node and measure the writes again", note: "the newest range takes them all, however small it is" },
  { id: "calm", title: `Keep every node under ${LIMIT} writes a second`, note: "a hash has no newest end" },
  { id: "history", title: "Read one account's history from a single node", note: "the account decides the node" },
  { id: "whale", title: "Overload a node with a hashed key", note: "one key value has one hash" },
];
const QS: { q: Question; head: string }[] = [
  { q: "writes", head: "Writes now" }, { q: "account", head: "One account" }, { q: "day", head: "One day" },
];

export default function PartitioningPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<"4" | "2" | "1" | null>(null);
  const rates = writeRates(s);
  const lit = s.asked ? nodesFor(s, s.asked, s.pick) : null;
  const wrote = s.seen["time:writes"];
  const hit = (a: number, d: number) => s.asked === "account" ? a === s.pick.account : s.asked === "day" ? d === s.pick.day : false;
  const tried = KEY_IDS.filter((k) => QS.some(({ q }) => s.seen[`${k}:${q}`]));
  const full = KEY_IDS.filter((k) => QS.every(({ q }) => s.seen[`${k}:${q}`]));

  return (
    <PgFrame title="Choose the partition key" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"4" | "2" | "1">
        question={`Account events are split by time over four nodes, two days each. ${RATE.toLocaleString("en-US")} new events arrive every second. How many nodes take those writes?`}
        options={[{ value: "4", label: "All four" }, { value: "2", label: "Two" }, { value: "1", label: "One" }]}
        value={guess} onChange={setGuess} revealed={!!wrote} answer="1"
        explain="A new event carries the current time, and the current time belongs to one range. The other three nodes hold older days, which nobody writes any more."
      />

      <div className="pg-req">
        <span className="label">Partition key</span>
        <PgChoice<Key> label="Partition key" value={s.key} onChange={(key) => dispatch({ type: "key", key })}
          options={KEY_IDS.map((k) => ({ value: k, label: KEYS[k].label }))} />
        <p className="muted">{KEYS[s.key].how}</p>
        <label className="dspart-small"><input type="checkbox" checked={s.big} onChange={() => dispatch({ type: "big" })} /> Account {BIG} sends half of all events</label>
      </div>

      <div className="pg-card">
        <span className="label">The stored events · a letter is the node that holds one</span>
        <div className="dspart-scroll">
          <table className={"dspart-t" + (s.asked === "account" || s.asked === "day" ? " asking" : "")}>
            <thead><tr>
              <th scope="col"><span className="dspart-cap">acct</span></th>
              {Array.from({ length: DAYS }, (_, d) => (
                <th key={d} scope="col"><button aria-label={`Export day ${d + 1}`} aria-pressed={s.asked === "day" && s.pick.day === d} onClick={() => dispatch({ type: "ask", q: "day", day: d })}>{d === DAYS - 1 ? "now" : `d${d + 1}`}</button></th>
              ))}
            </tr></thead>
            <tbody>{SHOWN.map((a) => (
              <tr key={a}>
                <th scope="row"><button aria-label={`Read the history of account ${a}`} aria-pressed={s.asked === "account" && s.pick.account === a} onClick={() => dispatch({ type: "ask", q: "account", account: a })}>{a}</button></th>
                {Array.from({ length: DAYS }, (_, d) => (
                  <td key={d} className={hit(a, d) ? "hit" : ""}><span className="dspart-cell">
                    {Array.from({ length: PER_CELL }, (_, k) => {
                      const n = nodeOf(s, a, d, k);
                      return <i key={k} className={`dspart-n${n}`}>{nodeName(n)}</i>;
                    })}
                  </span></td>
                ))}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="muted">8 of 400 accounts are drawn. Click an account to read its history, or a day to export it.</p>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "ask", q: "writes" })}>Send {RATE.toLocaleString("en-US")} new events a second</PgButton>
          <PgButton disabled={s.asked !== "writes" || s.parts.length >= MAX_NODES} onClick={() => dispatch({ type: "split" })}>Split the busiest node</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">{s.asked === "writes" ? `Writes a second on each node · the line is the limit of ${LIMIT}` : "The nodes that must answer"}</span>
        <ul className="dspart-nodes">{rates.map((r, i) => {
          const on = lit?.includes(i) ?? false, w = s.asked === "writes";
          return (
            <li key={i} className={(on ? "on" : "") + (w && r > LIMIT ? " over" : "")}>
              <b className={`dspart-n dspart-n${i}`}>{nodeName(i)}</b>
              <span className="dspart-bar" aria-hidden="true">{w && <><i style={{ width: `${(r / RATE) * 100}%` }} /><em style={{ left: `${(LIMIT / RATE) * 100}%` }} /></>}{!w && on && <i className="ask" style={{ width: "100%" }} />}</span>
              <span className="dspart-val">{w ? r : on ? "asked" : lit ? "not asked" : ""}</span>
            </li>
          );
        })}</ul>
        <p className="dspart-say" aria-live="polite">{s.last || "Nothing asked yet. Send the new events first."}</p>
      </div>

      <div className="pg-card">
        <span className="label">What you measured{s.big ? " · with the big account" : ""}</span>
        <table className="dspart-score">
          <thead><tr><th scope="col">Key</th>{QS.map((x) => <th key={x.q} scope="col">{x.head}</th>)}</tr></thead>
          <tbody>{KEY_IDS.map((k) => (
            <tr key={k}><th scope="row">{KEYS[k].label}</th>{QS.map(({ q }) => {
              const a = s.seen[`${k}:${q}`];
              const good = a && (q === "writes" ? a.rate <= LIMIT : a.nodes === 1);
              return <td key={q} className={a ? (good ? "good" : "bad") : ""}>{!a ? "?" : q === "writes" ? `${a.rate}/s on one node` : `${a.nodes} node${a.nodes === 1 ? "" : "s"}`}</td>;
            })}</tr>
          ))}</tbody>
        </table>
      </div>

      <div className="pg-req">
        <span className="label">Try to: {s.done.length} of {GOALS.length}</span>
        <ul className="dspart-list">{GOALS.map((g) => {
          const got = s.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {tried.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>{tried.map((k) => QS.flatMap(({ q }) => {
            const a = s.seen[`${k}:${q}`];
            return !a ? [] : [q === "writes" ? `put ${a.rate} writes a second on its busiest node` : `asked ${a.nodes} node${a.nodes === 1 ? "" : "s"} for ${q === "account" ? "one account" : "one day"}`];
          }).reduce((t, x, i, all) => t + (i === 0 ? " " : i === all.length - 1 ? " and " : ", ") + x, KEYS[k].label.replace(",", "")) + ".").join(" ")}
            {full.length === KEY_IDS.length && " No key was good at all three."}</p>
          <p className="pg-takeaway">Rows that sort or hash together live together. That makes a question about them cheap, and it makes them one node&apos;s problem when everybody writes to them. Choose the key from the questions you ask most, then check where the newest and the most popular rows land.</p>
        </div>
      )}

      <PgSources links={[
        { title: "PlanetScale's interactive article on database sharding", href: "https://planetscale.com/blog/database-sharding" },
        { title: "the hotspotting notes in the HBase reference guide", href: "https://hbase.apache.org/docs/regionserver-sizing" },
        { title: "MongoDB's page on hashed sharding", href: "https://www.mongodb.com/docs/manual/core/hashed-sharding/" },
      ]} />
      <style>{`
        .dspart-small { font-size: .88rem; }
        .dspart-scroll { overflow-x: auto; }
        .dspart-t { border-collapse: collapse; width: 100%; table-layout: fixed; min-width: 264px; }
        .dspart-t th, .dspart-t td { padding: 1px; text-align: center; border: 0; font-weight: 400; }
        .dspart-t th button { width: 100%; border: 1px solid var(--line); background: var(--surface); padding: 5px 0; font-family: var(--f-code); font-size: .66rem; }
        .dspart-t th button[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
        .dspart-cap { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
        .dspart-cell { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; transition: opacity .2s; }
        .dspart-cell i { font: 600 .56rem/1.45 var(--f-code); text-align: center; }
        .dspart-t.asking td:not(.hit) .dspart-cell { opacity: .25; }
        .dspart-n0 { background: var(--accent); color: var(--accent-ink); }
        .dspart-n1 { background: color-mix(in srgb, var(--accent) 22%, var(--bg)); color: var(--ink); }
        .dspart-n2 { background: var(--ink-2); color: var(--bg); }
        .dspart-n3 { background: color-mix(in srgb, var(--ink) 14%, var(--bg)); color: var(--ink); }
        .dspart-n4, .dspart-n5, .dspart-n6 { background: var(--bg); color: var(--ink); box-shadow: inset 0 0 0 1px var(--ink-2); }
        .dspart-nodes { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
        .dspart-nodes li { display: grid; grid-template-columns: 1.6em minmax(0, 1fr) 5.5em; gap: 8px; align-items: center; }
        .dspart-n { font: 600 .75rem/1.6 var(--f-code); text-align: center; }
        .dspart-bar { position: relative; height: 14px; border: 1px solid var(--line); background: var(--surface); }
        .dspart-bar i { position: absolute; inset: 0 auto 0 0; background: var(--good); transition: width .25s var(--ease); }
        .dspart-bar i.ask { background: var(--accent); }
        .dspart-bar em { position: absolute; top: -3px; bottom: -3px; width: 2px; background: var(--ink); }
        .dspart-nodes .over .dspart-bar i { background: var(--pain); }
        .dspart-nodes .over .dspart-val { color: var(--pain); }
        .dspart-val { font-family: var(--f-code); font-size: .72rem; text-align: right; }
        .dspart-say { margin: 0; min-height: 3em; }
        .dspart-score { width: 100%; border-collapse: collapse; font-size: .82rem; }
        .dspart-score th, .dspart-score td { text-align: left; font-weight: 400; padding: 5px 6px; border: 1px solid var(--line); vertical-align: top; }
        .dspart-score td.good { background: var(--good-bg); color: var(--good); }
        .dspart-score td.bad { background: var(--pain-bg); color: var(--pain); }
        .dspart-list { list-style: none; padding-left: 0 !important; }
        .dspart-list li.got { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .dspart-cell, .dspart-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
