"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, GRAMMAR, LEFT_RECURSIVE, PRESETS, canWrap, cursor, deepest, explain, init, openCalls, openPath, parse, step, type Node, type Token } from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

function Tree({ node, tokens, started, open, taken }: { node: Node; tokens: Token[]; started: Set<number>; open: Set<number>; taken: number }) {
  if (!started.has(node.id)) return null;
  return (
    <li>
      <span className={"crd-node" + (open.has(node.id) ? " open" : "")}>{node.fn}</span>
      <ul>
        {node.kids.map((k, i) => typeof k === "number"
          ? (k < taken ? <li key={`t${k}`}><code className="crd-leaf">{tokens[k].text}</code></li> : null)
          : <Tree key={k.id + "-" + i} node={k} tokens={tokens} started={started} open={open} taken={taken} />)}
      </ul>
    </li>
  );
}

type Guess = "1" | "2" | "5";

export default function RecursiveDescentPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const p = parse(st.src, st.leftRecursive);
  const cur = st.shown > 0 ? p.events[st.shown - 1] : null;
  const calls = openCalls(p.events, st.shown);
  const path = new Set(openPath(p, st.shown));
  const started = new Set(p.events.slice(0, st.shown).flatMap((e) => (e.type === "call" ? [e.id] : [])));
  const at = cursor(p.events, st.shown);
  const done = st.shown === p.events.length;
  const depth = deepest(p.events.slice(0, st.shown));
  const inUse = calls.at(-1)?.fn;
  const long = calls.length > 14;
  const stackRows = long ? [...calls.slice(0, 5), null, ...calls.slice(-4)] : calls;
  const bad = cur?.type === "error" || cur?.type === "overflow";

  return (
    <PgFrame title="Watch five functions parse a rule" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question={'The parser is about to read page in the Nested rule below. How many function calls are open at that moment?'}
        options={[{ value: "1", label: "1: only step" }, { value: "2", label: "2: rule and step" }, { value: "5", label: "5: one per level" }]}
        value={guess} onChange={setGuess} revealed={st.sawPage} answer="5"
        explain={<>rule, block, step, block, step. The outer step read if and cannot return until its block is finished, so it waits. Each waiting call is a node of the tree that still needs children.</>}
      />

      <div className="pg-card">
        <span className="label">The rule · click a token to run the parser up to it</span>
        <div className="pg-actions">
          {PRESETS.map((x, i) => (
            <button key={x.label} className={"pg-btn" + (st.src === x.src ? " primary" : "")} aria-pressed={st.src === x.src} onClick={() => dispatch({ type: "preset", index: i })}>{x.label}</button>
          ))}
        </div>
        <textarea className="crd-input" rows={2} spellCheck={false} aria-label="Routing rule" value={st.src} onChange={(e) => dispatch({ type: "edit", src: e.target.value })} />
        <div className="crd-tokens">
          {p.tokens.map((t, i) => (
            <button key={i} className={"crd-tok" + (i < at ? " read" : "") + (i === at ? " here" : "") + (i === at && bad ? " bad" : "")}
              aria-label={`Run up to ${t.kind === "eof" ? "the end" : t.text}`} aria-current={i === at ? "step" : undefined}
              onClick={() => dispatch({ type: "to", token: i })}>{t.kind === "eof" ? "end" : t.text}</button>
          ))}
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "step" })} disabled={done}>Step</PgButton>
          <PgButton onClick={() => dispatch({ type: "back" })} disabled={st.shown === 0}>Back</PgButton>
          <PgButton onClick={() => dispatch({ type: "run" })} disabled={done}>Run to end</PgButton>
        </div>
        <p className={"crd-why" + (bad ? " bad" : "")} aria-live="polite">{cur ? explain(cur, p) : "Nothing has been called yet. Step, or click a token."}</p>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Open calls · {calls.length}</span>
          <ol className="crd-stack" aria-label="Open calls, outermost first">
            {calls.length === 0 && <li className="crd-small">{st.shown ? "Every call has returned." : "No calls yet."}</li>}
            {stackRows.map((c, i) => c === null
              ? <li key="gap" className="crd-small">and {calls.length - 9} more calls to cond()</li>
              : <li key={c.id} className="crd-frame">{c.fn}()<i>from {p.tokens[c.at].text || "end"}</i></li>)}
          </ol>
        </div>
        <div className="pg-card">
          <span className="label">Tree so far · filled nodes are still open</span>
          {p.root && started.size > 0 && !long
            ? <ul className="crd-tree"><Tree node={p.root} tokens={p.tokens} started={started} open={path} taken={at} /></ul>
            : <p className="crd-small">{long ? "A chain of cond nodes with no leaves. No token has been taken since the first cond()." : "The first call opens the root."}</p>}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The grammar · one function per line</span>
        <ul className="crd-grammar">
          {GRAMMAR.map((g) => (
            <li key={g.fn} className={inUse === g.fn ? "on" : ""}><b>{g.fn}</b> = {g.fn === "cond" && st.leftRecursive ? <span className="crd-bad">{LEFT_RECURSIVE}</span> : g.body}</li>
          ))}
        </ul>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "wrap" })} disabled={!canWrap(st.src)}>Nest one level deeper</PgButton>
          <PgButton onClick={() => dispatch({ type: "unclose" })} disabled={!st.src.includes("}")}>Delete the last {"}"}</PgButton>
          <button className={"pg-btn" + (st.leftRecursive ? " primary" : "")} aria-pressed={st.leftRecursive} onClick={() => dispatch({ type: "leftRecursive" })}>Left-recursive cond</button>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="crd-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.shown > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your run showed</span>
          <p>
            {n(Math.min(at, p.tokens.length - 1), "token")} read with {n(started.size, "call")}. At most {depth} were open at once, and {calls.length === 0 ? "now none are, so the tree is complete" : `${calls.length} still ${calls.length === 1 ? "is" : "are"}, the same as the open nodes in the tree`}.
            {st.goals.loop && " With the left-recursive cond, calls went up and tokens read did not."}
          </p>
          <p className="pg-takeaway">Write one function per grammar rule, and the call stack is the part of the tree you are still building. Every loop through the grammar must take a token first, or it never ends.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Visualizing Packrat Parsing", href: "https://dubroy.com/blog/visualizing-packrat-parsing/" },
        { title: "the NLTK recursive descent parser demo", href: "https://www.nltk.org/api/nltk.app.rdparser_app.html" },
      ]} />

      <style>{`
        .crd-small { font-size: .86rem; margin: 0; color: var(--ink-2); }
        .crd-bad { color: var(--pain); }
        .crd-input { width: 100%; box-sizing: border-box; resize: vertical; font-family: var(--f-code); font-size: .82rem; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 0; }
        .crd-tokens { display: flex; flex-wrap: wrap; gap: 4px; }
        .crd-tok { font-family: var(--f-code); font-size: .78rem; min-height: 28px; padding: 2px 7px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; }
        .crd-tok.read { color: var(--ink-2); border-style: dashed; }
        .crd-tok.here { background: var(--hl); border-color: var(--accent); box-shadow: inset 0 -2px 0 var(--accent); }
        .crd-tok.bad { background: var(--pain-bg); border-color: var(--pain); box-shadow: none; }
        .crd-why { margin: 0; font-size: .92rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .crd-why.bad { border-left-color: var(--pain); color: var(--pain); }
        .crd-stack { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 3px; }
        .crd-stack li { margin: 0; }
        .crd-frame { font-family: var(--f-code); font-size: .78rem; border: 1px solid var(--accent); background: var(--hl); padding: 2px 8px; display: flex; justify-content: space-between; gap: 8px; }
        .crd-frame i { font-style: normal; color: var(--ink-2); font-size: .7rem; }
        .crd-tree, .crd-tree ul { list-style: none !important; margin: 0; padding: 0 !important; }
        .crd-tree ul { padding-left: 10px !important; margin-left: 6px; border-left: 1px dashed var(--line); }
        .crd-tree li { margin: 3px 0 0; }
        .crd-node { display: inline-block; font-family: var(--f-code); font-size: .76rem; border: 1px solid var(--line); background: var(--surface); padding: 0 7px; }
        .crd-node.open { border-color: var(--accent); background: var(--hl); }
        .crd-leaf { font-size: .74rem; background: none; }
        .crd-grammar { list-style: none !important; margin: 0; padding: 0 !important; font-family: var(--f-code); font-size: .76rem; }
        .crd-grammar li { padding: 2px 6px; margin: 0; overflow-wrap: anywhere; border-left: 3px solid transparent; }
        .crd-grammar li.on { border-left-color: var(--accent); background: var(--hl); }
        .crd-goals { list-style: none !important; padding-left: 0 !important; }
        .crd-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
