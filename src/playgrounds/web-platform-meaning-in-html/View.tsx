"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { JOBS, JOB_NAME, PARTS, REAL, TEXT, init, possible, spoken, step, stops, type Job, type Key, type Kind, type Part } from "./model";

export default function MeaningPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const stage = useRef<HTMLFormElement>(null);
  const [focus, setFocus] = useState<Job | null>(null);
  const [email, setEmail] = useState("");
  const [express, setExpress] = useState(false);
  const [mouse, setMouse] = useState(false);
  const [said, setSaid] = useState("Press Tab to go into the form.");

  // the focus may have been on an element that was just swapped
  useEffect(() => { if (!stage.current?.contains(document.activeElement)) setFocus(null); }, [s.kinds]);

  const did = (job: Job) => { dispatch({ type: "did", job, keys: !mouse }); setSaid(`Done: ${JOB_NAME[job]}.`); };
  const doneNow = useRef(0);
  const before = useRef(0);
  const count = (key: Key, was: number) => {
    // count after the browser has reacted to the key
    setTimeout(() => {
      const worked = doneNow.current > was;
      dispatch({ type: "key", worked });
      if (!worked && key !== "Tab") setSaid(`${key} did nothing here.`);
    }, 0);
  };
  const act = (job: Job) => { doneNow.current++; did(job); };

  const onKeyDown = (e: KeyboardEvent) => {
    const key: Key | null = e.key === "Enter" ? "Enter" : e.key === " " ? "Space" : null;
    if (!key || e.repeat) return;
    if ((e.target as HTMLElement).id === "wph-email" && key === "Space") return;
    if ((e.target as HTMLElement).tagName === "DIV") e.preventDefault(); // keep the page from scrolling
    before.current = doneNow.current;
    if (key === "Enter") count(key, before.current); // Space acts when the key comes up
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === " " && (e.target as HTMLElement).id !== "wph-email") count("Space", before.current);
  };

  /** The three buttons for readers without a keyboard: they act on the element that has focus. */
  const press = (key: Key) => {
    const form = stage.current!;
    const at = document.activeElement as HTMLElement | null;
    const inside = at && form.contains(at);
    if (key === "Tab") {
      const list = [...form.querySelectorAll<HTMLElement>("input, button, [tabindex='0']")];
      list[(inside ? list.indexOf(at) + 1 : 0) % list.length]?.focus();
      dispatch({ type: "key", worked: true });
      return;
    }
    if (!inside) { setSaid("Nothing in the form has focus. Press Tab first."); return; }
    const was = doneNow.current;
    const field = at.tagName === "INPUT";
    if (at.tagName === "BUTTON" || (field && key === "Space" && at.id !== "wph-email")) at.click();
    else if (field && key === "Enter" && s.kinds.pay === "real") form.requestSubmit();
    count(key, was);
  };
  const keep = (e: MouseEvent) => e.preventDefault(); // leave the focus where it is

  const box = (part: Part, run: () => void): ReactNode => {
    const common = { className: "wph-btn", "data-part": part };
    if (s.kinds[part] === "real") {
      if (part === "express") return <label className="wph-check"><input type="checkbox" checked={express} onChange={(e) => { setExpress(e.target.checked); if (e.target.checked) act("express"); }} /> {TEXT.express}</label>;
      return part === "pay" ? <button {...common}>{TEXT.pay}</button> : <button type="button" {...common} onClick={run}>{TEXT[part]}</button>;
    }
    return <div {...common} tabIndex={s.kinds[part] === "tab" ? 0 : undefined} onClick={run}>{part === "express" && (express ? "☑ " : "☐ ")}{TEXT[part]}</div>;
  };

  const can = possible(s).length;
  const missing = JOBS.filter((j) => !possible(s).includes(j));
  const revealed = s.best.boxes !== null;

  const caption = s.label ? <label htmlFor="wph-email">Email</label> : <div>Email</div>;
  const reset = () => { setEmail(""); setExpress(false); setMouse(false); setSaid("Press Tab to go into the form."); setFocus(null); doneNow.current = 0; dispatch({ type: "reset" }); };

  return (
    <PgFrame title="A checkout without a mouse" onReset={reset}>
      <style>{CSS}</style>
      <PgPredict
        question="In this checkout, the field is a real input and everything else is a clickable div. All four jobs work with a mouse. How many can a person finish with the keyboard?"
        options={[{ value: "1", label: "One" }, { value: "2", label: "Two" }, { value: "4", label: "All four" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={revealed} answer="1"
        explain="Only the email. A div with a click handler is no tab stop, and no key turns into a click on it."
      />
      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>The checkout</h4><span className={"pg-status" + (s.done.length === 4 ? " done" : "")}>{s.done.length} of 4 done</span></header>
          <form ref={stage} className={"wph-form" + (mouse ? "" : " unplugged")} noValidate
            onSubmit={(e) => { e.preventDefault(); act("pay"); }}
            onKeyDown={onKeyDown} onKeyUp={onKeyUp}
            onFocus={(e) => { const el = e.target as HTMLElement; setFocus(el.id === "wph-email" ? "email" : ((el.dataset.part as Part) ?? "express")); }}
            onBlur={() => setFocus(null)}>
            <div className="wph-field">
              {caption}
              <input id="wph-email" name="email" type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); if (e.target.value.length >= 3) act("email"); }} />
            </div>
            {box("express", () => { setExpress(!express); if (!express) act("express"); })}
            {box("voucher", () => act("voucher"))}
            {box("pay", () => act("pay"))}
          </form>
          <p className="wph-say" aria-live="polite"><b>Screen reader:</b> {focus ? spoken(s, focus) : "nothing in the form has focus"}</p>
          <p className="pg-note">{said}</p>
          <div className="pg-actions" role="group" aria-label="Keys for readers without a keyboard">
            {(["Tab", "Enter", "Space"] as Key[]).map((k) => <button key={k} className="pg-btn wph-key" onMouseDown={keep} onClick={() => press(k)}>{k}</button>)}
          </div>
          <p className="pg-note">On a phone, tap the email field once to type. The three keys above act on whatever has focus.</p>
        </div>

        <div className="pg-side">
          <header><h4>What it is made of</h4></header>
          <div className="wph-row"><span>Email caption</span>
            <PgChoice<"div" | "label"> label="Email caption" value={s.label ? "label" : "div"} options={[{ value: "div", label: "div" }, { value: "label", label: "label" }]} onChange={(v) => dispatch({ type: "label", on: v === "label" })} />
          </div>
          {PARTS.map((p) => (
            <div key={p} className="wph-row"><span>{TEXT[p]}</span>
              <PgChoice<Kind> label={TEXT[p]} value={s.kinds[p]} options={[{ value: "div", label: "div" }, { value: "tab", label: "div + tabindex" }, { value: "real", label: REAL[p] }]}
                onChange={(kind) => { doneNow.current = 0; setExpress(false); dispatch({ type: "kind", part: p, kind }); }} />
            </div>
          ))}
          <div className="pg-actions">
            <PgButton primary onClick={() => { doneNow.current = 0; setExpress(false); dispatch({ type: "allReal" }); }}>Use real elements</PgButton>
            <button className="pg-btn" aria-pressed={mouse} onClick={() => setMouse(!mouse)}>{mouse ? "Unplug the mouse" : "Plug the mouse in"}</button>
          </div>
          <ul className="wph-jobs">{JOBS.map((j) => <li key={j} className={s.done.includes(j) ? "ok" : ""}><span aria-hidden="true">{s.done.includes(j) ? "✓" : "·"}</span> {JOB_NAME[j]}<span className="wph-sr">{s.done.includes(j) ? " (done)" : " (open)"}</span></li>)}</ul>
          <dl className="pg-stats">
            <div><dt>Tab stops</dt><dd>{stops(s).length}</dd></div>
            <div className={can < 4 ? "bad" : ""}><dt>Possible</dt><dd>{can} of 4</dd></div>
            <div><dt>Keys pressed</dt><dd>{s.presses}</dd></div>
            <div className={s.misses ? "bad" : ""}><dt>Did nothing</dt><dd>{s.misses}</dd></div>
          </dl>
        </div>
      </div>

      {revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your checkout</span>
          <p>With divs you finished {s.best.boxes} of 4 jobs.{s.best.real !== null ? ` With real elements you finished ${s.best.real}.` : " Now try the real elements."} {missing.length ? `Without a mouse, nobody can do this now: ${missing.map((j) => JOB_NAME[j].toLowerCase()).join(", ")}.` : ""}</p>
          <p className="pg-takeaway">{can === 4 ? "You wrote no code for keys. The elements brought it with them." : PARTS.some((p) => s.kinds[p] === "tab") ? "tabindex lets a div take focus. It does not give it any keys, so people arrive there and get stuck." : "A click handler is for people who can click. The element decides who else can use it."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "MDN, the button element", href: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/button" },
        { title: "WebAIM Million", href: "https://webaim.org/projects/million/" },
      ]} />
      <p className="pg-note">The form and the focus are real. The screen reader line is a short imitation; each product has its own words.</p>
    </PgFrame>
  );
}

const CSS = `
.wph-form { display: grid; gap: 10px; border: 1px solid var(--line); background: var(--surface); padding: 12px; }
.wph-form.unplugged .wph-btn, .wph-form.unplugged .wph-check { pointer-events: none; }
.wph-field { display: grid; gap: 4px; font-size: .95rem; justify-items: start; }
.wph-field input { width: 100%; min-width: 0; border: 1px solid var(--ink-2); background: var(--bg); padding: 7px 9px; font-size: 1rem; }
.wph-btn { border: 1px solid var(--ink-2); background: var(--bg); padding: 8px 12px; text-align: center; font-size: .95rem; cursor: pointer; line-height: 1.4; }
.wph-check { display: flex; gap: 8px; align-items: center; justify-content: center; border: 1px solid var(--ink-2); padding: 8px 12px; background: var(--bg); font-size: .95rem; line-height: 1.4; }
.wph-check input { width: 18px; height: 18px; accent-color: var(--accent); }
.wph-form :focus { outline: 3px solid var(--accent); outline-offset: 2px; }
.wph-say { margin: 0; border-left: 3px solid var(--accent); padding: 2px 10px; font-size: .92rem; }
.wph-key { min-width: 64px; min-height: 40px; font-family: var(--f-code); }
.wph-row { display: grid; gap: 4px; justify-items: start; font-size: .92rem; }
.wph-jobs { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; font-size: .95rem; color: var(--ink-2); }
.wph-jobs li.ok { color: var(--good); }
.wph-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;
