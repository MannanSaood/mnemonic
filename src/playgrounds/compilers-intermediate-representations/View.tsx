"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, LANGS, MACHINES, answer, emit, init, instructions, pairId, step, stepsOf, twin, wanted, worksDirect, worksMiddle } from "./model";

type Guess = "same" | "one" | "all";
const pieces = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

export default function IntermediateRepresentationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const langs = LANGS.slice(0, st.langs), machines = MACHINES.slice(0, st.machines);
  const lang = LANGS.find((l) => l.id === st.lang)!, machine = MACHINES.find((m) => m.id === st.machine)!;
  const steps = stepsOf(st.lang, st.pass), code = emit(steps, st.machine);
  const all = wanted(st), direct = worksDirect(st), middle = worksMiddle(st);
  const shown = st.fronts.includes(st.lang) && st.backs.includes(st.machine);
  const was = instructions(st, false), is = instructions(st, true);
  const done = st.arrived && direct === all && middle === all;

  return (
    <PgFrame title="Three languages, three machines" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Three rule languages run on three machines. Now RISC-V servers arrive. With one translator per pair you write three new ones. How many new pieces do you write if all languages first become the same small steps?"
        options={[{ value: "same", label: "Three as well" }, { value: "one", label: "One" }, { value: "all", label: "Six, everything again" }]}
        value={guess} onChange={setGuess} revealed={st.goals.machine} answer="one"
        explain="One back end reads the steps and prints RISC-V code. It never sees a rule language, so all of them work at once."
      />

      <div className="pg-actions">
        <PgButton primary disabled={st.machines === 4 || st.empty} onClick={() => dispatch({ type: "machine" })}>RISC-V servers arrive</PgButton>
        <PgButton disabled={st.langs === 4 || st.empty} onClick={() => dispatch({ type: "language" })}>A fourth language arrives</PgButton>
        <PgButton onClick={() => dispatch({ type: "empty" })}>Start from nothing</PgButton>
      </div>

      <div className="cir-two">
        <div className="pg-card">
          <span className="label">One translator per pair</span>
          <table className="cir-grid">
            <thead><tr><td />{machines.map((m) => <th key={m.id} scope="col">{m.name}</th>)}</tr></thead>
            <tbody>
              {langs.map((l) => (
                <tr key={l.id}>
                  <th scope="row">{l.name}</th>
                  {machines.map((m) => {
                    const on = st.pairs.includes(pairId(l.id, m.id));
                    return <td key={m.id}><button className={on ? "on" : "off"} onClick={() => dispatch({ type: "pair", l: l.id, m: m.id })}
                      aria-label={`${l.name} to ${m.name}. ${on ? "Works. Show the code" : "Not written. Write this translator"}`}>{on ? "✓" : "write"}</button></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cir-count" aria-live="polite">{direct} of {all} pairs work. Written now: <b>{pieces(st.direct, "translator")}</b>.</p>
        </div>

        <div className="pg-card new">
          <span className="label">A form in the middle</span>
          <table className="cir-grid">
            <thead><tr><td />{machines.map((m) => {
              const on = st.backs.includes(m.id);
              return <th key={m.id} scope="col">{on ? m.name : <button className="off" aria-label={`${m.name} back end, not written. Write it`} onClick={() => dispatch({ type: "back", m: m.id })}>{m.name}<br />write</button>}</th>;
            })}</tr></thead>
            <tbody>
              {langs.map((l) => {
                const on = st.fronts.includes(l.id);
                return (
                  <tr key={l.id}>
                    <th scope="row">{on ? l.name : <button className="off" aria-label={`${l.name} front end, not written. Write it`} onClick={() => dispatch({ type: "front", l: l.id })}>{l.name}: write</button>}</th>
                    {machines.map((m) => {
                      const works = on && st.backs.includes(m.id);
                      return <td key={m.id}><button className={works ? "on" : "none"} disabled={!works} aria-label={`${l.name} on ${m.name}: ${works ? "works. Show the code" : "does not work yet"}`} onClick={() => dispatch({ type: "show", l: l.id, m: m.id })}>{works ? "✓" : "–"}</button></td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="cir-count" aria-live="polite">{middle} of {all} pairs work. Written now: <b>{pieces(st.middle, "part")}</b>.</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">{shown ? `${lang.name} on ${machine.name}` : "The code"}</span>
        {shown ? (
          <>
            <p className="cir-src"><code>{lang.source}</code></p>
            <div className="cir-code">
              <div>
                <span className="label">The steps in the middle</span>
                <ol className="cir-steps">
                  {steps.map((s, i) => (
                    <li key={s.name}><button disabled={st.pass} aria-label={`${s.name} = ${s.a} ${s.op} ${s.b}. Say that this step repeats work`} onClick={() => dispatch({ type: "step", i })}><b>{s.name}</b> = {s.a} {s.op} {s.b}</button></li>
                  ))}
                </ol>
                <p className="cir-count" aria-live="polite">{st.note ?? (st.pass ? "The pass is on for every rule." : steps.some((_, i) => twin(steps, i)) ? "One of these steps computes what a step above it has already computed. Press it." : "Nothing repeats in this rule. Try another one.")}</p>
                {st.pass && <PgButton onClick={() => dispatch({ type: "undoPass" })}>Take the pass out</PgButton>}
              </div>
              <div>
                <span className="label">{code.length} instructions for {machine.name}</span>
                <pre className="cir-asm" tabIndex={0}>{code.join("\n")}</pre>
                <p className="cir-count">Result of running it: <b>{answer(st.lang, st.machine, st.pass).toLocaleString("en-US")}</b></p>
              </div>
            </div>
          </>
        ) : <p className="cir-count">Get a pair working in the second table, and press its tick to see the steps.</p>}
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cir-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {(done || st.pass || st.goals.first) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you wrote</span>
          <p className="pg-takeaway">
            {done && `For the last arrival you wrote ${pieces(st.direct, "translator")} on one side and ${pieces(st.middle, "part")} on the other. `}
            {st.empty && middle > 0 && direct > 0 && `From nothing, you have ${pieces(st.direct, "translator")} for ${pieces(direct, "pair")}, and ${pieces(st.middle, "part")} for ${pieces(middle, "pair")}. `}
            {st.pass && was > 0 && `One pass over the steps took ${was - is} of ${was} instructions out of ${pieces(middle, "pair")}. `}
            {st.empty && middle <= st.middle ? "With one language and one machine, the form in the middle costs an extra part. It pays when there are more of either." : "What you write once for the middle form works for every language and every machine."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Compiler Visualizer", href: "https://github.com/danielace1/compiler-visualizer" },
        { title: "Compiler Explorer", href: "https://godbolt.org/" },
      ]} />

      <style>{`
        .cir-two, .cir-code { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); gap: 12px; }
        .cir-two > *, .cir-code > * { min-width: 0; }
        .cir-grid { border-collapse: separate; border-spacing: 3px; width: 100%; table-layout: fixed; margin: 0; }
        .cir-grid th, .cir-grid td { padding: 0; border: 0; font-weight: 400; font-size: .76rem; line-height: 1.2; vertical-align: middle; }
        .cir-grid thead th { font-family: var(--f-code); font-size: .64rem; text-align: center; }
        .cir-grid tr > :first-child { width: 25%; text-align: left; }
        .cir-grid button { width: 100%; min-height: 30px; padding: 2px 1px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .62rem; cursor: pointer; }
        .cir-grid button.on { background: var(--good-bg); color: var(--good); border-color: var(--good); font-size: .8rem; }
        .cir-grid button.off { background: var(--pain-bg); color: var(--pain); border: 1px dashed var(--pain); }
        .cir-grid button.none { cursor: default; color: var(--ink-2); border-style: dashed; }
        .cir-count { margin: 6px 0 0; font-size: .9rem; }
        .cir-src { margin: 4px 0 8px; font-size: .88rem; overflow-wrap: anywhere; }
        .cir-steps { list-style: none !important; padding: 0 !important; margin: 4px 0 0; display: grid; gap: 3px; }
        .cir-steps li { margin: 0; }
        .cir-steps button { width: 100%; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .78rem; padding: 5px 8px; cursor: pointer; }
        .cir-steps button:disabled { cursor: default; opacity: 1; }
        .cir-steps button b { color: var(--accent); }
        .cir-asm { margin: 4px 0 0; padding: 6px 8px; max-height: 210px; overflow: auto; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .74rem; line-height: 1.45; }
        .cir-goals { list-style: none !important; padding-left: 0 !important; }
        .cir-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
