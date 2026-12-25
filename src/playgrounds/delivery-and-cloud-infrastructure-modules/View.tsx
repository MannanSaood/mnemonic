"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHANGES, RES, STATES, goal, init, links, riskyRuns, run, states, step, type Preset } from "./model";

type Guess = "one" | "net" | "all";
const time = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}`);
const TEAM = { network: "network team", data: "data team", app: "app team" };

export default function InfrastructureModulesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const c = CHANGES.find((x) => x.id === s.change), r = c ? run(s.border, c, s.each) : null;
  const n = states(s.border), l = links(s.border), risky = riskyRuns(s.border);
  return (
    <PgFrame title="Who shares a state?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="All twelve resources share one state. You change one DNS record. Which resources are part of this run?"
        options={[{ value: "one", label: "Only the record" }, { value: "net", label: "The network ones" }, { value: "all", label: "All twelve" }]}
        value={guess} onChange={setGuess} revealed={s.seenOne} answer="all"
        explain="The run compares everything in the state. If somebody left an unfinished change to a database in the code, this DNS edit carries it out."
      />
      <div className="pg-card">
        <span className="label">1. Draw the borders</span>
        <PgChoice<Preset | ""> label="A split to start from" value={s.preset ?? ""} onChange={(v) => v && dispatch({ type: "preset", value: v })}
          options={[{ value: "one", label: "All in one state" }, { value: "pace", label: "By pace of change" }, { value: "each", label: "One state each" }]} />
        <div className="dim-res">
          {RES.map((x) => (
            <div key={x.id} className={(r ? (r.inReach.includes(x) ? (x.id === c!.touches ? "touch" : x.precious ? "danger" : "reach") : "out") : "")}>
              <span><b>{x.name}</b>{x.precious && <em> holds data</em>}</span>
              <span className="dim-pick" role="group" aria-label={`State of ${x.name}`}>
                {STATES.map((t) => <button key={t} aria-pressed={s.border[x.id] === t} onClick={() => dispatch({ type: "move", id: x.id, to: t })}>{t}</button>)}
              </span>
            </div>
          ))}
        </div>
        <label className="dim-each">Seconds to read one resource <input type="number" min={1} max={60} value={s.each} onChange={(e) => dispatch({ type: "each", value: Number(e.target.value) })} /></label>
      </div>
      <div className="pg-card">
        <span className="label">2. Make a change</span>
        <div className="pg-actions">{CHANGES.map((x) => <PgButton key={x.id} primary={s.change === x.id} onClick={() => dispatch({ type: "change", id: x.id })}>{x.name}</PgButton>)}</div>
        {r && c ? (
          <p className="pg-note" aria-live="polite">This happens {c.often}. The run reads <b>{r.inReach.length}</b> of 12 resources in <b>{time(r.seconds)}</b>. In reach: <b>{r.precious}</b> that hold data. {r.waiting.length ? <>The state is locked, so the {r.waiting.map((t) => TEAM[t]).join(" and the ")} cannot apply meanwhile.</> : "No other team has to wait."}</p>
        ) : <p className="pg-note">The resources in reach light up above.</p>}
      </div>
      <dl className="pg-stats">
        <div><dt>States</dt><dd>{n}</dd></div>
        <div className={l > 5 ? "bad" : ""}><dt>Links by hand</dt><dd>{l}</dd></div>
        <div className={risky ? "bad" : ""}><dt>Runs a year near the data</dt><dd>{risky}</dd></div>
        <div className={goal(s.border) ? "" : "bad"}><dt>Goal</dt><dd>{goal(s.border) ? "reached" : "not yet"}</dd></div>
      </dl>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your borders</span>
        <p>With <b>{n}</b> {n === 1 ? "state" : "states"}, <b>{risky}</b> runs a year have your databases and files in reach without any need, and <b>{l}</b> values cross a border.</p>
        <p className="pg-takeaway">{risky ? "Something that changes often shares a state with something you cannot make again. Find it and separate them." : l > 5 ? "The data is safe. The price is in the links: each is a value you pass on, and an order that no plan checks for you." : "What changes daily cannot reach what must never be lost, and few values cross a border. More states would add links and no safety."}</p>
      </div>
      <p className="pg-note">Goal: no weekly or daily run near the data, and at most five links. The number of changes in a year is an example.</p>
      <PgSources links={[{ title: "Terraform's style guide", href: "https://developer.hashicorp.com/terraform/language/style" }, { title: "Terraform's advice on writing modules", href: "https://developer.hashicorp.com/terraform/language/modules/develop" }]} />
      <style>{`
        .dim-res { display: grid; gap: 5px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
        .dim-res > div { display: flex; justify-content: space-between; align-items: center; gap: 8px; border: 1px solid var(--line); border-left-width: 4px; background: var(--surface); padding: 4px 8px; font-size: .86rem; }
        .dim-res em { font-style: normal; font-size: .74rem; color: var(--ink-2); }
        .dim-res .reach { border-color: var(--accent); }
        .dim-res .touch { border-color: var(--accent); background: var(--hl); }
        .dim-res .danger { border-color: var(--pain); background: var(--pain-bg); }
        .dim-res .out { opacity: .6; }
        .dim-pick { display: inline-flex; gap: 2px; flex: none; }
        .dim-pick button { border: 1px solid var(--line); background: var(--bg); min-width: 26px; padding: 2px 6px; font-family: var(--f-code); font-size: .74rem; }
        .dim-pick button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .dim-each { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: .9rem; }
        .dim-each input { width: 64px; padding: 3px 6px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
        @media (max-width: 480px) { .pg-stats:has(+ .pg-result) { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      `}</style>
    </PgFrame>
  );
}
