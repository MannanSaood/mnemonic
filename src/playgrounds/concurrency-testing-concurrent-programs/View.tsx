"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, BATCH, ORDERS, RUNNERS, STEPS,
  allTried, canRun, init, isBad, passes, play, revealed, sessions, step, verdict,
  type Check, type Code, type Guess, type Runner, type Session, type State,
} from "./model";

const CSS = `
.ctp-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.ctp-row > div { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.ctp-grid { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 8px; min-width: 0; }
.ctp-cells { display: grid; grid-template-columns: repeat(21, minmax(0, 1fr)); gap: 2px; width: 100%; max-width: 560px; }
.ctp-cells i { aspect-ratio: 1; border: 1px solid var(--line); background: var(--surface-2); }
.ctp-cells i.ok { background: var(--good); border-color: var(--good); }
.ctp-cells i.bad { background: var(--pain); border-color: var(--pain); }
.ctp-cells i.last { outline: 2px solid var(--ink); outline-offset: 1px; }
.ctp-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.ctp-key i { display: inline-block; width: 11px; height: 11px; margin-right: 5px; border: 1px solid var(--line); background: var(--surface-2); }
.ctp-key i.ok { background: var(--good); }
.ctp-key i.bad { background: var(--pain); }
.ctp-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.ctp-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ctp-order { width: 100%; border-collapse: collapse; font-size: .84rem; table-layout: fixed; }
.ctp-order th { text-align: left; font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); padding: 2px 6px; }
.ctp-order th:first-child, .ctp-order td:first-child { width: 28px; color: var(--ink-2); font-family: var(--f-code); font-size: .7rem; }
.ctp-order td { border-top: 1px solid var(--line); padding: 2px 6px; vertical-align: top; }
.ctp-order td.key { background: var(--hl); font-weight: 600; }
.ctp-runs { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; font-size: .84rem; }
.ctp-runs li { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 8px; border-top: 1px solid var(--line); padding-top: 4px; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "100", label: "About 100" }, { value: "50", label: "About 50" }, { value: "2", label: "2" },
];
const RUNNER_NAMES: Record<Runner, string> = { plain: "Just run it", pauses: "Random pauses", every: "Every order" };
const CHECK_NAMES: Record<Check, string> = { used: "Voucher is used", once: "Exactly one accepted" };
const CODE_NAMES: Record<Code, string> = { bug: "ask, then mark", fixed: "mark in one step" };

function Grid({ st }: { st: State }) {
  const seen = new Set(st.seen);
  const bad = st.seen.filter((i) => isBad(ORDERS[i], st.code)).length;
  return (
    <div className="ctp-grid">
      <span className="label">The {ORDERS.length} orders of the two requests&apos; steps</span>
      <div className="ctp-cells" role="img" aria-label={`${st.seen.length} of ${ORDERS.length} orders have run, ${bad} of them accepted the voucher twice`}>
        {ORDERS.map((o, i) => (
          <i key={o} className={(seen.has(i) ? (isBad(o, st.code) ? "bad" : "ok") : "") + (i === st.last ? " last" : "")} />
        ))}
      </div>
      <div className="ctp-key">
        <span><i />not run yet</span>
        <span><i className="ok" />one accepted</span>
        <span><i className="bad" />both accepted</span>
        <span>Few interruptions first</span>
      </div>
    </div>
  );
}

function Order({ st }: { st: State }) {
  if (st.last === null) return null;
  const o = play(ORDERS[st.last], st.code);
  return (
    <div className="pg-card">
      <span className="label">{st.failedAt !== null ? "The order that failed" : "The last order that ran"}</span>
      <table className="ctp-order">
        <thead><tr><th scope="col">#</th><th scope="col">Request A</th><th scope="col">Request B</th></tr></thead>
        <tbody>
          {o.lines.map((l, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td className={l.key && l.who === "A" ? "key" : ""}>{l.who === "A" ? l.text : ""}</td>
              <td className={l.key && l.who === "B" ? "key" : ""}>{l.who === "B" ? l.text : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        Accepted: {o.accepted}. Voucher marked as used: {o.used ? "yes" : "no"}. The check &quot;{CHECK_NAMES[st.check]}&quot; {passes(o, st.check) ? "passes" : "fails"}.
      </p>
    </div>
  );
}

const outcome = (s: Session) =>
  s.failedAt !== null ? `failed at run ${s.failedAt}` : `${s.runs} green, ${s.seen.length} ${s.seen.length === 1 ? "order" : "orders"}${s.doubled ? `, ${s.doubled} double` : ""}`;

function Tried({ list }: { list: Session[] }) {
  if (list.length < 2) return null;
  return (
    <div className="pg-card">
      <span className="label">Your tests</span>
      <ul className="ctp-runs">
        {list.map((s) => (
          <li key={`${s.code}/${s.runner}/${s.check}`}>
            <span>{RUNNER_NAMES[s.runner]}, {CHECK_NAMES[s.check].toLowerCase()}; {CODE_NAMES[s.code]}</span>
            <span>{outcome(s)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Result({ list }: { list: Session[] }) {
  const plain = list.find((s) => s.code === "bug" && s.runner === "plain");
  const hit = list.find((s) => s.code === "bug" && s.failedAt !== null);
  const blind = list.find((s) => s.code === "bug" && s.doubled > 0 && s.failedAt === null);
  const proof = list.find((s) => s.code === "fixed" && s.check === "once" && allTried(s));
  if (!plain || !hit) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {plain.runs} plain runs covered {plain.seen.length} of {ORDERS.length} orders and stayed green.{" "}
        {blind && <>With the weak check, {blind.doubled} double redemptions went by unnoticed. </>}
        {hit.runner === "plain" ? "One of them happened to be a bad order." : `With "${RUNNER_NAMES[hit.runner].toLowerCase()}" and the right check, the bug showed up at run ${hit.failedAt}.`}
        {proof && <> On the repaired code, all {proof.runs} orders passed.</>}
      </p>
      <p className="pg-takeaway">A test finds a concurrency bug when it runs an order in which the bug happens and checks the rule that breaks. More repeats of the same order give you neither. Let the test choose the order.</p>
    </div>
  );
}

export default function TestingConcurrentPrograms() {
  const { state: st, dispatch } = useModel(step, init);
  const v = verdict(st), list = sessions(st);
  return (
    <PgFrame title="Find the order" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Two requests redeem the same voucher at once. Each takes {STEPS} steps, so there are {ORDERS.length} orders, and in most of them both are accepted.{" "}
        <b>Run the team&apos;s test first. Then change it until it goes red.</b>
      </p>
      <PgPredict<Guess>
        question={`The team's test starts both threads and checks at the end. You run it ${BATCH} times. How many of the ${ORDERS.length} orders does it try?`}
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="Five short steps take microseconds, and the operating system leaves a thread running for milliseconds. So one request is finished before the other gets its turn. You see A then B, or B then A."
      />
      <div className="ctp-row">
        <div><span className="label">How the test runs them</span>
          <PgChoice<Runner> label="How the test runs them" value={st.runner} options={RUNNERS.map((r) => ({ value: r, label: RUNNER_NAMES[r] }))} onChange={(runner) => dispatch({ type: "set", set: { runner } })} /></div>
        <div><span className="label">What it checks</span>
          <PgChoice<Check> label="What it checks" value={st.check} options={(["used", "once"] as Check[]).map((c) => ({ value: c, label: CHECK_NAMES[c] }))} onChange={(check) => dispatch({ type: "set", set: { check } })} /></div>
        <div><span className="label">The code</span>
          <PgChoice<Code> label="The code" value={st.code} options={(["bug", "fixed"] as Code[]).map((c) => ({ value: c, label: CODE_NAMES[c] }))} onChange={(code) => dispatch({ type: "set", set: { code } })} /></div>
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={!canRun(st)}>{st.runs ? `Run ${BATCH} more` : `Run ${BATCH} times`}</PgButton>
      </div>
      <Grid st={st} />
      {v && <p className={"ctp-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      <Order st={st} />
      <Tried list={list} />
      <Result list={list} />
      <p className="pg-note">
        A model. In a plain run, a thread is interrupted with a chance of 1 in 10,000 at each step. Real machines differ, and two cores can overlap more often. The bug here breaks 200 of the 252 orders, and plain runs still miss it.
      </p>
      <PgSources links={[
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
        { title: "the CHESS paper on trying orders with few interruptions first", href: "https://www.microsoft.com/en-us/research/publication/iterative-context-bounding-for-systematic-testing-of-multithreaded-programs/" },
      ]} />
    </PgFrame>
  );
}
