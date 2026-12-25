"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KINDS, LIMIT, NIGHT, REFUND, asked, init, night, step, type Guards } from "./model";

const END = { done: "The agent finished.", limit: `Stopped at ${LIMIT} steps.`, morning: "It ran until the morning." };

export default function AgentLoopPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const n = night(s), q = asked(s.kinds, s.careful), shown = n.lines.length > 6 ? [...n.lines.slice(0, 4), null, n.lines[n.lines.length - 1]] : n.lines;
  const toggle = (name: keyof Guards, label: string, off: string, on: string) => (
    <div className="aial-row"><span className="aial-k">{label}</span>
      <PgChoice<string> label={label} value={s[name] ? "on" : "off"} onChange={(v) => dispatch({ type: "guard", name, on: v === "on" })} options={[{ value: "off", label: off }, { value: "on", label: on }]} /></div>
  );
  return (
    <PgFrame title="A slow payment service at night" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`Last night the service paid each refund, but its answers got lost. The agent tried again until the morning. Now the team adds a limit of ${LIMIT} steps. How often is the customer paid tonight?`}
        options={[{ value: "0", label: "Not at all" }, { value: "1", label: "Once" }, { value: "15", label: `${LIMIT} times` }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.ran} answer="15"
        explain={`${LIMIT} times. A limit says when the loop ends. It does not make a single step safe to repeat.`} />
      {!s.ran ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the night with the limit</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">1 · Protections</span>
            {toggle("limit", "Steps", "No limit", `At most ${LIMIT}`)}
            {toggle("key", "Refund", "New each time", "One key per action")}
            {toggle("help", "Error text", "“Error 504”", "Says what to do")}
            <ol className="aial-log">{shown.map((l, i) => l === null ? <li key="gap" className="gap">{n.lines.length - 5} more of the same</li> : (
              <li key={i} className={l.paid ? "paid" : ""}><b>{l.step}</b><code>{l.asks}</code><span>{l.result}{l.paid ? ` · EUR ${REFUND} paid` : ""}</span></li>
            ))}</ol>
          </div>
          <dl className="pg-stats">
            <div className={n.steps > LIMIT ? "bad" : ""}><dt>Steps</dt><dd>{n.steps}</dd></div>
            <div className={n.refunds > 1 ? "bad" : ""}><dt>Times paid</dt><dd>{n.refunds}</dd></div>
            <div className={n.refunds > 1 ? "bad" : ""}><dt>Paid in total</dt><dd>EUR {n.refunds * REFUND}</dd></div>
            <div><dt>End</dt><dd>{n.end === "done" ? "finished" : n.end === "limit" ? "limit" : "morning"}</dd></div>
          </dl>
          <div className="pg-card">
            <span className="label">2 · Which of 60 actions a day need a person?</span>
            <p className="pg-note">Three of the 60 are wrong. Tick the kinds that must be approved.</p>
            <div className="aial-kinds">{KINDS.map((k) => (
              <label key={k.id}><input type="checkbox" checked={s.kinds.includes(k.id)} onChange={() => dispatch({ type: "kind", id: k.id })} /><span>{k.label}</span><b>{k.count}</b></label>
            ))}</div>
            <div className="pg-actions">
              <PgButton onClick={() => dispatch({ type: "kinds", ids: KINDS.map((k) => k.id) })}>Tick all</PgButton>
              <PgButton onClick={() => dispatch({ type: "kinds", ids: ["send", "large", "delete"] })}>Only costly or final</PgButton>
            </div>
            <label className="aial-care">How many such questions a day would you really read?<input type="number" min={1} max={200} value={s.careful} onChange={(e) => dispatch({ type: "careful", value: Number(e.target.value) })} /></label>
            <p aria-live="polite">{q.questions === 0 ? "Nobody is asked. All three wrong actions go through." : `${q.questions} questions a day. You read ${Math.round(q.read * 100)}% of them, so on average ${q.caught} of the 3 wrong actions are caught.`}</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your night</span>
            <p>{END[n.end]} It took {n.steps} steps{n.steps < NIGHT ? ` instead of ${NIGHT}` : ""}, and the customer got EUR {n.refunds * REFUND} for an order of EUR {REFUND}.</p>
            <p className="pg-takeaway">{n.refunds > 1 ? "Every try pays again. The key is what makes a second try harmless."
              : n.end !== "done" ? "The customer is paid once now. The agent still does not know it. A better error text would end this sooner."
              : !s.key ? "A good error text was enough this time. It works only as long as the model follows it, so keep the key."
              : q.questions > 30 ? "The loop is safe. Now ask less: with this many questions, people click yes without reading."
              : "The loop ends, repeats are harmless, and the model knows what to do. Keep people for what cannot be undone."}</p>
          </div>
        </>
      )}
      <p className="pg-note">A small simulation. The model is a script that repeats what an error text suggests, and no real model is called. The numbers of actions are made up. How much people read is your own estimate.</p>
      <PgSources links={[
        { title: "an article on simple and dependable agents", href: "https://www.anthropic.com/engineering/building-effective-agents" },
        { title: "a list of risks in applications with language models", href: "https://genai.owasp.org/llm-top-10/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aial-row { display: grid; grid-template-columns: 90px minmax(0, 1fr); gap: 8px; align-items: center; } .aial-row .pg-choice { justify-self: start; }
.aial-k { font-family: var(--f-code); font-size: .66rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.aial-log { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; } .aial-log li { display: grid; grid-template-columns: 26px minmax(0, 1fr) minmax(0, 1.3fr); gap: 8px; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .86rem; align-items: baseline; } .aial-log code { background: none; padding: 0; font-size: .76rem; overflow-wrap: anywhere; } .aial-log b { font-family: var(--f-code); font-size: .74rem; } .aial-log .paid { border-left: 4px solid var(--accent); } .aial-log .gap { display: block; border-style: dashed; color: var(--ink-2); text-align: center; }
.aial-kinds { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 5px; } .aial-kinds label { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 5px 9px; font-size: .92rem; } .aial-kinds input { accent-color: var(--accent); margin: 0; } .aial-kinds b { font-family: var(--f-code); font-size: .78rem; }
.aial-care { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; font-size: .92rem; } .aial-care input { width: 80px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 8px; font: inherit; }
@media (max-width: 480px) { .aial-row { grid-template-columns: 1fr; gap: 3px; } .aial-log li { grid-template-columns: 26px minmax(0, 1fr); } .aial-log li span { grid-column: 2; } }
`;
