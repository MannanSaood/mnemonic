"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FLAGS, RUNS, SCALES, answers, clash, count, init, jobName, readBack, scale, step, summary, verdict, word, type Prediction, type Ties } from "./model";

const TIES: { part: keyof Ties; label: string }[] = [
  { part: "flag", label: "The same flag on and off clash" },
  { part: "rule", label: "Jobs of one rule clash" },
];

export default function OnePlannerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const flags = readBack(st.rules, st.picks), z = scale(st.flags), a = answers(st.rules, st.ties);
  const kept = (r: number) => st.rules[r].some((v, f) => v !== 0 && (flags[f] === word(v) || flags[f] === "both"));
  return (
    <PgFrame title="One planner, two problems" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A teammate promises a job planner. For any jobs and any clashes, it always finds the largest set without a clash, and it is always quick. What else could that planner do?"
        options={[{ value: "nothing", label: "Nothing, it only plans jobs" }, { value: "few", label: "Check flag rules, if there are few" }, { value: "rules", label: "Settle any set of flag rules, quickly" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="rules"
        explain="Flag rules can be rewritten as jobs, and rewriting is cheap at any size. The planner's answer is then the answer for the rules. Quick flag rules in general are a famous problem that nobody has solved."
      />

      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>Flag rules</h4><span className="pg-place">press to change</span></header>
          <p className="npr-text">A release is safe when every rule holds. One met setting per rule is enough.</p>
          <div className="npr-grid">
            <span />{FLAGS.map((f) => <span key={f} className="pg-place">{f}</span>)}
            {st.rules.map((rule, r) => [
              <span key={`n${r}`} className={"npr-rule" + (kept(r) ? " ok" : "")}>{r + 1}{kept(r) ? " ✓" : ""}</span>,
              ...rule.map((v, f) => <button key={`${r}-${f}`} className={"npr-cell" + (v ? "" : " none")} onClick={() => dispatch({ type: "edit", rule: r, flag: f })} aria-label={`Rule ${r + 1}, ${FLAGS[f]}: ${v ? word(v) : "not mentioned"}. Change.`}>{word(v)}</button>),
            ])}
            <span className="pg-place">set</span>
            {flags.map((v, f) => <span key={FLAGS[f]} className={"npr-set" + (v === "both" ? " bad" : v === "any" ? "" : " on")}>{v === "both" ? "on+off" : v}</span>)}
          </div>
        </div>

        <div className="pg-side">
          <header><h4>Jobs tonight</h4><span className="pg-status done">{st.picks.length} of {st.rules.length}</span></header>
          <p className="npr-text">One job per setting. Pick {st.rules.length} that do not clash.</p>
          <div className="npr-grid">
            <span />{FLAGS.map((f) => <span key={f} className="pg-place">{f}</span>)}
            {st.rules.map((rule, r) => [
              <span key={`n${r}`} className="npr-rule">{r + 1}</span>,
              ...rule.map((v, f) => {
                const job = r * FLAGS.length + f, on = st.picks.includes(job);
                const blocked = !on && st.picks.some((p) => clash(st.rules, st.ties, p, job));
                return v
                  ? <button key={job} className={"npr-cell job" + (on ? " in" : blocked ? " no" : "")} aria-pressed={on} onClick={() => dispatch({ type: "pick", job })} aria-label={`Rule ${r + 1}, ${jobName(st.rules, job)}${blocked ? ", blocked" : ""}`}>{word(v)}</button>
                  : <span key={job} className="npr-gap" />;
              }),
            ])}
          </div>
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "ask" })}>Let the planner pick</PgButton></div>
        </div>
      </div>

      <div className="pg-card">
        <p className="npr-note" aria-live="polite">{st.note}</p>
        {st.asked && <p className={"npr-verdict" + (a.planner === a.real ? "" : " bad")} aria-live="polite">{verdict(st)}</p>}
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "load", which: "impossible" })}>Load rules that cannot all hold</PgButton>
          <PgButton onClick={() => dispatch({ type: "load", which: "start" })}>Load the first rules</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Break the translation</span>
        {TIES.map(({ part, label }) => (
          <label key={part} className="npr-tie"><input type="checkbox" checked={st.ties[part]} onChange={() => dispatch({ type: "tie", part })} /> {label}</label>
        ))}
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "random" })}>{`Translate ${count(RUNS)} random rule sets`}</PgButton></div>
        {st.trial && <p className={"npr-verdict" + (st.trial.wrong ? " bad" : "")} aria-live="polite">{st.trial.wrong ? `${st.trial.wrong} of ${count(RUNS)} answers are wrong. Each time the planner says yes and no setting keeps every rule.` : `${count(RUNS)} of ${count(RUNS)} answers are right, yes and no alike.`}</p>}
      </div>

      <div className="pg-card">
        <span className="label">Make it bigger</span>
        <PgChoice label="Number of flags" value={String(st.flags)} options={SCALES.map((n) => ({ value: String(n), label: `${n} flags` }))} onChange={(v) => dispatch({ type: "flags", n: Number(v) })} />
        <dl className="npr-scale">
          <div><dt>Translate {z.rules} rules</dt><dd>{count(z.pairs)} pairs of jobs</dd></div>
          <div className="bad"><dt>Try every setting</dt><dd>{count(z.ways)} ways</dd></div>
        </dl>
      </div>

      {st.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you found</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "the NPC Reduction Visualizer", href: "https://www.secs.oakland.edu/~tianlema/3610/01_Lectures/L18/npc_reduction_demo.html" },
        { title: "Version SAT by Russ Cox", href: "https://research.swtch.com/version-sat" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.npr-text, .npr-note, .npr-verdict { margin: 0; } .npr-text { font-size: .92rem; color: var(--ink-2); } .npr-note { min-height: 1.4em; }
.npr-verdict { border-left: 3px solid var(--good); padding-left: 10px; } .npr-verdict.bad { border-color: var(--pain); color: var(--pain); }
.npr-grid { display: grid; grid-template-columns: 2.4em repeat(3, minmax(0, 1fr)); gap: 5px; align-items: center; text-align: center; }
.npr-rule { font-family: var(--f-code); font-size: .8rem; color: var(--ink-2); text-align: left; white-space: nowrap; } .npr-rule.ok { color: var(--good); font-weight: 700; }
.npr-cell { width: 100%; height: 36px; padding: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .8rem; cursor: pointer; }
.npr-cell.none { color: var(--ink-2); border-style: dotted; }
.npr-cell.job { border-color: var(--ink-2); }
.npr-cell.in { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); font-weight: 700; }
.npr-cell.no { border-style: dashed; color: var(--ink-2); text-decoration: line-through; }
.npr-gap { height: 36px; }
.npr-set { font-family: var(--f-code); font-size: .78rem; color: var(--ink-2); padding: 4px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; } .npr-set.on { color: var(--good); font-weight: 700; } .npr-set.bad { color: var(--pain); font-weight: 700; }
.npr-tie { display: flex; gap: 8px; align-items: baseline; }
.npr-scale { margin: 0; display: grid; gap: 4px; } .npr-scale div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; border-bottom: 1px solid var(--line); padding: 4px 0; }
.npr-scale dt { color: var(--ink-2); } .npr-scale dd { margin: 0; font-family: var(--f-code); font-size: .85rem; } .npr-scale .bad dd { color: var(--pain); }
`;
