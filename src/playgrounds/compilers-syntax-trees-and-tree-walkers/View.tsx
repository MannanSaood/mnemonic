"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { parse, printTop, evaluate, type Expr } from "../pratt-parsing/model";
import {
  GOALS, HOSTS, PRESETS, checkNodes, evalNodes, evalTrace, failure, init, kids, label, nextNode, order, printAll, printed, readBack, step,
  type HostId, type Walk, type When,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
const ROW = 62, NODE_H = 40;

/** One column per node, in reading order, so the tree read left to right is the rule. */
function layout(tree: Expr) {
  const pos = new Map<number, { x: number; y: number; w: number }>();
  const depth = new Map<number, number>();
  const down = (e: Expr, d: number) => { depth.set(e.id, d); kids(e).forEach((k) => down(k, d + 1)); };
  down(tree, 0);
  let x = 4;
  for (const e of order(tree, "between")) {
    const w = Math.max(42, label(e).length * 7.4 + 16);
    pos.set(e.id, { x: x + w / 2, y: depth.get(e.id)! * ROW + 4, w });
    x += w + 4;
  }
  return { pos, width: x, height: Math.max(...depth.values()) * ROW + NODE_H + 8 };
}

type Guess = "quiet" | "pages" | "invalid";
const DOES: Record<Walk, string> = {
  evaluate: "Compute each node from its children's values.",
  check: "Give each node a type from its children's types, and list every problem.",
  print: "Write each node's own text.",
};
const show = (v: unknown) => (typeof v === "number" ? String(Math.round(v * 1000) / 1000) : JSON.stringify(v));

export default function TreeWalkPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const parsed = parse(st.src);
  const tree = parsed.tree;
  const host = HOSTS[st.host].values;
  const total = tree ? order(tree, "before").length : 0;
  const lay = tree ? layout(tree) : null;
  const ev = tree && st.walk === "evaluate" ? evalNodes(tree, st.visited, host) : null;
  const ch = tree && st.walk === "check" ? checkNodes(tree, st.visited) : null;
  const fail = tree ? failure(st, tree) : null;
  const next = tree ? nextNode(st, tree) : null;
  const over = tree !== null && next === null && st.visited.length > 0;
  const byHand = st.walk === "evaluate" && st.when === "after" && next !== null;
  const machine = tree && st.walk === "evaluate" ? evalTrace(tree, host).length : 0;
  const text = tree && st.walk === "print" ? printed(tree, st.when, st.parens, st.visited.length) : "";
  const back = tree && over && st.walk === "print" && st.when === "between" ? readBack(printAll(tree, "between", st.parens), host) : null;
  const same = back && tree ? back.shape === printTop(tree) : false;
  const original = tree ? evaluate(tree, host).value : null;
  const says = (v: unknown) => (v === true ? "pages on-call" : v === false ? "stays quiet" : `answers ${show(v)}`);

  return (
    <PgFrame title="One tree, three walks" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question={'(cpu > 0.9 or mem > 0.9) and env == "prod" stays quiet on a busy staging host. You print its tree with each operator between its operands and leave the parentheses out. What does the printed rule do on that host?'}
        options={[{ value: "quiet", label: "Stays quiet too" }, { value: "pages", label: "Pages on-call" }, { value: "invalid", label: "It is not a valid rule" }]}
        value={guess} onChange={setGuess} revealed={st.goals.meaning} answer="pages"
        explain={<>The tree has no parentheses, because its shape already says what belongs together. Text has no shape. Without them, and takes mem &gt; 0.9 first, so cpu &gt; 0.9 alone is enough to page.</>}
      />
      {!st.goals.meaning && <p className="ctw-small">To find out: choose Print, turn the parentheses off, and run the walk.</p>}

      <div className="pg-card">
        <span className="label">The rule</span>
        <div className="pg-actions">
          {PRESETS.map((p, i) => (
            <button key={p.label} className={"pg-btn" + (st.src === p.src ? " primary" : "")} aria-pressed={st.src === p.src} onClick={() => dispatch({ type: "preset", index: i })}>{p.label}</button>
          ))}
        </div>
        <input className="ctw-input" spellCheck={false} autoComplete="off" aria-label="Alert rule" value={st.src} onChange={(e) => dispatch({ type: "edit", src: e.target.value })} />
        <PgChoice<HostId> label="Host" value={st.host} options={(Object.keys(HOSTS) as HostId[]).map((h) => ({ value: h, label: HOSTS[h].label }))} onChange={(h) => dispatch({ type: "host", host: h })} />
        <code className="ctw-code">{Object.entries(host).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join("  ")}</code>
      </div>

      <div className="pg-card">
        <span className="label">The walk</span>
        <PgChoice<Walk> label="Walk" value={st.walk} options={[{ value: "evaluate", label: "Evaluate" }, { value: "check", label: "Check" }, { value: "print", label: "Print" }]} onChange={(w) => dispatch({ type: "walk", walk: w })} />
        <p className="ctw-small">{DOES[st.walk]} Visit each node:</p>
        <PgChoice<When> label="When to visit a node" value={st.when} options={[{ value: "before", label: "before its children" }, { value: "between", label: "between them" }, { value: "after", label: "after them" }]} onChange={(w) => dispatch({ type: "when", when: w })} />
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={next === null}>Run the walk</PgButton>
          <PgButton onClick={() => dispatch({ type: "step" })} disabled={next === null}>Next node</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })} disabled={st.visited.length === 0 && st.refusals === 0}>Start over</PgButton>
          {st.walk === "print" && <button className="pg-btn" aria-pressed={st.parens} disabled={st.when !== "between"} onClick={() => dispatch({ type: "parens" })}>Parentheses: {st.parens ? "where needed" : "off"}</button>}
        </div>

        {tree && lay ? (
          <div className="ctw-scroll" tabIndex={0} role="group" aria-label="Syntax tree">
            <div className="ctw-tree" style={{ width: lay.width, height: lay.height }}>
              <svg width={lay.width} height={lay.height} aria-hidden="true">
                {order(tree, "before").flatMap((e) => kids(e).map((k) => {
                  const a = lay.pos.get(e.id)!, b = lay.pos.get(k.id)!;
                  return <line key={`${e.id}-${k.id}`} x1={a.x} y1={a.y + NODE_H} x2={b.x} y2={b.y} />;
                }))}
              </svg>
              {order(tree, "between").map((e) => {
                const p = lay.pos.get(e.id)!, i = st.visited.indexOf(e.id);
                const problem = ch?.problems.some((x) => x.id === e.id) || fail?.id === e.id;
                const badge = fail?.id === e.id ? "stuck" : ev?.values.has(e.id) ? show(ev.values.get(e.id)) : ch?.types.get(e.id) ?? "";
                const skipped = over && !fail && i < 0;
                return (
                  <button key={e.id} className={"ctw-node" + (i >= 0 ? " on" : "") + (problem ? " bad" : "") + (skipped ? " skip" : "")} disabled={!byHand || i >= 0}
                    style={{ left: p.x - p.w / 2, top: p.y, width: p.w, height: NODE_H }}
                    aria-label={`${label(e)}${i >= 0 ? `, visited ${i + 1}` : skipped ? ", never visited" : ""}${badge ? `, ${badge}` : ""}`}
                    onClick={() => dispatch({ type: "visit", id: e.id })}>
                    <code>{label(e)}</code>
                    <i>{badge || (skipped ? "skipped" : " ")}</i>
                    {i >= 0 && <b>{i + 1}</b>}
                  </button>
                );
              })}
            </div>
          </div>
        ) : <p className="ctw-small ctw-bad">{parsed.error}</p>}

        <p className={"ctw-why" + (fail ? " bad" : "")} aria-live="polite">
          {!tree ? "No tree, so there is nothing to walk." : fail
            ? (st.when !== "after" ? `Stuck at the ${st.visited.length === 1 ? "first" : `${st.visited.length}th`.replace(/^2th$/, "second").replace(/^3th$/, "third")} visit. ${fail.message}` : `The rule fails on this host: ${fail.message}.`)
            : st.message ? `Not yet. ${st.message}`
            : st.walk === "evaluate" && over ? `Done: ${show(ev!.result)}. Visited ${st.visited.length} of ${total} nodes.${st.visited.length > machine ? ` The machine needs only ${machine}.` : st.visited.length < total ? " The rest could not change the answer." : ""}`
            : st.walk === "check" && over ? `Done: ${st.visited.length} of ${total} nodes, ${ch!.problems.length ? ch!.problems.map((x) => x.message).join("; ") : "no problems"}.`
            : st.walk === "print" && st.visited.length ? <code className="ctw-code">{text}</code>
            : byHand ? "Click a node to compute it, in any order you like. Or run the walk." : "Run the walk, or go node by node."}
        </p>

        {over && st.walk === "print" && (st.when === "between" && back ? (
          <p className={"ctw-back" + (same ? " good" : " bad")}>
            Read back, this is {same ? "the same tree" : <>a different tree: <code>{back.shape}</code></>}. On this host the original {says(original)} and the printed rule {says(back.value)}.
          </p>
        ) : st.when !== "between" ? (
          <p className="ctw-back">{st.when === "after" ? "Values first, then the operator: the order in which a stack machine wants its instructions." : "Operator first, then its operands. This is how Lisp writes expressions, with parentheses added."} It is not a rule on-call can edit.</p>
        ) : null)}
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="ctw-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {(st.lastEval || st.lastCheck) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your walks showed</span>
          <p>
            {st.lastEval && <>Your last evaluation visited {st.lastEval.visited} of {n(st.lastEval.total, "node")}. </>}
            {st.lastCheck && <>Your last check visited all {st.lastCheck.visited} and reported {n(st.lastCheck.problems, "problem")}. </>}
            {st.refusals > 0 && <>In this run {n(st.refusals, "node")} refused because a child was not ready.</>}
          </p>
          <p className="pg-takeaway">Every feature over the rule is one walk over the same tree. A walk that needs answers from the children must visit the node after them.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Crafting Interpreters, Representing Code", href: "https://craftinginterpreters.com/representing-code.html" },
        { title: "Notation Visualizer", href: "https://notation-visualizer.netlify.app/" },
      ]} />

      <style>{`
        .ctw-small { font-size: .86rem; margin: 0; color: var(--ink-2); }
        .ctw-bad { color: var(--pain); }
        .ctw-input { width: 100%; box-sizing: border-box; font-family: var(--f-code); font-size: .85rem; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 0; }
        .ctw-code { display: block; white-space: pre-wrap; overflow-wrap: anywhere; font-size: .76rem; background: none; }
        .ctw-scroll { overflow-x: auto; max-width: 100%; }
        .ctw-tree { position: relative; margin: 0 auto; }
        .ctw-tree svg { position: absolute; inset: 0; }
        .ctw-tree line { stroke: var(--line); stroke-width: 1.5; }
        .ctw-node { position: absolute; display: grid; align-content: center; justify-items: center; padding: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; border-radius: 0; transition: background-color .15s, border-color .15s; }
        .ctw-node:disabled { cursor: default; }
        .ctw-node code { background: none; font-size: .74rem; padding: 0; line-height: 1.2; }
        .ctw-node i { font-style: normal; font-family: var(--f-code); font-size: .58rem; color: var(--ink-2); line-height: 1.2; white-space: nowrap; }
        .ctw-node b { position: absolute; top: -7px; right: -3px; font-family: var(--f-code); font-size: .56rem; background: var(--accent); color: var(--surface); padding: 0 3px; }
        .ctw-node:not(:disabled):hover { border-color: var(--accent); }
        .ctw-node.on { border-color: var(--accent); background: var(--hl); }
        .ctw-node.on i { color: var(--ink); }
        .ctw-node.bad { border-color: var(--pain); background: var(--pain-bg); }
        .ctw-node.skip { border-style: dashed; opacity: .55; }
        .ctw-why, .ctw-back { margin: 0; font-size: .92rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .ctw-why.bad, .ctw-back.bad { border-left-color: var(--pain); }
        .ctw-back.good { border-left-color: var(--good); }
        .ctw-goals { list-style: none !important; padding-left: 0 !important; }
        .ctw-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .ctw-node { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
