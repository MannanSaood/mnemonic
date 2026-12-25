"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CROSSING_HOURS, PREDICT_ANSWER, REQUESTS, SERVICE_EACH, SERVICE_UPFRONT, SPLIT_HOURS,
  bill, breakEven, challengeDone, done, imports, init, plans, step, violations,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function BoundaryDecayPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const all = imports(st), bad = violations(all), end = done(st), r = REQUESTS[st.ways.length];
  const mine = bill(st.ways, st.everChecked, st.split === true), other = plans(st.split === true);
  const rows = [["Your year", mine.total], ["Every shortcut, no check", other.quick], ["Front door, with the check", other.guarded], ["A service from day one", other.service]] as const;
  const max = Math.max(...rows.map((x) => x[1]));
  return (
    <PgFrame title="A year of small requests" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Billing is a folder in your shop. One day it may become a service of its own. The team agreed that others use only its front door, <code>billing</code>. Eight requests come in during the year. The hours are invented, the check is real.</p>
      </div>

      <PgPredict
        question="Every shortcut saves an hour or two. You take all eight, 13 hours saved. Then billing has to become a service. What does the split cost you compared with the clean way?"
        options={[{ value: "less", label: "Less than the 13 saved" }, { value: "same", label: "About the same" }, { value: "more", label: "Several times more" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>{8 * CROSSING_HOURS} hours more. Each shortcut has to be found and untied, at a moment when nobody remembers why it is there.</>}
      />

      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "check" })} disabled={end}>{st.check ? "Take the check out of CI" : "Add a check to CI (1 hour)"}</PgButton>
        <PgButton onClick={() => dispatch({ type: "rest", way: "quick" })} disabled={end}>Rest of the year: shortcuts</PgButton>
        <PgButton onClick={() => dispatch({ type: "rest", way: "proper" })} disabled={end}>Rest of the year: front door</PgButton>
      </div>

      <div className="saea-main">
        <div className="saea-now" aria-live="polite">
          {r ? (
            <>
              <span className="label">Request {st.ways.length + 1} of {REQUESTS.length}</span>
              <p className="saea-req">{r.text}</p>
              <PgButton onClick={() => dispatch({ type: "do", way: "quick" })}>Import from {r.inside}, {r.quick} h</PgButton>
              <PgButton onClick={() => dispatch({ type: "do", way: "proper" })}>Add it to the front door, {r.proper} h</PgButton>
              {st.blocked && <p className="saea-fail">✗ CI: {st.blocked.file} imports {st.blocked.from}. Use billing, or change the decision.</p>}
            </>
          ) : (
            <>
              <span className="label">The year is over</span>
              <p className="saea-req">Does billing become a service of its own?</p>
              <PgButton primary={st.split === true} onClick={() => dispatch({ type: "split", split: true })}>Yes, a new team takes it</PgButton>
              <PgButton primary={st.split === false} onClick={() => dispatch({ type: "split", split: false })}>No, plans changed</PgButton>
            </>
          )}
        </div>
        <div className="saea-code">
          <span className="label">Imports from billing: {all.length}, of which {bad.length} around the front door</span>
          {all.length === 0 ? <p className="pg-empty">None yet.</p> : <ul>{all.map((i) => <li key={i.file} className={bad.includes(i) ? "bad" : "ok"}><code>{i.file} ← {i.from}</code></li>)}</ul>}
          {!st.check && bad.length > 0 && <p className="saea-quiet">Nothing reports the {bad.length === 1 ? "red line" : "red lines"}. You see {bad.length === 1 ? "it" : "them"} because this is a playground.</p>}
        </div>
      </div>

      {end && st.split !== null && (
        <div className="saea-bill">
          <span className="label">Hours, {st.split ? "split included" : "no split"}</span>
          {rows.map(([name, h]) => <div key={name}><span>{name}</span><i style={{ width: `${(h / max) * 100}%` }} /><b>{h} h</b></div>)}
          <p>{st.split ? `The split: ${SPLIT_HOURS} h, plus ${CROSSING_HOURS} h for each shortcut.` : "No split, so nothing is due."} A service from day one: {SERVICE_UPFRONT} h, then {SERVICE_EACH} h for each request.</p>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="saea-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
        {end && <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "again" })}>Play the year again</PgButton></div>}
      </div>

      {end && st.split !== null && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your year</span>
          <p>You took {plural(bad.length, "shortcut")} and spent {mine.total} hours. {st.split ? `The clean way with a check costs ${other.guarded}, every shortcut ${other.quick}.` : `Every shortcut would have cost ${other.quick}, the clean way ${other.guarded}, and a service from day one ${other.service}.`}</p>
          <p className="pg-takeaway">With these hours, the guarded border pays off once a split is more likely than about {Math.round(breakEven() * 100)} in 100. Decide with your own guess, write the reason down, and let a check hold the line. A line that nobody checks is gone by the end of the year.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Building Evolutionary Architectures", href: "https://evolutionaryarchitecture.com/" },
        { title: "dependency-cruiser", href: "https://github.com/sverweij/dependency-cruiser" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.saea-main { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); }
.saea-now, .saea-code, .saea-bill { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; justify-items: start; min-width: 0; }
.saea-now { border-color: var(--accent); }
.saea-now p, .saea-code p, .saea-bill p { margin: 0; font-size: .92rem; }
.saea-now .saea-req { font-weight: 600; font-size: 1rem; }
.saea-now .pg-btn { text-align: left; overflow-wrap: anywhere; }
.saea-now .saea-fail { color: var(--pain); background: var(--pain-bg); padding: 6px 8px; font-weight: 600; overflow-wrap: anywhere; }
.saea-code ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.saea-code li { border-left: 3px solid var(--good); padding-left: 8px; }
.saea-code li.bad { border-left-color: var(--pain); }
.saea-code code { font-size: .78rem; overflow-wrap: anywhere; }
.saea-code .saea-quiet { color: var(--ink-2); font-size: .85rem; }
.saea-bill { justify-items: stretch; }
.saea-bill > div { display: grid; grid-template-columns: 11em minmax(0, 1fr) 3.6em; gap: 8px; align-items: center; font-size: .86rem; }
.saea-bill i { display: block; height: 14px; background: var(--accent); }
.saea-bill > div:nth-child(2) i { background: var(--ink); }
.saea-bill b { text-align: right; }
.saea-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.saea-ch li.done { color: var(--good); }
@media (max-width: 460px) { .saea-bill > div { grid-template-columns: minmax(0, 1fr) 3.6em; } .saea-bill > div i { grid-row: 2; grid-column: 1 / -1; } }
`;
