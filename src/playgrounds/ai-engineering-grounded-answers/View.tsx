"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CASES, FEW, MANY, init, outcome, step, sums, type Fault, type Setup } from "./model";

const FAULT: Record<Fault, string> = { none: "", search: "search missed it", answer: "model ignored it", documents: "not written down" };

export default function GroundedAnswersPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const n = sums(s), start = sums(init());
  const toggle = (name: keyof Setup, label: string, off: string, on: string) => (
    <div className="aiga-row"><span className="aiga-k">{label}</span>
      <PgChoice<string> label={label} value={s[name] ? "on" : "off"} onChange={(v) => dispatch({ type: "set", name, on: v === "on" })} options={[{ value: "off", label: off }, { value: "on", label: on }]} /></div>
  );
  return (
    <PgFrame title="Which half failed?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The HR assistant answers 6 of 12 test questions wrongly. The team writes a strict prompt: use only the passages, quote them, or say “I do not know”. How many of the 6 become right?"
        options={[{ value: "all", label: "All 6" }, { value: "four", label: "4" }, { value: "two", label: "2" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.tried && s.strict} answer="two"
        explain="Only 2. For those, the passage was there and the model ignored it. For the other 4 the passage never arrived, and no prompt can bring it." />
      {!s.tried && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "set", name: "strict", on: true })}>Use the strict prompt</PgButton></div>}
      {s.tried && (
        <div className="pg-card">
          <span className="label">Repairs</span>
          {toggle("strict", "Prompt", "Loose", "Strict, with quotes")}
          {toggle("many", "Passages", `First ${FEW}`, `First ${MANY}`)}
          {toggle("doc", "Documents", "As they are", "Add “Work from abroad”")}
        </div>
      )}
      <div className="pg-card">
        <span className="label">Twelve test questions</span>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "inside" })}>{s.inside ? "Hide what the search found" : "Show what the search found"}</PgButton></div>
        <ul className="aiga-cases">
          {CASES.map((c) => { const o = outcome(c, s); return (
            <li key={c.q} className={o.verdict}>
              <span className="aiga-q">{c.q}</span>
              <span className="aiga-a">{o.verdict === "right" ? "✓ " : o.verdict === "wrong" ? "✗ " : "? "}{o.verdict === "right" ? c.right : o.verdict === "wrong" ? c.wrong : "I do not know"}</span>
              {s.inside && <span className="aiga-in">{o.found ? "passage was there" : "passage missing"}{o.fault !== "none" && <b> · {FAULT[o.fault]}</b>}</span>}
            </li>
          ); })}
        </ul>
      </div>
      <dl className="pg-stats">
        <div><dt>Passage arrived</dt><dd>{s.inside || s.tried ? `${n.found} of 12` : "not measured"}</dd></div>
        <div><dt>Right</dt><dd>{n.right}</dd></div>
        <div className={n.wrong ? "bad" : ""}><dt>Wrong</dt><dd>{n.wrong}</dd></div>
        <div><dt>I do not know</dt><dd>{n.unknown}</dd></div>
      </dl>
      {s.tried && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your repairs</span>
          <p>You started with {start.right} right answers and have {n.right} now. The right passage arrived for {n.found} questions, so no prompt could reach more than {n.found}.</p>
          <p className="pg-takeaway">{n.right === 12 ? "Three kinds of fault, three repairs: the prompt, the search and the documents. Each one alone left the others broken."
            : n.wrong === 0 ? "Nothing is made up any more, and some questions stay open. What is left has to be repaired in the search or in the documents."
            : n.found === start.found ? "The search has not changed, so the same passages are missing. Look inside before the next repair."
            : "More passages arrive now. The loose prompt still lets the model ignore them."}</p>
        </div>
      )}
      <p className="pg-note">A small simulation. The questions, the places in the search and the answers were written by hand, and no model is called.</p>
      <PgSources links={[
        { title: "an article on finding passages for a model", href: "https://www.anthropic.com/news/contextual-retrieval" },
        { title: "a guide to evaluating language model features", href: "https://hamel.dev/blog/posts/evals/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aiga-row { display: grid; grid-template-columns: 90px minmax(0, 1fr); gap: 8px; align-items: center; } .aiga-row .pg-choice { justify-self: start; }
.aiga-k { font-family: var(--f-code); font-size: .66rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.aiga-cases { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 6px; }
.aiga-cases li { border: 1px solid var(--line); border-left: 4px solid var(--good); background: var(--surface); padding: 5px 9px; display: grid; gap: 1px; min-width: 0; transition: border-color .2s; }
.aiga-cases .wrong { border-left-color: var(--pain); background: var(--pain-bg); } .aiga-cases .unknown { border-left-color: var(--ink-2); border-left-style: dashed; }
.aiga-q { font-size: .86rem; color: var(--ink-2); } .aiga-a { font-size: .95rem; font-weight: 600; } .aiga-in { font-family: var(--f-code); font-size: .7rem; overflow-wrap: anywhere; }
@media (max-width: 460px) { .aiga-row { grid-template-columns: 1fr; gap: 3px; } .aiga-cases { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .aiga-cases li { transition: none; } }
`;
