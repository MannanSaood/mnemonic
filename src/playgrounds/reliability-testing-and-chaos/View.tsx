"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, EXPECT, FAULTS, LENGTH, SHARES,
  canFix, challengeDone, fault, init, num, pct, score, step, takeaway,
  type FaultId, type Run, type Stop,
} from "./model";

const STOP_NAME: Record<Stop, string> = { auto: "By itself, after 1 bad minute", watch: "Someone watches, about 5 min", none: "No stop, runs 10 min" };

function Group({ name, value }: { name: string; value: number }) {
  const ok = value >= EXPECT;
  return (
    <div className={"tac-group" + (ok ? "" : " bad")}>
      <span>{name}</span>
      <span className="tac-bar" aria-hidden="true"><i style={{ width: `${value * 100}%` }} /></span>
      <b>{pct(value)}</b>
    </div>
  );
}

function RunCard({ r, n }: { r: Run; n: number }) {
  const f = fault(r.fault);
  return (
    <li className={"tac-run " + r.learned}>
      <p className="tac-head"><b>{n}. {f.name}{r.fixed ? ", after the repair" : ""}</b><span>{r.share}% · {r.held ? `held for ${LENGTH} min` : `went badly, stopped after ${r.minutes} min`}</span></p>
      <Group name={r.share === 100 ? "Everyone" : `${r.share}% with the fault`} value={r.test} />
      {r.share < 100 && <Group name="Everyone else" value={r.rest} />}
      <p>{r.held ? f.held : f.found} {r.lost > 0 && <b>{num(r.lost)} checkouts failed because of it.</b>}</p>
    </li>
  );
}

export default function ChaosPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const f = fault(st.choice), sum = score(st), last = st.runs[st.runs.length - 1];
  const isFixed = st.fixed.includes(st.choice);

  return (
    <PgFrame title="Break one thing on purpose" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Checkout has one card gateway, and the team has written down that checkout fails without it. You switch the gateway off for 1% of checkouts. What do you learn about the system?"
        options={[{ value: "nothing", label: "Nothing new" }, { value: "much", label: "How much it matters" }, { value: "second", label: "That a second one would help" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.runs.length > 0} answer="nothing"
        explain="Nothing new. The result was written down before you started, and customers pay for it all the same. An experiment is worth running when you expect things to stay normal and might be wrong."
      />

      <div className="pg-card">
        <span className="label">Plan an experiment</span>
        <div className="tac-ctl">
          <div><span className="tac-k">Break one thing</span>
            <PgChoice<FaultId> label="Fault" value={st.choice} onChange={(id) => dispatch({ type: "fault", id })} options={FAULTS.map((x) => ({ value: x.id, label: x.name }))} /></div>
          <p className="tac-belief"><span className="tac-k">What the team expects</span>{isFixed ? "Checkout stays normal, now that the weakness is repaired." : f.belief}</p>
          <div><span className="tac-k">For this share of checkouts</span>
            <PgChoice<string> label="Share of checkouts" value={String(st.share)} onChange={(v) => dispatch({ type: "share", value: Number(v) })} options={SHARES.map((s) => ({ value: String(s), label: `${s}%` }))} /></div>
          <div><span className="tac-k">Stops when fewer than {EXPECT * 100}% succeed</span>
            <PgChoice<Stop> label="Stop condition" value={st.stop} onChange={(value) => dispatch({ type: "stop", value })} options={(Object.keys(STOP_NAME) as Stop[]).map((s) => ({ value: s, label: STOP_NAME[s] }))} /></div>
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the experiment</PgButton>
          {canFix(st) && <PgButton onClick={() => dispatch({ type: "fix" })}>{f.known ? "Fix first: " : "Repair: "}{f.fix.charAt(0).toLowerCase() + f.fix.slice(1)}</PgButton>}
        </div>
      </div>

      {last && (
        <>
          <div className="pg-card">
            <span className="label">Notebook, newest first. Checkouts that succeeded</span>
            <ol className="tac-list" aria-live="polite">{st.runs.map((r, i) => <RunCard key={i} r={r} n={i + 1} />).reverse()}</ol>
          </div>
          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="tac-ch">{CHALLENGES.map((c) => { const d = challengeDone(st, c.id); return <li key={c.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{c.text}</li>; })}</ol>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">What your experiments bought</span>
            <p>{st.runs.length} {st.runs.length === 1 ? "run" : "runs"}, {sum.found} of 2 hidden weaknesses found, {num(sum.lost)} failed checkouts. The same runs on everyone with nobody to stop them would have failed {num(sum.reckless)}.</p>
            <p className="pg-takeaway">{takeaway(st)}</p>
            <p className="pg-note">6,000 checkouts a minute, of which 0.2% fail on any day. An experiment that goes well runs for 10 minutes. The numbers of failed checkouts are averages.</p>
          </div>
        </>
      )}
      <PgSources links={[
        { title: "Principles of Chaos Engineering", href: "https://principlesofchaos.org/" },
        { title: "a paper on automated chaos experiments in production", href: "https://arxiv.org/abs/1905.04648" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tac-ctl { display: grid; gap: 9px; }
.tac-ctl > div { display: grid; gap: 3px; justify-items: start; }
.tac-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.tac-belief { margin: 0; display: grid; gap: 2px; border-left: 3px solid var(--accent); padding-left: 10px; font-size: .96rem; }
.tac-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; max-height: 420px; overflow: auto; }
.tac-run { border-left: 3px solid var(--good); padding: 3px 0 3px 10px; display: grid; gap: 4px; min-width: 0; }
.tac-run.weakness { border-left-color: var(--accent); }
.tac-run.nothing { border-left-color: var(--pain); }
.tac-run p { margin: 0; font-size: .93rem; }
.tac-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 1px 10px; }
.tac-head span { color: var(--ink-2); font-size: .86rem; }
.tac-group { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) 3.6em; gap: 8px; align-items: center; font-size: .84rem; }
.tac-group b { font-family: var(--f-code); font-size: .78rem; text-align: right; font-variant-numeric: tabular-nums; }
.tac-bar { height: 10px; border: 1px solid var(--line); background: var(--surface); }
.tac-bar i { display: block; height: 100%; background: var(--good); }
.tac-group.bad .tac-bar i { background: var(--pain); }
.tac-group.bad b { color: var(--pain); }
.tac-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.tac-ch li.done { color: var(--good); }
`;
