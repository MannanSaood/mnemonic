"use client";
import { useState, type ReactNode } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, INPUT, PROGRAMS, assignments, compare, idle, init, lookup, rename, step, type Arg, type Ins, type ProgramId } from "./model";

type Guess = "one" | "two" | "new";
const num = (n: number) => n.toLocaleString("en-US");
const show = (n: number | null) => n === null ? "never ends" : num(n);

/** One line of code, with every name passed through `name`. */
function line({ op, dst, args }: Ins, next: number[], name: (n: string, key: string) => ReactNode): ReactNode {
  const a = (x: Arg, k: string) => typeof x === "number" ? x : name(x, k);
  if (op === "if") return <>if {a(args[0], "a")}: go to {next[0] + 1}, else {next[1] + 1}</>;
  if (op === "return") return <>return {a(args[0], "a")}</>;
  return <>{name(dst!, "d")} = {a(args[0], "a")}{args.length > 1 && <> {op} {a(args[1], "b")}</>}</>;
}

export default function SsaPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const p = PROGRAMS[st.program], r = rename(p, st.phis), rows = compare(p, st.phis);
  const bad = rows.filter((x) => x.got !== x.want).length, lazy = r.phis.flat().filter(idle);
  const found = st.name ? lookup(r, st.name) : null, names = assignments(r);
  const plain = (n: string) => n;
  const button = (n: string, key: string) => n === INPUT ? n : (
    <button key={key} className={"css-name" + (st.name === n ? " on" : "")} aria-label={`${n}. Find its assignment`} onClick={() => dispatch({ type: "name", name: n })}>{n}</button>
  );

  return (
    <PgFrame title="One assignment per name" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="ship is set to 500, and large orders set it to 0. Give each assignment a name of its own, ship1 and ship2. After the if, the code adds ship to the total. Which name does it read?"
        options={[{ value: "one", label: "ship1" }, { value: "two", label: "ship2" }, { value: "new", label: "A third one that picks" }]}
        value={guess} onChange={setGuess} revealed={st.goals.ship} answer="new"
        explain="Both are possible, and it depends on the way taken. So the meeting point makes ship3 with a φ. It is ship1 for small orders and ship2 for large ones."
      />

      <PgChoice<ProgramId> label="Rule" value={st.program} options={(["ship", "parts"] as const).map((id) => ({ value: id, label: PROGRAMS[id].title }))} onChange={(id) => dispatch({ type: "program", id })} />
      <p className="css-why">{p.story}</p>

      <div className="css-blocks">
        <div className="css-row css-heads"><span className="label">Source</span><span className="label">Renamed. Press a name</span></div>
        {p.blocks.map((b, at) => {
          const ways = p.blocks.flatMap((x, j) => x.next.includes(at) ? [j + 1] : []);
          return (
            <div key={at} className={"css-block" + (at === p.join ? " join" : "")}>
              <p className="css-title"><b>Block {at + 1}</b> {ways.length ? `comes after ${ways.join(" or ")}` : "is the start"}</p>
              {at === p.join && (
                <div className="css-phis">
                  <span>Paths meet here. Add a φ for</span>
                  {p.choices.map((v) => <button key={v} className="pg-btn" aria-pressed={st.phis.includes(v)} onClick={() => dispatch({ type: "phi", of: v })}>{st.phis.includes(v) ? "✓ " : ""}{v}</button>)}
                </div>
              )}
              {r.phis[at].map((f) => (
                <div key={f.dst} className={"css-row" + (found?.phi === f || found?.name === f.dst ? " hit" : "")}>
                  <code className="css-dim">–</code>
                  <code>{button(f.dst, "d")} = φ({f.ways.map((w, k) => <span key={w.from}>{k > 0 && ", "}{button(w.name, "w")}</span>)})</code>
                </div>
              ))}
              {b.ins.map((x, k) => (
                <div key={k} className={"css-row" + (found && r.blocks[at].ins[k].dst === found.name ? " hit" : "")}>
                  <code>{line(x, b.next, plain)}</code>
                  <code>{line(r.blocks[at].ins[k], b.next, button)}</code>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <p className="css-why" aria-live="polite">
        {!found ? "Press any name on the right to ask where its value comes from."
          : <><b>{found.name}</b> is assigned once, in block {found.block + 1}, and read {found.uses === 0 ? "nowhere" : found.uses === 1 ? "once" : `${found.uses} times`}.{" "}
            {found.kind === "phi" ? idle(found.phi!) ? "Its ways in all bring the same value, so this φ picks between nothing."
              : `It is ${found.phi!.ways.map((w) => `${w.name} when we come from block ${w.from + 1}`).join(", and ")}. So it is not one fixed number.`
              : found.kind === "constant" ? `It is always ${num(found.ins!.args[0] as number)}.${found.uses ? " Every read can use the number itself." : ""}` : "It is computed there from the names on that line."}
            {found.uses === 0 && " The assignment can be dropped, as nobody reads it."}</>}
      </p>

      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run both versions</PgButton></div>

      {st.ran && (
        <div className="pg-card">
          <table className="css-table">
            <thead><tr><th scope="col">total</th><th scope="col">{p.asks}, source</th><th scope="col">{p.asks}, renamed</th></tr></thead>
            <tbody>{rows.map((x) => <tr key={x.input} className={x.got === x.want ? "" : "bad"}><td>{num(x.input)}</td><td>{show(x.want)}</td><td>{show(x.got)} {x.got === x.want ? "✓" : "✗"}</td></tr>)}</tbody>
          </table>
          <p className={"css-why" + (bad ? " bad" : "")} aria-live="polite">
            {bad ? `${bad} of ${rows.length} come out wrong. A read after the meeting point still uses the name from before it, and so it misses the assignment on the other way in.`
              : lazy.length ? `Both are right, but ${lazy.map((f) => f.dst).join(" and ")} picks between nothing. Take that φ out.`
                : "Both are right, and every φ is needed."}
          </p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="css-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.ran && !bad && !lazy.length && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your renamed code</span>
          <p className="pg-takeaway">
            {names.length} names, {names.length} assignments, and {r.phis.flat().length} φ where the paths meet.{" "}
            {st.wrong[p.id] > 0 && `With too few of them, ${st.wrong[p.id]} of ${rows.length} results were wrong. `}
            Every question about where a value comes from now has one answer, and only a φ says that it depends on the way.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Unseel, SSA Form", href: "https://unseel.com/cs/ssa-form" },
        { title: "the Go compiler's ssa.html view", href: "https://go.dev/src/cmd/compile/README" },
      ]} />

      <style>{`
        .css-blocks { display: grid; gap: 10px; }
        .css-block { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; min-width: 0; }
        .css-block.join { border-left: 3px solid var(--accent); }
        .css-title { margin: 0 0 4px; font-size: .84rem; color: var(--ink-2); }
        .css-title b { color: var(--ink); }
        .css-row { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 8px; align-items: baseline; padding: 1px 4px; }
        .css-heads { padding: 0 12px; }
        .css-row.hit { background: var(--hl); }
        .css-row code { font-size: .74rem; line-height: 1.7; background: none; padding: 0; border: 0; overflow-wrap: anywhere; }
        .css-dim { color: var(--ink-2); }
        .css-name { border: 0; border-bottom: 1px dashed var(--accent); background: none; color: var(--accent); font: inherit; padding: 2px 1px; cursor: pointer; }
        .css-name.on { background: var(--accent); color: var(--accent-ink); }
        .css-phis { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0 0 6px; font-size: .86rem; }
        .css-phis button[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
        .css-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .css-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .css-table { width: 100%; border-collapse: collapse; margin: 0 0 8px; font-size: .86rem; }
        .css-table th, .css-table td { text-align: left; padding: 4px 6px; border: 0; border-bottom: 1px solid var(--line); font-weight: 400; }
        .css-table td { font-family: var(--f-code); font-size: .8rem; }
        .css-table tr.bad td:last-child { color: var(--pain); background: var(--pain-bg); }
        .css-goals { list-style: none !important; padding-left: 0 !important; }
        .css-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
