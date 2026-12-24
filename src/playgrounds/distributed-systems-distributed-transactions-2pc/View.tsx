"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { DBS, EVERY, TICK, dbName, final, inDoubt, init, next, result, step, waiting, type Db, type Goal, type Phase } from "./model";

const WORK: Record<Db, string> = { wallet: "takes 40.00 from the customer", ledger: "books 40.00 for the shop", rewards: "adds 40 points" };
const PHASE: Record<Phase, string> = { open: "no vote yet", prepared: "voted yes", committed: "committed", aborted: "aborted" };
const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "free", title: "Crash the coordinator so early that nobody gets stuck", note: "a database that has not voted may abort alone" },
  { id: "stuck", title: "Get all three stuck", note: "after a yes, none of them may decide alone" },
  { id: "peers", title: "Finish the payment while the coordinator is down, without guessing", note: "one database knew enough for the others" },
  { id: "resume", title: "Crash it, wait, and still end with three commits", note: "the decision was in the coordinator's log" },
  { id: "split", title: "Make the databases disagree", note: "a forced result went against the decision" },
];
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export default function TwoPhaseCommitPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<"commit" | "abort" | "neither" | null>(null);
  const todo = next(st);
  const doubt = inDoubt(st);
  const res = result(st);
  const blocked = DBS.reduce((k, d) => k + waiting(st.parts[d]), 0);
  const longest = Math.max(...DBS.map((d) => st.parts[d].doubt));
  const label = !todo ? (st.up ? "Everyone has heard" : "Coordinator is down")
    : todo.kind === "prepare" ? `Ask ${dbName(todo.db)}: can you commit?`
    : todo.kind === "decide" ? `Write "${todo.outcome}" to the log`
    : `Tell ${dbName(todo.db)}: ${st.logged}`;

  return (
    <PgFrame title="Crash the coordinator" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"commit" | "abort" | "neither">
        question="One payment changes three databases. All three have voted yes. Then the coordinator crashes, and nobody has heard the decision. What may Wallet do on its own?"
        options={[{ value: "commit", label: "Commit, all said yes" }, { value: "abort", label: "Abort after a timeout" }, { value: "neither", label: "Neither. It waits" }]}
        value={guess} onChange={setGuess} revealed={longest > 0} answer="neither"
        explain={<>Wallet cannot see the other votes or the decision. The others may have been told to commit, or to abort. Whichever Wallet picks could be the opposite, so it waits and keeps its row locked.</>}
      />

      <div className={"pg-req dstpc-coord" + (st.up ? "" : " down")}>
        <span className="label">Coordinator · {st.up ? "running" : "down"}</span>
        <p className="dstpc-small">Votes: {DBS.map((d) => `${dbName(d)} ${st.votes[d] === undefined ? "?" : st.votes[d] ? "yes" : "no"}`).join(" · ")}. Decision on disk: <b>{st.logged ?? "none"}</b>.</p>
        <div className="pg-actions">
          <PgButton primary={!!todo} disabled={!todo} onClick={() => dispatch({ type: "next" })}>{label}</PgButton>
          {st.up ? <PgButton onClick={() => dispatch({ type: "crash" })}>Crash the coordinator</PgButton>
            : <PgButton onClick={() => dispatch({ type: "restart" })}>Restart it</PgButton>}
          <PgButton onClick={() => dispatch({ type: "wait" })}>Wait {TICK} s</PgButton>
          <PgButton disabled={st.up || !doubt.length} onClick={() => dispatch({ type: "ask" })}>Let the databases ask each other</PgButton>
        </div>
      </div>

      <div className="dstpc-dbs">
        {DBS.map((d) => {
          const p = st.parts[d], locked = !final(p.phase), stuck = p.phase === "prepared" && !st.up;
          return (
            <section key={d} className={`dstpc-db ${p.phase}${stuck ? " stuck" : ""}`} aria-label={dbName(d)}>
              <header><b>{dbName(d)}</b><span className={"pg-status" + (p.phase === "committed" ? " done" : "")}>{stuck ? "in doubt" : PHASE[p.phase]}</span></header>
              <p className="dstpc-small muted">{WORK[d]}</p>
              <p className="dstpc-small">{locked ? "Row locked" : "Row free"}, held {p.held} s</p>
              <p className="dstpc-queue" aria-label={`${n(waiting(p), "customer")} had to wait`}><span aria-hidden="true">{"■".repeat(Math.min(12, waiting(p)))}</span> {n(waiting(p), "customer")} {locked ? "waiting" : "waited"}</p>
              {p.phase === "open" && st.up && <label className="dstpc-small"><input type="checkbox" checked={!p.votesYes} onChange={() => dispatch({ type: "vote", db: d })} /> will vote no</label>}
              {stuck && <div className="pg-actions">
                <PgButton onClick={() => dispatch({ type: "force", db: d, outcome: "commit" })}>Force commit</PgButton>
                <PgButton onClick={() => dispatch({ type: "force", db: d, outcome: "abort" })}>Force abort</PgButton>
              </div>}
            </section>
          );
        })}
      </div>
      <p className="dstpc-small muted">Each locked row makes one more customer wait every {EVERY} seconds. {st.t > 0 && `${st.t} s have passed.`}</p>

      {res === "mixed" && <p className="dstpc-bad" role="status">The databases disagree. {DBS.filter((d) => st.parts[d].phase === "committed").map(dbName).join(" and ")} committed and {DBS.filter((d) => st.parts[d].phase === "aborted").map(dbName).join(" and ")} aborted. No message can repair this now.</p>}

      <PgLog entries={st.log} reduced={reduced} empty="Send the first message. Crash the coordinator whenever you like, then wait and see who is stuck." />

      <div className="pg-req">
        <span className="label">Try to: {st.done.length} of {GOALS.length}</span>
        <ul className="dstpc-list">{GOALS.map((g) => {
          const got = st.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {(res || longest > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What this payment cost</span>
          <p>{res === "mixed" ? "The databases ended with different results." : res ? `All three databases ${res === "commit" ? "committed" : "aborted"}.` : `${n(doubt.length, "database")} ${doubt.length === 1 ? "is" : "are"} still in doubt.`}
            {" "}You crashed the coordinator {n(st.crashes, "time")}. A database spent up to {longest} s in doubt, and {n(blocked, "other customer")} had to wait for a locked row.</p>
          <p className="pg-takeaway">A yes vote is a promise. Until the decision arrives, the database may neither commit nor abort, and its locks stay. So the coordinator&apos;s log is the most important disk in the system, and every second it is unreachable is a second of locked rows.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the two-phase commit simulation at IIIT Hyderabad's Virtual Labs", href: "https://dsys2-iiith.vlabs.ac.in/exp/two-phase-commit-protocol/procedure.html" },
        { title: "Two-phase commit with different failures", href: "https://moocf.github.io/ds-two-phase-commit-failures.expt/procedure.html" },
        { title: "PostgreSQL's PREPARE TRANSACTION page", href: "https://www.postgresql.org/docs/current/sql-prepare-transaction.html" },
      ]} />
      <style>{`
        .dstpc-small { font-size: .88rem; margin: 0; }
        .dstpc-coord.down { border-style: dashed; border-color: var(--pain); }
        .dstpc-dbs { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; }
        .dstpc-db { border: 1px solid var(--line); border-top: 3px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 5px; align-content: start; }
        .dstpc-db header { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
        .dstpc-db .pg-status { color: var(--ink-2); }
        .dstpc-db .pg-status.done { color: var(--good); }
        .dstpc-db.prepared { border-top-color: var(--accent); }
        .dstpc-db.committed { border-top-color: var(--good); }
        .dstpc-db.aborted { border-top-color: var(--ink-2); }
        .dstpc-db.stuck { border-color: var(--pain); background: var(--pain-bg); }
        .dstpc-db.stuck .pg-status { color: var(--pain); }
        .dstpc-queue { margin: 0; font-size: .85rem; }
        .dstpc-queue span { color: var(--pain); letter-spacing: 1px; font-size: .7rem; }
        .dstpc-bad { margin: 0; border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 8px 10px; }
        .dstpc-list { list-style: none; padding-left: 0 !important; }
        .dstpc-list li.got { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
