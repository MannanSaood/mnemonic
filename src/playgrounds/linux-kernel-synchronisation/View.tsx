"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CASES, CASE_IDS, LOCKS, LOCK_IDS, init, outcome, revealed, solved, step, type CaseId, type Guess, type LockId, type Verdict } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "short", label: "It waits a moment, then goes on" },
  { value: "ever", label: "It waits for ever" },
  { value: "first", label: "It goes first, handlers are more important" },
];
const WORD: Record<Verdict, string> = { good: "Fits", slow: "Correct, but wasteful", wrong: "Not allowed", stuck: "The machine hangs" };

export default function WhichLockPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = CASES[st.c], l = st.picks[st.c], o = l ? outcome(st.c, l) : null, n = solved(st);
  const bad = o && (o.verdict === "wrong" || o.verdict === "stuck");
  return (
    <PgFrame title="Which lock belongs here?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">You write a driver. <b>Four pieces of data need protection, and the wrong lock stops the whole machine.</b></p>

      <PgPredict<Guess>
        question="A system call holds a plain spinlock. An interrupt stops it, and the handler wants the same lock on the same CPU. What happens to the handler?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="ever"
        explain="The system call can go on only when the handler is done. The handler is done only when it has the lock. Try the packet counter with a spinlock."
      />

      <div className="pg-card">
        <span className="label">1 · The data</span>
        <PgChoice<CaseId> label="The data" value={st.c} onChange={(x) => dispatch({ type: "case", value: x })}
          options={CASE_IDS.map((x) => ({ value: x, label: `${CASES[x].name}${st.picks[x] && outcome(x, st.picks[x]!).verdict === "good" ? " ✓" : ""}` }))} />
        <p className="lks-who">{c.who}</p>
        <ul className="lks-facts">
          <li className={c.irq ? "on" : ""}>{c.irq ? "An interrupt handler uses it too" : "No interrupt handler uses it"}</li>
          <li className={c.sleeps ? "on" : ""}>{c.sleeps ? "The holder has to wait for the disk" : "The holder never waits"}</li>
          <li className={c.readMostly ? "on" : ""}>{c.readMostly ? "Almost everybody only reads" : "Everybody changes it"}</li>
        </ul>
      </div>

      <div className="pg-card">
        <span className="label">2 · The protection</span>
        <div className="lks-locks" role="group" aria-label="The protection">
          {LOCK_IDS.map((x: LockId) => (
            <button key={x} type="button" aria-pressed={l === x} onClick={() => dispatch({ type: "lock", value: x })}><b>{LOCKS[x].name}</b><code>{LOCKS[x].code}</code></button>
          ))}
        </div>
        {o && <ol className={`lks-steps ${o.verdict}`}>{o.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">{n} of 4 protected well</span>
        <p>{o ? <><b className={bad ? "lks-bad" : ""}>{WORD[o.verdict]}.</b> {o.say}{n === 4 ? " All four have the right protection now." : ""}</> : "Pick a kind of protection and watch the worst moment."}</p>
        <p className="pg-takeaway">Two questions leave few choices. May the holder sleep? Does an interrupt handler touch the data? Only then ask what is fast.</p>
      </div>

      <PgSources links={[
        { title: "Linux kernel, lock types and their rules", href: "https://docs.kernel.org/locking/locktypes.html" },
        { title: "Linux kernel, what is RCU?", href: "https://docs.kernel.org/RCU/whatisRCU.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.lks-who { margin: 0; font-size: .92rem; }
.lks-facts { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; font-size: .8rem; }
.lks-facts li { border: 1px solid var(--line); padding: 1px 8px; color: var(--ink-2); }
.lks-facts li.on { border-color: var(--accent); color: var(--ink); }
.lks-locks { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 6px; }
.lks-locks button { display: grid; gap: 2px; text-align: left; padding: 6px 9px; border: 1px solid var(--line); background: var(--surface); color: inherit; font: inherit; font-size: .88rem; cursor: pointer; }
.lks-locks code { background: none; padding: 0; font-size: .74rem; color: var(--ink-2); }
.lks-locks button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.lks-locks button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.lks-steps { margin: 0; padding: 6px 10px 6px 30px; border-left: 4px solid var(--line); background: var(--surface); font-size: .9rem; }
.lks-steps.good { border-left-color: var(--good); }
.lks-steps.wrong, .lks-steps.stuck { border-left-color: var(--pain); background: var(--pain-bg); }
.lks-bad { color: var(--pain); }
`;
