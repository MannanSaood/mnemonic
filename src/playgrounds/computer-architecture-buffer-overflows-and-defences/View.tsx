"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { END, GOALS, SPACE, ZONES, init, step, type Kind, type Noticed } from "./model";

type Guess = "yes" | "no" | "crash";
const TELL: Record<Noticed, string> = {
  "nothing-wrong": "The write fits into the buffer. Nothing to notice.",
  before: "Stopped before the write. No cell has changed, and the caller gets an error it can handle.",
  guard: "Noticed at the return. The guard has another value, so the program ends. Until then it worked with changed data.",
  shadow: "Noticed at the return. The return address differs from the copy on the shadow stack, so the program ends.",
  "wrong-return": "Not noticed. The function returns to a wrong address, and what happens then is no longer decided by your code.",
  never: "Not noticed. The program goes on with changed data and reports success.",
};

export default function OverflowDefencesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const ran = st.ran, at = st.kind === "copy" ? st.length : st.index;
  const setAt = (v: number) => dispatch({ type: "set", setup: st.kind === "copy" ? { length: v } : { index: v } });
  const flag = (key: "bounds" | "guard" | "shadow", label: string, on: string) => (
    <PgChoice<"off" | "on"> label={label} value={st[key] ? "on" : "off"} onChange={(v) => dispatch({ type: "set", setup: { [key]: v === "on" } })} options={[{ value: "off", label: "off" }, { value: "on", label: on }]} />
  );

  return (
    <PgFrame title="When is it noticed?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A guard value stands between the variables and the return address. A bug writes one byte with a wrong index, straight into the return address. Does the guard notice?"
        options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "crash", label: "The CPU refuses the write" }]}
        value={guess} onChange={setGuess} revealed={st.goals.behind} answer="no"
        explain="The guard only knows whether it was changed itself. A copy has to run over it to get farther, and a write by index does not."
      />

      <div className="bofdef-cells" role="img" aria-label={ran ? `${ran.touched.length} cells written` : "48 cells, nothing written"}>
        {ZONES.map((z) => (
          <div key={z.id} className={`bofdef-zone ${z.id}${ran?.hit.includes(z.id) ? " hit" : ""}`}>
            <span>{z.name}</span>
            <div>{Array.from({ length: z.to - z.from }, (_, i) => <i key={i} className={ran?.touched.includes(z.from + i) ? "w" : ""} />)}</div>
          </div>
        ))}
      </div>

      <PgChoice<Kind> label="The write" value={st.kind} onChange={(kind) => dispatch({ type: "set", setup: { kind } })} options={[{ value: "copy", label: "copy from the start" }, { value: "index", label: "one byte at an index" }]} />
      <label className="bofdef-range">
        {st.kind === "copy" ? `${st.length} bytes into a buffer of ${SPACE}` : `one byte at place ${st.index}, the buffer ends at ${SPACE - 1}`}
        <input type="range" min={st.kind === "copy" ? 1 : 0} max={st.kind === "copy" ? END : END - 1} value={at} onChange={(e) => setAt(Number(e.target.value))} />
      </label>
      <div className="bofdef-flags">
        {flag("bounds", "Check before the write", "on")}
        {flag("guard", "Guard value", "on")}
        {flag("shadow", "Shadow stack", "on")}
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the function</PgButton></div>
      <p className={"bofdef-tell" + (ran && ran.hit.length ? " bad" : "")} aria-live="polite">{ran ? TELL[ran.noticed] : "Not run yet."}</p>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="bofdef-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.tried > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            Of your {st.tried} bad {st.tried === 1 ? "write" : "writes"}, {st.damaged} changed something outside the buffer. Only the check before the write keeps the data whole. The other two end the program after the damage, if they see it at all.
          </p>
        </div>
      )}

      <PgSources links={[{ title: "OpenSSF, Compiler options hardening guide for C and C++", href: "https://best.openssf.org/Compiler-Hardening-Guides/Compiler-Options-Hardening-Guide-for-C-and-C++.html" }]} />

      <style>{`
        .bofdef-cells { display: flex; flex-wrap: wrap; gap: 6px; }
        .bofdef-zone { border: 1px solid var(--line); border-top: 4px solid var(--line); background: var(--surface); padding: 5px 7px; }
        .bofdef-zone.buffer { border-top-color: var(--accent); }
        .bofdef-zone.hit { border-color: var(--pain); background: var(--pain-bg); }
        .bofdef-zone span { display: block; font-family: var(--f-code); font-size: .74rem; margin-bottom: 4px; }
        .bofdef-zone div { display: grid; grid-template-columns: repeat(8, 12px); gap: 2px; }
        .bofdef-zone i { display: block; width: 12px; height: 14px; border: 1px solid var(--line); background: var(--bg); }
        .bofdef-zone i.w { background: var(--accent); border-color: var(--accent); }
        .bofdef-zone.hit i.w { background: var(--pain); border-color: var(--pain); }
        .bofdef-range { display: grid; gap: 4px; font-size: .9rem; }
        .bofdef-range input { width: 100%; accent-color: var(--accent); }
        .bofdef-flags { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
        .bofdef-tell { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; min-height: 2.8em; }
        .bofdef-tell.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .bofdef-goals { list-style: none !important; padding-left: 0 !important; }
        .bofdef-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
