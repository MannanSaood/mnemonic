"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AREAS, CHANGES, LAYERS, PRESETS, crossings, describe, init, presetOf, score, serviceOf, services, step, touched, type Preset, type Quarter } from "./model";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const PRESET_NAMES: Record<Preset, string> = { one: "No lines", layers: "By layer", areas: "By business area" };

export default function BoundariesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const changes = CHANGES[s.quarter], now = score(s.cuts, s.quarter), cross = crossings(s.quarter), preset = presetOf(s.cuts);
  const layers = score(PRESETS.layers, s.quarter), picked = s.picked === null ? null : changes[s.picked];
  const many = services(s.cuts) > 1;
  const crossed = s.cuts.down.reduce((n, on, i) => n + (on ? cross.down[i] : 0), 0) + s.cuts.across.reduce((n, on, i) => n + (on ? cross.across[i] : 0), 0);

  return (
    <PgFrame title="Draw the lines" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A billing system has three services, one for the pages, one for the rules and one for the data. Twelve changes went out last quarter. How many of them needed only one service to be released?"
        options={[{ value: "one", label: "1" }, { value: "six", label: "6" }, { value: "eleven", label: "11" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="one"
        explain="Only the new footer stayed in one layer. A feature needs something to show, a rule and something to store, so it runs through all three."
      />

      <div className="pg-card">
        <span className="label">The system · press a round button to draw or remove a line</span>
        <div className="mb-grid">
          {AREAS.map((a, i) => <span key={a} className="mb-area" style={{ gridColumn: 2 + 2 * i, gridRow: 1 }}>{a}</span>)}
          {s.cuts.down.map((on, i) => (
            <button key={`d${i}`} className={"mb-cut" + (on ? " on" : "")} style={{ gridColumn: 3 + 2 * i, gridRow: 1 }} aria-pressed={on} onClick={() => dispatch({ type: "down", at: i })}
              aria-label={`Line between ${AREAS[i]} and ${AREAS[i + 1]}${s.revealed ? `, crossed by ${count(cross.down[i], "change")}` : ""}`}>{s.revealed ? cross.down[i] : "+"}</button>
          ))}
          {s.cuts.across.map((on, i) => (
            <button key={`a${i}`} className={"mb-cut" + (on ? " on" : "")} style={{ gridColumn: 1, gridRow: 3 + 2 * i }} aria-pressed={on} onClick={() => dispatch({ type: "across", at: i })}
              aria-label={`Line between ${LAYERS[i]} and ${LAYERS[i + 1]}${s.revealed ? `, crossed by ${count(cross.across[i], "change")}` : ""}`}>{s.revealed ? cross.across[i] : "+"}</button>
          ))}
          {s.cuts.down.map((on, i) => on && <i key={`dl${i}`} className="mb-down" style={{ gridColumn: 3 + 2 * i, gridRow: "2 / 7" }} aria-hidden="true" />)}
          {s.cuts.across.map((on, i) => on && <i key={`al${i}`} className="mb-across" style={{ gridColumn: "2 / 9", gridRow: 3 + 2 * i }} aria-hidden="true" />)}
          {LAYERS.map((l, y) => AREAS.map((a, x) => (
            <span key={l + a} className={"mb-cell" + (picked?.cells.some((c) => c[0] === x && c[1] === y) ? " hit" : "")} style={{ gridColumn: 2 + 2 * x, gridRow: 2 + 2 * y }}>{l}<small>S{serviceOf(s.cuts, [x, y]) + 1}</small></span>
          )))}
        </div>
        <p className="mb-note">{s.revealed ? "The number on a button is how many changes cross that line. " : ""}S1, S2 and so on are the services.</p>
        <div className="pg-actions">
          {(Object.keys(PRESETS) as Preset[]).map((p) => <PgButton key={p} primary={p === "layers" && !s.revealed} disabled={preset === p} onClick={() => dispatch({ type: "preset", preset: p })}>{PRESET_NAMES[p]}</PgButton>)}
        </div>
      </div>

      <dl className="pg-stats" aria-live="polite">
        <div><dt>Services</dt><dd>{services(s.cuts)}</dd></div>
        <div className={now.alone < 9 ? "bad" : ""}><dt>One release was enough</dt><dd>{now.alone} of {changes.length}</dd></div>
        <div className={now.releases > 16 ? "bad" : ""}><dt>Releases</dt><dd>{now.releases}</dd></div>
        <div className={now.busiest > 9 ? "bad" : ""}><dt>In the busiest service</dt><dd>{count(now.busiest, "change")}</dd></div>
      </dl>

      <div className="pg-card">
        <span className="label">The changes · press one to see where it goes</span>
        <PgChoice<Quarter> label="Quarter" value={s.quarter} options={[{ value: "last", label: "Last quarter" }, { value: "next", label: "Next quarter" }]} onChange={(quarter) => dispatch({ type: "quarter", quarter })} />
        <ul className="mb-changes">
          {changes.map((c, i) => {
            const t = touched(s.cuts, c).length;
            return <li key={c.text}><button className={t > 1 ? "many" : ""} aria-pressed={s.picked === i} onClick={() => dispatch({ type: "pick", change: i })}><span>{c.text}</span><b>{count(t, "release")}</b></button></li>;
          })}
        </ul>
      </div>

      {s.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">{describe(s.cuts)}</span>
          <p>{!many ? `No change crosses a line, because there is none. All ${changes.length} changes wait for the same release, and four teams share it.`
            : `${now.alone} of ${changes.length} changes needed one release. Your lines were crossed ${count(crossed, "time")}, and the busiest service took part in ${now.busiest} changes.`}
            {many && preset !== "layers" ? ` Cut by layer, it would be ${layers.alone} of ${changes.length}.` : ""}</p>
          <p className="pg-takeaway">{s.quarter === "last" ? "Draw a line where few changes cross it. The list of past changes shows where that is." : "The same lines, other changes. When the business changes, count again."}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Parnas on where to divide a system (1972)", href: "https://wstomv.win.tue.nl/edu/2ip30/references/criteria_for_modularization.pdf" },
        { title: "Thoughtworks on layered microservices", href: "https://www.thoughtworks.com/radar/techniques/layered-microservices-architecture" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mb-grid { display: grid; grid-template-columns: 26px minmax(0, 1fr) 26px minmax(0, 1fr) 26px minmax(0, 1fr) 26px minmax(0, 1fr); grid-template-rows: 26px 44px 26px 44px 26px 44px; align-items: center; }
.mb-area { font-family: var(--f-code); font-variation-settings: "wdth" 87.5; font-size: .62rem; text-transform: uppercase; text-align: center; color: var(--ink-2); }
.mb-cut { width: 26px; height: 26px; padding: 0; display: grid; place-items: center; border: 1px solid var(--ink-2); border-radius: 50%; background: var(--surface); color: var(--ink); font-size: .74rem; font-variant-numeric: tabular-nums; z-index: 1; }
.mb-cut.on { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.mb-down { justify-self: center; align-self: stretch; width: 0; border-left: 3px solid var(--accent); }
.mb-across { align-self: center; height: 0; border-top: 3px solid var(--accent); }
.mb-cell { align-self: stretch; display: grid; place-content: center; justify-items: center; border: 1px solid var(--line); background: var(--surface); font-size: .8rem; line-height: 1.25; min-width: 0; }
.mb-cell small { font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); }
.mb-cell.hit { border-color: var(--accent); background: var(--hl); font-weight: 700; }
.mb-changes { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); gap: 4px; }
.mb-changes button { width: 100%; display: flex; justify-content: space-between; gap: 8px; align-items: baseline; text-align: left; border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); padding: 5px 8px; font-size: .88rem; }
.mb-changes button.many { border-left-color: var(--pain); }
.mb-changes button[aria-pressed="true"] { background: var(--hl); }
.mb-changes b { font-family: var(--f-code); font-size: .68rem; white-space: nowrap; font-weight: 600; }
.mb-changes .many b { color: var(--pain); }
.mb-note { margin: 0; font-size: .84rem; color: var(--ink-2); }
`;
