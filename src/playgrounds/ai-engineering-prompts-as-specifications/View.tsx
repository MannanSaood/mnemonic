"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BASE, CASES, PARTS, answer, init, score, step, tokens } from "./model";

export default function PromptSpecPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const now = score(s.parts), open = CASES.find((c) => c.id === s.open)!, o = answer(open, s.parts), last = s.history[0];
  const name = (id: string) => PARTS.find((p) => p.id === id)!.name;
  return (
    <PgFrame title="Fill the gaps in a prompt" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A prompt sorts support emails and gets 5 of 12 right. You may add one line. Which one helps most?"
        options={[{ value: "persona", label: "“You are a world-class expert”" }, { value: "careful", label: "“Think carefully, this is important”" }, { value: "meaning", label: "What each team does" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.tried} answer="meaning"
        explain="What each team does. Most wrong answers are guesses about something the prompt never said. Praise and pressure add no information. Switch the parts on below and see which cases move." />
      <div className="pg-card">
        <span className="label">The prompt · {tokens(s.parts)} tokens</span>
        <p className="aips-base">{BASE}</p>
        <ul className="aips-parts">
          {PARTS.map((p) => {
            const on = s.parts.includes(p.id);
            return <li key={p.id}><button className={"aips-part" + (on ? " on" : "")} aria-pressed={on} onClick={() => dispatch({ type: "toggle", part: p.id })}><b>{on ? "−" : "+"} {p.name}</b><span>{p.text}</span></button></li>;
          })}
        </ul>
      </div>
      <div className="pg-card">
        <span className="label">12 stored emails · {now} right</span>
        <div className="aips-cases">
          {CASES.map((c) => { const r = answer(c, s.parts); return (
            <button key={c.id} className={"aips-case" + (r.ok ? " ok" : "") + (c.id === s.open ? " open" : "")} aria-pressed={c.id === s.open} aria-label={`Email ${c.id}, ${r.ok ? "right" : "wrong"}`} onClick={() => dispatch({ type: "open", id: c.id })}>
              <b>{r.ok ? "✓" : "✗"} {c.id}</b><span>{r.got}</span>
            </button>
          ); })}
        </div>
        <div className={"aips-open" + (o.ok ? " ok" : "")} aria-live="polite">
          <p><b>Email {open.id}</b> “{open.mail}”</p>
          <p>Answered <code>{o.got}</code>, should be <code>{open.want}</code>. {o.why}</p>
        </div>
      </div>
      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your last change</span>
          <p>{last.on ? "Adding" : "Removing"} “{name(last.part)}” moved the score from {last.from} to {last.to} of 12.{last.broke.length > 0 ? ` It broke email ${last.broke.join(" and ")}, which had been right.` : ""}</p>
          <p className="pg-takeaway">{now === 12
            ? `All 12, with ${tokens(s.parts)} tokens. Every part that helped answered a question the emails had raised.`
            : last.part === "shout" && last.on ? "The new rule fixed the email it was written for and broke others. Without the 12 stored emails you would not have noticed."
            : last.to === last.from ? "Nothing moved. This text sounds good and tells the reader nothing it could use."
            : "The score moves when you say something the reader could not know. Click a wrong email to see what is missing."}</p>
        </div>
      )}
      <p className="pg-note">A small simulation. A stand-in follows what the prompt says and guesses where it is silent. A real model has more sense, and its guesses are harder to foresee, so test with your own cases.</p>
      <PgSources links={[
        { title: "a provider’s prompting guide", href: "https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices" },
        { title: "an article on context engineering", href: "https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aips-base { margin: 0; border-left: 3px solid var(--accent); padding-left: 10px; }
.aips-parts { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.aips-part { width: 100%; text-align: left; display: grid; gap: 1px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); padding: 6px 9px; font-size: .86rem; }
.aips-part b { font-size: .84rem; color: var(--ink); } .aips-part.on { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); color: var(--ink); }
.aips-cases { display: grid; grid-template-columns: repeat(auto-fill, minmax(82px, 1fr)); gap: 4px; }
.aips-case { display: grid; justify-items: start; border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); padding: 4px 7px; font-size: .78rem; }
.aips-case.ok { border-color: var(--good); background: var(--good-bg); color: var(--good); } .aips-case.open { outline: 2px solid var(--ink); outline-offset: 1px; }
.aips-open { border-left: 3px solid var(--pain); padding-left: 10px; display: grid; gap: 4px; } .aips-open.ok { border-left-color: var(--good); } .aips-open p { margin: 0; }
`;
