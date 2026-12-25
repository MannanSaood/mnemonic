"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, MAX_MEMBERS, REGIONS, RTT, challengeDone, init, majority, outcome, size, step, survivesAny } from "./model";

const ms = (n: number | null) => (n === null ? "" : `${n} ms`);

export default function ConsensusPlacementPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const n = size(s.layout), now = outcome(s.layout, s.down), usual = outcome(s.layout, null), any = survivesAny(s.layout);
  const used = s.layout.filter((k) => k > 0).length;
  const worst = REGIONS.map((_, r) => outcome(s.layout, r));
  return (
    <PgFrame title="Where the members live" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The shard map is kept by five members: three in Frankfurt and two in Dublin. Frankfurt loses power. Dublin is healthy. Can customers still be moved?"
        options={[{ value: "yes", label: "Yes, Dublin takes over" }, { value: "no", label: "No, writes stop" }, { value: "slow", label: "Yes, but slowly" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.started} answer="no"
        explain="Writes stop. A change needs three of the five members, dead ones included. Dublin has two, and it cannot know whether Frankfurt is dead or just out of reach." />
      <div className="cst-map">
        {REGIONS.map((name, r) => {
          const down = s.down === r;
          return (
            <div key={name} className={"cst-region" + (down ? " down" : "")}>
              <p className="cst-name"><b>{name}</b><span>{r === 0 ? "" : `${RTT[0][r]} ms from Frankfurt`}</span></p>
              <div className="cst-members" role="img" aria-label={`${s.layout[r]} members in ${name}${down ? ", all down" : ""}`}>
                {Array.from({ length: s.layout[r] }, (_, i) => <i key={i} className={down ? "off" : now.leader === r && i === 0 ? "lead" : ""}>{down ? "×" : now.leader === r && i === 0 ? "L" : ""}</i>)}
                {s.layout[r] === 0 && <span className="pg-note">no member</span>}
              </div>
              <div className="pg-actions">
                <PgButton onClick={() => dispatch({ type: "remove", region: r })} disabled={s.layout[r] === 0 || n === 1} title={`Remove a member from ${name}`}>− 1</PgButton>
                <PgButton onClick={() => dispatch({ type: "add", region: r })} disabled={n >= MAX_MEMBERS || s.layout[r] >= 5} title={`Add a member in ${name}`}>+ 1</PgButton>
                <PgButton primary={!s.started && r === 0} onClick={() => dispatch({ type: "down", region: down ? null : r })}>{down ? "Bring back" : `Lose ${name}`}</PgButton>
              </div>
            </div>
          );
        })}
      </div>
      <p className={"cst-now" + (now.writes ? " ok" : " no")} aria-live="polite">
        {now.writes
          ? <><b>Writes work.</b> {now.alive} of {n} members are up, {now.need} are needed. The leader is in {REGIONS[now.leader!]}, and a write waits {ms(now.ms)}.</>
          : <><b>Writes stop.</b> {now.alive} of {n} members are up, and {now.need} are needed.</>}
      </p>
      {s.started && <>
        <div className="pg-card">
          <span className="label">This layout, {s.layout.join(" + ")}, if one region is lost</span>
          <table className="cst-table">
            <thead><tr><th>Lost</th><th>Left</th><th>Writes</th></tr></thead>
            <tbody>
              <tr><td>none</td><td>{n} of {n}</td><td className="ok">{ms(usual.ms)}</td></tr>
              {worst.map((o, r) => <tr key={r}><td>{REGIONS[r]}</td><td>{o.alive} of {n}</td><td className={o.writes ? "ok" : "no"}>{o.writes ? ms(o.ms) : "stop"}</td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="pg-card"><span className="label">Challenges</span>
          <ol className="cst-ch">{CHALLENGES.map((c) => { const ok = challengeDone(s, c.id); return <li key={c.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{c.text}</li>; })}</ol></div>
        <div className="pg-result">
          <span className="label">What your {n} members can take</span>
          <p>They need {majority(n)} to agree. {any ? `Any one region can be lost. A normal write waits ${ms(usual.ms)}, and in the worst case ${Math.max(...worst.map((o) => o.ms!))} ms.` : `The loss of ${REGIONS.filter((_, r) => !worst[r].writes).join(" or ")} stops all writes.`}</p>
          <p className="pg-takeaway">{any
            ? "Surviving a region means that a majority is left without it. The distance to that majority is what every write pays."
            : used < 3 ? "With two regions, one of them always holds at least half of the members. No split helps. You need a third place, even if only one member runs there."
            : "One region holds too many members. Spread them so that no region has half."}</p>
        </div>
      </>}
      <PgSources links={[{ title: "the SRE book on managing critical state", href: "https://sre.google/sre-book/managing-critical-state/" }, { title: "The Secret Lives of Data on Raft", href: "https://thesecretlivesofdata.com/raft/" }]} />
    </PgFrame>
  );
}

const CSS = `
.cst-map { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 10px; }
.cst-region { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; }
.cst-region.down { border-color: var(--pain); background: var(--pain-bg); }
.cst-name { margin: 0; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; } .cst-name span { font-size: .8rem; color: var(--ink-2); }
.cst-members { display: flex; flex-wrap: wrap; gap: 6px; min-height: 26px; align-items: center; }
.cst-members i { width: 26px; height: 26px; display: grid; place-items: center; font-style: normal; font-family: var(--f-code); font-size: .8rem; border: 1px solid var(--accent); background: var(--surface); }
.cst-members i.lead { background: var(--accent); color: var(--accent-ink); } .cst-members i.off { border-color: var(--pain); color: var(--pain); }
.cst-now { margin: 0; padding: 8px 12px; border-left: 3px solid var(--good); background: var(--bg); } .cst-now.no { border-color: var(--pain); background: var(--pain-bg); }
.cst-table { width: 100%; border-collapse: collapse; font-size: .92rem; } .cst-table th, .cst-table td { text-align: left; padding: 4px 8px 4px 0; border-bottom: 1px solid var(--line); }
.cst-table .ok { color: var(--good); font-weight: 600; } .cst-table .no { color: var(--pain); font-weight: 600; }
.cst-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .cst-ch li.done { color: var(--good); }
`;
