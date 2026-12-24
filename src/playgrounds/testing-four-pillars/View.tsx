"use client";
import { PgButton, PgCard, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AFTERNOONS, BUGS, LEVELS, PILLARS, PILLAR_NAME, PREDICT_ANSWER, REFACTORINGS, SHORT, TESTS, accuracy, average, bestRepair, guessDone, init,
  pct, predictRevealed, ranking, repaired, scoresFor, step, testById, value,
  type Action, type Predict, type Rank, type Scores, type State, type TestId,
} from "./model";

function Evidence({ id }: { id: TestId }) {
  const t = testById(id);
  return (
    <PgCard label="The evidence">
      <p className="fp-what"><b>{t.name}.</b> {t.what}</p>
      <div className="fp-ev">
        <div>
          <span className="label">Bugs it caught · {t.caught.length} of 4</span>
          <ul>{BUGS.map((b, i) => <li key={b} className={t.caught.includes(i) ? "ok" : "no"}>{t.caught.includes(i) ? "✓" : "✗"} {b}</li>)}</ul>
        </div>
        <div>
          <span className="label">Refactorings it survived · {t.survived.length} of 4</span>
          <ul>{REFACTORINGS.map((b, i) => <li key={b} className={t.survived.includes(i) ? "ok" : "no"}>{t.survived.includes(i) ? "✓" : "✗"} {b}</li>)}</ul>
        </div>
      </div>
      <p className="fp-facts"><span>Reports in <b>{t.time}</b></span><span>Setup: <b>{t.setup}</b></span></p>
    </PgCard>
  );
}

function Bars({ s }: { s: Scores }) {
  const v = value(s);
  return (
    <div className="fp-bars" aria-live="polite">
      <div><span className="label">Average</span><span className="fp-bar"><i style={{ width: `${average(s) * 25}%` }} /></span><b>{average(s).toFixed(2)} of 4</b></div>
      <div className={"val" + (v === 0 ? " zero" : "")}><span className="label">Multiplied</span><span className="fp-bar"><i style={{ width: `${v}%` }} /></span><b>{pct(v)}</b></div>
      <p className="fp-sum">{PILLARS.map((p) => `${s[p]}/4`).join(" × ")} = {pct(v)}</p>
    </div>
  );
}

function Dials({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const id = st.selected;
  const open = st.revealed.includes(id);
  const real = scoresFor(testById(id));
  const now = repaired(st, id);
  const g = st.guesses[id] ?? {};
  const used = st.bench[id]?.length ?? 0;
  return (
    <PgCard label={open ? "Its scores" : "Your scores · 0 worst, 4 best"}>
      <div className="fp-dials">
        {PILLARS.map((p) => (
          <div key={p} className={"fp-dial" + (open && now[p] === 0 ? " zero" : "")}>
            <span className="fp-pn">{PILLAR_NAME[p]}</span>
            {open ? (
              <span className="fp-real">
                <span className="fp-pips" role="img" aria-label={`${now[p]} of 4`}>{[1, 2, 3, 4].map((k) => <i key={k} className={k <= real[p] ? "on" : k <= now[p] ? "up" : ""} />)}</span>
                <b>{now[p]}</b>
                {g[p] !== undefined && <em>{g[p] === real[p] ? "you: same" : `you: ${g[p]}`}</em>}
                <button className="pg-btn" disabled={used >= AFTERNOONS || now[p] === 4} onClick={() => dispatch({ type: "improve", pillar: p })} aria-label={`Spend an afternoon on ${PILLAR_NAME[p]}`}>+1</button>
              </span>
            ) : (
              <span className="pg-choice" role="radiogroup" aria-label={PILLAR_NAME[p]}>
                {LEVELS.map((l) => <button key={l} role="radio" aria-checked={g[p] === l} onClick={() => dispatch({ type: "score", pillar: p, level: l })}>{l}</button>)}
              </span>
            )}
          </div>
        ))}
      </div>
      {!open && (
        <div className="pg-actions">
          <PgButton primary disabled={!guessDone(st)} onClick={() => dispatch({ type: "reveal" })}>Check my scores</PgButton>
          <PgButton onClick={() => dispatch({ type: "reveal" })}>Just show me</PgButton>
        </div>
      )}
      {open && <>
        <Bars s={now} />
        <Bench st={st} dispatch={dispatch} />
      </>}
    </PgCard>
  );
}

function Bench({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const id = st.selected;
  const spent = st.bench[id] ?? [];
  const before = value(scoresFor(testById(id)));
  const after = value(repaired(st, id));
  const best = bestRepair(id);
  const full = spent.length >= AFTERNOONS;
  return (
    <div className="fp-bench">
      <p><b>Repair bench.</b> You have {AFTERNOONS - spent.length} of {AFTERNOONS} afternoons left for this test. Each +1 costs one.</p>
      {spent.length > 0 && (
        <p aria-live="polite">
          {spent.map((p) => `${SHORT[p]} +1`).join(", ")}: value {pct(before)} → <b>{pct(after)}</b>.
          {after === 0 ? " Still nothing. The zero cancels whatever you add elsewhere." : ""}
          {full && after < best.value ? ` The best two afternoons were ${best.pillars.map((p) => SHORT[p]).join(" and ")}, for ${pct(best.value)}.` : ""}
          {full && after >= best.value && best.value > 0 ? " That is the most two afternoons can buy here." : ""}
        </p>
      )}
      {spent.length > 0 && <PgButton onClick={() => dispatch({ type: "undo" })}>Take the afternoons back</PgButton>}
      <p className="fp-verdict">{testById(id).verdict}</p>
    </div>
  );
}

function Ranking({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  if (st.revealed.length < 2) return null;
  const rows = ranking(st);
  return (
    <div className="fp-rank">
      <div className="fp-rh">
        <span className="label">The tests you have scored</span>
        <PgChoice<Rank> label="Rank by" value={st.rank} onChange={(by) => dispatch({ type: "rank", by })} options={[{ value: "average", label: "By average" }, { value: "value", label: "Multiplied" }]} />
      </div>
      <ol>
        {rows.map((r) => (
          <li key={r.id} className={r.value === 0 ? "zero" : ""}>
            <button onClick={() => dispatch({ type: "select", test: r.id })}>{testById(r.id).name}</button>
            <span className="fp-bar"><i style={{ width: `${st.rank === "average" ? r.average * 25 : r.value}%` }} /></span>
            <b>{st.rank === "average" ? r.average.toFixed(2) : pct(r.value)}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Outcome({ st }: { st: State }) {
  if (!st.revealed.length) return null;
  const acc = accuracy(st);
  const zeros = st.revealed.filter((id) => value(scoresFor(testById(id))) === 0);
  const top = [...zeros].sort((a, b) => average(scoresFor(testById(b))) - average(scoresFor(testById(a))))[0];
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your review</span>
      <p>
        You looked at {st.revealed.length} of {TESTS.length} tests{acc.of ? ` and matched the evidence on ${acc.exact} of ${acc.of} scores` : ""}. {zeros.length} of them {zeros.length === 1 ? "is" : "are"} worth nothing as written.
      </p>
      {top && <p className="pg-takeaway">{testById(top).name} averages {average(scoresFor(testById(top))).toFixed(2)} of 4 and is still worth 0%. Look for the zero first. Raise it if you can, delete the test if you cannot, and leave the strong pillars alone.</p>}
    </div>
  );
}

export default function FourPillarsPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  return (
    <PgFrame title="Score the test" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={"fp" + (reduced ? " still" : "")}>
        <div className="pg-req">
          <span className="label">The setup</span>
          <p>Six tests cover the same feature: applying a coupon at checkout. All six are green. Read what each one did over the last few months, score it on the four pillars, then try to improve it.</p>
        </div>
        <PgPredict<Predict>
          question="The call-order test catches three bugs of four but breaks on every refactoring. You have two afternoons. Which pillar do you work on?"
          options={PILLARS.filter((p) => p !== "fast").map((p) => ({ value: p, label: PILLAR_NAME[p] }))}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={predictRevealed(st)} answer={PREDICT_ANSWER}
          explain={`Resistance is at zero, and zero times anything is zero. Two afternoons there take the test from 0% to ${pct(bestRepair("calls").value)}. Two afternoons on the other pillars leave it at 0%.`}
        />
        <div className="fp-tabs" role="group" aria-label="Pick a test">
          {TESTS.map((t) => (
            <button key={t.id} className="pg-btn" aria-pressed={st.selected === t.id} onClick={() => dispatch({ type: "select", test: t.id })}>
              {st.revealed.includes(t.id) ? "✓ " : ""}{t.name}
            </button>
          ))}
        </div>
        <div className="pg-grid">
          <Evidence id={st.selected} />
          <Dials st={st} dispatch={dispatch} />
        </div>
        {st.revealed.length < TESTS.length && <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "revealAll" })}>Show the scores of all six</PgButton></div>}
        <Ranking st={st} dispatch={dispatch} />
        <Outcome st={st} />
        <p className="fp-note">The evidence is a worked example and the 0 to 4 bands are ours. Use the multiplication to think about a test, not as a number to report.</p>
      </div>
      <PgSources links={[
        { title: "Vladimir Khorikov's Unit Testing, chapter 4", href: "https://livebook.manning.com/book/unit-testing/chapter-4" },
        { title: "Talon.One: How to assess the value of a unit test", href: "https://www.talon.one/blog/how-to-asses-the-value-of-a-unit-test" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.fp { display: grid; gap: 12px; }
.fp-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.fp-tabs [aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.fp p { margin: 0; }
.fp-what { font-size: .95rem; }
.fp-ev { display: grid; gap: 8px; }
.fp-ev ul { list-style: none; margin: 2px 0 0; padding: 0; font-size: .88rem; }
.fp-ev li.ok { color: var(--good); }
.fp-ev li.no { color: var(--pain); }
.fp-facts { display: grid; gap: 2px; font-size: .9rem; }
.fp-dials { display: grid; gap: 6px; }
.fp-dial { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: center; border-left: 3px solid var(--line); padding: 2px 0 2px 8px; font-size: .88rem; }
.fp-dial.zero { border-left-color: var(--pain); background: var(--pain-bg); }
.fp-real { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; align-items: center; }
.fp-real em { font-style: normal; font-size: .78rem; color: var(--ink-2); }
.fp-pips { display: inline-flex; gap: 2px; }
.fp-pips i { width: 11px; height: 11px; border: 1px solid var(--line); background: var(--surface); transition: background .25s var(--ease); }
.fp-pips i.on { background: var(--ink-2); }
.fp-pips i.up { background: var(--accent); }
.fp-bars { display: grid; gap: 4px; border-top: 1px solid var(--line); padding-top: 8px; }
.fp-bars > div { display: grid; grid-template-columns: 6.5em minmax(0, 1fr) 5.2em; gap: 6px; align-items: center; font-size: .84rem; }
.fp-bars b, .fp-rank b { font-family: var(--f-code); font-size: .78rem; text-align: right; }
.fp-bars .zero b { color: var(--pain); }
.fp-bar { height: 10px; border: 1px solid var(--line); background: var(--surface); display: block; }
.fp-bar i { display: block; height: 100%; background: var(--ink-2); transition: width .3s var(--ease); }
.fp-bars .val .fp-bar i { background: var(--accent); }
.fp-sum { font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); }
.fp-bench { border-top: 1px solid var(--line); padding-top: 8px; display: grid; gap: 6px; justify-items: start; font-size: .92rem; }
.fp-verdict { border-left: 3px solid var(--accent); padding-left: 8px; }
.fp-rank { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; }
.fp-rh { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; align-items: center; }
.fp-rank ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.fp-rank li { display: grid; grid-template-columns: minmax(0, 11em) minmax(0, 1fr) 3.4em; gap: 6px; align-items: center; font-size: .86rem; }
.fp-rank li button { border: 0; background: none; padding: 2px 0; text-align: left; color: inherit; text-decoration: underline; text-decoration-color: var(--line); }
.fp-rank li.zero b { color: var(--pain); }
.fp-note { font-size: .85rem; color: var(--ink-2); }
@media (max-width: 760px) { .fp .pg-grid { grid-template-columns: 1fr; } }
@media (max-width: 420px) { .fp-dial { grid-template-columns: 1fr; } .fp-real { justify-content: flex-start; } .fp-bars > div { grid-template-columns: 5.6em minmax(0, 1fr) 4.6em; } }
.fp.still * { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .fp-bar i, .fp-pips i { transition: none; } }
`;
