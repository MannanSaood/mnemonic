"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CAPACITY, KEYS, MAX_REPLICAS, SHARDS, TRAFFIC, hottest, init, machines, shardLoads, step, verdict,
  type Key, type Traffic, type Verdict,
} from "./model";

const n = (x: number) => x.toLocaleString("en-US");

export default function ReplicationAndShardingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const loads = shardLoads(s, s.traffic);
  const h = hottest(loads), hot = loads[h], v = verdict(s, s.traffic);
  const max = Math.max(CAPACITY * 1.2, hot.load);
  const t = TRAFFIC[s.traffic];
  const idle = loads.filter((l) => l.load < CAPACITY * 0.1).length;

  const why: Record<Verdict, string> = {
    fits: `Every machine is under ${n(CAPACITY)} operations/s, with ${machines(s)} machine${machines(s) === 1 ? "" : "s"}.`,
    writes: `Each copy of shard ${h + 1} must apply all ${n(hot.writes)} of its writes. More replicas share the reads and leave that number alone.`,
    hot: `Shard ${h + 1} gets ${n(hot.writes)} of the ${n(t.writes)} writes${idle ? `, and ${idle} shard${idle === 1 ? " is" : "s are"} almost idle` : ""}. Rows with the same key value stay together, so more shards or replicas do not split them.`,
    reads: `Writes fit here. The ${n(hot.reads)} reads on shard ${h + 1} do not. ${s.replicas < MAX_REPLICAS ? "Another replica takes a share of them." : "Spread them over more shards."}`,
  };
  const takeaway: Record<Verdict, string> = {
    fits: s.shards === 1 ? "Replicas were enough because reads were the load." : "Shards divided the writes, and this key kept the shares close to even.",
    writes: "Replicas divide reads. Only shards divide writes.",
    hot: "A shard key divides the load only as evenly as its values do. One popular value is one hot shard.",
    reads: "Reads can be divided by more copies or by more shards.",
  };

  return (
    <PgFrame title="A usage store under load" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="One database gets 2,400 writes a second. You add two read replicas, so there are three machines. How many writes a second does each machine do?"
        options={[{ value: "800", label: "800" }, { value: "1200", label: "1,200" }, { value: "2400", label: "2,400" }]}
        value={s.prediction}
        onChange={(x) => dispatch({ type: "predict", value: x })}
        revealed={s.sawReplica}
        answer="2400"
        explain="A replica is a full copy, so it applies every write the primary did. Replicas take over reads and nothing else."
      />

      <div className="pg-grid rs-top">
        <div className="pg-card">
          <span className="label">Traffic</span>
          <PgChoice<Traffic> label="Traffic" value={s.traffic} onChange={(value) => dispatch({ type: "traffic", value })}
            options={(Object.keys(TRAFFIC) as Traffic[]).map((k) => ({ value: k, label: TRAFFIC[k].label }))} />
          <p className="rs-note">{n(t.reads)} reads/s and {n(t.writes)} writes/s. {t.text}</p>
        </div>
        <div className="pg-card">
          <span className="label">Design</span>
          <div className="rs-row">
            <span id="rs-rep">Replicas per shard</span>
            <span className="pg-actions" role="group" aria-labelledby="rs-rep">
              <PgButton title="Remove a replica" onClick={() => dispatch({ type: "replicas", by: -1 })} disabled={s.replicas === 0}>−</PgButton>
              <b className="rs-num" aria-live="polite">{s.replicas}</b>
              <PgButton title="Add a replica" onClick={() => dispatch({ type: "replicas", by: 1 })} disabled={s.replicas === MAX_REPLICAS}>+ replica</PgButton>
            </span>
          </div>
          <div className="rs-row">
            <span>Shards</span>
            <PgChoice<string> label="Shards" value={String(s.shards)} onChange={(x) => dispatch({ type: "shards", value: Number(x) })}
              options={SHARDS.map((k) => ({ value: String(k), label: String(k) }))} />
          </div>
          <div className="rs-row">
            <span>Shard key</span>
            <PgChoice<Key> label="Shard key" value={s.key} onChange={(value) => dispatch({ type: "key", value })}
              options={(Object.keys(KEYS) as Key[]).map((k) => ({ value: k, label: KEYS[k].label }))} />
          </div>
          <p className="rs-note">{s.shards === 1 ? "With one shard the key has no effect." : KEYS[s.key].text}</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Work on each machine, operations/s · the line is the limit of {n(CAPACITY)}</span>
        <ul className="rs-shards">
          {loads.map((l, i) => (
            <li key={i} className={l.load > CAPACITY ? "over" : ""}>
              <span className="rs-name">shard {i + 1}<small>{s.replicas === 0 ? "1 machine" : `${s.replicas + 1} machines, each:`}</small></span>
              <span className="rs-bar" aria-hidden="true">
                <i className="w" style={{ width: `${(l.writes / max) * 100}%` }} />
                <i className="r" style={{ width: `${(l.readsEach / max) * 100}%` }} />
                <em style={{ left: `${(CAPACITY / max) * 100}%` }} />
              </span>
              <span className="rs-val">{n(l.load)}<small>{n(l.writes)} w + {n(l.readsEach)} r</small></span>
            </li>
          ))}
        </ul>
        <p className="rs-key"><i className="w" /> writes, repeated on every copy <i className="r" /> reads, shared between copies</p>
        <dl className="pg-stats">
          <div><dt>Machines</dt><dd>{machines(s)}</dd></div>
          <div className={hot.load > CAPACITY ? "bad" : ""}><dt>Hottest machine</dt><dd>{n(hot.load)}/s</dd></div>
          <div><dt>Even share of writes</dt><dd>{n(Math.round(t.writes / s.shards))}/s</dd></div>
          <div className={v === "hot" ? "bad" : ""}><dt>Writes on hottest</dt><dd>{n(hot.writes)}/s</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Get every machine under the limit, for each traffic</span>
        <ul className="rs-goals">
          {(Object.keys(TRAFFIC) as Traffic[]).map((k) => (
            <li key={k} className={s.solved[k] ? "done" : ""}>{TRAFFIC[k].label}: {s.solved[k] ? `done, best so far ${s.solved[k]} machine${s.solved[k] === 1 ? "" : "s"}` : "not yet"}</li>
          ))}
        </ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">{v === "fits" ? "It fits" : "Overloaded"}</span>
        <p>{why[v]}</p>
        <p className="pg-takeaway">{takeaway[v]}</p>
      </div>

      <PgSources links={[
        { title: "PlanetScale's interactive Database Sharding article", href: "https://planetscale.com/blog/database-sharding" },
        { title: "the MongoDB manual on choosing a shard key", href: "https://www.mongodb.com/docs/manual/core/sharding-choose-a-shard-key/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rs-top { grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); }
.rs-note { margin: 0; font-size: .86rem; color: var(--ink-2); }
.rs-row { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; font-size: .9rem; }
.rs-row > span:first-child { min-width: 9.5em; }
.rs-num { align-self: center; min-width: 1.4em; text-align: center; font-family: var(--f-code); }
.rs-shards { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.rs-shards li { display: grid; grid-template-columns: 9em minmax(0, 1fr) 8.5em; gap: 10px; align-items: center; }
.rs-name, .rs-val { display: grid; font-size: .86rem; }
.rs-name small, .rs-val small { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
.rs-val { text-align: right; font-variant-numeric: tabular-nums; }
.over .rs-val { color: var(--pain); font-weight: 600; }
.rs-bar { position: relative; display: flex; height: 16px; background: var(--surface-2); min-width: 0; }
.rs-bar i { display: block; height: 100%; transition: width .35s var(--ease); }
.rs-bar em { position: absolute; top: -3px; bottom: -3px; border-left: 2px dashed var(--ink); }
.rs-bar .w, .rs-key .w { background: var(--pain); }
.rs-bar .r, .rs-key .r { background: var(--accent); }
.rs-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
.rs-key i { display: inline-block; width: .8em; height: .8em; margin: 0 .2em 0 .5em; }
.rs-goals { margin: 0; padding-left: 1.2em; font-size: .92rem; }
.rs-goals .done { color: var(--good); }
@media (max-width: 700px) { .rs-top { grid-template-columns: 1fr; } }
@media (max-width: 480px) { .rs-shards li { grid-template-columns: minmax(0, 1fr) auto; } .rs-bar { grid-column: 1 / -1; grid-row: 2; } }
@media (prefers-reduced-motion: reduce) { .rs-bar i { transition: none; } }
`;
