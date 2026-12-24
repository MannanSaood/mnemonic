"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, LINE_IDS, MISTAKE, PREDICT_ANSWER, SOURCE_TEXT, blind, builds, errors, init, lineText, run, step, types,
  type Data, type LineId, type Note, type Predict, type Setup, type Source,
} from "./model";

const lineNo = (id: LineId | "job") => (id === "job" ? 1 : LINE_IDS.indexOf(id) + 2);

function outcomeText(s: Setup): { text: string; good: boolean } {
  const r = run(s);
  if (r.kind === "blocked") return { good: true, text: `Nothing ships. The build stops with ${r.count} error${r.count === 1 ? "" : "s"}.` };
  if (r.kind === "threw") {
    if (r.line === "job") return { good: true, text: `The worker rejects the message on line 1: ${r.message}. No receipt goes out.` };
    return { good: false, text: `The build is clean. The worker crashes on line ${lineNo(r.line)}: ${r.message}.` };
  }
  if (r.good) return { good: true, text: `The worker sends "${String(r.text)}" to ${String(r.to)}. Correct.` };
  return { good: false, text: `The build is clean. The worker sends ${typeof r.text === "string" ? `"${r.text}"` : String(r.text)} to ${String(r.to)}.` };
}

function takeaway(s: Setup): string {
  const n = blind(s).length;
  if (s.source === "unknown") return "unknown stops the program at the first use. You have to look at the value before the compiler lets anyone read it, so nothing can spread.";
  if (s.source === "any" && s.note === "payout") return "The any is still on line 1, and the annotation fenced it in. Everything below that line is checked against Payout again, though nobody has looked at the message.";
  if (s.source === "any" && s.note === "total") return "The annotation came too late. The lines above it, and the receipt that reads payout, are still any.";
  if (s.source === "any") return `One any on line 1 silenced ${n} lines, and four of them never mention job.`;
  if (s.source === "assert") return s.data === "renamed"
    ? "Every line is checked, against a type that is not true. The compiler took your word for the message."
    : "All five lines are checked again. What is left is your promise about the message. Change the message to test it.";
  return "The lines are checked against a type, and the type is checked against the message. The promise has something behind it.";
}

export default function AnyPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const errs = errors(st);
  const ty = types(st);
  const dark = blind(st);
  const ok = builds(st);
  const out = outcomeText(st);
  const reported = st.broken.filter((id) => errs[id] && !(id === "payout" && st.source === "unknown")).length;
  const planted = st.broken.length;

  return (
    <PgFrame title="Follow one any" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A worker takes a payout job from a queue and mails a receipt. <code>JSON.parse</code> returns <code>any</code>.</p>
        <p className="pg-rule"><b>Plant a mistake in a line and see who notices.</b> Then change how line 1 brings the job in.</p>
      </div>

      <PgPredict<Predict>
        question="job on line 1 is any. You write payout.mail on line 5 where the field is email. Line 5 never mentions job. Does the compiler report it?"
        options={[
          { value: "yes", label: "Yes, line 5 uses payout" },
          { value: "no", label: "No" },
          { value: "run", label: "Only when it runs" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>payout was read from an any, so payout is any too, and so is everything read from it. At run time the wrong name gives <code>undefined</code>, with no message about line 5 either.</>}
      />

      <div className="tsa-opts">
        <div><span className="label">Line 1 brings the job in as</span>
          <PgChoice<Source> label="Line 1 brings the job in as" value={st.source} onChange={(value) => dispatch({ type: "source", value })}
            options={[{ value: "any", label: "any" }, { value: "unknown", label: "unknown" }, { value: "assert", label: "as PayoutJob" }, { value: "check", label: "a checked PayoutJob" }]} /></div>
        <div><span className="label">Annotation</span>
          <PgChoice<Note> label="Annotation" value={st.note} onChange={(value) => dispatch({ type: "note", value })}
            options={[{ value: "none", label: "none" }, { value: "payout", label: "payout: Payout" }, { value: "total", label: "total: number" }]} /></div>
        <div><span className="label">The message really has</span>
          <PgChoice<Data> label="The message really has" value={st.data} onChange={(value) => dispatch({ type: "data", value })}
            options={[{ value: "promised", label: "email" }, { value: "renamed", label: "contactEmail" }]} /></div>
      </div>

      <ol className="tsa-code" aria-label="The program">
        <li className={st.source === "any" ? "dark" : ""}>
          <code>{SOURCE_TEXT[st.source]}</code>
          <span className="tsa-meta"><span className={"tsa-type" + (ty.job === "any" ? " any" : "")}>job: {ty.job}</span></span>
        </li>
        {LINE_IDS.map((id) => {
          const bad = st.broken.includes(id);
          const err = errs[id];
          const isDark = dark.includes(id);
          return (
            <li key={id} className={(isDark ? "dark" : "") + (err ? " err" : "") + (bad && !err ? " silent" : "")}>
              <code>{lineText(st, id)}</code>
              <span className="tsa-meta">
                {id !== "send" && <span className={"tsa-type" + (ty[id].includes("any") ? " any" : "")}>{id}: {ty[id]}</span>}
                <button className="pg-btn" aria-pressed={bad} onClick={() => dispatch({ type: "toggle", id })}
                  aria-label={`${bad ? "Fix" : "Plant a mistake in"} line ${lineNo(id)}`}>{bad ? "Fix it" : "Plant a mistake"}</button>
              </span>
              {err && <span className="tsa-note bad">error: {err}</span>}
              {bad && !err && <span className="tsa-note silent">{MISTAKE[id]} · {ok ? "no error" : "hidden until the error above is fixed"}</span>}
            </li>
          );
        })}
      </ol>

      <dl className="pg-stats">
        <div className={dark.length ? "bad" : ""}><dt>Lines not checked</dt><dd>{dark.length}/5</dd></div>
        <div><dt>Mistakes planted</dt><dd>{planted}</dd></div>
        <div className={reported < planted && ok ? "bad" : ""}><dt>Reported</dt><dd>{reported}</dd></div>
        <div><dt>Build</dt><dd>{ok ? "clean" : "stopped"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What your program does</span>
        <p className={"tsa-out " + (out.good ? "good" : "bad")} aria-live="polite">{out.text}</p>
        {planted > 0 && <p>You planted {planted} mistake{planted === 1 ? "" : "s"}. The compiler reported {reported}. {ok ? `${planted} went to production.` : "None went to production."}</p>}
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tsa-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "The Seven Sources of Unsoundness in TypeScript", href: "https://effectivetypescript.com/2021/05/06/unsoundness/" },
        { title: "the typescript-eslint no-unsafe rules", href: "https://typescript-eslint.io/rules/no-unsafe-assignment/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsa-opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
.tsa-opts > div { display: grid; gap: 4px; justify-items: start; }
.tsa-code { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); background: var(--bg); counter-reset: tsa; }
.tsa-code li { counter-increment: tsa; display: grid; grid-template-columns: 1.4em minmax(0, 1fr); gap: 3px 8px; padding: 6px 10px; border-left: 3px solid var(--good); transition: border-color .25s var(--ease), background-color .25s var(--ease); }
.tsa-code li + li { border-top: 1px solid var(--line); }
.tsa-code li::before { content: counter(tsa); font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); padding-top: 2px; }
.tsa-code li.dark { border-left-color: var(--pain); border-left-style: dashed; }
.tsa-code li.silent { background: var(--pain-bg); }
.tsa-code code { font-size: .76rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsa-code li.err code { text-decoration: underline wavy var(--pain); text-underline-offset: 3px; }
.tsa-meta { grid-column: 2; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; }
.tsa-meta .pg-btn { padding: 2px 8px; font-size: .78rem; margin-left: auto; }
.tsa-type { font-family: var(--f-code); font-size: .68rem; color: var(--good); overflow-wrap: anywhere; }
.tsa-type.any { color: var(--pain); }
.tsa-note { grid-column: 2; font-family: var(--f-code); font-size: .7rem; color: var(--pain); overflow-wrap: anywhere; }
.tsa-out { border-left: 3px solid var(--good); padding-left: 10px; margin: 0; overflow-wrap: anywhere; }
.tsa-out.bad { border-left-color: var(--pain); }
.tsa-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsa-todo li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tsa-code li { transition: none; } }
`;
