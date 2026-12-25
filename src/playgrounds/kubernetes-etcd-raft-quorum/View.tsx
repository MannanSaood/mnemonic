"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, QUOTA_MB, RATE, alive, challengeDone, commitMs, fullAfter, hasQuorum, health, historyMb, init, majority, step, type Member } from "./model";

const WORD: Record<Member, string> = { up: "quick disk", slow: "slow disk", down: "stopped" };

export default function EtcdPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const c = s.config, n = c.members.length, need = majority(n), up = alive(c), ms = commitMs(c), full = fullAfter(c), h = health(c), mb = historyMb(c);
  const writable = h === "ok" || h === "slow";
  return (
    <PgFrame title="Break the cluster's memory" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A cluster has three etcd members, and two of them die. Your shop runs in this cluster. What do the customers notice in the next minute?"
        options={[{ value: "down", label: "The shop is down" }, { value: "slow", label: "The shop is slow" }, { value: "none", label: "Nothing" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.touched} answer="none"
        explain="Nothing yet. The pods run on their nodes and need no etcd for that. But nothing can change, so a pod on a node that dies now is not replaced." />
      <div className="pg-card">
        <span className="label">etcd members. Press one to change it</span>
        <div className="etq-members">
          {c.members.map((m, i) => <button key={i} className={m} onClick={() => dispatch({ type: "member", index: i })} aria-label={`Member ${i + 1}: ${WORD[m]}. Press to change`}><b>member {i + 1}</b><span>{WORD[m]}</span></button>)}
        </div>
        <div className="pg-actions">
          <PgButton primary={!s.touched} disabled={!hasQuorum(c)} onClick={() => { const live = c.members.map((m, i) => ({ m, i })).filter((x) => x.m !== "down").slice(-(up - need + 1)); for (const x of live) dispatch({ type: "member", index: x.i, to: "down" }); }}>Stop {up - need + 1} {up - need + 1 === 1 ? "member" : "members"}</PgButton>
          <PgButton disabled={c.members.every((m) => m === "up")} onClick={() => c.members.forEach((_, i) => dispatch({ type: "member", index: i, to: "up" }))}>Repair all</PgButton>
        </div>
        <div className="etq-ctl">
          <div><span className="label">Members</span><PgChoice<string> label="Number of members" value={String(n)} onChange={(v) => dispatch({ type: "size", n: v === "3" ? 3 : 5 })} options={[{ value: "3", label: "3" }, { value: "5", label: "5" }]} /></div>
          <div><span className="label">The certificate controller</span><PgChoice<"change" | "check"> label="When the controller writes" value={c.writes} onChange={(writes) => dispatch({ type: "writes", writes })} options={[{ value: "change", label: "Write on a change" }, { value: "check", label: "Write on every check" }]} /></div>
          <label className="etq-box"><input type="checkbox" checked={c.compaction} onChange={() => dispatch({ type: "compaction" })} /> Compact the history every 5 minutes</label>
        </div>
      </div>
      <div className="pg-card" aria-live="polite">
        <div className="etq-two">
          <div className="ok"><span className="label">Customers</span><b>The pods serve requests</b><small>They need only their node.</small></div>
          <div className={writable ? "ok" : "bad"}><span className="label">Everyone who changes something</span>
            <b>{h === "frozen" ? "No change is possible" : h === "full" ? `No change after ${full} minutes` : h === "slow" ? "Changes are slow" : "Changes work"}</b>
            <small>{h === "frozen" ? `${up} of ${n} members are up, and ${need} are needed.` : h === "full" ? `etcd has reached its quota of ${QUOTA_MB.toLocaleString("en")} MB and refuses writes.` : h === "slow" ? "A slow disk is part of every majority." : `${need} quick members are enough.`}</small></div>
        </div>
        <dl className="pg-stats">
          <div className={hasQuorum(c) ? "" : "bad"}><dt>Members up</dt><dd>{up} of {n}</dd></div>
          <div className={h === "slow" || h === "frozen" ? "bad" : ""}><dt>One write takes</dt><dd>{ms === null ? "forever" : `${ms} ms`}</dd></div>
          <div className={c.writes === "check" ? "bad" : ""}><dt>Writes per second</dt><dd>{RATE[c.writes]}</dd></div>
          <div className={h === "full" ? "bad" : ""}><dt>Old versions</dt><dd>{mb < 10 ? mb.toFixed(1) : Math.round(mb).toLocaleString("en")} MB</dd></div>
        </dl>
        <span className="etq-bar" role="img" aria-label={`The history fills ${Math.round((mb / QUOTA_MB) * 100)} percent of the quota.`}><i className={h === "full" ? "full" : ""} style={{ width: `${Math.max(0.5, (mb / QUOTA_MB) * 100)}%` }} /></span>
        <small className="etq-note">Largest size within an hour, compared with a quota of {QUOTA_MB.toLocaleString("en")} MB. Assumed: 2 KB per write, 4 ms for a quick disk and 120 ms for a slow one.</small>
      </div>
      <div className="pg-card"><span className="label">Challenges</span>
        <ol className="etq-ch">{CHALLENGES.map((x) => { const ok = challengeDone(s, x.id); return <li key={x.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{x.text}</li>; })}</ol></div>
      {s.touched && <div className="pg-result" aria-live="polite">
        <span className="label">Your cluster now</span>
        <p>{up} of {n} members are up. A write {ms === null ? "never finishes" : `finishes after ${ms} ms`}, and the controller sends {RATE[c.writes]} per second.</p>
        <p className="pg-takeaway">{h === "frozen" ? "Without a majority, etcd prefers no answer to a wrong one. What runs keeps running, and nothing can be repaired."
          : h === "full" ? `All members are healthy. One controller filled the quota in ${full} minutes, and now nobody can deploy.`
          : h === "slow" ? "A write waits for the slowest member of the fastest majority. Replace a disk, or make sure that a majority is quick."
          : c.writes === "check" ? "It holds, thanks to compaction. 499 of the 500 writes still say nothing new."
          : `${n} members survive ${n - need} ${n - need === 1 ? "failure" : "failures"}. They stay quick as long as only real changes are written.`}</p>
      </div>}
      <PgSources links={[{ title: "the etcd maintenance guide", href: "https://etcd.io/docs/v3.5/op-guide/maintenance/" }, { title: "the etcd page about failures", href: "https://etcd.io/docs/v3.5/op-guide/failures/" }]} />
    </PgFrame>
  );
}

const CSS = `
.etq-members { display: grid; grid-template-columns: repeat(auto-fit, minmax(88px, 1fr)); gap: 6px; }
.etq-members button { display: grid; gap: 2px; padding: 8px 6px; border: 1px solid var(--good); background: var(--good-bg); font-size: .85rem; } .etq-members span { font-size: .78rem; color: var(--ink-2); }
.etq-members .slow { border-color: var(--accent); background: var(--surface); } .etq-members .down { border: 1px dashed var(--pain); background: var(--pain-bg); }
.etq-ctl { display: flex; flex-wrap: wrap; gap: 10px 22px; align-items: end; } .etq-ctl > div { display: grid; gap: 4px; } .etq-box { font-size: .92rem; }
.etq-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 8px; }
.etq-two > div { display: grid; gap: 2px; padding: 8px 12px; border-left: 3px solid var(--good); background: var(--surface); } .etq-two > .bad { border-color: var(--pain); background: var(--pain-bg); } .etq-two small { color: var(--ink-2); }
.etq-bar { display: block; width: 100%; height: 12px; border: 1px solid var(--line); background: var(--surface); } .etq-bar i { display: block; height: 100%; background: var(--accent); } .etq-bar .full { background: var(--pain); }
.etq-note { color: var(--ink-2); font-size: .82rem; }
.etq-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .etq-ch li.done { color: var(--good); }
`;
