"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, LEAVES, MODES, canFail, check, formula, init, step, textOf, type LeafId, type Mode, type NodeId, type OpId } from "./model";

type Guess = "1" | "2" | "4";
const MODE: Record<Mode, string> = { stop: "Stop", guess: "Call it a Number", error: "Call it Error" };
// each operator covers the columns of the leaves below it
const OPS: { id: OpId; op: string; row: number; from: number; to: number }[] = [
  { id: "and", op: "and", row: 1, from: 1, to: 7 },
  { id: "gt", op: ">", row: 2, from: 1, to: 5 },
  { id: "eq", op: "==", row: 2, from: 5, to: 7 },
  { id: "add", op: "+", row: 3, from: 1, to: 4 },
  { id: "mul", op: "*", row: 4, from: 1, to: 3 },
];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function TypeCheckPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const r = check(st.planted, st.mode);
  const done = r.visits.slice(0, st.at);
  const now = done[done.length - 1];
  const at = (id: NodeId) => done.find((v) => v.id === id);
  const messages = done.filter((v) => v.message);
  const cls = (id: NodeId) => { const v = at(id); return (v?.message ? " bad" : v?.silent ? " quiet" : v ? " ok" : "") + (now?.id === id ? " now" : ""); };
  const { stop, guess: naive, error } = st.seen;

  return (
    <PgFrame title="One mistake, how many messages?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="This formula has one mistake: price is typed as prise. The checker reports it, calls the result a Number so that it can carry on, and finishes the formula. How many messages does the author see?"
        options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "4", label: "4" }]}
        value={guess} onChange={setGuess} revealed={st.echoed} answer="4"
        explain="The invented Number does not fit the Money next to it, so + complains. Then > and and complain about the types invented for them. Three of the four messages are about the checker's own guesses."
      />

      <div className="ctsa-set">
        <span className="label">After a mistake</span>
        <PgChoice<Mode> label="What the checker does after a mistake" value={st.mode} options={MODES.map((m) => ({ value: m, label: MODE[m] }))} onChange={(mode) => dispatch({ type: "mode", mode })} />
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={st.done}>Save the formula</PgButton>
        <PgButton onClick={() => dispatch({ type: "step" })} disabled={st.done}>Next node</PgButton>
      </div>

      <div className="pg-card">
        <span className="label">The formula as a tree. Press a dashed leaf to plant or fix a mistake</span>
        <code className="ctsa-src">{formula(st.planted)}</code>
        <div className="ctsa-tree" role="group" aria-label="Syntax tree, root on top">
          {OPS.map((o) => (
            <div key={o.id} className={"ctsa-node" + cls(o.id)} style={{ gridRow: o.row, gridColumn: `${o.from} / ${o.to}` }}>
              <b>{o.op}</b><span>{at(o.id)?.type ?? "?"}</span>
            </div>
          ))}
          {LEAVES.map((id: LeafId, i) => {
            const text = textOf(id, st.planted), planted = st.planted.includes(id);
            const body = <><b>{text}</b><span>{at(id)?.type ?? "?"}</span></>;
            const style = { gridRow: 5, gridColumn: i + 1 };
            return canFail(id)
              ? <button key={id} aria-pressed={planted} aria-label={`${text}. ${planted ? "Fix this mistake" : "Plant a mistake here"}`} className={"ctsa-node leaf" + (planted ? " planted" : "") + cls(id)} style={style} onClick={() => dispatch({ type: "toggle", id })}>{body}</button>
              : <div key={id} className={"ctsa-node" + cls(id)} style={style}>{body}</div>;
          })}
        </div>
        <p className={"ctsa-why" + (now?.message ? " bad" : "") + (reduced ? "" : " ctsa-fade")} key={`${st.at}-${st.mode}`} aria-live="polite">{now ? now.note : "The walk starts at the leaves. Each operator gets its type from the two nodes below it."}</p>
      </div>

      <div className="pg-card">
        <span className="label">What the author sees</span>
        {messages.length === 0 && <p className="pg-empty">{st.done ? "Saved. No messages." : "Nothing yet."}</p>}
        <ul className="ctsa-msgs">{messages.map((m) => <li key={m.id} className={st.done && !m.real ? "false" : ""}>{m.message}{st.done && <em>{m.real ? "your mistake" : "made up by the checker"}</em>}</li>)}</ul>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="ctsa-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {(stop || naive || error) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your formula has {plural(st.planted.length, "mistake")}</span>
          <div className="ctsa-scroll">
            <table className="ctsa-table">
              <thead><tr><th scope="col">After a mistake</th><th scope="col">Real</th><th scope="col">False</th><th scope="col">Saves until clean</th></tr></thead>
              <tbody>{MODES.map((m) => { const t = st.seen[m]; return (
                <tr key={m}><th scope="row">{MODE[m]}</th>{t ? <><td>{t.real}</td><td className={t.shown > t.real ? "bad" : ""}>{t.shown - t.real}</td><td>{t.saves}</td></> : <td colSpan={3}>not run</td>}</tr>
              ); })}</tbody>
            </table>
          </div>
          <p className="pg-takeaway">
            {st.planted.length === 0 ? "A correct formula looks the same to all three. " :
              error ? `With Error, your ${plural(st.planted.length, "mistake")} gave ${plural(error.shown, "message")}, all real${error.real < st.planted.length ? `, and ${plural(st.planted.length - error.real, "mistake")} stayed hidden behind the first` : ""}. ` : "Save it with Call it Error to compare. "}
            {naive && naive.shown > naive.real ? `The invented Number added ${plural(naive.shown - naive.real, "false message")}. ` : ""}
            Types flow up the tree, and so do wrong guesses. A type that means already reported lets the walk go on without them.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Walter Bright, Improving Compiler Error Messages", href: "https://digitalmars.com/articles/b47.html" },
        { title: "the rustc dev guide on ty::Error", href: "https://rustc-dev-guide.rust-lang.org/ty.html" },
      ]} />

      <style>{`
        .ctsa-set { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
        .ctsa-src { font-size: .78rem; background: none; padding: 0; word-break: break-word; }
        .ctsa-tree { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 4px; }
        .ctsa-node { border: 1px solid var(--line); background: var(--surface); padding: 4px 2px; display: grid; gap: 1px; justify-items: center; align-content: center; min-height: 42px; min-width: 0; color: var(--ink); font: inherit; }
        .ctsa-node b { font-family: var(--f-code); font-size: .74rem; font-weight: 600; }
        .ctsa-node span { font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .62rem; color: var(--ink-2); }
        .ctsa-node.leaf { border-style: dashed; border-color: var(--accent); cursor: pointer; }
        .ctsa-node.planted b { text-decoration: underline wavy var(--pain); text-underline-offset: 3px; }
        .ctsa-node.ok span { color: var(--good); }
        .ctsa-node.bad { background: var(--pain-bg); }
        .ctsa-node.bad span { color: var(--pain); }
        .ctsa-node.quiet { background: var(--surface-2); }
        .ctsa-node.now { box-shadow: inset 0 0 0 2px var(--accent); }
        .ctsa-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; min-height: 3.4em; }
        .ctsa-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .ctsa-fade { animation: ctsa-in .25s var(--ease); }
        @keyframes ctsa-in { from { opacity: .3; } }
        .ctsa-msgs { list-style: none !important; margin: 0; padding-left: 0 !important; display: grid; gap: 4px; }
        .ctsa-msgs li { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 3px 8px; font-size: .9rem; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; }
        .ctsa-msgs li.false { border-left-style: dashed; background: var(--surface-2); }
        .ctsa-msgs em { font-style: normal; font-size: .8rem; color: var(--ink-2); }
        .ctsa-goals { list-style: none !important; padding-left: 0 !important; }
        .ctsa-goals li.done { color: var(--good); }
        .ctsa-scroll { overflow-x: auto; width: 100%; }
        .ctsa-table { border-collapse: collapse; font-size: .82rem; width: 100%; }
        .ctsa-table th, .ctsa-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; font-weight: 400; }
        .ctsa-table td.bad { color: var(--pain); background: var(--pain-bg); }
        @media (prefers-reduced-motion: reduce) { .ctsa-fade { animation: none; } }
      `}</style>
    </PgFrame>
  );
}
