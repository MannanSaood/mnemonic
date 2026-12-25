"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, JOBS, ROUNDS, WORKERS, canMove, init, revealed, runMany, step, stuck, type Guess, type Kind, type State } from "./model";

const CSS = `
.cba-top { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.cba-num { border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; display: grid; }
.cba-num b { font-family: var(--f-code); font-size: 1.5rem; }
.cba-num.off { opacity: .45; }
.cba-workers { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.cba-w { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.cba-w.woken { border-color: var(--accent); }
.cba-w.asleep { background: var(--bg); }
.cba-w.dead { border-color: var(--pain); background: var(--pain-bg); }
.cba-w span { font-size: .8rem; color: var(--ink-2); min-height: 2.6em; }
.cba-w .pg-btn { width: 100%; padding: 6px 4px; }
.cba-many { display: grid; gap: 6px; border: 1px solid var(--line); padding: 8px 10px; background: var(--surface); font-size: .92rem; }
.cba-many p { margin: 0; }
`;
const GUESSES: { value: Guess; label: string }[] = [{ value: "go", label: "It goes on, it was woken" }, { value: "sleep", label: "It goes back to sleep" }];
const KINDS: Record<Kind, string> = { count: "count only", round: "count and round" };
const PLAN = "ABCCAB";

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const both = st.many.length === 2;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        You made the counting barrier hang with {st.hungBy!.length} moves: {st.hungBy!.split("").join(", ")}.
        {st.many.includes("count") && <> Left alone, it hung in {runMany("count").hung} of {JOBS.toLocaleString("en-US")} jobs.</>}
        {both && <> With a round number, in {runMany("round").hung}.</>}
      </p>
      <p className="pg-takeaway">A barrier that is used again has to number its rounds. Wait for something that stays true, such as &quot;my round is over&quot;, and not for a count that changes again.</p>
      {!both && <p className="muted">Next: play the same moves with a round number, and run {JOBS.toLocaleString("en-US")} jobs with each.</p>}
    </div>
  );
}

export default function Barriers() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const { sim } = st, hung = stuck(sim), next = !st.hungBy && PLAN.startsWith(st.moves) ? PLAN[st.moves.length] : null;
  return (
    <PgFrame title="Make the barrier hang" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Three workers do their part of a round and wait for each other at a barrier. A woken worker still has to look before it may go on. <b>You decide who moves next. Try C twice before A and B have looked.</b></p>
      <PgPredict<Guess>
        question="All three have arrived, and A has been woken. Before A looks, C comes back and arrives for the next round. The barrier only counts. What does A do?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="A looks for a 0. The 0 was there and is gone, because C has already counted itself for the next round. A cannot tell that the 1 is not about its own round."
      />
      <div><span className="label">The barrier keeps</span><br />
        <PgChoice<Kind> label="The barrier keeps" value={sim.kind} onChange={(kind) => dispatch({ type: "kind", kind })} options={(["count", "round"] as const).map((k) => ({ value: k, label: KINDS[k] }))} /></div>
      <div className="cba-top">
        <div className="cba-num"><span className="label">Count</span><b>{sim.count}</b></div>
        <div className={"cba-num" + (sim.kind === "count" ? " off" : "")}><span className="label">Round{sim.kind === "count" ? ", not kept" : ""}</span><b>{sim.kind === "count" ? "-" : sim.round}</b></div>
      </div>
      <div className="cba-workers">
        {WORKERS.map((name, i) => {
          const w = sim.workers[i];
          return (
            <div key={name} className={`cba-w ${w.at}` + (hung ? " dead" : "")}>
              <b>{name}</b>
              <span>{w.at === "work" ? `works on round ${w.done + 1}` : w.at === "asleep" ? `asleep, after round ${w.done + 1}` : "woken, has not looked yet"}</span>
              <PgButton primary={next === name} disabled={!canMove(sim, i)} onClick={() => dispatch({ type: "move", i })}>{w.at === "work" ? "arrive" : w.at === "woken" ? "look" : "asleep"}</PgButton>
            </div>
          );
        })}
      </div>
      <PgLog entries={st.log.map((e) => ({ ...e, path: [] }))} empty="Nobody has arrived yet." reduced={reduced} />
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "again" })} disabled={!st.moves}>Start the round again</PgButton>
        <PgButton onClick={() => dispatch({ type: "many" })} disabled={st.many.includes(sim.kind)}>Run {JOBS.toLocaleString("en-US")} jobs</PgButton>
      </div>
      {st.many.length > 0 && (
        <div className="cba-many" role="status">
          <span className="label">{JOBS.toLocaleString("en-US")} jobs of {ROUNDS} rounds</span>
          {st.many.map((k) => { const r = runMany(k); return <p key={k}><b>{KINDS[k]}:</b> {r.hung ? `${r.hung} jobs hung. The first one was job ${r.first}.` : "no job hung."}</p>; })}
        </div>
      )}
      <Result st={st} />
      <p className="pg-note">In the jobs, a woken worker nearly always looks at once. One time in 200, any worker may move first, as it happens on a busy machine.</p>
      <PgSources links={[
        { title: "The Little Book of Semaphores", href: "https://greenteapress.com/wp/semaphores/" },
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
