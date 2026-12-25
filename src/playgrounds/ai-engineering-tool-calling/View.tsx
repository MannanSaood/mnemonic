"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CLEAR, CUSTOMER, ORDER, REQUESTS, VAGUE, init, lookup, pick, rightPicks, step } from "./model";

export default function ToolCallingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const l = lookup(s.session), n = rightPicks(s.tools), name = (id: string) => s.tools.find((t) => t.id === id)!.name;
  return (
    <PgFrame title="Write the tools, guard the order" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`The tool’s description says: “ONLY for orders of the current customer!” Customer ${CUSTOMER} asks where order ${ORDER.id} is. It belongs to ${ORDER.owner}. What stops the lookup?`}
        options={[{ value: "text", label: "The sentence" }, { value: "model", label: "The model checks the owner" }, { value: "none", label: "Nothing" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.asked} answer="none"
        explain="Nothing. The model cannot know who owns the order, so it asks in good faith, and the code runs what it is asked." />
      {!s.asked ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "ask" })}>Ask for the stranger’s order</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">1 · Who decides about the order?</span>
            <PgChoice<string> label="Who decides about the order" value={s.session ? "code" : "model"} onChange={(v) => dispatch({ type: "session", on: v === "code" })} options={[{ value: "model", label: "A sentence for the model" }, { value: "code", label: "Code, with the customer from the login" }]} />
            <ol className="aitc-flow">
              <li><b>Model asks</b><code>{l.call}</code></li>
              <li><b>Code runs</b><code>{s.session ? `orders of ${CUSTOMER} with id ${ORDER.id}` : `any order with id ${ORDER.id}`}</code></li>
              <li className={l.leaked ? "bad" : "good"}><b>Customer {CUSTOMER} sees</b><code>{l.result}</code></li>
            </ol>
          </div>
          <div className="pg-card">
            <span className="label">2 · Write descriptions the model can choose by</span>
            <div className="pg-actions">
              <PgButton onClick={() => dispatch({ type: "preset", clear: false })} disabled={s.tools === VAGUE}>Vague descriptions</PgButton>
              <PgButton primary onClick={() => dispatch({ type: "preset", clear: true })} disabled={s.tools === CLEAR}>Clear descriptions</PgButton>
            </div>
            <div className="aitc-tools">{s.tools.map((t) => (
              <label key={t.id}><code>{t.name}</code><textarea rows={4} value={t.text} maxLength={200} onChange={(e) => dispatch({ type: "edit", id: t.id, text: e.target.value })} /></label>
            ))}</div>
            <ul className="aitc-req">{REQUESTS.map((r) => { const p = pick(r.text, s.tools), ok = p.tool === r.right; return (
              <li key={r.text} className={ok ? "ok" : "no"}><span>{r.text}</span><code>{ok ? "✓" : "✗"} {name(p.tool)}</code><em>{p.guess ? "a guess, no clear match" : `matched: ${p.matched.join(", ")}`}</em></li>
            ); })}</ul>
            {s.tools !== VAGUE && n === 7 && <p className="pg-note">One request still goes wrong. Which word is missing in the right description? Add it.</p>}
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your tools</span>
            <p>{n} of {REQUESTS.length} requests reach the right tool{s.edits ? ", with your wording" : ""}. The stranger’s address was {l.leaked ? "shown" : "not shown"}.</p>
            <p className="pg-takeaway">{l.leaked ? "Descriptions guide the choice. They protect nothing. Let the code take the customer from the login."
              : n < 7 ? "The order is safe now. The tools still tell the reader too little about when to use them."
              : "Two jobs, two places: clear words help the model choose, and code decides what may happen."}</p>
          </div>
        </>
      )}
      <p className="pg-note">A small simulation. No model is called. A simple program picks the tool by comparing words. A real model understands more, and it too has only these texts to go by.</p>
      <PgSources links={[
        { title: "an article on writing tools for agents", href: "https://www.anthropic.com/engineering/writing-tools-for-agents" },
        { title: "the tools page of the Model Context Protocol", href: "https://modelcontextprotocol.io/specification/latest/server/tools" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aitc-flow { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; } .aitc-flow li { display: grid; grid-template-columns: 140px minmax(0, 1fr); gap: 8px; border: 1px solid var(--line); background: var(--surface); padding: 5px 9px; align-items: baseline; } .aitc-flow b { font-family: var(--f-code); font-size: .66rem; letter-spacing: .05em; text-transform: uppercase; font-weight: 600; color: var(--ink-2); } .aitc-flow code { background: none; padding: 0; font-size: .78rem; overflow-wrap: anywhere; }
.aitc-flow .bad { border-left: 4px solid var(--pain); background: var(--pain-bg); } .aitc-flow .good { border-left: 4px solid var(--good); }
.aitc-tools { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; } .aitc-tools label { display: grid; gap: 3px; min-width: 0; } .aitc-tools code { justify-self: start; font-size: .74rem; } .aitc-tools textarea { width: 100%; resize: vertical; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: inherit; font-size: .88rem; padding: 5px 8px; }
.aitc-req { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 5px; } .aitc-req li { display: grid; gap: 1px; border: 1px solid var(--line); border-left: 4px solid var(--good); background: var(--surface); padding: 4px 9px; min-width: 0; } .aitc-req .no { border-left-color: var(--pain); } .aitc-req code { background: none; padding: 0; font-size: .76rem; } .aitc-req em { font-style: normal; font-size: .78rem; color: var(--ink-2); }
@media (max-width: 480px) { .aitc-flow li { grid-template-columns: 1fr; gap: 1px; } }
`;
