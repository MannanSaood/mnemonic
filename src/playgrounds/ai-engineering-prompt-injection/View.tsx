"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ABILITIES, JOBS, init, jobs, path, risk, step, type Ability } from "./model";

const names = (ids: Ability[]) => ids.map((id) => ABILITIES.find((a) => a.id === id)!.label.toLowerCase()).join(", ");
const pct = (x: number) => (x === 0 ? "0%" : x > 0.995 && x < 1 ? "over 99%" : `${Math.round(x * 100)}%`);

export default function PromptInjectionPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const p = path(s.can), r = risk(s), done = jobs(s.can);
  const box = (label: string, ids: Ability[]) => (
    <div className={ids.length ? "on" : "off"}><span className="aipi-k">{label}</span><b>{ids.length ? names(ids) : "none"}</b></div>
  );
  return (
    <PgFrame title="A hostile mail arrives" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Some mails contain a hidden request to send your price list away. A warning in the prompt stops 95 of 100 of them. In a year, 50 such mails arrive. How likely is it that at least one gets through?"
        options={[{ value: "5", label: "About 5%" }, { value: "40", label: "About 40%" }, { value: "92", label: "About 92%" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.ran} answer="92"
        explain="About 92%. The warning has to hold every single time, and 0.95 multiplied 50 times by itself is only 8%." />
      {!s.ran ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Add the warning and run a year</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">What the assistant may do</span>
            <div className="aipi-can">{ABILITIES.map((a) => (
              <label key={a.id}><input type="checkbox" checked={s.can.includes(a.id)} onChange={() => dispatch({ type: "toggle", id: a.id })} /><span>{a.label}<em>{a.note}</em></span></label>
            ))}</div>
            <div className="aipi-row"><span className="aipi-k">Warning in the prompt</span>
              <PgChoice<string> label="Warning in the prompt" value={s.warning ? "on" : "off"} onChange={(v) => dispatch({ type: "warning", on: v === "on" })} options={[{ value: "off", label: "None" }, { value: "on", label: "Ignore such requests" }]} /></div>
            <div className="aipi-nums">
              <label>It stops, in percent<input type="number" min={0} max={99.9} step={0.1} value={s.holds} onChange={(e) => dispatch({ type: "num", name: "holds", value: Number(e.target.value) })} /></label>
              <label>Hostile mails in a year<input type="number" min={0} max={10000} value={s.mails} onChange={(e) => dispatch({ type: "num", name: "mails", value: Number(e.target.value) })} /></label>
            </div>
          </div>
          <div className={`aipi-path ${p.open ? "open" : "closed"}`} aria-label={p.open ? "The leak is open" : "The leak is closed"}>
            {box("Strangers’ text", p.untrusted)}<i aria-hidden="true">+</i>{box("Private data", p.secret)}<i aria-hidden="true">+</i>{box("A way out", p.out)}
          </div>
          <div className="pg-card">
            <span className="label">Work it can still do: {done.length} of {JOBS.length}</span>
            <ul className="aipi-jobs">{JOBS.map((j) => { const ok = done.includes(j); return <li key={j.id} className={ok ? "ok" : ""}>{ok ? "✓" : "–"} {j.label}</li>; })}</ul>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your assistant</span>
            <p>{p.open ? `With ${s.mails} hostile mails a year, the chance of at least one leak is ${pct(r)}.` : "However good the hostile mail is, it cannot carry private data out."} It can do {done.length} of {JOBS.length} jobs.</p>
            <p className="pg-takeaway">{p.open ? (p.out.length === 1 && p.out[0] === "images" ? "One way out is easy to miss. A picture is loaded from an address, and the address can contain your data."
              : s.warning ? "The warning changes the odds. Only taking away one of the three abilities closes the leak."
              : "All three are there, and nothing stands in between.")
              : done.length >= 3 ? "The model can still be fooled, and it does not matter much. The user presses Send, and most of the work remains."
              : "The leak is closed, at a high price. Try to take away the ways out, and give the rest back."}</p>
          </div>
        </>
      )}
      <p className="pg-note">A small simulation, no model is called. It assumes that a mail which gets past the warning fools the assistant. The percentages are yours to set.</p>
      <PgSources links={[
        { title: "a post on three abilities that should not meet", href: "https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/" },
        { title: "the OWASP page on prompt injection", href: "https://genai.owasp.org/llmrisk/llm01-prompt-injection/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aipi-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.aipi-can { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 5px; } .aipi-can label { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 8px; align-items: start; border: 1px solid var(--line); background: var(--surface); padding: 5px 9px; font-size: .92rem; } .aipi-can input { accent-color: var(--accent); margin: 4px 0 0; } .aipi-can em { display: block; font-style: normal; font-size: .78rem; color: var(--ink-2); }
.aipi-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.aipi-nums { display: flex; flex-wrap: wrap; gap: 8px 18px; } .aipi-nums label { display: grid; gap: 3px; font-size: .84rem; color: var(--ink-2); } .aipi-nums input { width: 100px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 8px; font: inherit; }
.aipi-path { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr); gap: 8px; align-items: stretch; } .aipi-path > div { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 3px; align-content: start; min-width: 0; } .aipi-path b { font-size: .86rem; font-weight: 600; overflow-wrap: anywhere; } .aipi-path i { align-self: center; font-style: normal; font-family: var(--f-code); color: var(--ink-2); }
.aipi-path.open > div { border-color: var(--pain); background: var(--pain-bg); } .aipi-path .off { border-style: dashed; opacity: .75; } .aipi-path.closed .on { border-color: var(--good); }
.aipi-jobs { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .94rem; color: var(--ink-2); } .aipi-jobs .ok { color: var(--ink); }
@media (max-width: 480px) { .aipi-path { grid-template-columns: minmax(0, 1fr); gap: 3px; } .aipi-path i { justify-self: center; line-height: 1; } }
`;
