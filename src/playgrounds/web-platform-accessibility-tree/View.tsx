"use client";
import { useEffect, useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { OPTIONS, PARTS, ROLE, TASK, chosen, errors, init, lines, step, tasks, type Part } from "./model";

const Cart = () => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 4h3l2 11h10l2-8H7M9 20h.01M17 20h.01" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
const Arrow = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
const PHOTO = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" fill="#c9d3d8"/><g fill="#fff" stroke="#4a5f70"><path d="M22 54h76v8H22zM22 46h76v8H22zM22 38h76v8H22zM22 30h76v8H22zM22 22h76v8H22z"/></g></svg>');

/** The product page, made of real elements with the names the reader has chosen. */
function Product({ pick }: { pick: Record<Part, number> }) {
  const name = (p: Part) => (pick[p] === 0 ? undefined : OPTIONS[p][pick[p]].name);
  const field = <input defaultValue="1" inputMode="numeric" aria-label={pick.count === 1 ? "input" : undefined} />;
  return (
    <div className="wat-product">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={PHOTO} alt={name("photo")} width={120} height={80} />
      <div><b>Printer paper</b>
        {pick.count === 2 ? <label>Number of packs {field}</label> : <span>{field}</span>}
        <button type="button" className="pg-btn" aria-label={name("cart")}><Cart /></button>
        <a href="#play" onClick={(e) => e.preventDefault()}>{name("more") ?? <Arrow />}</a>
      </div>
    </div>
  );
}

export default function TreePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [voice, setVoice] = useState(false);
  useEffect(() => { setVoice("speechSynthesis" in window); return () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }; }, []);
  const read = lines(s), found = errors(s), able = tasks(s);
  const speak = () => {
    window.speechSynthesis.cancel();
    for (const l of read) {
      const u = new SpeechSynthesisUtterance(`${l.role}, ${l.name || "no name"}`);
      u.lang = "en";
      window.speechSynthesis.speak(u);
    }
  };
  const clean = s.runs.filter((r) => r.errors === 0);
  const low = clean.length ? Math.min(...clean.map((r) => r.tasks)) : null, high = clean.length ? Math.max(...clean.map((r) => r.tasks)) : null;

  return (
    <PgFrame title="Order with your eyes closed" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Somebody gives the photo the alt text “IMG_4417.jpg”. A simple checker has reported this photo so far. What does it say now?"
        options={[{ value: "error", label: "That the text is useless" }, { value: "none", label: "Nothing, the error is gone" }, { value: "guess", label: "It suggests a better text" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.runs.length > 0} answer="none"
        explain="The attribute is there, and more it does not ask. Some tools warn about file names, but none knows what the picture is for."
      />
      <div className="pg-card">
        <span className="label">What the listener hears</span>
        <ol className="wat-read" aria-live="polite">
          {read.map((l) => <li key={l.role}><span>{l.role}</span><b className={l.name ? "" : "wat-none"}>{l.name || "no name"}</b></li>)}
        </ol>
        <div className="pg-actions">
          {voice && <PgButton onClick={speak}>Read it aloud</PgButton>}
          <PgButton onClick={() => dispatch({ type: "open" })}>{s.open ? "Cover the page" : "Uncover the page"}</PgButton>
        </div>
        {s.open ? <Product pick={s.pick} /> : <p className="wat-cover">The page is covered.</p>}
      </div>

      <div className="pg-card">
        <span className="label">Change the HTML</span>
        {PARTS.map((p) => (
          <fieldset key={p} className="wat-part">
            <legend>{ROLE[p]}</legend>
            {OPTIONS[p].map((o, i) => (
              <label key={o.html} className={s.pick[p] === i ? "wat-on" : ""}>
                <input type="radio" name={`wat-${p}`} checked={s.pick[p] === i} onChange={() => dispatch({ type: "pick", part: p, at: i })} /><code>{o.html}</code>
              </label>
            ))}
          </fieldset>
        ))}
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "check" })}>Check it, and let the listener try</PgButton></div>
      </div>

      {s.runs.length > 0 && (
        <div className="pg-sides" aria-live="polite">
          <div className="pg-side">
            <header><h4>The checker</h4><span className={"pg-status" + (found.length ? "" : " done")}>{found.length} {found.length === 1 ? "error" : "errors"}</span></header>
            {found.length ? <ul className="wat-list">{found.map((e) => <li key={e}>{e}</li>)}</ul> : <p>No errors found.</p>}
          </div>
          <div className="pg-side">
            <header><h4>The listener</h4><span className={"pg-status" + (able.length === 4 ? " done" : "")}>{able.length} of 4 tasks</span></header>
            <ul className="wat-list">{PARTS.map((p) => <li key={p} className={chosen(s, p).works ? "wat-yes" : "wat-no"}>{chosen(s, p).works ? "can" : "cannot"}: {TASK[p].toLowerCase()}</li>)}</ul>
          </div>
        </div>
      )}
      {clean.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your {s.runs.length} {s.runs.length === 1 ? "check" : "checks"}</span>
          <p>{low !== high ? `The checker reported 0 errors for a page with ${low} of 4 tasks and for a page with ${high} of 4.` : `The checker reported 0 errors, and the listener could do ${high} of 4 tasks.`}</p>
          <p className="pg-takeaway">{low !== high && high === 4 ? "A tool finds the names that are missing. You have to read the ones that are there." : high === 4 ? "Now choose the middle line everywhere and check again. Does the tool notice?" : "The report is clean. Would you be able to order with these names?"}</p>
        </div>
      )}
      <PgSources links={[
        { title: "WebAIM, The WebAIM Million", href: "https://webaim.org/projects/million/" },
        { title: "W3C, Accessible Name and Description Computation", href: "https://www.w3.org/TR/accname-1.2/" },
      ]} />
      <p className="pg-note">The page under the cover is made of real elements with your names. If you have a screen reader, turn it on and listen. Its words differ a little from the ones here.</p>
    </PgFrame>
  );
}

const CSS = `
.wat-read { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line); }
.wat-read li { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); gap: 10px; background: var(--surface); padding: 5px 9px; margin: 0; align-items: baseline; }
.wat-read span { font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); }
.wat-read b { overflow-wrap: anywhere; } .wat-read .wat-none { color: var(--pain); font-weight: 400; }
.wat-cover { margin: 0; min-height: 110px; display: grid; place-items: center; color: var(--ink-2); border: 1px solid var(--line); background: repeating-linear-gradient(45deg, var(--surface) 0 8px, var(--surface-2) 8px 16px); }
.wat-product { min-height: 110px; border: 1px solid var(--line); background: var(--surface); padding: 10px; display: flex; flex-wrap: wrap; gap: 10px 14px; }
.wat-product img { margin: 0; }
.wat-product > div { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; flex: 1 1 180px; }
.wat-product b { flex-basis: 100%; }
.wat-product input { width: 4em; font: inherit; padding: 3px 6px; border: 1px solid var(--ink-2); background: var(--bg); color: var(--ink); }
.wat-product a { display: inline-flex; color: var(--accent); }
.wat-part { border: 0; margin: 0; padding: 0; display: grid; gap: 2px; min-width: 0; }
.wat-part legend { padding: 0; font-weight: 600; font-size: .92rem; }
.wat-part label { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; align-items: center; min-height: 30px; padding: 2px 8px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; }
.wat-part label.wat-on { border-color: var(--accent); background: var(--hl); }
.wat-part input { accent-color: var(--accent); }
.wat-part code { background: none; padding: 0; font-size: .72rem; overflow-wrap: anywhere; white-space: normal; }
.wat-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .92rem; }
.wat-list li { margin: 0; padding-left: 9px; border-left: 3px solid var(--pain); } .wat-list li.wat-yes { border-color: var(--good); }
@media (max-width: 460px) { .wat-read li { grid-template-columns: minmax(0, 1fr); gap: 0; } }
`;
