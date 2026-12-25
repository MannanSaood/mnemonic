"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, ARMS, COLS, COL_NAME, DOES, DOES_NAME, LIMIT_SECONDS, ROW_NAME, armText, check, init, rows, step,
  type Cond, type Guess, type Run, type State, type Verdict,
} from "./model";

const CSS = `
.rpm-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); gap: 12px; }
.rpm-arms { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rpm-arms li { border: 1px solid var(--line); background: var(--surface); padding: 5px 7px; display: grid; grid-template-columns: 1.4em minmax(0, 1fr) auto; gap: 6px; align-items: center; }
.rpm-arms li.all { border: 1px dashed var(--accent); }
.rpm-arms li.dead { opacity: .75; text-decoration: line-through; text-decoration-color: var(--pain); }
.rpm-arms code { background: none; padding: 0; font-size: .7rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.rpm-num { font-family: var(--f-code); font-size: .72rem; font-weight: 700; color: var(--accent); }
.rpm-btns { display: flex; gap: 3px; }
.rpm-btns .pg-btn { padding: 2px 7px; font-size: .76rem; }
.rpm-map { width: 100%; border-collapse: collapse; font-size: .8rem; }
.rpm-map th, .rpm-map td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; }
.rpm-map th { font-family: var(--f-code); font-size: .64rem; font-weight: 400; color: var(--ink-2); }
.rpm-map td.all { background: var(--hl); outline: 1px dashed var(--accent); outline-offset: -3px; }
.rpm-map td.open { background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.rpm-map tr.new th { color: var(--good); font-weight: 700; }
.rpm-out { margin: 0; border-left: 3px solid var(--good); background: var(--surface); padding: 6px 9px; font-family: var(--f-code); font-size: .74rem; display: grid; gap: 3px; overflow-wrap: anywhere; }
.rpm-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.rpm-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.rpm-row .pg-btn code { font-size: .7rem; white-space: normal; text-align: left; }
.rpm-tries { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px; }
.rpm-tries li { border: 1px solid var(--line); background: var(--surface); padding: 3px 7px; font-family: var(--f-code); font-size: .7rem; }
.rpm-tries li.end { border-color: var(--pain); color: var(--pain); font-weight: 700; }
.rpm-tries li.ok { border-color: var(--good); color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "error", label: "An error here" },
  { value: "warning", label: "A warning here" },
  { value: "nothing", label: "Nothing at all" },
];

function Compiler({ st, v }: { st: State; v: Verdict }) {
  const all = st.variant && v.compiles && st.arms[v.cells.find((c) => c.row === "rateLimited" && c.col === 0)!.arm] === "all";
  return (
    <div className={"rpm-out" + (v.compiles ? "" : " bad")} role="status">
      <span className="label">Compiler</span>
      {v.missing.length > 0 && <span>error[E0004], not covered: {v.missing.join(", ")}</span>}
      {st.cond === "guard" && st.arms.includes("retry") && v.missing.length > 0 && <span>The arm with the guard is left out of the count.</span>}
      {v.unreachable.map((i) => <span key={i}>warning: arm {i + 1} is unreachable</span>)}
      {v.compiles && v.unreachable.length === 0 && <span>compiles, no warnings</span>}
      {all && <b>RateLimited went to `_`, and nobody was told.</b>}
    </div>
  );
}

function Map({ st, v }: { st: State; v: Verdict }) {
  return (
    <table className="rpm-map">
      <caption className="label">Which arm takes which value</caption>
      <thead><tr><th scope="col">outcome</th>{COLS.map((c) => <th key={c} scope="col">tries {COL_NAME[c]}</th>)}</tr></thead>
      <tbody>
        {rows(st.variant).map((r) => (
          <tr key={r} className={r === "rateLimited" ? "new" : ""}>
            <th scope="row">{ROW_NAME[r]}</th>
            {COLS.map((c) => {
              const cell = v.cells.find((x) => x.row === r && x.col === c)!;
              const arm = st.arms[cell.arm];
              return (
                <td key={c} className={!cell.covered ? "open" : arm === "all" ? "all" : ""}>
                  {arm ? <><span className="rpm-num">{cell.arm + 1}</span> {DOES_NAME[DOES[arm]]}{!cell.covered && " (unproven)"}</> : "no arm"}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Tries({ run }: { run: Run }) {
  return (
    <ol className="rpm-tries" aria-label="Delivery attempts">
      {run.tries.map((t, i) => (
        <li key={i} className={t.next !== null ? "" : t.does === "done" ? "ok" : "end"}>{t.at} s: {t.got === "delivered" ? "200" : "429"}, {DOES_NAME[t.does]}</li>
      ))}
    </ol>
  );
}

const secs = (r: Run) => r.tries[r.tries.length - 1].at;

function Result({ st }: { st: State }) {
  if (!st.swallowed && !st.handled) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {st.swallowed && <>With `_` deciding for RateLimited, the webhook was tried {st.swallowed.tries.length} times in {secs(st.swallowed)} s and {st.swallowed.delivered ? "arrived" : "was then dropped"}. </>}
        {st.handled && <>With an arm of its own, it took {st.handled.tries.length} tries and {st.handled.delivered ? `arrived at ${secs(st.handled)} s` : "was dropped"}. </>}
        {st.sawError ? "Without the catch-all, the compiler named the missing case." : "Now take the catch-all out and see who tells you about the gap."}
      </p>
      <p className="pg-takeaway">A match must claim every value. Name the cases, and a new variant leaves a gap that the compiler reports. Write `_`, and the new variant already has an answer that nobody chose.</p>
    </div>
  );
}

export default function PatternMatching() {
  const { state: st, dispatch } = useModel(step, init);
  const v = check(st.arms, st.cond, st.variant);
  const spare = ARMS.filter((a) => !st.arms.includes(a) && (a !== "limited" || st.variant));
  return (
    <PgFrame title="Claim every case" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A webhook sender matches on (outcome, tries) after each attempt. The first arm that fits decides.{" "}
        <b>Add the variant RateLimited, then change the arms until the compiler would have told you about it.</b>
      </p>

      <PgPredict<Guess>
        question="The match below ends in `_`. A colleague adds a variant, RateLimited, to the enum. What does the compiler say about this match?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.sawSilence}
        answer={ANSWER}
        explain="`_` means every value not named above, and that includes values invented later. The match was complete before and it still is."
      />

      <div className="pg-actions">
        <PgButton primary={!st.variant} disabled={st.variant} onClick={() => dispatch({ type: "variant" })}>{st.variant ? "RateLimited is in the enum" : "Add variant RateLimited"}</PgButton>
        <PgButton primary={st.variant} disabled={!v.compiles} onClick={() => dispatch({ type: "deliver" })}>Send to a receiver over its limit</PgButton>
      </div>

      <div className="rpm-two">
        <div className="pg-card">
          <span className="label">match (outcome, tries)</span>
          <ol className="rpm-arms">
            {st.arms.map((a, i) => (
              <li key={a} className={(a === "all" ? "all" : "") + (v.unreachable.includes(i) ? " dead" : "")}>
                <span className="rpm-num">{i + 1}</span>
                <code>{armText(a, st.cond)}</code>
                <span className="rpm-btns">
                  <button className="pg-btn" disabled={i === 0} aria-label={`Move arm ${i + 1} up`} onClick={() => dispatch({ type: "up", i })}>↑</button>
                  <button className="pg-btn" aria-label={`Remove arm ${i + 1}`} onClick={() => dispatch({ type: "remove", i })}>×</button>
                </span>
              </li>
            ))}
          </ol>
          {spare.length > 0 && <span className="label">Add an arm at the end</span>}
          <div className="rpm-row">
            {spare.map((a) => <PgButton key={a} onClick={() => dispatch({ type: "add", id: a })}><code>{armText(a, st.cond)}</code></PgButton>)}
          </div>
          {st.arms.includes("retry") && (
            <div className="rpm-row">
              <span className="label">Tries in the retry arm</span>
              <PgChoice<Cond> label="Tries in the retry arm" value={st.cond} onChange={(cond) => dispatch({ type: "cond", cond })}
                options={[{ value: "any", label: "_" }, { value: "range", label: "0..=4" }, { value: "guard", label: "n if n < 5" }]} />
            </div>
          )}
        </div>
        <div className="pg-card">
          <Map st={st} v={v} />
          <Compiler st={st} v={v} />
        </div>
      </div>

      {st.run && (
        <div className="pg-card" aria-live="polite">
          <span className="label">One delivery, receiver limited for {LIMIT_SECONDS} s</span>
          <Tries run={st.run} />
          {!st.variant && <p className="pg-note">Until the variant exists, a 429 counts as any other 4xx refusal.</p>}
        </div>
      )}

      <Result st={st} />
      <p className="pg-note">A model. Its verdicts agree with rustc 1.90 on all 6,065 matches you can build here. The messages are shortened.</p>
      <PgSources links={[
        { title: "the rustc notes on pattern usefulness", href: "https://doc.rust-lang.org/nightly/nightly-rustc/rustc_pattern_analysis/usefulness/index.html" },
        { title: "Warnings for pattern matching by Luc Maranget", href: "http://moscova.inria.fr/~maranget/papers/warn/index.html" },
      ]} />
    </PgFrame>
  );
}
