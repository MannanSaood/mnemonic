"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, GRAMMARS, GRAMMAR_IDS, MAX_OPS, PRESETS, answers, build, complete, formulaText, init, legal, line, meant, pending, ruleOf, step, trees, valueOf, type GrammarId, type Part, type State } from "./model";

type Guess = "one" | "two" | "error";
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const COL = 24, ROW = 40;

/** The tree so far. Numbers and operators keep their column, so the text can be read off the leaves. */
function TreeSvg({ st }: { st: State }) {
  const boxes: { x: number; y: number; text: string; kind: string }[] = [];
  const lines: [number, number, number, number][] = [];
  const draw = (p: Part, depth: number): [number, number] => {
    const y = 16 + depth * ROW;
    const leaf = p.lo === p.hi, open = p.split === null && !leaf;
    const x = leaf ? p.lo * 2 * COL + 20 : open ? (p.lo + p.hi) * COL + 20 : (p.split! * 2 + 1) * COL + 20;
    boxes.push({ x, y, text: leaf ? String(st.f.nums[p.lo]) : open ? ruleOf(st.grammar, st.f, p) : st.f.ops[p.split!], kind: leaf ? "num" : open ? "open" : "op" });
    if (p.split !== null) for (const c of [p.l!, p.r!]) { const [cx, cy] = draw(c, depth + 1); lines.push([x, y, cx, cy]); }
    return [x, y];
  };
  draw(build(st.f, st.splits), 0);
  const w = (st.f.nums.length * 2 - 1) * COL + 16, h = Math.max(...boxes.map((b) => b.y)) + 18;
  return (
    <svg className="cga-svg" viewBox={`0 0 ${w} ${h}`} style={{ maxWidth: w * 1.35 }} role="img" aria-label={`Tree so far: ${line(st.grammar, st.f, st.splits)}`}>
      {lines.map((l, i) => <line key={i} x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} />)}
      {boxes.map((b) => { const bw = Math.max(24, b.text.length * 7 + 8); return (
        <g key={`${b.x}-${b.y}`} className={b.kind}><rect x={b.x - bw / 2} y={b.y - 11} width={bw} height={22} /><text x={b.x} y={b.y + 4}>{b.text}</text></g>
      ); })}
    </svg>
  );
}

export default function GrammarPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const parts = pending(build(st.f, st.splits));
  const done = complete(st);
  const total = trees(st.grammar, st.f).length;
  const allowed = new Set(parts.flatMap((p) => legal(st.grammar, st.f, p)));
  const isOpen = (i: number) => parts.some((p) => i >= p.lo && i < p.hi);
  const ans = answers(st), right = meant(st.f), one = answers({ grammar: "one", f: st.f }), oneTrees = trees("one", st.f).length;
  const shown = st.found.slice(0, 14);

  return (
    <PgFrame title="How many trees fit one formula?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Two teams write a parser from the same line: expr = expr op expr | number. Both follow it exactly. What do they get for 100 - 20 - 10?"
        options={[{ value: "one", label: "Both get 70" }, { value: "two", label: "70 and 90 are both allowed" }, { value: "error", label: "The line forbids two minuses" }]}
        value={guess} onChange={setGuess} revealed={st.sawBoth} answer="two"
        explain="You built both. The line says that either minus may be the top of the tree. Each choice obeys the rule, and each gives another amount."
      />

      <div className="pg-card">
        <span className="label">The grammar</span>
        <PgChoice<GrammarId> label="Grammar" value={st.grammar} options={GRAMMAR_IDS.map((id) => ({ value: id, label: GRAMMARS[id].label }))} onChange={(id) => dispatch({ type: "grammar", id })} />
        <div className="cga-rules">{GRAMMARS[st.grammar].text.map((t) => <code key={t}>{t}</code>)}</div>
        <p className="pg-note">{GRAMMARS[st.grammar].note}</p>
      </div>

      <div className="pg-card">
        <span className="label">Press an operator to put it at the top of its piece</span>
        <div className="cga-formula" role="group" aria-label={`Formula ${formulaText(st.f)}`}>
          {st.f.nums.map((n, i) => (
            <span key={i} className="cga-pair">
              {i > 0 && (
                <button className={"cga-op" + (!isOpen(i - 1) ? " used" : allowed.has(i - 1) ? " can" : " no")} disabled={!isOpen(i - 1)}
                  aria-label={`Split at operator ${i}, ${st.f.ops[i - 1]}`} onClick={() => dispatch({ type: "split", op: i - 1 })}>{st.f.ops[i - 1]}</button>
              )}
              <span>{n}</span>
            </span>
          ))}
        </div>
        <p className={"cga-why" + (st.refusal ? " bad" : "")} aria-live="polite">
          {st.refusal ?? (done
            ? <>Finished: <code>{st.found.length ? line(st.grammar, st.f, st.splits) : ""}</code> has no rule names left. {total === 1 ? "This is the only tree." : `One of ${total} trees.`}</>
            : <>Now <code>{line(st.grammar, st.f, st.splits)}</code>. {allowed.size === 1 ? "The rules allow one operator here." : `The rules allow ${plural(allowed.size, "operator")} here. Choose one.`}</>)}
        </p>
        <TreeSvg st={st} />
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "again" })} disabled={st.splits.length === 0}>Build another tree</PgButton>
          <PgButton onClick={() => dispatch({ type: "all" })} disabled={st.found.length === total}>Show all {total > 1 ? total : ""}</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Trees found · {st.found.length} of {total}</span>
        {st.found.length === 0 && <p className="pg-empty">Finish a tree and it is listed here with its answer.</p>}
        <ul className="cga-found">
          {shown.map((t) => { const v = valueOf(t, st); return <li key={t} className={v === right ? "ok" : ""}><code>{t}</code><b>{v}</b></li>; })}
          {st.found.length > shown.length && <li><span>and {st.found.length - shown.length} more</span></li>}
        </ul>
        <span className="label">Change the formula</span>
        <div className="pg-actions">
          {PRESETS.map((p, i) => <button key={p.label} className={"pg-btn" + (formulaText(st.f) === p.label ? " primary" : "")} aria-pressed={formulaText(st.f) === p.label} onClick={() => dispatch({ type: "preset", index: i })}>{p.label}</button>)}
          <PgButton onClick={() => dispatch({ type: "add", op: "-" })} disabled={st.f.ops.length >= MAX_OPS}>Add a minus</PgButton>
          <PgButton onClick={() => dispatch({ type: "add", op: "*" })} disabled={st.f.ops.length >= MAX_OPS}>Add a times</PgButton>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cga-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.found.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your formula: {formulaText(st.f)}</span>
          <p>
            One rule allows {plural(oneTrees, "tree")} with {plural(one.length, "different answer")}{one.length > 1 ? `, from ${one[0]} to ${one[one.length - 1]}` : ""}.{" "}
            {st.grammar === "one" ? "Switch to levels to see how many are left." : `${GRAMMARS[st.grammar].label} allows 1 tree, and its answer is ${ans[0]}${ans[0] === right ? "" : `. Ordinary arithmetic says ${right}, so this grammar is clear and wrong`}.`}
          </p>
          <p className="pg-takeaway">Every point where the grammar lets you choose is another tree, and it can be another answer. Write the levels and the grouping into the rules until one tree is left, then check that it is the one you mean.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the Virtual Labs experiment on ambiguity", href: "https://virtual-labs.github.io/exp-demonstration-of-ambiguity-iiith/procedure.html" },
        { title: "Princeton's LL(1) parser visualization", href: "https://www.cs.princeton.edu/courses/archive/spring20/cos320/LL1" },
      ]} />

      <style>{`
        .cga-rules { display: grid; gap: 2px; min-width: 0; }
        .cga-rules code { background: none; padding: 0; font-size: .78rem; overflow-wrap: anywhere; }
        .cga-formula { display: flex; flex-wrap: wrap; gap: 6px; font-family: var(--f-code); font-size: 1rem; align-items: center; }
        .cga-pair { display: inline-flex; gap: 6px; align-items: center; }
        .cga-op { width: 34px; height: 34px; font: inherit; font-weight: 600; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; padding: 0; }
        .cga-op.can { border: 2px solid var(--accent); background: var(--hl); }
        .cga-op.no { border-style: dashed; color: var(--ink-2); }
        .cga-op.used { opacity: .5; cursor: default; }
        .cga-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; min-height: 3em; }
        .cga-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .cga-why code { background: none; padding: 0; font-size: .82rem; }
        .cga-svg { width: 100%; height: auto; display: block; }
        .cga-svg line { stroke: var(--ink-2); stroke-width: 1; }
        .cga-svg rect { fill: var(--surface); stroke: var(--line); }
        .cga-svg .op rect { fill: var(--hl); stroke: var(--accent); }
        .cga-svg .open rect { stroke: var(--accent); stroke-dasharray: 4 3; }
        .cga-svg text { font-family: var(--f-code); font-size: 11px; fill: var(--ink); text-anchor: middle; }
        .cga-found { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 3px; }
        .cga-found li { margin: 0; display: flex; justify-content: space-between; gap: 10px; border-left: 3px solid var(--pain); padding: 1px 8px; font-size: .84rem; }
        .cga-found li.ok { border-left-color: var(--good); }
        .cga-found code { background: none; padding: 0; font-size: .76rem; overflow-wrap: anywhere; }
        .cga-found b { font-family: var(--f-code); font-size: .8rem; }
        .cga-goals { list-style: none !important; padding-left: 0 !important; }
        .cga-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
