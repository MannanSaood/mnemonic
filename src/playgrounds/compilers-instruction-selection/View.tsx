"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, RULES, TREES, best, cost, greedy, init, matches, open, step, type Cpu, type Node, type Tree } from "./model";

type Guess = "large" | "two" | "same";
const LABEL: Record<Node["op"], string> = { reg: "", const: "", add: "+", mul: "×", load: "load" };

export default function InstructionSelectionPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const root = TREES[st.tree].root, todo = open(st), at = todo[0];
  const owner = (id: number) => st.picks.findIndex((p) => p.covers.includes(id));
  const top = best(st.cpu, root), plain = greedy(st.cpu, root, false);

  const draw = (t: Node) => {
    const k = owner(t.id), reg = t.op === "reg";
    return (
      <li key={t.id}>
        <span className={"isel-node" + (reg ? " reg" : k >= 0 ? ` c${k % 6}` : at?.id === t.id ? " next" : "")}>
          <b>{t.val ?? LABEL[t.op]}</b>{reg ? <small>register</small> : k >= 0 ? <small>instr. {k + 1}</small> : <small>{at?.id === t.id ? "next" : "open"}</small>}
        </span>
        {t.kids.length > 0 && <ul>{t.kids.map(draw)}</ul>}
      </li>
    );
  };

  return (
    <PgFrame title="Cover the expression" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<><PgButton onClick={() => dispatch({ type: "undo" })} disabled={!st.picks.length}>Undo</PgButton><PgButton onClick={() => dispatch({ type: "clear" })} disabled={!st.picks.length}>Clear</PgButton></>}>
      <PgPredict<Guess>
        question="On x86-64, one lea instruction can compute the whole address rows + i * 8 + 16. Two smaller instructions can do it too. Which costs less?"
        options={[{ value: "large", label: "The one large one" }, { value: "two", label: "The two small ones" }, { value: "same", label: "They cost the same" }]}
        value={guess} onChange={setGuess} revealed={st.goals.large} answer="two"
        explain="In this table lea with three parts costs 3, as on many Intel CPUs. A lea with two parts and an add cost 1 each. Size does not tell you the cost."
      />

      <div className="isel-controls">
        <div><span className="label">Expression</span>
          <PgChoice<Tree> label="Expression" value={st.tree} onChange={(tree) => dispatch({ type: "tree", tree })} options={[{ value: "value", label: "The value" }, { value: "address", label: "The address" }]} /></div>
        <div><span className="label">CPU</span>
          <PgChoice<Cpu> label="CPU" value={st.cpu} onChange={(cpu) => dispatch({ type: "cpu", cpu })} options={[{ value: "x86", label: "x86-64" }, { value: "arm", label: "ARM64" }]} /></div>
      </div>

      <div className="isel-two">
        <div className="pg-card">
          <span className="label">{TREES[st.tree].text}</span>
          <ul className="isel-tree">{draw(root)}</ul>
        </div>
        <div className="pg-card">
          <span className="label">{at ? `Instructions that fit at the step marked next` : "Everything is covered"}</span>
          <div className="isel-rules">
            {at ? matches(st.cpu, at).map((m) => (
              <button key={m.rule} onClick={() => dispatch({ type: "pick", rule: m.rule })}>
                <code>{RULES[st.cpu][m.rule].asm}</code><small>covers {m.covers.length}, cost {m.cost}</small>
              </button>
            )) : <p>Undo to try another cover.</p>}
          </div>
          <span className="label">Your code, last instruction first. Cost {cost(st)}</span>
          <ol className="isel-code">{st.picks.map((p, i) => <li key={i} className={`c${i % 6}`}><code>{RULES[st.cpu][p.rule].asm}</code> <small>cost {p.cost}</small></li>)}</ol>
        </div>
      </div>

      <p className={"isel-why" + (st.done !== null && st.done > top.cost ? " bad" : "")} aria-live="polite">
        {st.done === null ? `${todo.length} open ${todo.length === 1 ? "step" : "steps"} without an instruction above them.`
          : st.done > top.cost ? `Complete, at cost ${st.done}. There is a cover for ${top.cost}.`
            : `Complete, at cost ${st.done}. No cover is cheaper on this CPU. One instruction for each step would cost ${plain.cost}.`}
      </p>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="isel-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.done !== null && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            You covered {TREES[st.tree].text} with {st.picks.length} {st.picks.length === 1 ? "instruction" : "instructions"} at cost {st.done}. Your best is {st.bestSeen[`${st.cpu} ${st.tree}`]}, the lowest possible is {top.cost}, and one instruction for each step costs {plain.cost}. The compiler adds up the costs of all covers from the leaves up, so it does not have to guess.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Chris Fallin, Cranelift's instruction selector DSL", href: "https://cfallin.org/blog/2023/01/20/cranelift-isle/" },
      ]} />

      <style>{`
        .isel-controls { display: flex; flex-wrap: wrap; gap: 10px 20px; }
        .isel-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); gap: 12px; }
        .isel-tree, .isel-tree ul { list-style: none !important; margin: 0; padding: 0 !important; }
        .isel-tree ul { margin-left: 18px; border-left: 1px solid var(--line); padding-left: 10px !important; }
        .isel-tree li { margin: 5px 0 0; }
        .isel-node { display: inline-flex; align-items: baseline; gap: 8px; border: 1px solid var(--line); border-left-width: 5px; background: var(--surface); padding: 3px 9px; }
        .isel-node b { font-family: var(--f-code); font-size: .88rem; }
        .isel-node small, .isel-code small, .isel-rules small { font-size: .74rem; color: var(--ink-2); }
        .isel-node.reg { border-style: dashed; border-left-width: 1px; }
        .isel-node.next { border-color: var(--accent); outline: 2px solid var(--accent); }
        .isel-two .c0 { border-left-color: var(--accent); background: var(--surface-2); }
        .isel-two .c1 { border-left-color: var(--good); background: var(--good-bg); }
        .isel-two .c2 { border-left-color: var(--pain); background: var(--pain-bg); }
        .isel-two .c3 { border-left-color: var(--ink); }
        .isel-two .c4 { border-left-color: var(--ink-2); }
        .isel-two .c5 { border-left-color: var(--accent); }
        .isel-rules { display: grid; gap: 6px; margin-bottom: 10px; }
        .isel-rules p { margin: 0; }
        .isel-rules button { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 2px 10px; min-height: 36px; width: 100%; padding: 5px 9px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); cursor: pointer; text-align: left; }
        .isel-rules button:hover { border-color: var(--accent); }
        .isel-rules code, .isel-code code { background: none; padding: 0; font-size: .82rem; }
        .isel-code { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 3px; min-height: 2em; }
        .isel-code li { margin: 0; border-left: 5px solid; padding: 2px 8px; }
        .isel-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .isel-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .isel-goals { list-style: none !important; padding-left: 0 !important; }
        .isel-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
