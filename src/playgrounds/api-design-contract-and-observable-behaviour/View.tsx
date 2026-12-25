"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DETAILS, TOTAL, brokenBy, init, result, step, users, type Launch } from "./model";

const LAUNCH: { value: Launch; label: string }[] = [
  { value: "silent", label: "say nothing" }, { value: "promise", label: "promise it" }, { value: "vary", label: "make it vary" },
];

export default function ContractPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  const pickedBy = s.picked ? brokenBy(s, s.picked) : [];
  return (
    <PgFrame title="Six changes, none of them documented" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="50 clients use your order API. You change six details that the documentation never mentioned. How many clients break?"
        options={[{ value: "none", label: "None" }, { value: "few", label: "About five" }, { value: "most", label: "More than half" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={r.revealed && s.launch.sort === "silent" && r.broken.length > 25}
        answer="most"
        explain="Each detail has only a few clients that lean on it. They are different clients each time, so together the six changes reach most of them."
      />
      <div className="pg-card">
        <span className="label">What you did at launch, and what you change now</span>
        <ul className="adc-rows">
          {DETAILS.map((d) => {
            const on = s.changed[d.id], launch = s.launch[d.id];
            const n = users(s, d.id);
            return (
              <li key={d.id} className={on && launch === "silent" && n > 0 ? "bad" : ""}>
                <div className="adc-what"><b>{d.name}</b><span>{d.before} → {d.after}</span></div>
                <PgChoice<Launch> label={`${d.name} at launch`} value={launch} options={LAUNCH} disabledOptions={d.canVary ? [] : ["vary"]}
                  onChange={(value) => dispatch({ type: "launch", id: d.id, value })} />
                <PgButton onClick={() => dispatch({ type: "change", id: d.id })}>{on ? "Undo" : "Change it"}</PgButton>
                <span className="adc-out" aria-live="polite">
                  {!on ? "" : launch === "promise" ? "A test stops the change. It has to wait for a new version." : launch === "vary" ? "Nobody could rely on it. 0 break." : `${n} ${n === 1 ? "client breaks" : "clients break"}`}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "changeAll" })}>Change all six</PgButton></div>
      </div>

      <div className="pg-card">
        <span className="label">Your clients · press a broken one to see why</span>
        <label className="adc-count"><span>{s.clients} {s.clients === 1 ? "client" : "clients"}</span>
          <input type="range" min={1} max={TOTAL} value={s.clients} onChange={(e) => dispatch({ type: "clients", n: Number(e.target.value) })} />
        </label>
        <div className="adc-grid">
          {Array.from({ length: TOTAL }, (_, i) => i + 1).map((c) => {
            const b = brokenBy(s, c).length > 0, here = c <= s.clients;
            return <button key={c} className={(here ? "" : "gone ") + (b ? "broken" : "")} disabled={!b} aria-pressed={s.picked === c}
              aria-label={`Client ${c}: ${!here ? "not there yet" : b ? "broken" : "works"}`} onClick={() => dispatch({ type: "pick", client: c })}>{b ? "✕" : c}</button>;
          })}
        </div>
        <p className="pg-note" aria-live="polite">
          {s.picked && pickedBy.length > 0
            ? `Client ${s.picked} ${pickedBy.map((id) => DETAILS.find((d) => d.id === id)!.how).join(", and ")}.`
            : "Nobody told you about these uses. You find them by looking at traffic, or by breaking them."}
        </p>
      </div>

      {r.changes > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your changes did</span>
          <p>You changed {r.changes} of 6 details and {r.broken.length} of {s.clients} {s.clients === 1 ? "client" : "clients"} broke.{r.refused > 0 && ` ${r.refused} ${r.refused === 1 ? "was" : "were"} promised, so your own test stopped ${r.refused === 1 ? "it" : "them"}.`}{r.free > 0 && ` ${r.free} had varied from the first day and changed freely.`}</p>
          <p className="pg-takeaway">{r.broken.length === 0
            ? s.clients < 10 ? "With so few clients nearly any change is free. Decide now, because it will not stay free." : "Each visible detail was either promised or impossible to rely on. Only those two leave you in control."
            : "Not one of these was in the documentation. Clients rely on what they see, so choose for each visible detail: promise it, hide it, or make it vary."}</p>
        </div>
      )}
      <PgSources links={[{ title: "Hyrum's law", href: "https://www.hyrumslaw.com/" }, { title: "AIP-180, backwards compatibility", href: "https://google.aip.dev/180" }]} />
      <p className="pg-note">A small simulation. The clients and their habits are invented, and typical.</p>
    </PgFrame>
  );
}

const CSS = `
.adc-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.adc-rows li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 4px 10px; align-items: center; border-left: 3px solid var(--line); padding-left: 8px; }
.adc-rows li.bad { border-left-color: var(--pain); }
.adc-what { display: grid; min-width: 0; }
.adc-what span { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); }
.adc-out { grid-column: 1 / -1; font-size: .88rem; color: var(--ink-2); }
.adc-rows li.bad .adc-out { color: var(--pain); }
.adc-out:empty { display: none; }
.adc-count { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); gap: 8px; align-items: center; font-family: var(--f-code); font-size: .78rem; }
.adc-count input { width: 100%; accent-color: var(--accent); min-height: 24px; }
.adc-grid { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 3px; }
.adc-grid button { border: 1px solid var(--good); background: var(--good-bg); color: var(--good); min-height: 28px; padding: 0; font-family: var(--f-code); font-size: .7rem; }
.adc-grid button.broken { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.adc-grid button[aria-pressed="true"] { outline: 2px solid var(--ink); }
.adc-grid button.gone { border: 1px dashed var(--line); background: transparent; color: var(--ink-2); opacity: .45; }
@media (max-width: 640px) { .adc-rows li { grid-template-columns: minmax(0, 1fr) auto; } .adc-rows .pg-choice { grid-column: 1 / -1; grid-row: 2; justify-self: start; } }
`;
