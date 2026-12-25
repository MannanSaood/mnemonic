"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CALL_US, GOAL_US, MESSAGE_US, PARTS, PART_IDS, crash, init, meetsGoal, messages, payCost, revealed, step, verdict, type Guess, type Layout, type Part, type State } from "./model";

const CSS = `
.oss-zone { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; min-height: 74px; align-content: start; }
.oss-zone.kernel { border: 2px solid var(--accent); }
.oss-zone.dead { border-color: var(--pain); background: var(--pain-bg); }
.oss-parts { display: flex; flex-wrap: wrap; gap: 6px; }
.oss-part { border: 1px solid var(--line); background: var(--bg); padding: 5px 9px; font-size: .86rem; text-align: left; display: grid; gap: 1px; }
.oss-part small { color: var(--ink-2); font-size: .74rem; }
.oss-part.dead { border-color: var(--pain); background: var(--pain-bg); }
.oss-wall { display: flex; justify-content: space-between; gap: 8px; font-size: .84rem; color: var(--ink-2); flex-wrap: wrap; }
.oss-cost { display: grid; grid-template-columns: minmax(0, 1fr) 5em; gap: 8px; align-items: center; font-size: .9rem; }
.oss-cost > span:first-child { height: 14px; border: 1px solid var(--line); background: var(--surface); }
.oss-cost i { display: block; height: 100%; background: var(--accent); transition: width .3s; }
@media (prefers-reduced-motion: reduce) { .oss-cost i { transition: none; } }
.oss-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.oss-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.oss-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.oss-tab th, .oss-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; }
.oss-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "driver", label: "Only the driver" }, { value: "payment", label: "The payment that was running" }, { value: "machine", label: "The whole machine" },
];

function Zone({ st, inside, onMove }: { st: State; inside: boolean; onMove: (p: Part) => void }) {
  const parts = PART_IDS.filter((p) => st.layout[p] === inside), c = crash(st.layout);
  const dead = st.crashed && c.machine;
  return (
    <div className={"oss-zone" + (inside ? " kernel" : "") + (dead ? " dead" : "")}>
      <span className="label">{inside ? "Inside the kernel" : "Outside, a process each"}</span>
      <div className="oss-parts">
        {inside && <span className="oss-part">scheduler, memory<small>always here</small></span>}
        {parts.map((p) => (
          <button key={p} className={"oss-part" + (st.crashed && c.lost.includes(p) ? " dead" : "")} onClick={() => onMove(p)} aria-label={`${PARTS[p].name}: move ${inside ? "out of" : "into"} the kernel`}>
            {PARTS[p].name}<small>{PARTS[p].calls} {PARTS[p].calls === 1 ? "call" : "calls"} per payment</small>
          </button>
        ))}
        {!inside && parts.length === 0 && <span className="muted">Nothing. Click a part to move it here.</span>}
      </div>
    </div>
  );
}
const outside = (l: Layout) => { const o = PART_IDS.filter((p) => !l[p]).map((p) => PARTS[p].name); return o.length === 0 ? "nothing" : o.length === 4 ? "everything" : o.join(", "); };

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const inKernel = st.tried.find((t) => t.machine), best = st.tried.filter((t) => meetsGoal(t.layout)).sort((a, b) => a.cost - b.cost)[0];
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {inKernel && <>With the driver inside, a payment cost {inKernel.cost} µs and one bug took the machine. </>}
        {best ? <>With {outside(best.layout)} outside, it cost {best.cost} µs, and the same bug took only the driver.</> : <>You have no layout yet that survives the bug below {GOAL_US} µs.</>}
      </p>
      <p className="pg-takeaway">What is inside the kernel falls with it, and what is outside costs messages. Move out what breaks often and is called rarely.</p>
      {!best && <p className="muted">Next: survive the crash with at most {GOAL_US} µs per payment.</p>}
    </div>
  );
}

export default function OsStructure() {
  const { state: st, dispatch } = useModel(step, init);
  const v = verdict(st.layout), cost = payCost(st.layout), move = (part: Part) => dispatch({ type: "move", part });
  return (
    <PgFrame title="Inside or outside the kernel?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">A payment terminal has four parts besides the core of its kernel. The card reader driver is new and has a bug. <b>Click a part to move it across the wall, then set off the bug.</b></p>
      <PgPredict<Guess>
        question="The card reader driver was loaded as a kernel module, an hour after boot. It writes to a wrong address. What goes down?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="A module is part of the kernel from the moment it is loaded. There is no wall between it and the rest, so its mistake is the kernel's mistake."
      />
      <Zone st={st} inside={false} onMove={move} />
      <div className="oss-wall"><span>{messages(st.layout)} messages per payment cross the wall</span></div>
      <Zone st={st} inside onMove={move} />
      <div>
        <span className="label">Time per payment to reach the parts</span>
        <div className="oss-cost"><span><i style={{ width: `${(cost / 38) * 100}%` }} /></span><span>{cost} µs</span></div>
      </div>
      <div className="pg-actions">
        <PgButton primary disabled={st.crashed} onClick={() => dispatch({ type: "crash" })}>Set off the driver bug</PgButton>
        <PgButton onClick={() => dispatch({ type: "all", inside: true })}>All inside</PgButton>
        <PgButton onClick={() => dispatch({ type: "all", inside: false })}>All outside</PgButton>
      </div>
      {st.crashed && <p className={"oss-say" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.tried.length > 1 && (
        <table className="oss-tab">
          <thead><tr><th scope="col">Outside</th><th scope="col">Per payment</th><th scope="col">The bug takes</th></tr></thead>
          <tbody>{st.tried.map((t) => <tr key={outside(t.layout)}><td>{outside(t.layout)}</td><td>{t.cost} µs</td><td>{t.machine ? "the machine" : "the driver"}</td></tr>)}</tbody>
        </table>
      )}
      <Result st={st} />
      <p className="pg-note">A model with round figures: {CALL_US} µs for a call inside the kernel, {MESSAGE_US} µs for a request to a process and its answer. A real kernel sometimes survives a bad write, in a state that nobody can vouch for.</p>
      <PgSources links={[
        { title: "the seL4 white paper", href: "https://sel4.systems/About/seL4-whitepaper.pdf" },
      ]} />
    </PgFrame>
  );
}
