"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CLASH, CODE, GOALS, JOB, LIVE, METHODS, VALUES, cost, fewest, inMemory, init, placement, pressure, step, total, type Method, type ValueId } from "./model";

type Guess = "4" | "6" | "9";
const NAME: Record<Method, string> = { yours: "Your choice", first: "First come, first served", graph: "Clash graph" };
const num = (n: number) => n.toLocaleString("en-US");
const times = (n: number) => `${num(n)} memory access${n === 1 ? "" : "es"}`;
const needs = LIVE.map((l) => l.size);
const peak = Math.max(...needs), peakLine = needs.indexOf(peak);

export default function RegisterAllocationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const where = placement(st);
  const memory = st.method === "yours" ? st.memory : inMemory(where!);
  const alive = pressure(memory);
  const worst = Math.max(...alive), worstLine = alive.indexOf(worst);
  const best = fewest(st.k, st.turns);
  const shown = st.method !== "yours" || st.fits;
  const label = (v: ValueId) => memory.includes(v) ? "mem" : shown && where?.[v] ? `r${where[v]}` : "";

  return (
    <PgFrame title="Nine values, five registers" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="This loop adds up an invoice and uses nine values. A bar shows how long each value is needed. How many registers does the code need, if nothing goes to memory?"
        options={[{ value: "4", label: "4" }, { value: "6", label: "6" }, { value: "9", label: "9" }]}
        value={guess} onChange={setGuess} revealed={st.tried} answer="6"
        explain={`After line ${peakLine + 1}, six values are needed at the same time, and at no point more. due and points start when the others have ended, so they reuse their registers. So does line.`}
      />

      <div className="cra-set">
        <span className="label">Registers</span>
        <PgChoice<string> label="Registers" value={String(st.k)} options={["3", "4", "5", "6"].map((v) => ({ value: v, label: v }))} onChange={(v) => dispatch({ type: "k", k: Number(v) })} />
        <span className="label">Lines on the invoice</span>
        <PgChoice<string> label="Lines on the invoice" value={String(st.turns)} options={["10", "1000", "50000"].map((v) => ({ value: v, label: num(Number(v)) }))} onChange={(v) => dispatch({ type: "turns", turns: Number(v) })} />
      </div>

      <div className="pg-card">
        <span className="label">Press a name to move that value to memory, or back</span>
        <div className="cra-scroll">
          <table className="cra-table">
            <thead>
              <tr>
                <th scope="col"><span className="cra-sr">Line of code</span></th>
                {VALUES.map((v) => (
                  <th key={v} scope="col"><button aria-pressed={memory.includes(v)} title={JOB[v]} aria-label={`${v}, ${JOB[v]}. ${memory.includes(v) ? "In memory. Move it back" : "Move it to memory"}, ${times(cost(v, st.turns))}`} onClick={() => dispatch({ type: "toggle", id: v })}><span>{v}</span></button></th>
                ))}
                <th scope="col" className="cra-sum"><span>needed</span></th>
              </tr>
            </thead>
            <tbody>
              {CODE.map((ins, i) => (
                <tr key={i} className={ins.loop ? "loop" : ""}>
                  <th scope="row"><i>{i + 1}</i><code>{ins.text}</code></th>
                  {VALUES.map((v) => {
                    const on = LIVE[i].has(v), end = !on && (ins.uses.includes(v) || ins.def === v), first = CODE.findIndex((c) => c.def === v) === i;
                    return <td key={v} className={(on ? "on" : end ? "end" : "") + (memory.includes(v) ? " mem" : "")}>{first ? label(v) : ""}{on && !first ? <span className="cra-sr">needed</span> : null}</td>;
                  })}
                  <td className={"cra-sum" + (alive[i] > st.k ? " bad" : "")}>{alive[i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="cra-why" aria-live="polite">
          {st.last ? `${st.last} is ${JOB[st.last]}. In memory it costs ${times(cost(st.last, st.turns))}${cost(st.last, 1) === cost(st.last, 2) ? ", because the loop never touches it" : ", because the loop uses it on every turn"}. It clashes with ${CLASH[st.last].size} other${CLASH[st.last].size === 1 ? "" : "s"}.` : "Lines 5 to 11 are the loop. The last column counts the values in registers after each line."}
        </p>
      </div>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "try" })}>Try my choice with {st.k} registers</PgButton>
        <PgButton onClick={() => dispatch({ type: "method", method: "first" })}>First come, first served</PgButton>
        <PgButton onClick={() => dispatch({ type: "method", method: "graph" })}>Let the clash graph decide</PgButton>
      </div>

      <p className={"cra-why" + (st.fits === false ? " bad" : "")} aria-live="polite">
        {st.fits === null ? "Not tried yet."
          : !st.fits ? `It does not fit. After line ${worstLine + 1}, ${worst} values need a register and there are ${st.k}. Move ${worst - st.k === 1 ? "one" : `at least ${worst - st.k}`} of the values that are needed there.`
            : st.method === "first" ? `The first ${st.k} names took the registers and never gave them back. ${memory.length ? `${memory.join(", ")} went to memory.` : ""} ${times(total(memory, st.turns))}.`
              : `It fits. ${memory.length ? `In memory: ${memory.join(", ")}.` : "Nothing is in memory."} ${times(total(memory, st.turns))} for ${num(st.turns)} lines.`}
      </p>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cra-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {METHODS.some((m) => st.seen[m] !== null) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">{st.k} registers, {num(st.turns)} lines</span>
          <dl className="cra-seen">
            {METHODS.map((m) => <div key={m}><dt>{NAME[m]}</dt><dd>{st.seen[m] === null ? "not run" : num(st.seen[m]!)}</dd></div>)}
            <div><dt>Fewest possible</dt><dd>{num(best)}</dd></div>
          </dl>
          <p className="pg-takeaway">
            {st.seen.yours !== null ? `Your choice cost ${times(st.seen.yours)}${st.seen.yours === best ? ", and no choice does better. " : `. The best one costs ${num(best)}. `}` : ""}
            {st.seen.first !== null && st.seen.first > best ? `Handing registers out in order cost ${num(st.seen.first)}. ` : ""}
            The busiest point decides how many registers you need, and the loop decides what a value in memory costs.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "A Coder's Musings, Register Allocation in Compilers", href: "https://www.codermusings.com/register-allocation-compiler-guide/" },
        { title: "CS 701 notes on register allocation, Wisconsin", href: "https://pages.cs.wisc.edu/~horwitz/CS701-NOTES/5.REGISTER-ALLOCATION.html" },
      ]} />

      <style>{`
        .cra-set { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
        .cra-scroll { overflow-x: auto; }
        .cra-table { border-collapse: collapse; width: 100%; table-layout: auto; margin: 0; }
        .cra-table th, .cra-table td { padding: 0; border: 0; font-weight: 400; }
        .cra-table thead th { vertical-align: bottom; }
        .cra-table thead button { border: 1px solid var(--line); background: var(--surface); width: 100%; min-width: 22px; height: 62px; padding: 2px 0; display: grid; place-items: center; cursor: pointer; }
        .cra-table thead button span, .cra-table thead .cra-sum span { writing-mode: vertical-rl; transform: rotate(180deg); font-family: var(--f-code); font-size: .72rem; }
        .cra-table thead button[aria-pressed="true"] { background: var(--pain-bg); border-color: var(--pain); border-style: dashed; }
        .cra-table tbody th { text-align: left; white-space: nowrap; padding-right: 6px; border-left: 3px solid transparent; }
        .cra-table tbody tr.loop th { border-left-color: var(--accent); }
        .cra-table tbody th i { font-style: normal; font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); display: inline-block; width: 1.9em; text-align: right; padding-right: 5px; }
        .cra-table tbody th code { font-size: .66rem; background: none; padding: 0; }
        .cra-table td { height: 21px; text-align: center; font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .62rem; border-left: 2px solid var(--bg); border-right: 2px solid var(--bg); }
        .cra-table td.on { background: var(--accent); color: var(--accent-ink); }
        .cra-table td.end { background: linear-gradient(var(--accent) 45%, transparent 45%); }
        .cra-table td.on.mem { background: var(--surface-2); color: var(--ink-2); outline: 1px dashed var(--pain); outline-offset: -1px; }
        .cra-table td.end.mem { background: linear-gradient(var(--surface-2) 45%, transparent 45%); }
        .cra-table .cra-sum { padding-left: 4px; font-weight: 600; color: var(--ink-2); min-width: 24px; }
        .cra-table .cra-sum.bad { background: var(--pain-bg); color: var(--pain); }
        .cra-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .cra-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .cra-goals { list-style: none !important; padding-left: 0 !important; }
        .cra-goals li.done { color: var(--good); }
        .cra-seen { margin: 0; display: grid; gap: 2px; width: 100%; }
        .cra-seen div { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--line); padding: 2px 0; }
        .cra-seen dt { font-size: .9rem; }
        .cra-seen dd { margin: 0; font-family: var(--f-code); font-size: .82rem; font-weight: 600; }
        .cra-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
        .cra-scroll { position: relative; }
      `}</style>
    </PgFrame>
  );
}
