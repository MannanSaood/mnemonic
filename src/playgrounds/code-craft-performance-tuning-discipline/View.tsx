"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHANGES, PARTS, START, TARGET, change, init, min, partTime, step, summary, total, verdict, type Action, type Prediction, type State } from "./model";

export default function OneChangeAtATimePlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const on = st.measured ? [...st.kept, ...st.trial] : st.kept, now = total(on), last = st.runs.at(-1), text = summary(st);
  return (
    <PgFrame title="One change at a time" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A nightly report takes 45 minutes. Everyone knows that the code for rounding amounts is slow. Someone makes it five times faster. How long does the report take now?"
        options={[{ value: "44", label: "About 44 min" }, { value: "30", label: "About 30 min" }, { value: "5", label: "About 10 min" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.profile}
        answer="44"
        explain="Rounding takes 1.5 of the 45 minutes. Even infinitely fast rounding would save only that."
      />
      <div className="pg-card">
        <span className="label">The settlement report · target {TARGET} min</span>
        {!st.profile && <PgButton primary onClick={() => dispatch({ type: "profile" })}>Profile the report</PgButton>}
        {st.profile && (
          <ul className="ccpt-parts">{PARTS.map((p) => { const t = partTime(p.id, on); return (
            <li key={p.id}><span>{p.name}</span><b>{min(t)}</b><span className="track"><i style={{ width: `${Math.max(0.5, (100 * t) / PARTS[0].min / 1.15)}%` }} /></span></li>
          ); })}</ul>
        )}
        <dl className="pg-stats"><div className={now > TARGET ? "bad" : ""}><dt>Whole report{st.measured ? ", with the new change" : ""}</dt><dd>{min(now)}</dd></div></dl>
        <span className="label">Choose a change to try</span>
        <div className="ccpt-changes">{CHANGES.map((c) => { const kept = st.kept.includes(c.id), sel = st.trial.includes(c.id); return (
          <button key={c.id} className={`pg-btn${kept ? " kept" : ""}`} aria-pressed={sel || kept} disabled={kept || st.measured} onClick={() => dispatch({ type: "toggle", id: c.id })}><b>{c.name}</b><small>{kept ? "kept, " : ""}{c.lines} more lines</small></button>
        ); })}</div>
        <div className="pg-actions">
          {st.measured
            ? <><PgButton primary onClick={() => dispatch({ type: "keep" })}>Keep</PgButton><PgButton onClick={() => dispatch({ type: "revert" })}>Take it back</PgButton></>
            : <PgButton primary disabled={!st.trial.length} onClick={() => dispatch({ type: "measure" })}>{st.trial.length > 1 ? `Measure ${st.trial.length} changes together` : "Measure"}</PgButton>}
        </div>
        {last && <p className="ccpt-say" aria-live="polite">{last.ids.map((id) => change(id).name).join(" + ")}: {verdict(last)}</p>}
        <p className="pg-note">The minutes are made up for this exercise. The report started at {min(START)}.</p>
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your report</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "Getting started, by the ACM special interest group on reproducible performance (SIG-RPC)", href: "https://sig-rpc.github.io/getting-started" },
        { title: "Profiling with flamegraphs by the Bristol astrophysics group", href: "https://github.com/astro-group-bristol/profiling-with-flamegraphs" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.ccpt-parts { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; } .ccpt-parts li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 8px; font-size: .9rem; }
.ccpt-parts .track { grid-column: 1 / -1; height: 12px; border: 1px solid var(--line); background: var(--surface); } .ccpt-parts i { display: block; height: 100%; background: var(--accent); transition: width .25s var(--ease); }
.ccpt-changes { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 6px; } .ccpt-changes .pg-btn { display: grid; gap: 2px; text-align: left; white-space: normal; padding: 7px; } .ccpt-changes b { font-size: .88rem; } .ccpt-changes small { color: var(--ink-2); } .ccpt-changes .pg-btn[aria-pressed="true"] { border-color: var(--ink); background: var(--hl); } .ccpt-changes .pg-btn.kept { border-color: var(--good); background: var(--good-bg); }
.ccpt-say { margin: 0; border-left: 3px solid var(--line); padding: 4px 10px; font-size: .92rem; }
@media (prefers-reduced-motion: reduce) { .ccpt-parts i { transition: none; } }
`;
