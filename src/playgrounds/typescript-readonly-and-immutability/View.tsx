"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, HANDINGS, LINES, PREDICT_ANSWER, TYPINGS, count, everyone, handText, init, outcome, step, typeText,
  type Handing, type Outcome, type Predict, type State, type Typing,
} from "./model";

const LABEL: Record<Outcome, string> = { compile: "Does not compile", throws: "Throws a TypeError", own: "Changes a private copy", all: "Changes it for everybody" };

function takeaway(s: State): string {
  if (s.tried.length === 0) return "Run a line to see how far it gets.";
  if (s.handing === "frozen") return s.typing === "deep"
    ? "The type reports what it can see before the code runs, and the frozen object refuses the rest. That is the pair to use for shared data."
    : "The object refuses every holder on every level. The type does not say so everywhere, so people find out when the code runs.";
  if (s.handing === "outer") return "Object.freeze works on one level, the same as readonly. The list inside needs a freeze of its own.";
  if (s.handing === "copy") return "Copies protect the callers from each other. Whoever holds the stored object can still change it.";
  if (s.typing === "deep") return "The type covers both levels now. It binds those who use this type, and the helper and the loader use another one.";
  if (s.typing === "fields") return "readonly on the fields refuses one assignment. The list behind the field and the other holders are not covered.";
  return "Everybody who holds the object can change it, and everybody sees the change.";
}

export default function ReadonlyPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const seen = everyone(st);

  return (
    <PgFrame title="Who can still change the plan" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A cache holds one plan with 10 seats and two features. All customers on the plan share it. Four lines of code try to change it.</p>
        <p className="pg-rule"><b>Run the lines and watch the plan that the other customers see. Then find a setup in which it stays as it is.</b></p>
      </div>

      <PgPredict<Predict>
        question={'All fields of the plan are readonly. A caller writes plan.features.push("sso"). What happens?'}
        options={[
          { value: "compile", label: "It does not compile" },
          { value: "own", label: "Only the caller's plan changes" },
          { value: "all", label: "Every customer gets sso" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>readonly keeps you from putting another list into the field. The push changes the list that is already there, and there is only one.</>}
      />

      <div className="tsro-opts">
        <div><span className="label">Where the type says readonly</span>
          <PgChoice<Typing> label="Where the type says readonly" value={st.typing} onChange={(typing) => dispatch({ type: "set", part: { typing } })}
            options={TYPINGS.map((t) => ({ value: t.id, label: t.label }))} /></div>
        <div><span className="label">What a caller gets</span>
          <PgChoice<Handing> label="What a caller gets" value={st.handing} onChange={(handing) => dispatch({ type: "set", part: { handing } })}
            options={HANDINGS.map((h) => ({ value: h.id, label: h.label }))} /></div>
      </div>

      <div className="tsro-code">
        <pre><code>{typeText(st.typing)}</code></pre>
        <pre><code>{handText(st.handing)}{"\n\nfunction grow(p: { seats: number }) {\n  p.seats = 500;\n}"}</code></pre>
      </div>

      <ol className="tsro-list">
        {LINES.map((l) => {
          const o = outcome(l.id, st);
          const ran = st.tried.includes(l.id);
          return (
            <li key={l.id} className={ran ? o.result : ""}>
              <div className="tsro-top"><span>{l.title}</span>{!ran && <PgButton onClick={() => dispatch({ type: "run", id: l.id })}>Run</PgButton>}</div>
              <code>{l.code}</code>
              {ran && <p aria-live="polite"><b>{LABEL[o.result]}.</b> {o.why}</p>}
            </li>
          );
        })}
      </ol>
      {st.tried.length < LINES.length && <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "runAll" })}>Run all four</PgButton></div>}

      <div className="tsro-plan" aria-live="polite">
        <span className="label">The plan that all other customers see</span>
        <p className={seen.seats === 10 ? "" : "bad"}><span>seats</span><b key={seen.seats} className={reduced ? "" : "move"}>{seen.seats}</b></p>
        <p className={seen.features.length === 2 ? "" : "bad"}><span>features</span>{seen.features.map((f, i) => <b key={i} className={(i > 1 ? "new" : "") + (reduced ? "" : " move")}>{f}</b>)}</p>
      </div>

      <div className="pg-result">
        <span className="label">What your setup did</span>
        <p>You ran {st.tried.length} line{st.tried.length === 1 ? "" : "s"}. The compiler refused {count(st, "compile")}, the frozen object refused {count(st, "throws")}, {count(st, "own")} changed a private copy, and {count(st, "all")} changed the plan for everybody.</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tsro-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "the TypeScript handbook on readonly properties", href: "https://www.typescriptlang.org/docs/handbook/2/objects.html#readonly-properties" },
        { title: "MDN on Object.freeze", href: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/freeze" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsro-opts { display: flex; flex-wrap: wrap; gap: 10px 20px; }
.tsro-opts > div { display: grid; gap: 4px; justify-items: start; }
.tsro-code { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(250px, 100%), 1fr)); gap: 10px; }
.tsro-code pre { margin: 0; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; }
.tsro-code code, .tsro-list code { font-size: .78rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; border: 0; padding: 0; }
.tsro-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(270px, 100%), 1fr)); gap: 8px; }
.tsro-list li { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 5px; align-content: start; }
.tsro-list li.compile, .tsro-list li.throws { border-left-color: var(--good); }
.tsro-list li.own { border-left-color: var(--accent); }
.tsro-list li.all { border-left-color: var(--pain); }
.tsro-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 30px; }
.tsro-list p { margin: 0; font-size: .92rem; color: var(--ink-2); }
.tsro-list p b { color: var(--ink); }
.tsro-plan { border: 1px solid var(--accent); background: var(--bg); padding: 10px 12px; display: grid; gap: 6px; }
.tsro-plan p { margin: 0; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.tsro-plan p span { min-width: 5.5em; color: var(--ink-2); font-size: .9rem; }
.tsro-plan b { font-family: var(--f-code); font-size: .82rem; border: 1px solid var(--line); background: var(--surface); padding: 2px 8px; }
.tsro-plan .bad b:first-of-type:last-of-type, .tsro-plan b.new { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.tsro-plan b.move { animation: pg-hop .3s var(--ease) both; }
.tsro-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsro-todo li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tsro-plan b.move { animation: none; } }
`;
