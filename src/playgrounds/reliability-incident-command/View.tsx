"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CLASH, FAILED_PER_MIN, HORIZON, PEOPLE, PRESETS, ROLE_NAME,
  canRun, describe, init, step,
  type Kind, type Plan, type Role, type Run, type Slot,
} from "./model";

const n = (k: number) => k.toLocaleString("en");
const LEGEND: [Kind, string][] = [["check", "Checking something new"], ["repeat", "Repeating a check"], ["interrupted", "Answering questions"], ["change", "Making the change"], ["clash", "Undoing clashing changes"], ["command", "Command"], ["comms", "Updates"], ["wait", "Standing by"]];

/** Join neighbouring minutes of the same activity into one block. */
function blocks(slots: Slot[]) {
  const out: { from: number; to: number; slot: Slot }[] = [];
  slots.forEach((s, t) => {
    const last = out[out.length - 1];
    if (last && last.slot.kind === s.kind && last.slot.what === s.what) last.to = t + 1;
    else out.push({ from: t, to: t + 1, slot: s });
  });
  return out;
}

function Lanes({ run }: { run: Run }) {
  const end = run.mitigated ?? HORIZON;
  const span = Math.max(75, end);
  const pc = (t: number) => `${(t / span) * 100}%`;
  const ticks = [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150].filter((t) => t <= span && (span <= 90 || t % 30 === 0));
  return (
    <div className="ic-lanes">
      {run.lanes.map((l) => (
        <div key={l.person} className="ic-lane" role="img" aria-label={`${l.person}, ${ROLE_NAME[l.role]}: ${blocks(l.slots).map((b) => `${b.slot.what}, minute ${b.from} to ${b.to}`).join("; ")}.`}>
          <span className="ic-who"><b>{l.person}</b> {l.role === "debug" ? "" : ROLE_NAME[l.role]}</span>
          <span className="ic-bar">
            {blocks(l.slots).map((b) => (
              <i key={b.from} className={b.slot.kind} style={{ left: pc(b.from), width: pc(b.to - b.from) }} title={`${b.slot.what} (minute ${b.from} to ${b.to})`}>
                {(b.slot.kind === "check" || b.slot.kind === "repeat") && (b.to - b.from) / span > 0.08 ? b.slot.what.split(": ")[1] : ""}
              </i>
            ))}
          </span>
        </div>
      ))}
      <div className="ic-lane"><span className="ic-who">Customers</span>
        <span className="ic-bar cust">
          <i className="down" style={{ left: 0, width: pc(end) }}>payments failing</i>
          {run.updates.map((t) => <em key={t} style={{ left: pc(t) }} title={`Customers were updated at minute ${t}`} />)}
        </span>
      </div>
      <div className="ic-lane" aria-hidden="true"><span /><span className="ic-axis">{ticks.map((t) => <span key={t} style={{ left: pc(t) }}>{t}</span>)}</span></div>
    </div>
  );
}

function why(run: Run): string {
  const c = run.config, has = (r: Role) => c.roles.includes(r);
  const on = c.roles.filter((r) => r !== "off").length;
  if (c.plan === "cause" && run.found !== null)
    return `The guilty deploy was known at minute ${run.found}. Payments kept failing while someone looked for the bug inside it. Rolling back would have stopped the damage in 5 minutes and left the bug for the morning.`;
  if (has("command") && c.commanderDebugs) return "The commander disappeared into a graph for the first 12 minutes, so nobody handed out work and the others repeated each other's checks. Coordinating is a full job.";
  if (has("command") && has("ops") && has("comms")) return "Everyone checked something different, one person changed production, and customers heard from someone whose only job was to tell them. Then the rollback stopped the damage before anybody knew what the bug was.";
  if (has("command") && has("ops")) return run.updates.length ? "The work was split well, but the commander got to customers late. Give communication to someone." : "Fast, but silent. The commander was busy coordinating and customers heard nothing. A communications lead does not shorten the outage; it changes what customers live through.";
  if (has("command")) return "The checks were split, so the culprit turned up fast. Then the commander had to stop and find someone to make the change. Name that person at the start.";
  if (on === 1) return "One person, one list, no repeats and no clashes, but constant interruptions. Compare this with five people without roles.";
  if (has("ops")) return "One person owned the changes, so nothing clashed. But without a commander everyone still walked the same list together, and nobody told customers.";
  if (has("comms")) return `Customers were told, and the engineers were left in peace. They still repeated each other's checks, and two of them changed production at once, which cost ${CLASH} minutes.`;
  return `Everyone opened the same graph first, then the next one, together. When the culprit was found, two people changed production at once and spent ${CLASH} minutes undoing it. Nobody told customers, because everybody assumed somebody else had.`;
}

export default function IncidentCommandPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config;
  const latest = st.runs[0];
  const run = latest?.run;
  const slowest = Math.max(...st.runs.map((r) => r.run.mitigated ?? HORIZON), 0);
  const fastest = Math.min(...st.runs.map((r) => r.run.mitigated ?? HORIZON), Infinity);
  return (
    <PgFrame title="Card payments are failing" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Ana can fix this outage alone in about an hour. Four colleagues join, and nobody assigns roles. How long does it take now?"
        options={[{ value: "fast", label: "About 15 minutes" }, { value: "half", label: "About half an hour" }, { value: "slow", label: "Longer than Ana alone" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.runs.length > 0} answer="slow"
        explain="Longer: 72 minutes against 57 for Ana alone. Without assignments all five look at the same things in the same order, so they learn no more than one person would. Then two of them change production at the same time."
      />

      <div className="pg-card">
        <span className="label">Who does what?</span>
        <div className="pg-actions">{PRESETS.map((p) => <PgButton key={p.id} onClick={() => dispatch({ type: "preset", id: p.id })}>{p.label}</PgButton>)}</div>
        <div className="ic-people">
          {PEOPLE.map((p, i) => (
            <label key={p}><span>{p}</span>
              <select value={c.roles[i]} onChange={(e) => dispatch({ type: "role", person: i, role: e.target.value as Role })}>
                {(Object.keys(ROLE_NAME) as Role[]).map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="ic-ctl">
          <span className="ic-k">When the culprit is known</span>
          <PgChoice<Plan> label="When the culprit is known" value={c.plan} onChange={(v) => dispatch({ type: "plan", plan: v })} options={[{ value: "mitigate", label: "Roll back first" }, { value: "cause", label: "Find the bug first" }]} />
          <span className="ic-k bad">Break it: commander</span>
          <PgChoice<string> label="Does the commander debug too?" value={c.commanderDebugs ? "yes" : "no"} onChange={(v) => dispatch({ type: "commanderDebugs", on: v === "yes" })} options={[{ value: "no", label: "Only coordinates" }, { value: "yes", label: "Debugs too" }]} />
        </div>
        <div className="pg-actions"><PgButton primary disabled={!canRun(c)} onClick={() => dispatch({ type: "run" })}>Run the incident</PgButton></div>
        {!canRun(c) && <p className="pg-note">Nobody is left to work on the problem. Give someone operations or no role.</p>}
        <p className="pg-note">Our assumptions: four places to look, 10 to 12 minutes each, and the 14:02 deploy is the culprit. People without an assignment start with the most obvious graph. {FAILED_PER_MIN} payments fail every minute.</p>
      </div>

      {run && (
        <>
          <div className="pg-card">
            <span className="label">Run {latest.id} · {describe(run.config)}{st.dirty ? " · press Run to try your new setup" : ""}</span>
            <Lanes run={run} />
            <span className="ic-legend">{LEGEND.map(([k, t]) => <span key={k}><i className={k} />{t}</span>)}<span><i className="upd" />Customers told</span></span>
            <dl className="pg-stats">
              <div className={(run.mitigated ?? HORIZON) > 40 ? "bad" : ""}><dt>Payments work again</dt><dd>{run.mitigated === null ? `not in ${HORIZON} min` : `${run.mitigated} min`}</dd></div>
              <div><dt>Payments failed</dt><dd>{n(run.failed)}</dd></div>
              <div className={run.updates.length ? "" : "bad"}><dt>Customers first told</dt><dd>{run.updates.length ? `${run.updates[0]} min` : "never"}</dd></div>
              <div className={run.repeated ? "bad" : ""}><dt>Repeated work</dt><dd>{run.repeated} min</dd></div>
            </dl>
          </div>

          {st.runs.length > 1 && (
            <div className="pg-card">
              <span className="label">Your runs · minutes until payments worked</span>
              <ul className="ic-runs">
                {st.runs.map(({ id, run: r }) => { const m = r.mitigated ?? HORIZON; return (
                  <li key={id}><span>{id}. {describe(r.config)}</span><span className="ic-rb"><i style={{ width: `${(m / slowest) * 100}%` }} className={m === fastest ? "best" : ""} /></span><b>{m}</b></li>
                ); })}
              </ul>
            </div>
          )}

          <div className="pg-result" aria-live="polite">
            <span className="label">What this incident cost</span>
            <p>With {describe(run.config)}, payments failed for {run.mitigated ?? HORIZON} minutes: {n(run.failed)} payments, {run.repeated} minutes of repeated checks, and {run.updates.length === 0 ? "no word to customers" : `${run.updates.length} update${run.updates.length > 1 ? "s" : ""} to customers`}.{st.runs.length > 1 && slowest > fastest ? ` Between your best and worst run lie ${slowest - fastest} minutes, and ${n((slowest - fastest) * FAILED_PER_MIN)} payments.` : ""}</p>
            <p className="pg-takeaway">{why(run)}</p>
          </div>
        </>
      )}

      <PgSources links={[
        { title: "the SRE book's chapter on managing incidents", href: "https://sre.google/sre-book/managing-incidents/" },
        { title: "PagerDuty's incident response guide", href: "https://docs.pagerduty.com/ops-guides/incident-response-guide/different-roles" },
        { title: "the Wheel of Misfortune on-call game", href: "https://github.com/dastergon/wheel-of-misfortune" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ic-people { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.ic-people label { display: grid; gap: 3px; font-size: .9rem; font-weight: 600; min-width: 0; }
.ic-people select { width: 100%; min-width: 0; font: inherit; font-weight: 400; font-size: .84rem; padding: 5px 4px; border: 1px solid var(--line); border-radius: 0; background: var(--surface); color: var(--ink); }
.ic-ctl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.ic-ctl .pg-choice { justify-self: start; }
.ic-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.ic-k.bad { color: var(--pain); }
.ic-lanes { display: grid; gap: 4px; }
.ic-lane { display: grid; grid-template-columns: 9.5em minmax(0, 1fr); gap: 8px; align-items: center; }
.ic-who { font-size: .82rem; color: var(--ink-2); overflow-wrap: anywhere; } .ic-who b { color: var(--ink); }
.ic-bar { position: relative; height: 24px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.ic-bar i { position: absolute; top: 0; bottom: 0; font-style: normal; font-family: var(--f-code); font-size: .6rem; line-height: 22px; padding-left: 3px; overflow: hidden; white-space: nowrap; box-shadow: inset -1px 0 0 var(--surface); }
.ic-bar .check, .ic-legend .check { background: var(--accent); color: var(--accent-ink); }
.ic-bar .repeat, .ic-legend .repeat { background: var(--pain-bg); color: var(--pain); }
.ic-bar .interrupted, .ic-legend .interrupted { background: var(--ink-2); }
.ic-bar .change, .ic-legend .change { background: var(--good); }
.ic-bar .bug { background: var(--accent); opacity: .6; }
.ic-bar .clash, .ic-legend .clash { background: var(--pain); }
.ic-bar .command, .ic-legend .command { background: var(--ink); }
.ic-bar .comms, .ic-legend .comms { background: repeating-linear-gradient(90deg, var(--ink) 0 2px, var(--surface-2) 2px 6px); }
.ic-bar .wait, .ic-legend .wait, .ic-bar .join { background: var(--surface-2); }
.ic-bar .down { background: var(--pain-bg); color: var(--pain); }
.ic-bar em { position: absolute; top: 3px; bottom: 3px; width: 8px; margin-left: -4px; background: var(--good); outline: 2px solid var(--surface); }
.ic-axis { position: relative; height: 14px; }
.ic-axis span { position: absolute; font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); }
.ic-legend { display: flex; flex-wrap: wrap; gap: 3px 12px; font-size: .8rem; color: var(--ink-2); }
.ic-legend i { display: inline-block; width: 11px; height: 11px; margin-right: 5px; border: 1px solid var(--line); vertical-align: -1px; }
.ic-legend .upd { background: var(--good); width: 6px; }
.ic-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: .86rem; }
.ic-runs li { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) 2.5em; gap: 8px; align-items: center; }
.ic-rb { height: 12px; background: var(--surface-2); } .ic-rb i { display: block; height: 100%; background: var(--pain); } .ic-rb i.best { background: var(--good); }
.ic-runs b { text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 560px) {
  .ic-people { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ic-ctl { grid-template-columns: 1fr; }
  .ic-lane { grid-template-columns: 5.6em minmax(0, 1fr); gap: 5px; } .ic-who { font-size: .7rem; line-height: 1.2; }
}
`;
