"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, LOOKUPS, STRINGS, TEXT, addresses, allFound, init, render, step, type Compare, type Rows } from "./model";

type Guess = "0" | "2" | "3";
const num = (n: number) => n.toLocaleString("en-US");
const hex = (n: number) => `0x${n.toString(16)}`;

export default function InterningPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const at = addresses(st.interned), ran = st.ran;
  const lost = ran ? LOOKUPS.filter((l) => !ran.found[l]).length : 0;
  const byText = render({ ...st, compare: "text", interned: { col: false, use1: false, use2: false, built: false } }).letters;

  return (
    <PgFrame title="Same text, same object?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question={`Four strings hold the text ${TEXT}. One names the column, and three ask for it. No string went through a table. If the runtime compares addresses, how many of the three lookups find the value?`}
        options={[{ value: "0", label: "None" }, { value: "2", label: "The two in the template" }, { value: "3", label: "All three" }]}
        value={guess} onChange={setGuess} revealed={st.goals.miss} answer="0"
        explain="Each string is an object of its own with its own address. Equal text does not make two objects the same one. The table does that."
      />

      <div className="pg-card">
        <span className="label">Press Intern to send a string through the table</span>
        <ul className="intern-list">
          {STRINGS.map((s) => {
            const on = st.interned[s.id], same = at[s.id] === at.col;
            const look = s.id !== "col" && ran ? ran.found[s.id] : null;
            return (
              <li key={s.id} className={look === null ? "" : look ? "ok" : "miss"}>
                <div><code>{s.code}</code><small>{s.where}{s.id === "built" ? (st.once ? ", once" : ", for each row") : ""}</small></div>
                <span className={"intern-at" + (same ? " same" : "")}>{hex(at[s.id])}</span>
                <button className="intern-btn" aria-pressed={on} aria-label={`Intern the string: ${s.where}`} onClick={() => dispatch({ type: "intern", id: s.id })}>{on ? "Interned" : "Intern"}</button>
                <em>{s.id === "col" ? "the entry in the table of values" : look === null ? "" : look ? "value found" : "not found, prints nothing"}</em>
              </li>
            );
          })}
        </ul>
        <p className="intern-note">A green address is the address of the column name.</p>
      </div>

      <div className="intern-controls">
        <div><span className="label">Compare names by</span>
          <PgChoice<Compare> label="Compare names by" value={st.compare} onChange={(compare) => dispatch({ type: "compare", compare })} options={[{ value: "text", label: "text" }, { value: "address", label: "address" }]} /></div>
        <div><span className="label">Rows</span>
          <PgChoice<"1" | "100" | "10000"> label="Rows" value={`${st.rows}`} onChange={(r) => dispatch({ type: "rows", rows: Number(r) as Rows })} options={[{ value: "1", label: "1" }, { value: "100", label: "100" }, { value: "10000", label: "10,000" }]} /></div>
        <div><span className="label">The built name</span>
          <PgChoice<"each" | "once"> label="The built name" value={st.once ? "once" : "each"} onChange={(v) => { if ((v === "once") !== st.once) dispatch({ type: "once" }); }} options={[{ value: "each", label: "for each row" }, { value: "once", label: "before the loop" }]} /></div>
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "render" })}>Render</PgButton></div>

      {ran && (
        <dl className="pg-stats">
          <div className={lost ? "bad" : ""}><dt>Values found</dt><dd>{3 - lost} of 3</dd></div>
          <div><dt>Letters to compare</dt><dd>{num(ran.comparing)}</dd></div>
          <div><dt>Letters to intern</dt><dd>{num(ran.interning)}</dd></div>
          <div><dt>Letters in total</dt><dd>{num(ran.letters)}</dd></div>
        </dl>
      )}
      <p className={"intern-why" + (lost ? " bad" : "")} aria-live="polite">
        {!ran ? "Not rendered yet."
          : lost ? `${lost} of 3 lookups failed. The text is there, at another address than the column name, and no error is reported.`
            : st.compare === "text" ? "Every value was found. Each lookup read the whole name, in every row."
              : ran.letters > byText ? `All found, with ${num(ran.letters)} letters read. Comparing the text would have read ${num(byText)}. The table pays only when a name is used often.`
                : `All found, and no lookup read a letter.${st.once ? "" : " What is left is the name that is built and interned again for each row."} Comparing the text would have read ${num(byText)}.`}
      </p>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="intern-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {ran && allFound(ran) && st.goals.all && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            {st.best !== null ? `For 10,000 rows you read ${num(st.best)} letters, where comparing the text reads 270,000. ` : `You found all three values by address. `}
            {st.goals.miss ? "Before that, a value was lost because a string had not gone through the table. " : ""}
            Two names may be compared by address when both came out of the same table.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Crafting Interpreters, String interning", href: "https://craftinginterpreters.com/hash-tables.html#string-interning" },
        { title: "The Go Blog, New unique package", href: "https://go.dev/blog/unique" },
      ]} />

      <style>{`
        .intern-list { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 6px; }
        .intern-list li { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 2px 10px; align-items: center; border-left: 3px solid var(--line); background: var(--surface); padding: 6px 8px; }
        .intern-list li.ok { border-left-color: var(--good); }
        .intern-list li.miss { border-left-color: var(--pain); background: var(--pain-bg); }
        .intern-list li div { display: grid; min-width: 0; }
        .intern-list code { font-size: .82rem; background: none; padding: 0; overflow-wrap: anywhere; }
        .intern-list small { color: var(--ink-2); font-size: .8rem; }
        .intern-list em { grid-column: 1 / -1; font-style: normal; font-size: .8rem; color: var(--ink-2); min-height: 1.2em; }
        .intern-at { font-family: var(--f-code); font-size: .78rem; border: 1px solid var(--line); padding: 2px 6px; }
        .intern-at.same { border-color: var(--good); color: var(--good); }
        .intern-btn { min-height: 32px; width: 84px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font-family: var(--f-code); font-size: .76rem; cursor: pointer; }
        .intern-btn[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
        .intern-note { margin: 6px 0 0; font-size: .84rem; color: var(--ink-2); }
        .intern-controls { display: flex; flex-wrap: wrap; gap: 10px 18px; }
        .intern-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .intern-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .intern-goals { list-style: none !important; padding-left: 0 !important; }
        .intern-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
