"use client";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BAD, FIELDS, FIXES, PEOPLE, check, init, step, visit, type Fix } from "./model";

export default function FormPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const box = useRef<HTMLDivElement>(null);
  const has = (f: Fix) => s.on.includes(f);
  const set = new Set(s.on);

  const send = () => {
    const wrong = FIELDS.find((f) => check(s.values)[f.id]);
    dispatch({ type: "send" });
    if (wrong && has("errors")) box.current?.querySelector<HTMLElement>(`#wff-${wrong.id}`)?.focus();
  };
  const onKey = (e: KeyboardEvent) => { if (!e.repeat && !["Shift", "Control", "Alt", "Meta"].includes(e.key)) dispatch({ type: "key" }); };

  const fields: ReactNode = FIELDS.map((f) => {
    const err = s.errors[f.id];
    return (
      <div key={f.id} className="wff-field">
        {has("labels") && <label htmlFor={`wff-${f.id}`}>{f.label}</label>}
        <input id={`wff-${f.id}`} name={has("autofill") ? f.id : `f${FIELDS.indexOf(f) + 1}`} value={s.values[f.id]} readOnly={s.sent}
          placeholder={has("labels") ? undefined : f.label} type={has("types") ? f.type : "text"} inputMode={has("types") ? f.mode : undefined}
          autoComplete={has("autofill") ? f.auto : "off"} className={err ? "wrong" : ""}
          aria-invalid={has("errors") && err ? true : undefined} aria-describedby={has("errors") && err ? `wff-${f.id}-error` : undefined}
          onChange={(e) => dispatch({ type: "input", field: f.id, value: e.target.value })} />
        {has("errors") && err && <p id={`wff-${f.id}-error`} className="wff-error">{err}</p>}
      </div>
    );
  });
  const first = s.runs[0], last = s.runs[s.runs.length - 1];
  const got = PEOPLE.filter((p) => visit(p.id, set).done).length;

  return (
    <PgFrame title="A checkout and its people" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>The form</h4>{s.sent && <span className="pg-status done">order placed</span>}</header>
          <p className="pg-note">Invented details: {FIELDS.map((f) => f.sample).join(", ")}. Leave out one digit of the postcode at first. Nothing leaves this page.</p>
          <div ref={box} className="wff-box" onKeyDown={onKey}>
            {has("form")
              ? <form noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>{fields}<button type="submit" className="wff-send">Place order</button></form>
              : <div className="wff-plain">{fields}<div className="wff-send" onClick={send}>Place order</div></div>}
          </div>
          <p className="pg-explain" aria-live="polite">
            {s.sent ? `Done with ${s.keys} key presses and ${s.tries} ${s.tries === 1 ? "try" : "tries"}.` : `${s.keys} key presses, ${s.tries} ${s.tries === 1 ? "try" : "tries"}.`}
          </p>
          {s.sent && <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "again" })}>Fill it in again</PgButton></div>}
        </div>
        <div className="pg-side">
          <header><h4>The fixes</h4><span className="pg-status">{s.on.length} of {FIXES.length}</span></header>
          <div className="wff-fixes" role="group" aria-label="Fixes">
            {FIXES.map((f) => <label key={f.id}><input type="checkbox" checked={has(f.id)} onChange={() => dispatch({ type: "fix", fix: f.id })} /><span>{f.label}<code>{f.code}</code></span></label>)}
          </div>
          <div className="pg-actions"><PgButton disabled={s.on.length === FIXES.length} onClick={() => dispatch({ type: "all" })}>Turn all on</PgButton></div>
          <p className="pg-note">A change empties the form and starts your count again.</p>
        </div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">Four people fill in this version · {got} of 4 finish</span>
        <div className="wff-people">
          {PEOPLE.map((p) => {
            const o = visit(p.id, set);
            return (
              <div key={p.id} className={o.done ? "ok" : "bad"}>
                <h5>{p.name}</h5><b>{o.presses} presses</b>
                <span>{o.done ? "finishes" : "gives up"}</span>
                {o.stuck.length > 0 ? <ul>{o.stuck.map((t) => <li key={t}>{t}</li>)}</ul> : <p>No obstacles.</p>}
              </div>
            );
          })}
        </div>
        <p className="pg-note">A small calculation. Each types the invented details, needs one press to reach a field, and leaves out one digit at first. On the phone, a change between letters and digits is one press. Autofill takes two presses for all fields and makes no typing mistakes.</p>
      </div>

      <div className="pg-card">
        <PgPredict
          question="A script sends an order with an empty name and the postcode 1011 straight to the server. The page checks all fields. Who can stop this order?"
          options={[{ value: "page", label: "The page" }, { value: "server", label: "The server" }, { value: "both", label: "Either of them" }]}
          value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.script !== null} answer="server"
          explain="The script never loads the page, so nothing in the page runs."
        />
        <div className="wff-row">
          <PgButton primary onClick={() => dispatch({ type: "script" })}>Send it from a script</PgButton>
          <button className="pg-btn wff-server" aria-pressed={!s.server} onClick={() => dispatch({ type: "server" })}>{s.server ? "Remove the server check" : "Put the server check back"}</button>
        </div>
        {s.script && <div aria-live="polite">
          <pre className="wff-reply"><code>{s.script === "refused" ? `422\n${JSON.stringify({ errors: check(BAD) }, null, 1)}` : `201\nstored: ${JSON.stringify(BAD)}`}</code></pre>
          <p className="pg-explain">{s.script === "refused" ? "The server refused, with a message for each field. The page can show the same reply." : "An order without a name is in your database now. The checks in the page are all still there."}</p>
        </div>}
      </div>

      {last && (
        <div className="pg-result">
          <span className="label">Your own attempts</span>
          <p>{first !== last
            ? `With ${first.fixes} of the fixes you needed ${first.keys} key presses and ${first.tries} ${first.tries === 1 ? "try" : "tries"}. With ${last.fixes} it was ${last.keys} and ${last.tries}.`
            : `You placed the order with ${last.fixes} of the fixes, ${last.keys} key presses and ${last.tries} ${last.tries === 1 ? "try" : "tries"}. Change the fixes and fill it in once more to compare.`}</p>
          <p className="pg-takeaway">Attributes save people work, and words get them past a mistake. What is stored is up to the server.</p>
        </div>
      )}
      <PgSources links={[
        { title: "web.dev, Learn Forms", href: "https://web.dev/learn/forms" },
        { title: "W3C, Understanding Error Identification", href: "https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wff-box { border: 1px solid var(--line); background: var(--surface); padding: 12px; }
.wff-box form, .wff-plain { display: grid; gap: 10px; }
.wff-field { display: grid; gap: 3px; min-width: 0; }
.wff-field label { font-size: .88rem; }
.wff-field input { width: 100%; min-width: 0; font: inherit; font-size: 16px; color: var(--ink); background: var(--bg); border: 1px solid var(--ink-2); padding: 8px 10px; }
.wff-field input.wrong { border-color: var(--pain); }
.wff-error { margin: 0; color: var(--pain); font-size: .86rem; }
.wff-send { border: 1px solid var(--accent); background: var(--hl); padding: 9px 12px; text-align: center; cursor: pointer; min-height: 44px; }
.wff-fixes { display: grid; gap: 7px; }
.wff-fixes label { display: flex; gap: 9px; align-items: flex-start; font-size: .92rem; cursor: pointer; }
.wff-fixes input { margin-top: 4px; accent-color: var(--accent); }
.wff-fixes span { min-width: 0; }
.wff-fixes code { display: block; background: none; padding: 0; font-size: .66rem; color: var(--ink-2); overflow-wrap: anywhere; }
.wff-people { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.wff-people > div { border: 1px solid var(--line); border-top: 3px solid var(--good); background: var(--surface); padding: 8px 10px; font-size: .86rem; }
.wff-people > div.bad { border-top-color: var(--pain); }
.wff-people h5 { margin: 0; font-size: .9rem; }
.wff-people b { font-family: var(--f-code); font-size: .76rem; margin-right: 8px; }
.wff-people .ok > span { color: var(--good); }
.wff-people .bad > span { color: var(--pain); }
.wff-people ul { margin: 5px 0 0; padding-left: 1.1em; }
.wff-people p { margin: 5px 0 0; color: var(--ink-2); }
.wff-row { display: flex; flex-wrap: wrap; gap: 8px; }
.wff-server[aria-pressed="true"] { background: var(--pain-bg); border-color: var(--pain); }
.wff-reply { margin: 0; overflow-x: auto; background: var(--surface); border: 1px solid var(--line); padding: 8px 10px; }
.wff-reply code { background: none; padding: 0; font-size: .7rem; }
`;
