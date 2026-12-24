"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { MAJORITY, N, fate, holders, init, name, step, successors, tally, type Goal } from "./model";

const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "lose", title: "Get a payout overwritten", note: "it was on fewer than three servers, and a server without it won" },
  { id: "ghost", title: "Save a payout whose leader died before confirming it", note: "a server that had it won, and committed it along with its own entry" },
  { id: "refused", title: "Make the others refuse a candidate", note: "it was missing an entry, so its log was behind theirs" },
  { id: "old", title: "Hard: overwrite a payout that three servers hold", note: "three copies of an entry from an older term do not commit it" },
];
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
const names = (ids: number[]) => ids.map(name).join(", ");

export default function RaftLogPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<"1" | "3" | "5" | null>(null);
  const t = tally(st);
  const newest = st.payouts;
  const held = holders(st, newest);
  const next = st.leader !== null && newest > 1 ? successors(st, newest) : null;
  const width = Math.max(4, ...st.servers.map((s) => s.log.length));

  return (
    <PgFrame title="Crash the leader at the worst moment" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"1" | "3" | "5">
        question="Five servers keep a log of payouts. The leader may die at any moment. How many servers must hold a payout before no crash of the leader can lose it?"
        options={[{ value: "1", label: "1, the leader" }, { value: "3", label: "3, a majority" }, { value: "5", label: "All 5" }]}
        value={guess} onChange={setGuess} revealed={st.elections > 0} answer="3"
        explain={<>A new leader needs three votes. If three servers hold the payout, at least one of any three voters has it, and that voter refuses a candidate whose log is behind.</>}
      />

      <div className="pg-actions">
        <PgButton primary={st.leader !== null} disabled={st.leader === null || st.payouts >= 9} onClick={() => dispatch({ type: "write" })}>Send payout {Math.min(st.payouts + 1, 9)}</PgButton>
        <PgButton disabled={st.leader === null} onClick={() => dispatch({ type: "sendAll" })}>Copy to every follower</PgButton>
        <span className="dsraft-small">{st.leader !== null ? `${name(st.leader)} leads term ${st.term}.` : `No leader. Term ${st.term}. Pick a server to stand for election.`}</span>
      </div>

      <div className="dsraft-rows">
        {st.servers.map((s) => {
          const lead = s.id === st.leader;
          return (
            <section key={s.id} className={"dsraft-server" + (lead ? " lead" : "") + (s.up ? "" : " down")} aria-label={name(s.id)}>
              <div className="dsraft-name"><b>{name(s.id)}</b><span className="muted">{!s.up ? "down" : lead ? "leader" : "follower"}</span></div>
              <div className="dsraft-log" style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 40px))` }}>
                {s.log.map((e, i) => {
                  const ok = st.committed[i] === e.id;
                  return <span key={i} className={`dsraft-cell${ok ? " ok" : fate(st, e.id) === "gone" ? " gone" : ""}`} aria-label={`Payout ${e.id}, term ${e.term}, ${ok ? "committed" : "not committed"}`}>#{e.id}<small>t{e.term}</small></span>;
                })}
              </div>
              <div className="dsraft-tools">
                {s.up && !lead && st.leader !== null && <PgButton onClick={() => dispatch({ type: "send", to: s.id })}>Copy log to {name(s.id)}</PgButton>}
                {s.up && st.leader === null && <PgButton primary onClick={() => dispatch({ type: "elect", id: s.id })}>{name(s.id)} stands</PgButton>}
                <PgButton onClick={() => dispatch({ type: s.up ? "crash" : "restart", id: s.id })}>{s.up ? `Crash ${name(s.id)}` : `Restart ${name(s.id)}`}</PgButton>
              </div>
            </section>
          );
        })}
        <p className="dsraft-small muted">Each cell is a payout and the term it was written in. Teal is committed, dashed is undecided, red will be deleted.</p>
      </div>

      {next && st.leader !== null && (
        <div className={"pg-req dsraft-now" + (next.without.length ? " risk" : "")} aria-live="polite">
          <span className="label">If {name(st.leader)} died right now</span>
          <p>Payout {newest} is on {held.length} of {N} servers. {next.with.length + next.without.length === 0
            ? "Nobody else could win an election, because too few servers are up."
            : <>{next.with.length ? `${names(next.with)} could win and would keep it. ` : ""}{next.without.length ? `${names(next.without)} could win ${next.with.length ? "too, and" : "and"} would delete it.` : "No server without it can win."}</>}</p>
        </div>
      )}

      <PgLog entries={st.log} reduced={reduced} empty="Send a payout. Then copy the log to one, two or three followers, crash the leader and pick who stands next." />

      <div className="pg-req">
        <span className="label">Try to: {st.done.length} of {GOALS.length}</span>
        <ul className="dsraft-list">{GOALS.map((g) => {
          const got = st.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
        <details className="dsraft-small"><summary>Steps for the hard one</summary>
          <p>Reset. Send payout 2 and copy it to S2 only. Crash S1. Let S5 stand and send payout 3, with no copies. Crash S5, restart S1 and let S1 stand. Copy its log to S3. Three servers now hold payout 2, and it is still undecided. Crash S1, restart S5, let S5 stand, and copy its log to S2 and S3.</p></details>
      </div>

      {st.elections > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your crashes did</span>
          <p>You sent {n(st.payouts - 1, "payout")} and crashed servers {n(st.crashes, "time")}. {t.told - 1} of yours {t.told - 1 === 1 ? "is" : "are"} committed and none of those was lost. {n(t.gone, "payout")} {t.gone === 1 ? "was" : "were"} overwritten, and {t.open} {t.open === 1 ? "is" : "are"} undecided.</p>
          <p className="pg-takeaway">An entry is safe once the leader that wrote it has it on {MAJORITY} of {N} servers. Every later leader needs votes from {MAJORITY}, so at least one voter has the entry and blocks anyone who lacks it. Below {MAJORITY}, the next election decides.</p>
        </div>
      )}

      <PgSources links={[
        { title: "The Secret Lives of Data: Raft", href: "https://thesecretlivesofdata.com/raft/" },
        { title: "RaftScope on raft.github.io", href: "https://raft.github.io/" },
        { title: "the Raft paper (Ongaro and Ousterhout)", href: "https://raft.github.io/raft.pdf" },
      ]} />
      <style>{`
        .dsraft-small { font-size: .88rem; margin: 0; }
        .dsraft-small p { margin: 6px 0 0; }
        .dsraft-rows { display: grid; gap: 6px; }
        .dsraft-server { border: 1px solid var(--line); background: var(--bg); padding: 6px 8px; display: grid; grid-template-columns: 5.5em minmax(0, 1fr) auto; gap: 8px; align-items: center; }
        .dsraft-server.lead { border-color: var(--accent); }
        .dsraft-server.down { border-style: dashed; }
        .dsraft-server.down .dsraft-log { opacity: .5; }
        .dsraft-name { display: grid; font-size: .85rem; line-height: 1.25; }
        .dsraft-log { display: grid; gap: 3px; }
        .dsraft-cell { border: 1px dashed var(--ink-2); font-family: var(--f-code); font-variation-settings: "wdth" 87.5; font-size: .72rem; text-align: center; padding: 3px 0; display: grid; line-height: 1.15; }
        .dsraft-cell small { font-size: .6rem; color: var(--ink-2); }
        .dsraft-cell.ok { border-style: solid; border-color: var(--accent); color: var(--accent); }
        .dsraft-cell.gone { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .dsraft-tools { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
        .dsraft-tools .pg-btn { padding: 3px 8px; font-size: .78rem; }
        .dsraft-now { border-left: 3px solid var(--good); }
        .dsraft-now.risk { border-left-color: var(--pain); }
        .dsraft-list { list-style: none; padding-left: 0 !important; }
        .dsraft-list li.got { color: var(--good); }
        @media (max-width: 640px) {
          .dsraft-server { grid-template-columns: 4.5em minmax(0, 1fr); }
          .dsraft-tools { grid-column: 1 / -1; justify-content: flex-start; }
        }
      `}</style>
    </PgFrame>
  );
}
