"use client";
import { useRef } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { init, moveTo, owes, step, triedRole, type Part, type Role } from "./model";

const TABS = [
  { name: "Invoices", text: "Three invoices, all of them paid." },
  { name: "Addresses", text: "One address, Mill Lane 19." },
  { name: "Devices", text: "Two devices are signed in." },
];
const PART: Record<Part, [string, string]> = {
  state: ["Say which one is open", 'aria-selected="true"'],
  keys: ["Arrow keys, Home and End", "onkeydown"],
  stop: ["One stop for the Tab key", 'tabindex="-1" on the others'],
  link: ["Content has the name of its tab", 'role="tabpanel" aria-labelledby'],
  panel: ["Tab leads into the content", 'tabindex="0"'],
};

export default function AriaPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const { role, parts } = s.set, tab = role === "tab";
  const first = s.runs.find((r) => r.role === "tab" && r.kept === 0), plain = s.runs.filter((r) => r.role === "button").sort((a, b) => b.score - a.score)[0], best = s.runs.filter((r) => r.role === "tab").sort((a, b) => b.score - a.score)[0];

  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (!tab || !parts.keys) return;
    const goal = moveTo(e.key, i, TABS.length);
    if (goal === null) return;
    e.preventDefault();
    dispatch({ type: "select", at: goal });
    refs.current[goal]?.focus();
  };

  return (
    <PgFrame title="Build tabs, with a test user" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Three buttons work. Somebody adds role=“tab” to them and changes nothing else. For somebody with a screen reader, the page is now"
        options={[{ value: "better", label: "better" }, { value: "same", label: "the same" }, { value: "worse", label: "worse" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={triedRole(s)} answer="worse"
        explain="The buttons still work as before. But the user was told that they are tabs, and does what works with tabs."
      />
      <div className="pg-card">
        <span className="label">The account page. Try it with your own keys</span>
        <div className="war-tabs" role={tab ? "tablist" : undefined} aria-label={tab ? "Account" : undefined}>
          {TABS.map((t, i) => {
            const on = s.selected === i;
            return (
              <button key={t.name} ref={(el) => { refs.current[i] = el; }} id={`war-tab-${i}`} role={tab ? "tab" : undefined} className={on ? "war-on" : ""}
                aria-selected={tab && parts.state ? on : undefined} aria-pressed={!tab && parts.state ? on : undefined} aria-controls={tab && parts.link ? "war-panel" : undefined}
                tabIndex={tab && parts.stop && !on ? -1 : 0} onKeyDown={(e) => onKey(e, i)} onClick={() => dispatch({ type: "select", at: i })}>{t.name}</button>
            );
          })}
        </div>
        <div id="war-panel" className="war-panel" role={tab && parts.link ? "tabpanel" : undefined} aria-labelledby={tab && parts.link ? `war-tab-${s.selected}` : undefined} tabIndex={tab && parts.panel ? 0 : undefined}>
          {!tab && <h4>{TABS[s.selected].name}</h4>}
          <p>{TABS[s.selected].text}</p>
        </div>
      </div>

      <div className="pg-card">
        <PgChoice<Role> label="What the three are" value={role} options={[{ value: "button", label: "plain buttons" }, { value: "tab", label: "role=“tab”" }]} onChange={(r) => dispatch({ type: "role", role: r })} />
        <span className="label">{tab ? `You promised ${owes(role).length} things` : "Plain buttons promise nothing more. One state would help"}</span>
        <div className="war-parts">
          {owes(role).map((p) => (
            <label key={p} className={parts[p] ? "war-kept" : ""}><input type="checkbox" checked={parts[p]} onChange={() => dispatch({ type: "part", part: p })} /><span>{PART[p][0]}</span><code>{p === "state" && !tab ? 'aria-pressed="true"' : PART[p][1]}</code></label>
          ))}
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "try" })}>Let the test user try</PgButton></div>
        <div aria-live="polite">
          {s.shown && (
            <ol className="war-trial">
              {s.shown.map((t) => <li key={t.task} className={t.ok ? "war-ok" : ""}><b>{t.task}: {t.ok ? "done" : "failed"}</b><span>{t.does}. {t.result}</span></li>)}
            </ol>
          )}
        </div>
      </div>

      {s.runs.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your {s.runs.length} trials</span>
          <div className="pg-chips">{s.runs.map((r, i) => <code key={i} className={r.score === 5 ? "new" : ""}>{r.role === "tab" ? `tabs, ${r.kept} of 5 kept` : `buttons${r.kept ? " with a state" : ""}`}: {r.score}/5</code>)}</div>
          <p className="pg-takeaway">{first && plain && best && best.score === 5
            ? `The role alone took the user from ${plain.score} of 5 steps to ${first.score}. Five promises brought it back to ${best.score}. A role is a word, and you write what it stands for.`
            : first && plain ? `Plain buttons: ${plain.score} of 5. The same buttons called tabs: ${first.score} of 5. Which promises are still open?`
            : first ? "Now try the plain buttons with one state, and compare." : "Now call them tabs, without anything else, and let the user try again."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "W3C, Read Me First", href: "https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/" },
        { title: "W3C, Tabs pattern", href: "https://www.w3.org/WAI/ARIA/apg/patterns/tabs/" },
      ]} />
      <p className="pg-note">The tabs are real and have exactly the attributes that you choose. The test user is a small simulation with a fixed list of steps. Real people find ways around such problems, and lose time with them.</p>
    </PgFrame>
  );
}

const CSS = `
.war-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
.war-tabs button { border: 1px solid var(--line); background: var(--surface); padding: 6px 12px; min-height: 40px; }
.war-tabs .war-on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.war-tabs button:focus-visible, .war-panel:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
.war-panel { border: 1px solid var(--line); background: var(--surface); padding: 10px 12px; min-height: 84px; }
.war-panel h4, .war-panel p { margin: 0; }
.war-parts { display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line); }
.war-parts label { display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr); gap: 4px 9px; align-items: center; background: var(--surface); padding: 6px 9px; min-height: 36px; font-size: .92rem; cursor: pointer; border-left: 3px solid var(--pain); }
.war-parts label.war-kept { border-left-color: var(--good); }
.war-parts input { accent-color: var(--accent); }
.war-parts code { background: none; padding: 0; font-size: .7rem; color: var(--ink-2); overflow-wrap: anywhere; white-space: normal; }
.war-trial { margin: 0; padding-left: 1.5em; display: grid; gap: 6px; font-size: .92rem; }
.war-trial li { margin: 0; } .war-trial b { display: block; color: var(--pain); } .war-trial .war-ok b { color: var(--good); }
@media (max-width: 460px) { .war-parts label { grid-template-columns: auto minmax(0, 1fr); } .war-parts code { grid-column: 2; } }
`;
