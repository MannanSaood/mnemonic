"use client";
import { useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { best, DAY, hours, hoursBefore, init, now, savedPerYear, SLOTS, specialHours, step, STEPS, sum, THINGS, weeks, type Time } from "./model";

type Guess = "portal" | "database" | "template";
const days = (h: number) => (h / DAY).toFixed(1);
const n = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

export default function PlatformPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [edit, setEdit] = useState(false);
  const total = hours(s), before = hoursBefore(s), top = Math.max(1, ...STEPS.map((x) => sum(s.times[x.id])));
  const wait = STEPS.reduce((k, x) => k + now(s, x.id).wait, 0), saved = savedPerYear(s), spent = weeks(s) * 5 * DAY;
  const ideal = hours({ ...s, built: best(s) }), isBest = s.built.length > 0 && total <= ideal;
  return (
    <PgFrame title="Eight days to the first release" onReset={() => { setGuess(null); setEdit(false); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A new service takes eight days to its first release. You may build one thing. Which one helps the most?"
        options={[{ value: "portal", label: "A portal with buttons" }, { value: "template", label: "A template with a pipeline" }, { value: "database", label: "Databases without a ticket" }]}
        value={guess} onChange={setGuess} revealed={s.built.length > 0} answer="database"
        explain="Three days of the eight are spent waiting for one ticket. The template helps too, and the portal only shows the waiting in one place."
      />
      <ul className="dcp-steps" aria-live="polite">
        {STEPS.map((x) => {
          const was = s.times[x.id], t = now(s, x.id);
          return (
            <li key={x.id}>
              <span>{x.name}</span>
              {edit ? <div className="dcp-edit">{(["work", "wait"] as (keyof Time)[]).map((k) => <label key={k}>{k}<input type="number" min={0} step="any" aria-label={`${x.name}, hours of ${k}`} value={was[k]} onChange={(e) => dispatch({ type: "time", id: x.id, key: k, value: e.target.valueAsNumber })} /></label>)}</div>
                : <div className="dcp-bar" aria-hidden="true"><i className="work" style={{ width: `${(t.work / top) * 100}%` }} /><i className="wait" style={{ width: `${(t.wait / top) * 100}%` }} /></div>}
              <small>{n(t.work)} h work, {n(t.wait)} h waiting{sum(t) < sum(was) ? `, was ${n(sum(was))} h` : ""}</small>
            </li>
          );
        })}
      </ul>
      <div className="pg-actions"><span className="dcp-key"><i className="work" /> work <i className="wait" /> waiting</span><button className="pg-btn ghost" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? "Show the bars" : "Enter your own hours"}</button></div>
      <div className="pg-card">
        <span className="label">Build up to {SLOTS} things, {s.built.length} chosen</span>
        <div className="dcp-things">{THINGS.map((t) => {
          const on = s.built.includes(t.id);
          return <button key={t.id} aria-pressed={on} disabled={!on && s.built.length >= SLOTS} onClick={() => dispatch({ type: "build", id: t.id })}><b>{on ? "✓ " : ""}{t.name}</b><small>{t.weeks} {t.weeks === 1 ? "week" : "weeks"} to build. {t.text}</small></button>;
        })}</div>
      </div>
      <span className="label">A team needs one part that you do not offer</span>
      <PgChoice label="A team needs one part that you do not offer" value={s.wayOut ? "out" : "all"} onChange={(v: "out" | "all") => dispatch({ type: "wayOut", on: v === "out" })}
        options={[{ value: "out", label: "It replaces this part and keeps the rest" }, { value: "all", label: "The path is all or nothing" }]} />
      <div className="dcp-nums">
        <label><span>New services in a year</span><input type="number" min={0} value={s.services} onChange={(e) => dispatch({ type: "number", key: "services", value: e.target.valueAsNumber })} /></label>
        <label><span>Of these, with a special need</span><input type="number" min={0} value={s.special} onChange={(e) => dispatch({ type: "number", key: "special", value: e.target.valueAsNumber })} /></label>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your platform</span>
        <p>First release after <b>{days(total)} days</b>, before it was {days(before)}. Waiting is <b>{total ? Math.round((wait / total) * 100) : 0}%</b> of it. A team with a special need takes <b>{days(specialHours(s))} days</b>.</p>
        {s.built.length > 0 && <p>You build for <b>{weeks(s)} {weeks(s) === 1 ? "week" : "weeks"}</b>, which is {spent} hours, and all new services of a year save <b>{n(saved)} hours</b>. {saved > spent ? "It pays for itself within the year, without counting the care it needs." : "It does not pay for itself in the first year. Fewer or smaller things, or more services, change that."}</p>}
        <p className="pg-takeaway">{!s.wayOut ? "Without a way out, the special team starts from zero. Let it replace one part, and it keeps the others." : s.built.length === 0 ? "Look at the longest bar, and at its colour. Work can be made faster, and waiting can be removed." : isBest ? "This is the shortest way that three things can give. Now ask the teams what annoys them next." : s.built.includes("portal") ? "A portal shows the way to a ticket. It does not make the ticket shorter." : "Go for the longest wait that is left. It is worth more than a nicer tool."}</p>
      </div>
      <PgSources links={[{ title: "platform engineering, and how it fails", href: "https://dora.dev/capabilities/platform-engineering/" }, { title: "platforms as products", href: "https://tag-app-delivery.cncf.io/whitepapers/platforms/" }]} />
      <style>{`
        .dcp-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
        .dcp-steps li { display: grid; gap: 2px 10px; grid-template-columns: minmax(120px, 1fr) minmax(130px, 2fr); align-items: center; font-size: .86rem; }
        .dcp-steps small { grid-column: 2; color: var(--muted); font-size: .74rem; }
        .dcp-bar { display: flex; height: 14px; background: var(--bg); border: 1px solid var(--line); }
        .dcp-steps i, .dcp-key i { display: block; }
        .dcp-bar .work, .dcp-key .work { background: var(--accent); }
        .dcp-bar .wait, .dcp-key .wait { background: var(--pain); opacity: .75; }
        .dcp-key { display: inline-flex; gap: 6px; align-items: center; font-size: .8rem; }
        .dcp-key i { width: 12px; height: 12px; }
        .dcp-edit { display: flex; gap: 8px; }
        .dcp-edit label { display: flex; gap: 4px; align-items: center; font-size: .78rem; min-width: 0; }
        .dcp-edit input { width: 58px; }
        .dcp-edit input, .dcp-nums input { font: inherit; font-family: var(--f-code); padding: 3px 6px; border: 1px solid var(--line); background: var(--surface); color: inherit; }
        .dcp-things { display: grid; gap: 6px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); }
        .dcp-things button { text-align: left; display: grid; gap: 2px; align-content: start; border: 1px solid var(--line); background: var(--surface); padding: 7px 10px; font-size: .84rem; }
        .dcp-things button[aria-pressed="true"] { border-color: var(--good); border-left-width: 4px; }
        .dcp-things small { color: var(--muted); font-size: .74rem; }
        .dcp-nums { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); }
        .dcp-nums label { display: grid; gap: 3px; font-size: .82rem; }
        .dcp-nums input { width: 100%; }
      `}</style>
    </PgFrame>
  );
}
