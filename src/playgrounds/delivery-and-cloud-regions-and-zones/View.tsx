"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FAULTS, START, init, outcome, price, step, survived, type Backup, type Fault, type Numbers, type State, type Zone } from "./model";

type Guess = "none" | "one" | "two";
const FAULT: Record<Fault, string> = { disk: "The database disk breaks", zone: "Zone A goes away", region: "The whole region goes away", mistake: "Somebody deletes a table by mistake" };
const FIELD: [keyof Numbers, string][] = [
  ["zoneHours", "Hours until a zone is back"], ["regionHours", "Hours until a region is back"], ["restoreHours", "Hours to restore a backup"], ["backupEvery", "Hours between two backups"],
  ["appPrice", "One copy of the app, a month"], ["dbPrice", "One database, a month"], ["backupPrice", "Backup, a month"],
];
const time = (h: number) => (h === Infinity ? "for good" : h < 1 ? `${Math.round(h * 60)} min` : `${h} h`);
const AB = [{ value: "A" as Zone, label: "Zone A" }, { value: "B" as Zone, label: "Zone B" }];

function takeaway(s: State): string {
  const zone = outcome(s.setup, s.numbers, "zone"), mistake = outcome(s.setup, s.numbers, "mistake");
  if (s.fault === "zone" && !survived(zone)) return "Count what is left without the zone, for each part. One part that was left behind takes the others with it.";
  if (s.fault === "mistake" && mistake.lost === Infinity) return "A second copy protects you from broken things. It does not protect you from yourself.";
  if (survived(zone) && mistake.lost !== Infinity) return "You survive a zone because the copies are apart, and a mistake because one copy is old. The provider sells you both. You have to choose them.";
  if (survived(zone)) return "The same number of copies, in two places. Now try a mistake of your own.";
  return "Two copies in one zone are one chance.";
}

export default function RegionsAndZonesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const { setup: u, numbers: n } = s, o = s.fault ? outcome(u, n, s.fault) : null;
  const out = (z: Zone) => s.fault === "region" || (s.fault === "zone" && z === "A");
  const inZone = (z: Zone) => [
    ...(u.app1 === z ? ["App, copy 1"] : []), ...(u.app2 === z ? ["App, copy 2"] : []), ...(z === "A" ? ["Database"] : []),
    ...(u.standby === z ? ["Standby"] : []), ...(z === "A" || u.queue === "both" ? ["Queue"] : []),
  ];
  const extra = price(u, n) - price(START, n);
  return (
    <PgFrame title="What fails together?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="The app has two copies, and the database has a standby. Then zone A fails. In the setup below, how many copies of the app are left?"
        options={[{ value: "none", label: "None" }, { value: "one", label: "One" }, { value: "two", label: "Two" }]}
        value={guess} onChange={setGuess} revealed={s.sawAllInA} answer="none"
        explain="Both copies were in zone A. They protected you from a broken machine, and never from a broken zone."
      />
      <div className="drz-region">
        <span className="label">One region</span>
        {(["A", "B"] as Zone[]).map((z) => (
          <div key={z} className={"drz-zone" + (out(z) ? " out" : "")}>
            <b>Zone {z}{out(z) ? ", away" : ""}</b>
            <div>{inZone(z).map((p) => <span key={p} className={(p === "Database" && s.fault === "disk") || ((p === "Database" || p === "Standby") && s.fault === "mistake") ? "hurt" : ""}>{p}</span>)}{!inZone(z).length && <em>empty</em>}</div>
          </div>
        ))}
        <p className="pg-note">Backup: {u.backup === "none" ? "none" : u.backup === "region" ? "in this region" : "in another region"}</p>
      </div>
      <div className="drz-set">
        <div><span>App, copy 2</span><PgChoice<Zone> label="Zone of the second copy" value={u.app2} options={AB} onChange={(app2) => dispatch({ type: "setup", value: { app2 } })} /></div>
        <div><span>Standby</span><PgChoice<"none" | Zone> label="Standby of the database" value={u.standby} options={[{ value: "none", label: "None" }, ...AB]} onChange={(standby) => dispatch({ type: "setup", value: { standby } })} /></div>
        <div><span>Queue</span><PgChoice<"A" | "both"> label="Queue" value={u.queue} options={[{ value: "A", label: "Zone A" }, { value: "both", label: "Both zones" }]} onChange={(queue) => dispatch({ type: "setup", value: { queue } })} /></div>
        <div><span>Backup</span><PgChoice<Backup> label="Backup" value={u.backup} options={[{ value: "none", label: "None" }, { value: "region", label: "This region" }, { value: "elsewhere", label: "Another region" }]} onChange={(backup) => dispatch({ type: "setup", value: { backup } })} /></div>
      </div>
      <div className="pg-actions">{FAULTS.map((f) => <PgButton key={f} primary={s.fault === f} onClick={() => dispatch({ type: "fail", value: f })}>{FAULT[f]}</PgButton>)}</div>
      {o && <dl className="drz-out" aria-live="polite">
        <div className={survived(o) ? "ok" : "bad"}><dt>Down</dt><dd>{time(o.down)}</dd></div>
        <div className={o.lost ? "bad" : "ok"}><dt>Data lost</dt><dd>{o.lost === 0 ? "none" : o.lost === Infinity ? "all" : `up to ${o.lost} h`}</dd></div>
      </dl>}
      {o && <p className="pg-note" aria-live="polite">{o.why}</p>}
      <details className="pg-card"><summary>Your own hours and prices (the values are examples)</summary>
        <div className="drz-nums">{FIELD.map(([k, label]) => <label key={k}>{label}<input type="number" min={0} value={n[k]} onChange={(e) => dispatch({ type: "number", key: k, value: Number(e.target.value) })} /></label>)}</div>
      </details>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your setup</span>
        <p>It costs <b>{price(u, n)}</b> a month{extra ? <>, <b>{Math.abs(extra)}</b> {extra > 0 ? "more" : "less"} than at the start</> : ", the same as at the start"}. It gets through <b>{FAULTS.filter((f) => survived(outcome(u, n, f))).length} of 4</b> faults with at most a minute of trouble, and all data is lost in <b>{FAULTS.filter((f) => outcome(u, n, f).lost === Infinity).length}</b> of them.</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>
      <PgSources links={[{ title: "the AWS paper on fault isolation boundaries", href: "https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/abstract-and-introduction.html" }, { title: "the shared responsibility model", href: "https://aws.amazon.com/compliance/shared-responsibility-model/" }]} />
      <style>{`
        .drz-region { border: 1px dashed var(--ink-2); padding: 8px 10px; display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
        .drz-region > .label, .drz-region > p { grid-column: 1 / -1; margin: 0; }
        .drz-zone { border: 1px solid var(--accent); background: var(--bg); padding: 8px; display: grid; gap: 6px; align-content: start; min-height: 130px; font-size: .88rem; transition: opacity .2s; }
        .drz-zone > div { display: grid; gap: 4px; }
        .drz-zone span { border: 1px solid var(--line); background: var(--surface); padding: 3px 6px; font-size: .8rem; }
        .drz-zone span.hurt { border-color: var(--pain); color: var(--pain); }
        .drz-zone em { font-style: normal; color: var(--ink-2); font-size: .8rem; }
        .drz-zone.out { border-color: var(--pain); background: var(--pain-bg); }
        .drz-zone.out span { text-decoration: line-through; opacity: .6; }
        .drz-set { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); font-size: .88rem; }
        .drz-set > div { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
        .drz-set > div > span { width: 5.6em; }
        .drz-out { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
        .drz-out div { border-left: 4px solid var(--good); background: var(--bg); padding: 6px 10px; }
        .drz-out div.bad { border-left-color: var(--pain); }
        .drz-out dt { font-size: .8rem; color: var(--ink-2); }
        .drz-out dd { margin: 0; font-size: 1.15rem; font-weight: 600; }
        .drz-nums { display: grid; gap: 6px; margin-top: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); font-size: .86rem; }
        .drz-nums label { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .drz-nums input { width: 80px; padding: 3px 6px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
        @media (prefers-reduced-motion: reduce) { .drz-zone { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
