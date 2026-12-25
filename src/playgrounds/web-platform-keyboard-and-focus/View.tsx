"use client";
import { useEffect, useRef, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOAL, ROWS, finished, init, step, type OnClose, type OnOpen, type Settings } from "./model";

const OPEN: Record<OnOpen, string> = { stay: "nothing", cancel: "go to Cancel", yes: "go to Delete" };
const CLOSE: Record<OnClose, string> = { none: "nothing", top: "go to the title of the list", next: "go to the next row" };
const say = (c: Settings) => `opens: ${OPEN[c.open]}; closes: ${CLOSE[c.close]}${c.keep ? "; Tab stays inside" : ""}`;

export default function FocusPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const area = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState("outside this list");
  const done = finished(s);

  // the settings of the reader decide where the real focus goes
  useEffect(() => {
    if (!s.turn) return;
    if (s.goal) area.current?.querySelector<HTMLElement>(`[data-place="${window.CSS.escape(s.goal)}"]`)?.focus();
    const id = setTimeout(() => { if (document.activeElement === document.body) setAt("nowhere: the page as a whole has it"); }, 0);
    return () => clearTimeout(id);
  }, [s.turn, s.goal]);

  // count keys that are pressed in the list, or while focus is nowhere
  useEffect(() => {
    if (done) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const here = area.current?.contains(el) || (s.turn > 0 && el === document.body);
      if (here && ["Tab", "Enter", " ", "Escape"].includes(e.key)) dispatch({ type: "key" });
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [done, s.turn, dispatch]);

  const press = (e: React.MouseEvent, then: () => void) => { if (e.detail > 0) dispatch({ type: "mouse" }); then(); };
  const inDialog = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") { e.preventDefault(); dispatch({ type: "answer", yes: false }); return; }
    if (e.key !== "Tab" || !s.settings.keep) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button")], i = all.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
  };

  const runs = s.runs.filter((r) => !r.mouse);
  const most = runs.length ? runs.reduce((a, b) => (b.keys > a.keys ? b : a)) : null, least = runs.length ? runs.reduce((a, b) => (b.keys < a.keys ? b : a)) : null;

  return (
    <PgFrame title="Delete two addresses" onReset={() => { setAt("outside this list"); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict
        question="You delete an address with the keyboard. The row disappears, and its button had focus. The code says nothing about focus. Where is it now?"
        options={[{ value: "row", label: "On the next row" }, { value: "top", label: "On the title of the list" }, { value: "nowhere", label: "Nowhere" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.runs.length > 0} answer="nowhere"
        explain="An element that is gone cannot have focus, so the page as a whole has it. Whether the next Tab continues nearby depends on the browser."
      />
      <div className="pg-card">
        <span className="label">What your code does with focus</span>
        <div className="wkf-row"><span>The dialog opens</span><PgChoice<OnOpen> label="When the dialog opens" value={s.settings.open} options={(["stay", "cancel", "yes"] as OnOpen[]).map((v) => ({ value: v, label: OPEN[v] }))} onChange={(open) => dispatch({ type: "set", change: { open } })} /></div>
        <div className="wkf-row"><span>It closes</span><PgChoice<OnClose> label="When the dialog closes" value={s.settings.close} options={(["none", "top", "next"] as OnClose[]).map((v) => ({ value: v, label: CLOSE[v] }))} onChange={(close) => dispatch({ type: "set", change: { close } })} /></div>
        <label className="wkf-check"><input type="checkbox" checked={s.settings.keep} onChange={() => dispatch({ type: "set", change: { keep: !s.settings.keep } })} /> while it is open, Tab stays inside, and the list cannot be reached</label>
      </div>

      <div className="wkf-task">
        <p><b>Your task:</b> delete {GOAL} addresses, with Tab, Enter, Space and Escape only. Click on the title of the list to begin there.</p>
        <div className="wkf-area" ref={area} onFocus={(e) => setAt((e.target as HTMLElement).dataset.name ?? "somewhere else")} onBlur={(e) => { if (!e.relatedTarget) setAt("nowhere: the page as a whole has it"); else if (!area.current?.contains(e.relatedTarget)) setAt("outside this list"); }}>
          <div inert={s.settings.keep && s.asking !== null}>
            <h4 tabIndex={-1} data-place="heading" data-name="the title of the list">Addresses ({s.rows.length})</h4>
            <ul>
              {s.rows.map((r) => (
                <li key={r}><span>{r}</span><button className="pg-btn" data-place={r} data-name={`Delete, ${r}`} aria-label={`Delete ${r}`} aria-disabled={done || undefined} onClick={(e) => press(e, () => dispatch({ type: "ask", row: r }))}>Delete</button></li>
              ))}
            </ul>
          </div>
          {s.asking && (
            <div className="wkf-dialog" role="dialog" aria-modal={s.settings.keep ? true : undefined} aria-labelledby="wkf-q" onKeyDown={inDialog}>
              <p id="wkf-q">Delete {s.asking}?</p>
              <div className="pg-actions">
                <button className="pg-btn" data-place="cancel" data-name="Cancel" onClick={(e) => press(e, () => dispatch({ type: "answer", yes: false }))}>Cancel</button>
                <button className="pg-btn primary" data-place="yes" data-name="Delete, in the dialog" onClick={(e) => press(e, () => dispatch({ type: "answer", yes: true }))}>Delete</button>
              </div>
            </div>
          )}
        </div>
        <dl className="pg-stats wkf-stats">
          <div className={at.startsWith("nowhere") ? "bad" : ""}><dt>Focus is</dt><dd aria-live="polite">{at}</dd></div>
          <div><dt>Keys</dt><dd>{s.keys}</dd></div>
          <div className={s.lost ? "bad" : ""}><dt>Focus lost</dt><dd>{s.lost} {s.lost === 1 ? "time" : "times"}</dd></div>
          <div><dt>Deleted</dt><dd>{ROWS.length - s.rows.length} of {GOAL}</dd></div>
        </dl>
        {done && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "again" })}>Bring the addresses back</PgButton></div>}
      </div>

      {s.runs.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your runs</span>
          <ul className="wkf-runs">{s.runs.map((r, i) => <li key={i}><b>{r.mouse ? "with the mouse" : `${r.keys} keys`}</b> focus lost {r.lost} times <small>{say(r.settings)}</small></li>)}</ul>
          <p className="pg-takeaway">{!runs.length ? "You used the mouse, so focus did not matter to you. That is why this mistake survives. Try once with keys only."
            : most && least && most.keys > least.keys && least.lost === 0 ? `The same task took ${most.keys} keys and ${least.keys} keys. The difference is only where your code put focus. For ${GOAL} rows it is annoying, and for forty it decides whether the job can be done.`
            : "Now choose where focus goes, and do the same task again."}</p>
          {least?.settings.open === "yes" && <p>Focus on Delete is the shortest way. It also means that Enter pressed twice by accident deletes an address.</p>}
        </div>
      )}
      <PgSources links={[
        { title: "W3C, Dialog (Modal) pattern", href: "https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/" },
        { title: "MDN, The dialog element", href: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog" },
      ]} />
      <p className="pg-note">Real focus in your own browser. In Safari on a Mac, Tab may skip buttons until you allow it in the settings. On a phone without a keyboard you can tap, and see where focus would be.</p>
    </PgFrame>
  );
}

const CSS = `
.wkf-row { display: grid; grid-template-columns: 8.5em minmax(0, 1fr); gap: 4px 10px; align-items: center; font-size: .92rem; }
.wkf-row .pg-choice { justify-self: start; }
.wkf-check { display: flex; gap: 9px; align-items: center; font-size: .92rem; min-height: 32px; cursor: pointer; }
.wkf-check input { accent-color: var(--accent); }
.wkf-task { display: grid; gap: 8px; min-width: 0; }
.wkf-task > p { margin: 0; }
.wkf-area { position: relative; border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; min-height: 260px; }
.wkf-area h4 { margin: 0 0 6px; font-size: 1rem; }
.wkf-area ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line); }
.wkf-area li { display: flex; justify-content: space-between; gap: 10px; align-items: center; background: var(--surface); padding: 5px 9px; margin: 0; }
.wkf-area :focus { outline: 3px solid var(--accent); outline-offset: 2px; }
.wkf-dialog { position: absolute; left: 50%; top: 50%; width: min(280px, 88%); transform: translate(-50%, -50%); background: var(--surface); border: 2px solid var(--ink); padding: 12px 14px; display: grid; gap: 10px; }
.wkf-dialog p { margin: 0; font-weight: 600; }
.wkf-stats { grid-template-columns: minmax(0, 2fr) repeat(3, minmax(0, 1fr)); }
.wkf-stats dd { overflow-wrap: anywhere; }
.wkf-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: .92rem; }
.wkf-runs li { margin: 0; } .wkf-runs b { font-family: var(--f-code); font-size: .8rem; margin-right: 6px; } .wkf-runs small { display: block; color: var(--ink-2); }
@media (max-width: 520px) { .wkf-row { grid-template-columns: minmax(0, 1fr); } .wkf-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); } .wkf-stats > :first-child { grid-column: 1 / -1; } }
`;
