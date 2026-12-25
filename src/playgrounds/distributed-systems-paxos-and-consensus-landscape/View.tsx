"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { GROUPS, MAJORITY, N, TOOLS, WISH, canPropose, forecast, init, nextRound, pickedIds, step, type Goal } from "./model";

const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "decide", title: "Get one database decided", note: "three servers accepted it in the same round" },
  { id: "adopt", title: "Make a tool finish the other tool's choice", note: "a shared server reported it" },
  { id: "lost", title: "Let a value that some server accepted lose", note: "it was on fewer than three, so it was never decided" },
  { id: "duel", title: "Make the tools block each other twice", note: "each new question cancels the other's proposal" },
  { id: "split", title: "Get two primaries", note: "it takes switching the rule off" },
];
const tone = (v?: string | null) => (v === "db-1" ? " one" : v === "db-2" ? " two" : "");
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export default function PaxosPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<"3" | "7" | "10" | null>(null);
  const seen = forecast(s), values = [...new Set(s.decided.map((d) => d.value))];
  const count = (v: string | null) => seen.filter((p) => (p?.value ?? null) === v).length;
  const reach = pickedIds(s).length;

  return (
    <PgFrame title="Two tools, five servers" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"3" | "7" | "10">
        question="Tool A gets db-1 onto servers 1, 2 and 3 and then dies. Tool B asks any three of the five servers. There are ten such groups. In how many does somebody report db-1?"
        options={[{ value: "3", label: "3 of 10" }, { value: "7", label: "7 of 10" }, { value: "10", label: "All 10" }]}
        value={guess} onChange={setGuess} revealed={s.decided.length > 0} answer="10"
        explain="Only two servers lack db-1, and a group has three members. At least one of them has accepted it, whichever three you take."
      />

      <div className="pg-req">
        <span className="label">Servers · click to cut or restore the link</span>
        <div className="dspax-servers">
          {s.servers.map((x, i) => (
            <button key={i} className={"dspax-server" + (s.picked[i] ? " on" : "")} aria-pressed={s.picked[i]} onClick={() => dispatch({ type: "pick", server: i })}
              aria-label={`Server ${i + 1}, ${s.picked[i] ? "reachable" : "cut off"}, promised round ${x.promised || "none"}, accepted ${x.accepted ? `${x.accepted.value} in round ${x.accepted.round}` : "nothing"}`}>
              <b>{i + 1}</b>
              <span className={"dspax-value" + tone(x.accepted?.value)}>{x.accepted ? x.accepted.value : "–"}</span>
              <small>{x.accepted ? `round ${x.accepted.round}` : "empty"}</small>
              <small>{x.promised ? `only ≥ ${x.promised}` : "no promise"}</small>
            </button>
          ))}
        </div>
        <p className="muted dspax-small">Messages reach {reach} of {N} servers now. &quot;Only ≥ 2&quot; means that the server refuses rounds below 2.</p>
      </div>

      <div className="dspax-tools">
        {TOOLS.map((t) => {
          const me = s.tools[t], round = nextRound(s, t);
          return (
            <section key={t} className="pg-card" aria-label={`Tool ${t}`}>
              <span className="label">Tool {t} · wants {WISH[t]}</span>
              <p className="dspax-small">{me.round === 0 ? "Has not asked yet." : me.value === null ? `Round ${me.round}: only ${n(me.promises.length, "promise")}.` : <>Round {me.round}: {me.promises.length} promises. {me.proposed ? "Proposed" : "May propose"} <b className={"dspax-word" + tone(me.value)}>{me.value}</b>.</>}</p>
              <div className="pg-actions">
                <PgButton primary={me.value === null} disabled={!reach} onClick={() => dispatch({ type: "ask", tool: t })}>Ask in round {round}</PgButton>
                <PgButton primary={me.value !== null} disabled={!canPropose(s, t)} onClick={() => dispatch({ type: "propose", tool: t })}>Propose{me.value ? ` ${me.value}` : ""}</PgButton>
              </div>
            </section>
          );
        })}
      </div>

      <div className="pg-card">
        <span className="label">What the next question would hear · all ten groups of three</span>
        <div className="dspax-groups" role="img" aria-label={`${count("db-1")} groups hear of db-1, ${count("db-2")} of db-2, ${count(null)} of nothing`}>
          {GROUPS.map((g, i) => <span key={i} className={"dspax-group" + tone(seen[i]?.value)}>{g.map((x) => x + 1).join(" ")}</span>)}
        </div>
        <p className="dspax-small">{count("db-1")} would hear db-1, {count("db-2")} would hear db-2, and {count(null)} would hear nothing and leave the tool free.{s.decided.length > 0 && count(null) === 0 && values.length === 1 ? ` ${values[0]} is decided, and no group can miss it.` : ""}</p>
        <label className="dspax-small"><input type="checkbox" checked={!s.rule} onChange={() => dispatch({ type: "rule" })} /> Switch the rule off: tools ignore what the servers report (starts over)</label>
      </div>

      <PgLog entries={s.log} reduced={reduced} empty="Let tool A ask, then propose. After that, change the links and let tool B try." />

      <div className="pg-req">
        <span className="label">Try to: {s.done.length} of {GOALS.length}</span>
        <ul className="dspax-list">{GOALS.map((g) => {
          const got = s.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {s.decided.length > 0 && (
        <div className={"pg-result" + (values.length > 1 ? " dspax-broken" : "")} aria-live="polite">
          <span className="label">Your result</span>
          <p>{n(s.asks, "question")}, {n(s.blocked, "blocked proposal")}, and {n(s.decided.length, "round")} that reached {MAJORITY} of {N} servers. {values.length > 1
            ? "They decided db-1 and db-2, so two databases act as primary. The shared server had reported the first one, and the tool ignored it."
            : `${s.decided.length > 1 ? "All of them" : "It"} decided ${values[0]}. With the rule on, no later round can decide anything else.`}</p>
          <p className="pg-takeaway">Two majorities always share a server, and that server tells the later round what the earlier one may have decided. Paxos and Raft are both built on it. In practice, use etcd or a similar service that already does this.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Lamport's Paxos Made Simple", href: "https://lamport.azurewebsites.net/pubs/paxos-simple.pdf" },
        { title: "Yoichi Ozaki's Paxos simulator", href: "https://yoichiozaki.github.io/en/blog/consensus-algorithms" },
        { title: "the Flexible Paxos paper", href: "https://arxiv.org/abs/1608.06696" },
      ]} />
      <style>{`
        .dspax-small { font-size: .88rem; margin: 0; }
        .dspax-servers { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
        .dspax-server { width: 100%; min-width: 0; border: 1px dashed var(--line); background: var(--surface); padding: 6px 2px; display: grid; justify-items: center; gap: 3px; opacity: .6; font-family: var(--f-code); font-size: .8rem; }
        .dspax-server.on { border: 1px solid var(--accent); opacity: 1; }
        .dspax-server small { font-size: .58rem; color: var(--ink-2); white-space: nowrap; }
        .dspax-value { width: 100%; text-align: center; padding: 3px 0; background: var(--surface-2); font-weight: 600; font-size: .74rem; transition: background-color .25s; }
        .dspax-value.one, .dspax-group.one { background: var(--accent); color: var(--accent-ink); }
        .dspax-value.two, .dspax-group.two { background: var(--ink); color: var(--bg); }
        .dspax-word.one { color: var(--accent); }
        .dspax-tools { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        .dspax-groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(56px, 1fr)); gap: 4px; }
        .dspax-group { border: 1px solid var(--line); text-align: center; font: .74rem/1.9 var(--f-code); transition: background-color .25s; }
        .dspax-list { list-style: none; padding-left: 0 !important; }
        .dspax-list li.got { color: var(--good); }
        .dspax-broken .pg-takeaway { border-left-color: var(--pain); }
        @media (max-width: 560px) { .dspax-tools { grid-template-columns: 1fr; } .dspax-server small { font-size: .5rem; } }
        @media (prefers-reduced-motion: reduce) { .dspax-value, .dspax-group { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
