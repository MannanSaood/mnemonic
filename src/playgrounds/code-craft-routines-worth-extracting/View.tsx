"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CUTS, CUT_IDS, QUESTIONS, QUESTION_IDS, cutsOf, init, keyOf, nameOf, ranking, readFor, render, step, totalCost,
  type JumpCost, type QuestionId,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
type Guess = "whole" | "some" | "everything";

export default function RoutinesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [last, setLast] = useState<keyof typeof CUTS | null>(null);

  const fns = render(st.cuts, st.vague);
  const r = readFor(st.question, st.cuts, st.jumpCost, st.vague);
  const whole = totalCost(cutsOf([]), st.jumpCost);
  const everything = totalCost(cutsOf(CUT_IDS), st.jumpCost, st.vague);
  const yours = totalCost(st.cuts, st.jumpCost, st.vague);
  const best = ranking(st.jumpCost)[0];
  const all = CUT_IDS.join("+");
  const mine = keyOf(st.cuts);
  const count = CUT_IDS.filter((id) => st.cuts[id]).length;
  const partial = st.tried.some((k) => k !== "whole" && k !== all);
  const revealed = partial && st.tried.includes(all);
  const max = Math.max(whole, everything, yours);

  const rows = [
    { key: "whole", label: "One function", cost: whole },
    { key: "mine", label: `Yours (${n(count, "routine")})`, cost: yours },
    { key: "all", label: "Everything cut", cost: everything },
  ];

  return (
    <PgFrame title="Cut the invoice function" onReset={() => { setGuess(null); setLast(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="A reader brings three questions to this function. Which version lets them answer with the least reading?"
        options={[{ value: "whole", label: "One long function" }, { value: "some", label: "A few routines cut out" }, { value: "everything", label: "Every step its own routine" }]}
        value={guess} onChange={setGuess} revealed={revealed} answer="some"
        explain={<>With a jump priced at {st.jumpCost}, one function costs {whole}, cutting everything costs {everything}, and the cheapest of all 128 possible cuts costs {best.cost} ({best.key.split("+").map((id) => nameOf(id as keyof typeof CUTS, false)).join(", ")}). A good name lets a reader skip a body. A name that adds nothing sends them to open it.</>}
      />

      <div className="pg-actions" role="group" aria-label="Starting points">
        <PgButton onClick={() => dispatch({ type: "preset", which: "whole" })}>One function</PgButton>
        <PgButton onClick={() => dispatch({ type: "preset", which: "everything" })}>Cut everything</PgButton>
        <button className={"pg-btn" + (st.vague ? " primary" : "")} aria-pressed={st.vague} onClick={() => dispatch({ type: "vague" })}>Break it: vague names</button>
      </div>

      <p className="pg-rule"><b>Click a routine to cut it out or put it back.</b></p>
      <div className="cr-cuts">
        {CUT_IDS.map((id) => (
          <button key={id} className={"cr-cut" + (st.cuts[id] ? " on" : "")} aria-pressed={st.cuts[id]}
            onClick={() => { setLast(id); dispatch({ type: "toggle", id }); }}>
            {nameOf(id, st.vague)}
          </button>
        ))}
      </div>
      {last && <p className={"cr-why " + CUTS[last].verdict} aria-live="polite"><b>{CUTS[last].name}: {CUTS[last].verdict === "earns" ? "the name says more than the body." : CUTS[last].verdict === "hollow" ? "the body already says it." : "cut through the middle of a thought."}</b> {CUTS[last].why}</p>}

      <div className="pg-card">
        <span className="label">The reader asks</span>
        <PgChoice<QuestionId> label="Question" value={st.question} onChange={(id) => dispatch({ type: "ask", id })}
          options={QUESTION_IDS.map((id) => ({ value: id, label: QUESTIONS[id].ask }))} />
        <dl className="pg-stats">
          <div><dt>Lines read</dt><dd>{r.lines}</dd></div>
          <div className={r.jumps > 1 ? "bad" : ""}><dt>Jumps</dt><dd>{r.jumps}</dd></div>
          <div className={r.names > 9 ? "bad" : ""}><dt>Most names held</dt><dd>{r.names}</dd></div>
          <div><dt>Cost</dt><dd>{r.cost}</dd></div>
        </dl>
        <p className="pg-note">Answer: {QUESTIONS[st.question].answer}</p>
      </div>

      <div className="cr-fns" aria-label="The code. Lines the reader must read are highlighted.">
        {fns.map((f) => {
          const opened = r.read.has(`${f.id}:-1`);
          return (
            <div key={f.id} className={"cr-fn" + (opened ? " open" : "")}>
              <span className="label">{opened ? "read" : "skipped"}</span>
              <pre tabIndex={0}>
                <span className={opened ? "hit" : ""}>{`${f.name}(${f.params.join(", ")})`}{"\n"}</span>
                {f.lines.map((l, i) => <span key={i} className={r.read.has(`${f.id}:${i}`) ? "hit" : ""}>{"  " + l.text}{"\n"}</span>)}
              </pre>
            </div>
          );
        })}
      </div>

      <div className="pg-card">
        <span className="label">All three questions together</span>
        <ul className="cr-bars">
          {rows.map((b) => (
            <li key={b.key} className={b.key === "mine" ? "mine" : ""}>
              <span>{b.label}</span><i aria-hidden="true"><b style={{ width: `${(b.cost / max) * 100}%` }} /></i><strong>{b.cost}</strong>
            </li>
          ))}
        </ul>
        <div className="cr-price">
          <span>What does one jump cost you, in lines?</span>
          <PgChoice<"1" | "3" | "6"> label="Price of a jump" value={String(st.jumpCost) as "1" | "3" | "6"}
            onChange={(v) => dispatch({ type: "jumpCost", value: Number(v) as JumpCost })}
            options={[{ value: "1", label: "1" }, { value: "3", label: "3" }, { value: "6", label: "6" }]} />
        </div>
      </div>

      {mine !== "whole" && (
        <div className="pg-result">
          <span className="label">What your cut did</span>
          <p className="pg-takeaway" aria-live="polite">
            You cut out {n(count, "routine")}. Answering all three questions now costs {yours}, against {whole} for one function{yours < whole ? `, a saving of ${whole - yours}` : yours > whole ? `, so ${yours - whole} more than before` : ""}.{" "}
            {st.vague ? "With names that say nothing, every call must be opened, so each cut only adds a jump. The name is what you extract for."
              : yours === best.cost ? "No other set of cuts does better here. Each routine you kept has a name that says more than its body."
              : `The best cut costs ${best.cost}. Keep the routines whose names let a reader skip something, and put the others back.`}
          </p>
        </div>
      )}

      <p className="cr-note">The reader starts at the top of closeInvoice, reads down until the question is answered, and opens a routine only when its name is not enough. Cost is lines read, plus the most names in scope at once, plus the price of each jump. It is our simple model for comparing cuts, not a measured fact about people.</p>
      <PgSources links={[
        { title: "Martin Fowler, Function Length", href: "https://martinfowler.com/bliki/FunctionLength.html" },
        { title: "John Ousterhout and Robert Martin's discussion of method length", href: "https://github.com/johnousterhout/aposd-vs-clean-code" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cr-cuts { display: flex; flex-wrap: wrap; gap: 6px; }
.cr-cut { border: 1px dashed var(--ink-2); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .78rem; padding: 5px 9px; }
.cr-cut.on { border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); }
.cr-why { margin: 0; padding: 6px 10px; border-left: 3px solid var(--pain); background: var(--pain-bg); font-size: .95rem; }
.cr-why.earns { border-left-color: var(--good); background: var(--good-bg); }
.cr-fns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 8px; align-items: start; }
.cr-fn { border: 1px solid var(--line); background: var(--surface); padding: 6px 0; min-width: 0; }
.cr-fn .label { padding: 0 8px; }
.cr-fn.open { border-color: var(--accent); }
.cr-fn pre { margin: 0; padding: 2px 0; border: 0; background: none; overflow-x: auto; font-family: var(--f-code); font-size: .72rem; line-height: 1.6; color: var(--ink-2); }
.cr-fn pre span { display: block; min-width: max-content; padding: 0 8px; white-space: pre; }
.cr-fn pre .hit { background: var(--hl); color: var(--ink); }
.cr-bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.cr-bars li { display: grid; grid-template-columns: 9.5em minmax(0, 1fr) 2.5em; gap: 8px; align-items: center; font-size: .88rem; }
.cr-bars i { display: block; height: 10px; border: 1px solid var(--line); }
.cr-bars i b { display: block; height: 100%; background: var(--ink-2); transition: width .25s; }
.cr-bars .mine i b { background: var(--accent); }
.cr-bars strong { text-align: right; font-family: var(--f-code); }
.cr-price { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: .9rem; }
.cr-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .cr-bars i b { transition: none; } }
`;
