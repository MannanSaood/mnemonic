"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CADENCE_NAME, DAYS, DEFAULT_SEED, MIGRATION, POLICIES, POLICY_NAME, RISKS, SLOS, WINDOW,
  budgetOf, init, luckOf, simulate, simulateMany, step,
  type Cadence, type Many, type Policy, type Risk, type Run, type Slo, type Spend, type State, type Tool, type Win,
} from "./model";

const W = 600, H = 180, PAD = 32, TOP = 10, BOT = H - 20;
const LOW = -1;
const x = (d: number) => PAD + (d / DAYS) * (W - PAD - 6);
const y = (r: number) => TOP + ((1 - Math.max(LOW, Math.min(1, r))) / (1 - LOW)) * (BOT - TOP);
const pct = (v: number) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : "all");
const mins = (m: number) => (m < 10 ? m.toFixed(1) : Math.round(m).toString());
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const KIND: Record<Spend["kind"], string> = { incident: "Incident", bad: "Bad deploy", migration: "Database migration" };

/** First day after the first freeze on which releases were allowed again. */
function liftDay(r: Run): number | null {
  if (r.firstFreeze === null) return null;
  for (let d = r.firstFreeze + 1; d <= DAYS; d++) if (!r.frozenDay[d]) return d;
  return null;
}

function BurnChart({ st, r, reduced }: { st: State; r: Run; reduced: boolean }) {
  const pts = r.left.map((v, d) => `${x(d)},${y(v)}`).join(" ");
  const end = r.left[DAYS];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="eb-chart" role="img"
      aria-label={`Error budget left over 56 days: lowest ${pct(r.lowest)}, ${pct(end)} at the end. Releases frozen on ${r.frozenDays} days.`}>
      <rect x={PAD} y={y(1)} width={W - PAD - 6} height={y(0) - y(1)} className="eb-band-ok" />
      <rect x={PAD} y={y(0)} width={W - PAD - 6} height={y(LOW) - y(0)} className="eb-band-out" />
      {r.frozenDay.map((f, d) => f && d > 0 ? <rect key={d} x={x(d - 1)} y={TOP} width={x(1) - x(0)} height={BOT - TOP} className="eb-frz" /> : null)}
      {[0, 7, 14, 21, 28, 35, 42, 49, 56].map((d) => <line key={d} x1={x(d)} x2={x(d)} y1={TOP} y2={BOT} className="eb-grid" />)}
      {st.window === "calendar" && <line x1={x(WINDOW)} x2={x(WINDOW)} y1={TOP} y2={BOT} className="eb-reset" />}
      {st.window === "calendar" && <text x={x(WINDOW) + 4} y={TOP + 10} className="eb-tiny">new window: budget resets</text>}
      {st.policy === "reserve" && <line x1={x(0)} x2={x(DAYS)} y1={y(0.25)} y2={y(0.25)} className="eb-thr" />}
      <line x1={x(0)} x2={x(DAYS)} y1={y(0)} y2={y(0)} className="eb-zero" />
      <polyline key={reduced ? "s" : JSON.stringify([st.slo, st.window, st.policy, st.risk, st.seed, st.releases, st.migration])}
        points={pts} className={"eb-line" + (reduced ? "" : " draw")} />
      {r.spends.map((s, i) => (
        <g key={i} className={"eb-mark k-" + s.kind}>
          <circle cx={x(s.day - 0.5)} cy={BOT - 6} r={3.5} />
        </g>
      ))}
      <g className="eb-axis">
        <text x={PAD - 4} y={y(1) + 4} textAnchor="end">100%</text>
        <text x={PAD - 4} y={y(0) + 4} textAnchor="end">0</text>
        <text x={PAD - 4} y={y(LOW)} textAnchor="end">-100%</text>
        {[0, 14, 28, 42, 56].map((d) => <text key={d} x={x(d)} y={H - 5} textAnchor="middle">day {d}</text>)}
      </g>
    </svg>
  );
}

function Calendar({ st, r, onDay }: { st: State; r: Run; onDay: (d: number) => void }) {
  const luck = luckOf(st.seed);
  return (
    <div className="eb-cal" role="group" aria-label={`Eight weeks, Monday first. Click a day to ${st.tool === "release" ? "add or remove a release" : "move the migration there"}.`}>
      {[...WD, ...WD].map((w, i) => <span key={i} className="eb-wd" aria-hidden="true">{w}</span>)}
      {Array.from({ length: DAYS }, (_, i) => i + 1).map((d) => {
        const planned = st.releases.includes(d);
        const frozen = r.frozen.includes(d);
        const badDeploy = r.badDeploys.includes(d);
        const inc = luck.incident[d] > 0;
        const mig = st.migration === d;
        const left = r.left[d];
        const tone = left < 0 ? "out" : left < 0.25 ? "low" : "ok";
        const parts = [
          planned ? (frozen ? "release frozen" : badDeploy ? `bad deploy, ${luck.relSize[d]} bad minutes` : "release shipped") : "",
          mig ? `database migration, ${MIGRATION} bad minutes` : "",
          inc ? `incident, ${luck.incident[d]} bad minutes` : "",
        ].filter(Boolean);
        return (
          <button key={d} className={"eb-day t-" + tone + (r.frozenDay[d] ? " frz" : "")} onClick={() => onDay(d)}
            aria-label={`Day ${d}, ${WD[(d - 1) % 7]}: ${parts.join(", ") || "nothing"}. ${r.frozenDay[d] ? "Releases frozen. " : ""}Budget left at end of day ${pct(left)}.`}>
            <span className="eb-dn">{d}</span>
            <span className="eb-gl" aria-hidden="true">
              {planned && <i className={frozen ? "g-frozen" : badDeploy ? "g-bad" : "g-rel"}>{badDeploy ? "B" : "R"}</i>}
              {mig && <i className="g-mig">M</i>}
              {inc && <i className="g-inc">!</i>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function spendLine(s: Spend, budget: number) {
  const of = budget > 0 ? `${pct(s.share)} of the budget` : "more than the zero budget allows";
  return `Day ${s.day}: ${KIND[s.kind].toLowerCase()}, ${s.minutes} bad minutes, ${of}${s.postmortem ? " · postmortem required (over 20%)" : ""}`;
}

function Result({ st, r, manyOf }: { st: State; r: Run; manyOf: (slo: Slo) => Many }) {
  const many = manyOf(st.slo);
  const at = manyOf;
  const lift = liftDay(r);
  const winName = st.window === "rolling" ? "a rolling 28-day window" : "calendar 4-week windows";
  let take: string;
  if (st.slo === 100) {
    take = "A 100% target has a budget of zero. The background errors every service has spend it on the first day, so a policy freezes every release for good and the SLO is still missed. No service is 100% reliable from its users' side; pick the target they need.";
  } else if (st.policy === "none") {
    take = r.daysOut > 0
      ? `With no policy every release shipped, including ${r.shipped.filter((d) => r.left[d - 1] <= 0).length} into a budget that was already spent, and the window was out of SLO on ${r.daysOut} days. A budget changes nothing until the team has agreed what it makes them do.`
      : "With no policy nothing stopped, and this time the luck held. Try another run or a higher bad-deploy risk: a budget only decides anything when there is a rule attached.";
  } else if (st.slo >= 99.99) {
    take = `The service did not get worse; the target did. ${mins(r.budget)} bad minutes per window is gone after a single bad deploy or incident, and the policy then freezes releases until it leaves the window. A target that keeps you frozen is too tight for what users need, and loosening it is what the policy should lead to.`;
  } else if (st.window === "calendar" && r.firstFreeze !== null) {
    const roll = simulate(st, { ...st, window: "rolling" }, luckOf(st.seed));
    take = roll.frozenDays > r.frozenDays
      ? `The calendar window forgot every failure on day ${WINDOW + 1}, so releases were frozen on ${r.frozenDays} days; the rolling window freezes them on ${roll.frozenDays}. Users do not reset at the start of a window, which is why the workbook suggests a rolling window for decisions and calendar periods for reports.`
      : `Here both windows froze releases on the same days. Move a big failure late into the first four weeks to see the calendar window forget it on day ${WINDOW + 1}.`;
  } else if (r.firstFreeze !== null) {
    take = `The budget ran low on day ${r.firstFreeze - 1}, so the policy froze ${r.frozen.length} release${r.frozen.length === 1 ? "" : "s"} without a meeting${lift ? `, and lifted on day ${lift} when old failures left the ${st.window === "rolling" ? "28-day window" : "window"}` : ""}. Under the same plan, a 99.99% target freezes ${Math.round(at(99.99).avgFrozenDays)} days on average; 99.9% freezes ${Math.round(at(99.9).avgFrozenDays)}.`;
  } else {
    take = `The plan fits with ${pct(r.left[DAYS])} of the budget left at the end. Unspent budget is not a prize: it is room to ship more often or to take a planned risk. Try Every weekday and see where the budget stops you.`;
  }
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your plan cost</span>
      <p>
        You planned {st.releases.length} release{st.releases.length === 1 ? "" : "s"}{st.migration ? ` and a migration on day ${st.migration}` : ""}, at {st.slo}% over {winName}, with {POLICY_NAME[st.policy].toLowerCase()}. In run #{st.seed}, {r.shipped.length} shipped and {r.frozen.length} {r.frozen.length === 1 ? "was" : "were"} frozen; the budget fell to {pct(r.lowest)} and the SLO was missed on {r.daysOut} of {DAYS} days.
        {" "}Across {many.runs} runs of luck, the budget was overspent in {many.missed} and an average of {many.avgShipped.toFixed(1)} releases shipped.
      </p>
      <p className="pg-takeaway">{take}</p>
    </div>
  );
}

export default function ErrorBudgetsPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const { slo, window, policy, risk, seed, releases, migration } = st;
  const rows = useMemo(() => {
    const plan = { releases, migration };
    return SLOS.map((s) => ({
      slo: s,
      one: simulate(plan, { slo: s, window, policy, risk }, luckOf(seed)),
      many: simulateMany(plan, { slo: s, window, policy, risk }),
    }));
  }, [window, policy, risk, seed, releases, migration]);
  const r = rows.find((row) => row.slo === slo)!.one;
  const manyOf = (s: Slo) => rows.find((row) => row.slo === s)!.many;
  const today = r.frozenDay[DAYS];

  return (
    <PgFrame title="Eight weeks of releases against an error budget" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The payments API runs at 99.9% over a rolling 28 days. Someone proposes 99.99%: same service, same plan, same incidents, just a higher bar. On how many of the 56 days will feature releases be frozen?"
        options={[{ value: "none", label: "None: nothing changed" }, { value: "week", label: "About a week" }, { value: "most", label: "Most of them" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.triedTight}
        answer="most"
        explain={<>Most of them. 99.99% leaves {mins(budgetOf(99.99))} bad minutes per 28 days, a tenth of 99.9%&apos;s {mins(budgetOf(99.9))}. The first bad deploy spends it several times over, and the freeze lasts until that day leaves the window.</>}
      />

      <div className="pg-card">
        <span className="label">The objective and the policy</span>
        <div className="eb-controls">
          <span className="eb-k">SLO</span>
          <PgChoice<string> label="SLO target" value={String(st.slo)} onChange={(v) => dispatch({ type: "slo", slo: Number(v) as Slo })}
            options={SLOS.map((s) => ({ value: String(s), label: `${s}%` }))} />
          <span className="eb-k">Window</span>
          <PgChoice<Win> label="SLO window" value={st.window} onChange={(v) => dispatch({ type: "window", window: v })}
            options={[{ value: "rolling", label: "Rolling 28 days" }, { value: "calendar", label: "Calendar (4-week blocks)" }]} />
          <span className="eb-k">Policy</span>
          <PgChoice<Policy> label="Error budget policy" value={st.policy} onChange={(v) => dispatch({ type: "policy", policy: v })}
            options={POLICIES.map((p) => ({ value: p, label: POLICY_NAME[p] }))} />
          <span className="eb-k">Risk</span>
          <PgChoice<string> label="Chance a release is a bad deploy" value={String(st.risk)} onChange={(v) => dispatch({ type: "risk", risk: Number(v) as Risk })}
            options={RISKS.map((k) => ({ value: String(k), label: `${k}% bad deploys` }))} />
        </div>
        <p className="eb-note">Budget: {st.slo === 100 ? "zero" : `${mins(r.budget)} bad minutes per 28 days`} (1 − SLO of 40,320 minutes). A bad minute is a minute of total outage at steady traffic. Frozen means feature releases wait; incidents and the planned migration still happen.</p>
      </div>

      <div className="pg-card">
        <span className="label">The plan · click a day</span>
        <div className="eb-controls">
          <span className="eb-k">Place</span>
          <PgChoice<Tool> label="What a click places" value={st.tool} onChange={(v) => dispatch({ type: "tool", tool: v })}
            options={[{ value: "release", label: "Release" }, { value: "migration", label: "Migration" }]} />
          <span className="eb-k">Cadence</span>
          <div className="pg-actions eb-row">
            {(Object.keys(CADENCE_NAME) as Cadence[]).map((c) => <PgButton key={c} onClick={() => dispatch({ type: "cadence", cadence: c })}>{CADENCE_NAME[c]}</PgButton>)}
          </div>
          <span className="eb-k">Luck</span>
          <div className="pg-actions eb-row">
            <PgButton onClick={() => dispatch({ type: "luck", seed: st.seed - 1 })} disabled={st.seed <= 1}>Previous run</PgButton>
            <span className="eb-seed" aria-live="polite">Run #{st.seed}{st.seed === DEFAULT_SEED ? " (the lesson's)" : ""}</span>
            <PgButton onClick={() => dispatch({ type: "luck", seed: st.seed + 1 })}>Next run</PgButton>
          </div>
        </div>
        <span className="eb-legend">
          <i className="lg-ok" />budget left <i className="lg-out" />overspent <i className="lg-frz" />releases frozen
          <b className="m-incident">●</b>incident <b className="m-bad">●</b>bad deploy <b className="m-migration">●</b>migration
        </span>
        <BurnChart st={st} r={r} reduced={reduced} />
        <Calendar st={st} r={r} onDay={(d) => dispatch({ type: "day", day: d })} />
      </div>

      <div className="pg-card">
        <span className="label">What happened in run #{st.seed}</span>
        <dl className="pg-stats">
          <div><dt>Shipped</dt><dd>{r.shipped.length} / {st.releases.length}</dd></div>
          <div className={r.frozen.length ? "bad" : ""}><dt>Frozen</dt><dd>{r.frozen.length}</dd></div>
          <div className={r.frozenDays ? "bad" : ""}><dt>Freeze days</dt><dd>{r.frozenDays}</dd></div>
          <div className={r.lowest < 0 ? "bad" : ""}><dt>Lowest left</dt><dd>{pct(r.lowest)}</dd></div>
          <div className={r.daysOut ? "bad" : ""}><dt>Days out of SLO</dt><dd>{r.daysOut}</dd></div>
          <div><dt>Day 56</dt><dd>{today ? "frozen" : "shipping"}</dd></div>
        </dl>
        {r.spends.length > 0 && <ul className="eb-spends">{r.spends.map((s, i) => <li key={i} className={s.postmortem ? "pm" : ""}>{spendLine(s, r.budget)}</li>)}</ul>}
      </div>

      <div className="pg-card">
        <span className="label">Same plan, same luck, every SLO</span>
        <div className="eb-tablewrap">
          <table className="eb-table">
            <thead><tr><th scope="col">SLO</th><th scope="col">Budget / 28 d</th><th scope="col">Freeze days (run #{st.seed})</th><th scope="col">Shipped, 100 runs avg</th><th scope="col">Overspent, of 100</th></tr></thead>
            <tbody>
              {rows.map(({ slo, one, many }) => (
                <tr key={slo} className={slo === st.slo ? "cur" : ""}>
                  <th scope="row">{slo}%</th>
                  <td>{slo === 100 ? "0 min" : `${mins(budgetOf(slo))} min`}</td>
                  <td>{st.policy === "none" ? "no policy" : one.frozenDays}</td>
                  <td>{many.avgShipped.toFixed(1)}</td>
                  <td>{many.missed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Result st={st} r={r} manyOf={manyOf} />

      <PgSources links={[
        { title: "the SRE workbook's example error budget policy", href: "https://sre.google/workbook/error-budget-policy/" },
        { title: "Learning SLOs' error budget simulator game", href: "https://arnlaugsson.github.io/learning-slos" },
        { title: "Juliano Costa's error budget policy simulator", href: "https://julianocosta89.github.io/slo-demo-app" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.eb-controls { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.eb-controls .pg-choice, .eb-row { justify-self: start; }
.eb-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0; }
.eb-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.eb-note { margin: 0; font-size: .85rem; color: var(--ink-2); }
.eb-seed { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); }
.eb-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.eb-band-ok { fill: var(--good-bg); }
.eb-band-out { fill: var(--pain-bg); }
.eb-frz { fill: var(--pain); opacity: .22; }
.eb-grid { stroke: var(--line); }
.eb-zero { stroke: var(--ink-2); }
.eb-thr { stroke: var(--accent); stroke-dasharray: 5 3; }
.eb-reset { stroke: var(--ink); stroke-width: 2; stroke-dasharray: 3 3; }
.eb-tiny, .eb-axis text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.eb-line { fill: none; stroke: var(--accent); stroke-width: 2.2; }
.eb-line.draw { stroke-dasharray: 2400; stroke-dashoffset: 2400; animation: eb-draw .8s var(--ease) forwards; }
@keyframes eb-draw { to { stroke-dashoffset: 0; } }
.eb-mark circle { stroke: var(--surface); stroke-width: 1; }
.eb-mark.k-incident circle, .eb-mark.k-bad circle { fill: var(--pain); }
.eb-mark.k-bad circle { fill: var(--ink); }
.eb-mark.k-migration circle { fill: var(--accent); }
.eb-legend { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-family: var(--f-code); font-size: .62rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.eb-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 3px; vertical-align: -1px; border: 1px solid var(--line); }
.eb-legend i.lg-ok { background: var(--good-bg); } .eb-legend i.lg-out { background: var(--pain-bg); }
.eb-legend i.lg-frz { background: var(--pain); opacity: .35; }
.eb-legend b { font-weight: 400; margin-right: 2px; }
.eb-legend b.m-incident { color: var(--pain); } .eb-legend b.m-bad { color: var(--ink); } .eb-legend b.m-migration { color: var(--accent); }
.eb-cal { display: grid; grid-template-columns: repeat(14, minmax(0, 1fr)); gap: 2px; }
.eb-wd { font-family: var(--f-code); font-size: .55rem; text-transform: uppercase; color: var(--ink-2); text-align: center; }
.eb-day { border: 1px solid var(--line); border-top-width: 3px; background: var(--surface); padding: 2px 0 3px; min-height: 44px; display: grid; align-content: start; justify-items: center; gap: 2px; font: inherit; color: inherit; cursor: pointer; }
.eb-day.t-ok { border-top-color: var(--good); } .eb-day.t-low { border-top-color: var(--accent); } .eb-day.t-out { border-top-color: var(--pain); }
.eb-day.frz { background: var(--pain-bg); }
.eb-day:hover, .eb-day:focus-visible { background: var(--hl); }
.eb-dn { font-family: var(--f-code); font-size: .55rem; color: var(--ink-2); }
.eb-gl { display: flex; flex-wrap: wrap; justify-content: center; gap: 1px; }
.eb-gl i { font-style: normal; font-family: var(--f-code); font-size: .58rem; font-weight: 700; width: 13px; height: 13px; line-height: 13px; text-align: center; background: var(--ink); color: var(--surface); }
.eb-gl i.g-bad, .eb-gl i.g-inc { background: var(--pain); color: var(--surface); }
.eb-gl i.g-mig { background: var(--accent); color: var(--accent-ink); }
.eb-gl i.g-frozen { background: transparent; color: var(--ink-2); text-decoration: line-through; border: 1px dashed var(--ink-2); }
.eb-spends { margin: 0; padding-left: 1.2em; font-size: .9rem; display: grid; gap: 2px; }
.eb-spends li.pm { color: var(--pain); }
.eb-tablewrap { overflow-x: auto; }
.eb-table { width: 100%; border-collapse: collapse; font-size: .85rem; }
.eb-table th, .eb-table td { border-bottom: 1px solid var(--line); padding: 4px 6px; text-align: right; }
.eb-table th:first-child { text-align: left; }
.eb-table thead th { font-family: var(--f-code); font-size: .6rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.eb-table tr.cur { background: var(--hl); }
@media (max-width: 560px) {
  .eb-controls { grid-template-columns: 1fr; }
  .eb-cal { grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .eb-wd:nth-child(n+8) { display: none; }
}
@media (prefers-reduced-motion: reduce) { .eb-line.draw { animation: none; stroke-dashoffset: 0; } }
`;
