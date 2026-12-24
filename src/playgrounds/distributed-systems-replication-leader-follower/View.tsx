"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  FOLLOWERS, MODES, RTT_MAX, RTT_MIN, best, confirmedAt, has, init, orphans, outcome, step,
  type Follower, type Goal, type Mode, type State,
} from "./model";

const NAME: Record<Follower, string> = { f1: "Follower 1", f2: "Follower 2" };
const RULE: Record<Mode, { label: string; long: string }> = {
  async: { label: "Asynchronous", long: "The leader says \"paid\" as soon as its own disk has the row." },
  semi: { label: "Semi-synchronous", long: "The leader says \"paid\" when any one follower has confirmed the row." },
  sync: { label: "Synchronous", long: "The leader says \"paid\" when both followers have confirmed the row." },
};
const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "asyncLoss", title: "Lose a payment that the asynchronous rule confirmed", note: "it was still on its way to the promoted follower" },
  { id: "semiLoss", title: "Lose a payment that the semi-synchronous rule confirmed", note: "you promoted the follower that did not have it" },
  { id: "ghost", title: "Keep a payment that the semi-synchronous rule never confirmed", note: "the row arrived and the leader died before it could say so" },
  { id: "blocked", title: "Leave customers waiting for good under the synchronous rule", note: "one stopped follower is enough" },
];
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
const list = (xs: number[]) => (xs.length ? xs.map((x) => `#${x}`).join(", ") : "none");

/** One node's log. Rows that will be or were lost are marked. */
function Log({ name, note, rows, tone, extra = [] }: { name: string; note: string; rows: { pos: number; state: string }[]; tone?: string; extra?: number[] }) {
  return (
    <div className={"dsrep-node" + (tone ? ` ${tone}` : "")}>
      <div className="dsrep-name"><b>{name}</b><span className="muted">{note}</span></div>
      <div className="dsrep-rows">
        {rows.map((r) => <span key={r.pos} className={`dsrep-row ${r.state}`}>{r.pos}</span>)}
        {extra.map((p) => <span key={`n${p}`} className="dsrep-row new">{p}</span>)}
        {rows.length + extra.length === 0 && <span className="muted dsrep-small">empty</span>}
      </div>
    </div>
  );
}

function followerNote(s: State, f: Follower) {
  if (s.leader === f) return "new leader";
  if (!s.up[f]) return "stopped";
  return `${s.rtt[f]} ms round trip`;
}

export default function LeaderFollowerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<"0" | "1" | "5" | null>(null);
  const over = st.phase === "promoted" || st.phase === "returned";
  const running = st.phase === "running";
  const view = outcome(st, st.mode);
  const recent = st.writes.slice(-14);
  const lost = orphans(st);

  return (
    <PgFrame title="Kill the leader" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"0" | "1" | "5">
        question="The leader confirms each payment at once and ships it to the followers afterwards. Follower 1 gets a row 30 ms later. Five payments come in, 20 ms apart. The leader dies 20 ms after the last one, and follower 1 takes over. How many confirmed payments are gone?"
        options={[{ value: "0", label: "None" }, { value: "1", label: "One" }, { value: "5", label: "All five" }]}
        value={guess} onChange={setGuess} revealed={over} answer="1"
        explain={<>With the starting settings, payment 5 needed 30 ms and had 20. Its customer had already seen &quot;paid&quot;. The new leader has never heard of it.</>}
      />

      <div className="pg-req">
        <span className="label">When does the customer see &quot;paid&quot;?</span>
        <PgChoice<Mode> label="Replication rule" value={st.mode} onChange={(mode) => dispatch({ type: "mode", mode })}
          options={MODES.map((m) => ({ value: m, label: RULE[m].label, note: RULE[m].long }))} />
        <p className="dsrep-small">{RULE[st.mode].long} You can switch at any time. The payments stay the same.</p>
      </div>

      <div className="pg-actions">
        <PgButton primary={st.writes.length === 0} disabled={st.phase === "dead"} onClick={() => dispatch({ type: "pay", count: over ? 1 : 5 })}>{over ? "Take 1 payment on the new leader" : "Take 5 payments"}</PgButton>
        <PgButton disabled={!running} onClick={() => dispatch({ type: "wait", ms: 100 })}>Wait 100 ms</PgButton>
        <PgButton primary={running && st.writes.length > 0} disabled={!running || st.writes.length === 0} onClick={() => dispatch({ type: "kill" })}>Kill the leader</PgButton>
        {FOLLOWERS.map((f) => (
          <PgButton key={f} primary={st.phase === "dead" && st.up[f]} disabled={st.phase !== "dead" || !st.up[f]} onClick={() => dispatch({ type: "promote", follower: f })}>Promote {NAME[f].toLowerCase()}</PgButton>
        ))}
        {st.phase === "promoted" && <PgButton onClick={() => dispatch({ type: "return" })}>Old leader comes back</PgButton>}
      </div>

      <div className="pg-req" aria-live="polite">
        <span className="label">Logs at {st.t} ms</span>
        <Log name={over ? "Old leader" : "Leader"} note={running ? "takes every write" : st.phase === "returned" ? "back, and out of date" : "dead"} tone={running ? "" : "dead"}
          rows={recent.map((w) => ({ pos: w.pos, state: over && lost.includes(w.pos) ? "gone" : confirmedAt(w, st.mode) <= st.t ? "ok" : "wait" }))} />
        {FOLLOWERS.map((f) => (
          <Log key={f} name={NAME[f]} note={followerNote(st, f)} tone={st.leader === f ? "lead" : !st.up[f] ? "dead" : ""}
            rows={recent.map((w) => ({ pos: w.pos, state: w.at[f] <= st.t ? "ok" : "missing" }))} extra={st.leader === f ? st.fresh : []} />
        ))}
        <p className="dsrep-small muted">Teal rows on the leader are confirmed to the customer under the chosen rule. Dashed rows on the leader still wait. Dashed rows on a follower have not arrived.</p>
        {st.phase === "dead" && <p className="dsrep-small">The leader is gone, and so is everything still on the wire. {NAME[best(st)]} has the longest log, with {n(has(st, best(st)), "row")}.</p>}
        {st.phase === "returned" && <p className="dsrep-small">The old leader still has {list(lost)}, which the new leader never got. {st.fresh.some((p) => lost.includes(p)) ? `Two different payments now sit at position ${st.fresh.find((p) => lost.includes(p))}. ` : ""}{lost.length ? "It has to throw those rows away before it can follow." : "It can start following right away."}</p>}
      </div>

      <div className="pg-sides">
        {FOLLOWERS.map((f) => (
          <section key={f} className="pg-side" aria-label={NAME[f]}>
            <header><h4>{NAME[f]}</h4></header>
            <label className="dsrep-slider"><span className="pg-place">Round trip {st.rtt[f]} ms</span>
              <input type="range" min={RTT_MIN} max={RTT_MAX} step={20} value={st.rtt[f]} disabled={!running} onChange={(e) => dispatch({ type: "rtt", follower: f, ms: Number(e.target.value) })} /></label>
            <PgButton disabled={!running} onClick={() => dispatch({ type: "toggle", follower: f })}>{st.up[f] ? "Stop it" : "Start it again"}</PgButton>
          </section>
        ))}
      </div>

      <div className="pg-req">
        <span className="label">The same payments under every rule</span>
        <div className="dsrep-scroll">
          <table className="dsrep-table">
            <thead><tr><th>Rule</th><th>Told &quot;paid&quot;</th><th>Waiting</th><th>Average wait</th><th>Told &quot;paid&quot;, then lost</th></tr></thead>
            <tbody>{MODES.map((m) => {
              const o = outcome(st, m);
              return (
                <tr key={m} className={m === st.mode ? "on" : ""}>
                  <th>{RULE[m].label}</th><td>{o.confirmed}</td><td className={o.stuck ? "bad" : ""}>{o.waiting}{o.stuck ? " (stuck)" : ""}</td>
                  <td>{o.confirmed ? `${o.wait} ms` : "none yet"}</td><td className={o.lost.length ? "bad" : ""}>{over ? list(o.lost) : "leader is up"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Break it: {st.done.length} of {GOALS.length}</span>
        <ul className="dsrep-list">{GOALS.map((g) => {
          const got = st.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {over && st.leader && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your failover cost</span>
          <p>You took {n(st.writes.length, "payment")} and promoted {NAME[st.leader].toLowerCase()}. Under the {RULE[st.mode].label.toLowerCase()} rule, {n(view.confirmed, "customer")} saw &quot;paid&quot; and {view.lost.length} of those payments {view.lost.length === 1 ? "is" : "are"} gone.
            {view.ghosts.length > 0 && ` ${n(view.ghosts.length, "payment")} survived although nobody was told so.`}
            {" "}The asynchronous rule lost {outcome(st, "async").lost.length}, semi-synchronous {outcome(st, "semi").lost.length}, synchronous {outcome(st, "sync").lost.length}.</p>
          <p className="pg-takeaway">A confirmed write survives if the follower you promote already had it. Asynchronous replication never checks. Semi-synchronous checks that one follower has it, so you must promote that one. Synchronous checks all of them, and every write waits for the slowest.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the Distributed Database Replication Simulator at Engineers Universe", href: "https://engineersuniverse.com/labs/ai-computing/cloud-computing/distributed-database-replication" },
        { title: "PostgreSQL's chapter on synchronous replication", href: "https://www.postgresql.org/docs/current/warm-standby.html" },
      ]} />
      <style>{`
        .dsrep-small { font-size: .88rem; margin: 0; }
        .dsrep-node { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 4px; margin-bottom: 6px; }
        .dsrep-node.dead { border-style: dashed; opacity: .8; }
        .dsrep-node.lead { border-color: var(--accent); }
        .dsrep-name { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: .88rem; }
        .dsrep-rows { display: flex; flex-wrap: wrap; gap: 4px; min-height: 24px; }
        .dsrep-row { font-family: var(--f-code); font-size: .75rem; min-width: 24px; text-align: center; padding: 2px 4px; border: 1px solid var(--line); color: var(--ink-2); }
        .dsrep-row.ok { border-color: var(--accent); color: var(--accent); }
        .dsrep-row.wait, .dsrep-row.missing { border-style: dashed; }
        .dsrep-row.missing { opacity: .55; }
        .dsrep-row.gone { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .dsrep-row.new { border-color: var(--good); background: var(--good-bg); color: var(--good); }
        .dsrep-slider { display: grid; gap: 4px; }
        .dsrep-slider input { width: 100%; accent-color: var(--accent); }
        .dsrep-scroll { overflow-x: auto; }
        .dsrep-table { width: 100%; border-collapse: collapse; font-size: .85rem; }
        .dsrep-table th, .dsrep-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; font-variant-numeric: tabular-nums; }
        .dsrep-table thead th { font-weight: 400; color: var(--ink-2); }
        .dsrep-table tr.on { background: var(--surface); }
        .dsrep-table tr.on th { color: var(--accent); }
        .dsrep-table td.bad { color: var(--pain); font-weight: 600; }
        .dsrep-list { list-style: none; padding-left: 0 !important; }
        .dsrep-list li.got { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
