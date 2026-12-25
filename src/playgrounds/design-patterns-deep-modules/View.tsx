"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CLASSES, OPTIONS, START, init, modules, step, toKnow, uploadFacts, verdict, webPage, whole } from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
type Guess = "two" | "five" | "eleven";
const nameOf = (id: string) => CLASSES.find((c) => c.id === id)!.name;

export default function DeepModulesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const mods = modules(st), facts = uploadFacts(st), know = toKnow(st);
  const one = whole(st), page = webPage(st);
  const uploadMods = mods.filter((m) => m.classes.some((c) => c !== "thumbnail"));

  return (
    <PgFrame title="Join the small classes" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="Uploading a file takes five classes, each under 20 lines and easy to read. How many things must you know to upload one file with them?"
        options={[{ value: "two", label: "2, the name and the file" }, { value: "five", label: "5, one per class" }, { value: "eleven", label: "11" }]}
        value={guess}
        onChange={setGuess}
        revealed={st.touched}
        answer="eleven"
        explain={<>Nine of the {START} are about how two classes fit together, such as the order of the calls and which one goes inside which. No class shows them, because each class is fine by itself.</>}
      />

      <p className="pg-rule"><b>Join two neighbours and watch the list.</b> In each box, the wider the top edge, the more you must know. The taller the box, the more work it does for you.</p>

      <div className="dpm-row" aria-label="Modules">
        {mods.map((m) => (
          <div key={m.classes[0]} className={"dpm-mod" + (m.classes.length > 1 ? " joined" : "")} style={{ width: `${Math.max(88, m.facts * 21)}px` }}>
            <div className="dpm-top"><b>{m.name}</b><span>{m.facts} to know</span></div>
            <div className="dpm-body" style={{ height: `${26 + m.lines * 1.25}px` }}>
              <span>{m.lines} lines</span>
              {m.classes.length > 1 && <small>{m.classes.map(nameOf).join(", ")}</small>}
            </div>
          </div>
        ))}
      </div>

      <div className="dpm-seams" role="group" aria-label="Join or split neighbours">
        {st.joined.map((j, i) => (
          <button key={i} aria-pressed={j} onClick={() => dispatch({ type: "seam", index: i })}>
            {CLASSES[i].name} <b>{j ? "+" : "|"}</b> {CLASSES[i + 1].name}
          </button>
        ))}
      </div>
      <div className="pg-actions">
        <PgButton primary={!one} disabled={one} onClick={() => dispatch({ type: "joinUpload" })}>Join the five upload classes</PgButton>
      </div>

      <div className="dpm-two">
        <div>
          <span className="label">To upload a file, know this ({know})</span>
          <ul className="dpm-facts">
            {facts.map((f) => <li key={f.text} className={f.hidden ? "gone" : f.extra ? "extra" : ""}>{f.text}{f.hidden && <span className="dpm-sr"> (hidden now)</span>}</li>)}
          </ul>
        </div>
        <div className="dpm-callers">
          <span className="label">Who uses it</span>
          <p><b>Monthly report</b> and <b>backup</b>: {one ? "one call each." : `their own loop over ${n(uploadMods.length, "module")}, with ${know} things to get right.`}</p>
          <p className={page === "stuck" ? "bad" : ""}><b>Web page</b>, with a progress bar: {page === "loop" ? "its own loop, which can count the parts." : page === "stuck" ? "one call cannot do it, because it never says how far it is." : "one call and a progress function."}</p>
          <span className="label">Let callers…</span>
          <div className="dpm-opts" role="group" aria-label="Options in the interface">
            {OPTIONS.map((o) => (
              <button key={o.id} aria-pressed={one && st.options.includes(o.id)} disabled={!one} onClick={() => dispatch({ type: "option", id: o.id })}>{o.label}</button>
            ))}
          </div>
          {!one && <p className="pg-note">There is no single place for an option until the five are one module.</p>}
        </div>
      </div>

      {st.touched && (
        <div className="pg-result" aria-live="polite">
          <p><b>Your design asks for {n(know, "thing")} and does {uploadMods.reduce((a, m) => a + m.lines, 0)} lines of work. The five small classes asked for {START}.</b></p>
          <p className="pg-takeaway">{verdict(st)} A module is worth the work it hides, less what you must learn to use it.</p>
        </div>
      )}

      <PgSources links={[
        { title: "John Ousterhout's lecture notes on modular design", href: "https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=modularDesign" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dpm-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-start; }
.dpm-mod { border: 1px solid var(--line); background: var(--bg); max-width: 100%; transition: width .25s; }
.dpm-top { border-top: 4px solid var(--pain); padding: 4px 6px; display: grid; font-size: .8rem; line-height: 1.25; }
.dpm-mod.joined .dpm-top { border-top-color: var(--accent); }
.dpm-top span, .dpm-body span { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.dpm-body { background: var(--surface); border-top: 1px dashed var(--line); padding: 4px 6px; display: grid; align-content: start; overflow: hidden; transition: height .25s; }
.dpm-body small { font-size: .74rem; line-height: 1.25; color: var(--ink-2); }
.dpm-mod.joined { min-width: 150px; }
.dpm-seams, .dpm-opts { display: flex; flex-wrap: wrap; gap: 5px; }
.dpm-seams button, .dpm-opts button { border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .8rem; }
.dpm-seams button[aria-pressed="true"], .dpm-opts button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 0 -3px 0 var(--accent); }
.dpm-opts button:disabled { opacity: .5; }
.dpm-two { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 12px; }
.dpm-facts { margin: 4px 0 0; padding-left: 1.2em; font-size: .9rem; line-height: 1.45; }
.dpm-facts li.gone { color: var(--ink-2); text-decoration: line-through; opacity: .65; }
.dpm-facts li.extra { color: var(--pain); }
.dpm-callers { display: grid; gap: 6px; align-content: start; }
.dpm-callers p { margin: 0; font-size: .92rem; }
.dpm-callers p.bad { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 3px 8px; }
.dpm-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (max-width: 760px) { .dpm-two { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .dpm-mod, .dpm-body { transition: none; } }
`;
