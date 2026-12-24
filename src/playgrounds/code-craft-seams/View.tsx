"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CALLERS, caught, code, cost, init, safe, smallest, step,
  type Dep, type Move, type World,
} from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
type Guess = "none" | "some" | "most";
const MOVE_LABEL: { value: Move; label: string; note: string }[] = [
  { value: "leave", label: "Leave it", note: "The test calls the real thing" },
  { value: "flag", label: "Test flag", note: "An if around the call, inside the function" },
  { value: "swap", label: "Swap module", note: "The test replaces the module from outside" },
  { value: "arg", label: "Optional argument", note: "Pass it in; existing callers keep working" },
  { value: "type", label: "Required interface", note: `A new type that all ${CALLERS} callers must pass` },
];
const DEP_LABEL: Record<Dep, string> = { clock: "The clock", card: "The card gateway", mail: "The mailer" };
const MARK = { pass: "✓", fail: "✗", blind: "?" } as const;
const WORDS = { pass: "passed", fail: "failed", blind: "cannot check" } as const;

export default function SeamsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const c = cost(st.moves);
  const best = smallest(st.world);
  const last = st.last;
  const blind = last?.checks.filter((x) => x.status === "blind").length ?? 0;
  const escaped = last ? last.charged + last.mailed : 0;
  const reached = safe(st);
  const extra = c.lines + c.callers > best.lines + best.callers;

  return (
    <PgFrame title="Find the seam" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="This function charges cards and has no tests. In Python or TypeScript, how many of its lines must change before you can test it safely?"
        options={[
          { value: "none", label: "None" },
          { value: "some", label: "A few" },
          { value: "most", label: "Most of it" },
        ]}
        value={guess}
        onChange={setGuess}
        revealed={reached || st.shipped}
        answer="none"
        explain={<>The test can swap the modules that the function calls, so the function stays as it is. Where that is impossible, as in Go or Rust, passing the calls in changes {smallest("compiled").lines} lines and no callers.</>}
      />

      <p className="pg-rule"><b>Choose how the test takes control of each call, then run it.</b> Every line you edit here is edited without a test, so change as few as you can.</p>

      <PgChoice<World> label="Language" value={st.world} onChange={(world) => dispatch({ type: "world", world })}
        options={[{ value: "dynamic", label: "Tests can swap modules" }, { value: "compiled", label: "They cannot" }]} />

      <div className="cs-code" aria-label="The function and its three outside calls">
        {code(st).map((l, i) => (
          <div key={i}>
            <pre className={"cs-ln" + (l.mark ? ` ${l.mark}` : "") + (l.dep ? " dep" : "")}>{l.text}</pre>
            {l.dep && (
              <div className="cs-pick">
                <PgChoice<Move> label={DEP_LABEL[l.dep]} value={st.moves[l.dep]} onChange={(move) => dispatch({ type: "move", dep: l.dep!, move })}
                  options={st.world === "compiled" ? MOVE_LABEL.filter((m) => m.value !== "swap") : MOVE_LABEL} />
              </div>
            )}
          </div>
        ))}
      </div>
      {st.world === "compiled" && <small className="cs-dim">Go and Rust have no optional arguments. There, the old function becomes a one-line wrapper that passes the real calls to a new one. The number of edited lines is the same.</small>}

      <div className="pg-actions">
        <PgButton primary disabled={st.shipped} onClick={() => dispatch({ type: "run" })}>Run the test</PgButton>
        {st.version === "old" && <PgButton primary={reached} onClick={() => dispatch({ type: "change" })}>Make the change: retry a declined card in 3 days</PgButton>}
        {caught(st) && !st.shipped && <PgButton primary onClick={() => dispatch({ type: "correct" })}>Correct the date</PgButton>}
        {st.version !== "old" && <PgButton disabled={st.shipped} onClick={() => dispatch({ type: "ship" })}>Ship it</PgButton>}
      </div>

      <div aria-live="polite" className="cs-run">
        {!last && <p className="pg-empty">{st.version === "old" ? "The test has not run with this setup yet." : "The code has changed. Run the test before you ship."}</p>}
        {last && (
          <>
            <p className={"cs-real" + (escaped ? " bad" : "")}>
              {escaped
                ? <><b>The test reached the real world.</b> {[last.charged ? n(last.charged, "real card charge") : "", last.mailed ? `${n(last.mailed, "email")} to real customers` : ""].filter(Boolean).join(" and ")}.</>
                : <b>Nothing real was touched.</b>}
            </p>
            <ul className="cs-checks">
              {last.checks.map((k) => (
                <li key={k.name} className={k.status}><span aria-hidden="true">{MARK[k.status]}</span><span><b>{k.name}</b><br /><small>{WORDS[k.status]}: {k.detail}</small></span></li>
              ))}
            </ul>
          </>
        )}
      </div>

      <dl className="pg-stats cs-stats">
        <div className={c.lines > best.lines ? "bad" : ""}><dt>Untested lines edited</dt><dd>{c.lines}</dd></div>
        <div className={c.callers ? "bad" : ""}><dt>Callers changed</dt><dd>{c.callers}</dd></div>
        <div className={blind ? "bad" : ""}><dt>Checks that work</dt><dd>{last ? `${5 - blind} of 5` : "–"}</dd></div>
        <div className={st.charged + st.mailed ? "bad" : ""}><dt>Real charges and emails</dt><dd>{st.charged + st.mailed}</dd></div>
      </dl>

      {st.shipped && (
        <div className="pg-result">
          <p><b>{st.version === "slip"
            ? "Shipped with a slip. Declined cards are retried after 30 days, and the customers use the service free until then."
            : "Shipped. Declined cards are tried again after 3 days."}</b></p>
          <p className="pg-takeaway">
            You edited {n(c.lines, "untested line")} and {n(c.callers, "caller")} to get the test in place, and it caused {n(st.charged, "real charge")} and {n(st.mailed, "real email")}.
            {st.version === "slip" ? (caught(st) ? " The test showed the wrong date, and it went out anyway." : last ? " The test ran, but it could not see the date." : " The test did not run on the new code.") : " The test caught the wrong date before a customer did."}
            {extra ? ` The smallest edit that works here is ${n(best.lines, "line")} and ${n(best.callers, "caller")}.` : ""}
            {" "}A seam lets the test decide what runs without an edit at that spot. Take the one that changes the least.
          </p>
        </div>
      )}

      <PgSources links={[{ title: "Martin Fowler on legacy seams", href: "https://martinfowler.com/bliki/LegacySeam.html" }]} />
    </PgFrame>
  );
}

const CSS = `
.cs-code { border: 1px solid var(--line); background: var(--surface); padding: 6px 0; min-width: 0; }
.cs-ln { margin: 0; padding: 1px 8px; font-size: .74rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.cs-ln.dep { font-weight: 700; padding-top: 5px; }
.cs-ln.edited { background: var(--pain-bg); box-shadow: inset 3px 0 0 var(--pain); }
.cs-ln.new { background: var(--good-bg); box-shadow: inset 3px 0 0 var(--good); }
.cs-pick { padding: 2px 8px 7px 24px; }
.cs-dim { color: var(--ink-2); font-size: .85rem; }
.cs-run { display: grid; gap: 8px; }
.cs-real { margin: 0; border-left: 3px solid var(--good); background: var(--good-bg); padding: 6px 10px; }
.cs-real.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cs-checks { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 6px; }
.cs-checks li { display: flex; gap: 8px; border: 1px solid var(--line); background: var(--bg); padding: 5px 8px; font-size: .86rem; line-height: 1.35; }
.cs-checks li > span:first-child { font-family: var(--f-code); font-weight: 700; }
.cs-checks .pass > span:first-child { color: var(--good); }
.cs-checks .fail { border-color: var(--pain); background: var(--pain-bg); }
.cs-checks .fail > span:first-child { color: var(--pain); }
.cs-checks .blind { border-style: dashed; color: var(--ink-2); }
@media (max-width: 760px) { .cs-stats { grid-template-columns: 1fr 1fr; } .cs-pick { padding-left: 8px; } }
`;
