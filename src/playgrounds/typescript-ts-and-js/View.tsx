"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ASKED_MS, CHALLENGES, PREDICT_ANSWER, TRIES, WAY, WAYS, casesOf, checker, hasRun, init, output, revealed, right, run, step, thrown, totalSeconds, why,
  type Failure, type Outcome, type Predict, type Runner, type State, type Way,
} from "./model";

const secs = (ms: number | undefined) => (ms === undefined ? "undefined" : `${ms / 1000} s`);

function headline(o: Outcome): string {
  if (o.kind === "refused") return "The file does not start. ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX";
  if (o.kind === "throws") return `ReferenceError: ${o.message}. No retry takes place.`;
  if (o.ms.some((m) => m === undefined)) return `${TRIES} tries with no wait between them.`;
  return `${TRIES} tries with ${totalSeconds(o)} seconds of waiting in total.`;
}

function takeaway(s: State): string {
  if (!hasRun(s)) return "Read what the checker says, cut the types out, and read what is left. Then run it.";
  if (s.way === "cast") return s.failure === "reset"
    ? "The checker was satisfied and the program was wrong. An assertion talks to the checker only. Try a way that leaves something behind for the program to look at."
    : "The same code with the other error does not wait at all. Switch the error and run again.";
  if (s.way === "interface") return "The checker told you, and the output appeared anyway. Checking and producing JavaScript are separate jobs, so make a failed check stop your build.";
  if (s.way === "short") return s.runner === "strip"
    ? "The class itself is fine. Only the short form needs code that nobody wrote. Write the field out, or build with tsc."
    : "tsc wrote the field and the assignment for you. Choose Node directly and see whether that still works.";
  return "If a line would still mean something with all types cut out, the program can rely on it.";
}

export default function ErasurePlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const ran = hasRun(s);
  const o = run(s);
  const js = output(s.way, s.runner);
  const messages = checker(s.way);
  const message = messages.length > 0;
  const cases = casesOf(s);
  const good = cases.filter(right).length;

  return (
    <PgFrame title="Cut the types out" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A worker sends mail and tries {TRIES} times. If the provider answers 429, the worker should wait the {ASKED_MS / 1000} seconds it asks for. After any other error it waits 1, 2, 3, 4 and 5 seconds.</p>
        <p className="pg-rule"><b>Pick how the code recognises a 429. Cut the types out, then run what is left.</b></p>
      </div>

      <PgPredict<Predict>
        question="The connection breaks. The code says (err as RateLimited).retryAfterMs, and this error has no such field. What does the worker do?"
        options={[
          { value: "throws", label: "The cast fails with an error" },
          { value: "backoff", label: "It waits 1 to 5 seconds" },
          { value: "none", label: "It retries without waiting" },
        ]}
        value={s.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)}
        answer={PREDICT_ANSWER}
        explain={<>The words <code>as RateLimited</code> are gone before the program starts, so no cast is left that could fail. The field is undefined, and a timer with undefined fires at once.</>}
      />

      <div className="tsje-ways" role="radiogroup" aria-label="How the code recognises a 429">
        {WAYS.map((w: Way) => {
          const mine = cases.filter((k) => k.way === w);
          return (
            <button key={w} role="radio" aria-checked={s.way === w} className="tsje-way" onClick={() => dispatch({ type: "way", value: w })}>
              <span>{WAY[w].label}</span>
              <i>{mine.length === 0 ? "not run" : `${mine.filter(right).length} of ${mine.length} right`}</i>
            </button>
          );
        })}
      </div>

      <div className="tsje-opts">
        <div><span className="label">What went wrong</span>
          <PgChoice<Failure> label="What went wrong" value={s.failure} onChange={(value) => dispatch({ type: "failure", value })}
            options={[{ value: "reset", label: "Connection broke" }, { value: "limited", label: "Provider said 429" }]} /></div>
        <div><span className="label">How it is started</span>
          <PgChoice<Runner> label="How it is started" value={s.runner} onChange={(value) => dispatch({ type: "runner", value })}
            options={[{ value: "tsc", label: "tsc, then node" }, { value: "strip", label: "node worker.ts" }]} /></div>
      </div>

      <div className="tsje-lanes">
        <div className="tsje-lane">
          <span className="label">{s.cut ? "The same file, types cut out" : "worker.ts"}</span>
          <pre className={"tsje-code" + (s.cut ? " cut" : "") + (reduced ? " still" : "")}>
            {WAY[s.way].lines.map((l, i) => (
              <code key={`${s.way}-${i}`}>{l.map((p, j) => (
                p.kind === "code" ? <span key={j}>{p.text}</span>
                  : p.kind === "type" ? <s key={j} className="tsje-type">{p.text}</s>
                    : <b key={j} className="tsje-extra">{p.text}</b>
              ))}</code>
            ))}
          </pre>
          <p className={"tsje-line " + (message ? "no" : "ok")}><span className="label">Checker</span>{message ? `${messages.length} errors. ${messages.join(" ")}` : "no errors."}</p>
        </div>
        <div className="tsje-lane">
          <span className="label">What runs</span>
          {s.cut ? (
            <pre className="tsje-code">
              {js ? js.map((l, i) => <code key={i}>{l}</code>) : <code className="bad">Node stops here: a parameter property is not supported in strip-only mode.</code>}
            </pre>
          ) : <p className="pg-empty">Cut the types out to see it.</p>}
          <p className="tsje-line"><span className="label">Error</span><code>{thrown(s.way, s.failure)}</code></p>
        </div>
      </div>

      <div className="pg-actions">
        <button className="pg-btn" onClick={() => dispatch({ type: "cut" })} aria-pressed={s.cut}>{s.cut ? "Put the types back" : "Cut the types out"}</button>
        <button className="pg-btn primary" onClick={() => dispatch({ type: "run" })} disabled={ran && s.cut}>{message ? "Run it anyway" : "Run it"}</button>
      </div>

      <div className="tsje-run" aria-live="polite">
        {ran ? (
          <>
            <p className={"tsje-line " + (right(s) ? "ok" : "no")}><span className="label">Run</span>{headline(o)} {why(s)}</p>
            {o.kind === "waits" && (
              <ol className="tsje-time" aria-label="The wait after each try">
                {o.ms.map((m, i) => (
                  <li key={i} className={m === undefined ? "none" : ""} style={{ flexGrow: m === undefined ? 0 : m }}><b>try {i + 1}</b><span>{secs(m)}</span></li>
                ))}
              </ol>
            )}
          </>
        ) : <p className="pg-empty">Not run with these settings yet.</p>}
      </div>

      <dl className="pg-stats">
        <div><dt>Runs</dt><dd>{cases.length}</dd></div>
        <div><dt>Right</dt><dd>{good}</dd></div>
        <div className={cases.length > good ? "bad" : ""}><dt>Wrong</dt><dd>{cases.length - good}</dd></div>
        <div className={message ? "bad" : ""}><dt>Checker</dt><dd>{message ? `${messages.length} errors` : "clean"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{cases.length === 0 ? "Nothing has run yet." : `You ran ${cases.length} ${cases.length === 1 ? "program" : "programs"}. ${good} waited as they should. The checker had accepted ${cases.filter((k) => !right(k) && !checker(k.way).length).length} of the ${cases.length - good} that did not.`}</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>

      <div className="tsje-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={s.done.includes(c.id) ? "done" : ""}>{s.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "the TypeScript Playground, which shows the emitted JavaScript", href: "https://www.typescriptlang.org/play/" },
        { title: "the Node.js page on type stripping", href: "https://nodejs.org/api/typescript.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsje-ways { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px; }
.tsje-way { display: grid; gap: 2px; text-align: left; align-content: space-between; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 7px 9px; font-size: .9rem; }
.tsje-way i { font-style: normal; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.tsje-way[aria-checked="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.tsje-opts { display: flex; flex-wrap: wrap; gap: 10px 24px; }
.tsje-opts > div { display: grid; gap: 4px; }
.tsje-lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); gap: 10px; }
.tsje-lane { display: grid; gap: 8px; align-content: start; min-width: 0; border: 1px solid var(--line); background: var(--bg); padding: 10px; }
.tsje-code { margin: 0; display: grid; gap: 3px; background: var(--surface); border: 1px solid var(--line); padding: 8px 10px; white-space: normal; }
.tsje-code code { font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsje-code code.bad { color: var(--pain); }
.tsje-type { text-decoration: none; color: var(--accent); background: var(--hl); transition: opacity .35s var(--ease); }
.tsje-code.cut .tsje-type { text-decoration: line-through; opacity: .38; background: none; }
.tsje-code.still .tsje-type { transition: none; }
.tsje-extra { font-weight: 600; color: var(--pain); background: var(--pain-bg); }
.tsje-line { margin: 0; border-left: 3px solid var(--line); padding-left: 10px; font-size: .95rem; overflow-wrap: anywhere; }
.tsje-line.ok { border-left-color: var(--good); }
.tsje-line.no { border-left-color: var(--pain); }
.tsje-line .label { margin-right: 8px; }
.tsje-line code { font-size: .76rem; }
.tsje-run { display: grid; gap: 8px; min-width: 0; }
.tsje-time { list-style: none; margin: 0; padding: 0; display: flex; gap: 2px; min-width: 0; }
.tsje-time li { flex: 1 1 0; min-width: 44px; border: 1px solid var(--good); background: var(--good-bg); padding: 4px 5px; display: grid; font-family: var(--f-code); font-size: .64rem; overflow-wrap: anywhere; }
.tsje-time li.none { flex: 0 0 62px; border-color: var(--pain); background: var(--pain-bg); }
.tsje-time b { font-weight: 500; color: var(--ink-2); }
.tsje-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsje-todo li.done { color: var(--good); }
@media (max-width: 420px) { .tsje-time li.none { flex-basis: 50px; } .tsje-time li { min-width: 40px; } }
@media (prefers-reduced-motion: reduce) { .tsje-type { transition: none; } }
`;
