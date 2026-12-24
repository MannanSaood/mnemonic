"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CALLERS, CHALLENGES, EVENTS, PREDICT_ANSWER, callerText, compileError, errorsIn, functionText, init, outcome, step,
  type EventId, type Predict, type State, type Style, type Tone,
} from "./model";

const TONE: Record<Tone, { label: string; good: boolean }> = {
  right: { label: "Right answer", good: true },
  vague: { label: "Vague answer", good: false },
  hidden: { label: "Bug hidden", good: false },
  crash: { label: "Internal error", good: false },
  lost: { label: "Failure lost", good: false },
  reported: { label: "Reported as a bug", good: true },
  unbuilt: { label: "Does not build", good: true },
};

function takeaway(s: State): string {
  const errs = errorsIn(s).length;
  if (s.event === "bug") return s.style === "throw"
    ? "A catch that expects refusals also gets every bug below it. Expected failures and bugs travel on the same road here."
    : "Expected failures come back as values, so whatever is thrown is a bug. It passes the callers and reaches the place that reports it.";
  if (s.style === "throw") return s.added
    ? "The type of redeem did not change, so no caller did either. You find out from the customers."
    : "The type says Discount. Nothing in it tells a caller that a code can be refused.";
  if (s.style === "null") return errs
    ? "The type says that there may be no discount, and the caller that forgot is an error."
    : "null has room for one kind of failure. A second reason looks like the first, so nobody is told about it.";
  if (errs) return "The failure is part of the type. Every caller that uses the result has to look at it, and a new reason asks for its own text.";
  return "Everything that uses the result is right. The renewal job never looks at it, and the compiler does not mind. A review or a test has to catch that.";
}

export default function ErrorHandlingPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const errs = errorsIn(st);
  const seen = CALLERS.map((c) => outcome(c.id, st, st.event));
  const bad = seen.filter((x) => !TONE[x.tone].good).length;

  return (
    <PgFrame title="Who hears about a new failure" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Three places call <code>redeem(code)</code>. One handles a refused code, one forgot, and one ignores what comes back.</p>
        <p className="pg-rule"><b>Give redeem a second way to fail, and see which callers hear about it.</b></p>
      </div>

      <PgPredict<Predict>
        question="redeem throws when a code has expired. You add a rule: it also throws when the customer has used the code before. How many of the three callers stop compiling?"
        options={[{ value: "0", label: "None" }, { value: "1", label: "One" }, { value: "3", label: "All three" }]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>The type of <code>redeem</code> is still <code>Discount</code>. What a function throws is not part of its type, so there is nothing to compare.</>}
      />

      <div className="tseh-opts">
        <div><span className="label">How redeem says no</span>
          <PgChoice<Style> label="How redeem says no" value={st.style} onChange={(value) => dispatch({ type: "style", value })}
            options={[{ value: "throw", label: "throws" }, { value: "null", label: "returns null" }, { value: "result", label: "returns a result" }]} /></div>
        <div><span className="label">What happens now</span>
          <PgChoice<EventId> label="What happens now" value={st.event} onChange={(value) => dispatch({ type: "event", value })}
            options={EVENTS.filter((e) => e.id !== "used" || st.added).map((e) => ({ value: e.id, label: e.label }))} /></div>
      </div>
      <div className="tseh-btns">
        <button className="pg-btn primary" aria-pressed={st.added} onClick={() => dispatch({ type: "add", value: !st.added })}>{st.added ? "Remove the rule: used once" : "Add the rule: used once"}</button>
        <button className="pg-btn" disabled={errs.length === 0} onClick={() => dispatch({ type: "fix" })}>Fix what the compiler reports ({errs.length})</button>
      </div>

      <pre className="tseh-fn"><code>{functionText(st)}</code></pre>

      <ul className={"tseh-callers" + (reduced ? "" : " move")} aria-live="polite" key={`${st.style}${st.added}${st.handled}${st.texted}${st.event}`}>
        {CALLERS.map((c, i) => {
          const err = compileError(c.id, st);
          const o = seen[i];
          return (
            <li key={c.id} className={TONE[o.tone].good ? "good" : "bad"} style={{ animationDelay: `${i * 90}ms` }}>
              <div className="tseh-top"><b>{c.title}</b><span>{c.note}</span></div>
              <pre><code>{callerText(c.id, st)}</code></pre>
              <p className="tseh-c"><span className="label">Compiler</span> {err ?? "No error."}</p>
              <p><b>{TONE[o.tone].label}.</b> {o.answer ? <>It answers <q>{o.answer}</q> </> : null}{o.why}</p>
            </li>
          );
        })}
      </ul>

      <dl className="pg-stats">
        <div><dt>Callers with a compile error</dt><dd>{errs.length}</dd></div>
        <div><dt>Callers that go wrong now</dt><dd>{bad}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What your design did</span>
        <p>The compiler named {errs.length} of 3 callers before anything shipped. With {EVENTS.find((e) => e.id === st.event)!.label.replace(/^./, (x) => x.toLowerCase())}, {bad} of 3 {bad === 1 ? "goes" : "go"} wrong in production.</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tseh-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "To Throw or Not to Throw in TypeScript? by Chris Krycho", href: "https://v5.chriskrycho.com/notes/to-throw-or-not-to-throw-in-typescript/" },
        { title: "the TSConfig reference on catch variables", href: "https://www.typescriptlang.org/tsconfig/useUnknownInCatchVariables.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tseh-opts { display: flex; flex-wrap: wrap; gap: 10px 20px; }
.tseh-opts > div { display: grid; gap: 4px; justify-items: start; }
.tseh-btns { display: flex; flex-wrap: wrap; gap: 8px; }
.tseh-fn { margin: 0; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; }
.tseh-fn code, .tseh-callers code { font-size: .76rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tseh-callers { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
.tseh-callers li { border: 1px solid var(--line); border-top: 3px solid var(--good); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; align-content: start; }
.tseh-callers li.bad { border-top-color: var(--accent); border-top-style: dashed; }
.tseh-callers.move li { animation: pg-hop .3s var(--ease) both; }
.tseh-callers pre { margin: 0; border: 1px solid var(--line); background: var(--bg); padding: 6px 8px; }
.tseh-callers p { margin: 0; font-size: .92rem; overflow-wrap: anywhere; }
.tseh-callers li.good p b { color: var(--good); }
.tseh-top { display: grid; }
.tseh-top span, .tseh-c { color: var(--ink-2); font-size: .88rem; }
.tseh-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tseh-todo li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tseh-callers.move li { animation: none; } }
`;
