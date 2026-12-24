"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CALLS, CALL_IDS, CHALLENGES, PREDICT_ANSWER, bodyError, callError, callText, init, link, runtime, score, signatureText, step, uses, verdict,
  type CallId, type Constraint, type Link, type Param, type Predict, type Returns, type Signature, type TypeArgs, type Verdict,
} from "./model";

const VERDICT: Record<Verdict, string> = { passes: "compiles, correct", caught: "bug caught", missed: "bug missed", falseAlarm: "false alarm" };

const LINK: Record<Link, string> = {
  none: "Nothing connects them. The caller gets the same type back whatever went in.",
  input: "T stands in one place. It reads the row type and then drops it.",
  output: "T stands in one place. Nothing going in can decide it, so the caller does.",
  linked: "T joins them. Credit notes in, a map of credit notes out.",
};

function Wire({ sig }: { sig: Signature }) {
  const l = link(sig);
  return (
    <div className={`tsg-wire ${l}`}>
      <span className="tsg-end in"><b>in</b><code>{sig.param}[]</code></span>
      <span className="tsg-line" aria-hidden="true"><i /></span>
      <span className="tsg-end out"><b>out</b><code>Map&lt;string, {sig.returns}&gt;</code></span>
      <p aria-live="polite">{LINK[l]}</p>
    </div>
  );
}

function Caller({ sig, id }: { sig: Signature; id: CallId }) {
  const v = verdict(sig, id);
  const err = callError(sig, id);
  const value = runtime(id);
  const good = v === "passes" || v === "caught";
  return (
    <li className={"tsg-call " + (good ? "good" : "bad")}>
      <div className="tsg-top"><span className="label">{CALLS[id].title}</span><b>{VERDICT[v]}</b></div>
      <code className={err ? "err" : ""}>{callText(sig, id)}</code>
      {err && <span className="tsg-error">error: {err}</span>}
      <span className="tsg-run">at run time: <b>{String(value)}</b>{CALLS[id].bug ? ` · ${CALLS[id].bug}` : ""}</span>
    </li>
  );
}

function takeaway(sig: Signature): string {
  const r = score(sig);
  const l = link(sig);
  if (sig.param === "unknown") return "unknown on the way in stops the function itself: the body may not read row.id. The input slot has to say what a row is.";
  if (l === "none" && sig.returns === "any") return "any goes in and any comes out. The compiler has stopped comparing, so it cannot tell the right callers from the wrong ones.";
  if (l === "none") return "unknown is honest, but the row type is lost, so the correct callers need a cast before they can read a field.";
  if (l === "input") return "T is declared, inferred and thrown away. Used once, it links nothing; the result is still " + sig.returns + ".";
  if (l === "output") return sig.args === "written"
    ? "Each caller writes the type it hopes for, and nothing compares it with the rows. This is a cast with nicer syntax. Move T into the input as well and the same wrong type argument is rejected."
    : "Nothing going in mentions T, so the compiler cannot infer it and falls back to the constraint. Write the type arguments by hand and see what it accepts.";
  if (r.body) return "The link works, but the body reads row.id and T could be anything. Say the least the function needs: an id.";
  if (sig.constraint === "Invoice") return "The constraint asks for a whole Invoice, though the body reads only id. A correct caller is refused for a field that nobody uses.";
  if (sig.args === "written") return "With T on both sides even a wrong type argument is checked against the rows. Leave it out and T is inferred for you.";
  return "T links the rows to the map, and { id: string } is the least the body needs. Both bugs are compile errors, and no caller had to write a type.";
}

export default function GenericsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { sig } = st;
  const r = score(sig);
  const body = bodyError(sig);
  const hasT = uses(sig) > 0;
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

  return (
    <PgFrame title="Link the input to the output" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A billing export calls <code>indexById</code> four times. Two calls are right. Two contain a bug that ends as <code>undefined</code> in the file.</p>
        <p className="pg-rule"><b>Build a signature that catches both bugs and leaves the good calls alone.</b></p>
      </div>

      <PgPredict<Predict>
        question="Put T in the return type only, and let each caller write it: indexById<Invoice>(creditNotes). What does the compiler say about that wrong type?"
        options={[
          { value: "error", label: "An error: the rows are credit notes" },
          { value: "silent", label: "Nothing" },
          { value: "runtime", label: "It compiles and throws at run time" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.done.includes("disguise")}
        answer={PREDICT_ANSWER}
        explain={<>The input never mentions T, so there is nothing to compare Invoice with. At run time types are gone, so nothing throws either; the field is simply undefined.</>}
      />

      <div className="tsg-slots">
        <div><span className="label">Rows going in</span>
          <PgChoice<Param> label="Rows going in" value={sig.param} onChange={(value) => dispatch({ type: "param", value })}
            options={[{ value: "any", label: "any[]" }, { value: "unknown", label: "unknown[]" }, { value: "T", label: "T[]" }]} /></div>
        <div><span className="label">Values coming out</span>
          <PgChoice<Returns> label="Values coming out" value={sig.returns} onChange={(value) => dispatch({ type: "returns", value })}
            options={[{ value: "any", label: "any" }, { value: "unknown", label: "unknown" }, { value: "T", label: "T" }]} /></div>
        {hasT && <div><span className="label">What T must have</span>
          <PgChoice<Constraint> label="What T must have" value={sig.constraint} onChange={(value) => dispatch({ type: "constraint", value })}
            options={[{ value: "none", label: "nothing" }, { value: "id", label: "{ id: string }" }, { value: "Invoice", label: "all of Invoice" }]} /></div>}
        {hasT && <div><span className="label">Who picks T</span>
          <PgChoice<TypeArgs> label="Who picks T" value={sig.args} onChange={(value) => dispatch({ type: "args", value })}
            options={[{ value: "inferred", label: "the compiler infers it" }, { value: "written", label: "the caller writes it" }]} /></div>}
      </div>

      <div className="tsg-sig">
        <code>{signatureText(sig)}</code>
        <code className={"tsg-body" + (body ? " err" : "")}>{"  for (const row of rows) byId.set(row.id, row);"}</code>
        {body && <span className="tsg-error">error: {body}</span>}
      </div>
      <Wire sig={sig} />

      <ul className="tsg-calls" aria-label="The four callers">
        {CALL_IDS.map((id) => <Caller key={id} sig={sig} id={id} />)}
      </ul>

      <dl className="pg-stats">
        <div className={r.missed ? "bad" : ""}><dt>Bugs caught</dt><dd>{r.caught}/2</dd></div>
        <div className={r.falseAlarms ? "bad" : ""}><dt>False alarms</dt><dd>{r.falseAlarms}</dd></div>
        <div className={r.body ? "bad" : ""}><dt>Body compiles</dt><dd>{r.body ? "no" : "yes"}</dd></div>
        <div className={hasT && uses(sig) < 2 ? "bad" : ""}><dt>Places T is used</dt><dd>{uses(sig)}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What your signature does</span>
        <p>T is used in {n(uses(sig), "place")}. The compiler catches {r.caught} of the 2 bugs and refuses {n(r.falseAlarms, "correct call")}. The run-time values are the same for every signature.</p>
        <p className="pg-takeaway" aria-live="polite">{takeaway(sig)}</p>
      </div>

      <div className="tsg-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "The Golden Rule of Generics", href: "https://effectivetypescript.com/2020/08/12/generics-golden-rule/" },
        { title: "the TypeScript Handbook on good generic functions", href: "https://www.typescriptlang.org/docs/handbook/2/functions.html#guidelines-for-writing-good-generic-functions" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsg-slots { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
.tsg-slots > div { display: grid; gap: 4px; justify-items: start; }
.tsg-sig { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 3px; }
.tsg-sig code, .tsg-call code { font-size: .76rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsg-sig .tsg-body { color: var(--ink-2); }
.tsg-sig code.err, .tsg-call code.err { text-decoration: underline wavy var(--pain); text-underline-offset: 3px; }
.tsg-error { font-family: var(--f-code); font-size: .7rem; color: var(--pain); overflow-wrap: anywhere; }
.tsg-wire { display: grid; grid-template-columns: auto minmax(24px, 1fr) auto; align-items: center; gap: 0; }
.tsg-wire p { grid-column: 1 / -1; margin: 6px 0 0; font-size: .95rem; }
.tsg-end { border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; display: grid; gap: 1px; min-width: 0; }
.tsg-end b { font-family: var(--f-code); font-size: .6rem; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-2); }
.tsg-end code { font-size: .74rem; background: none; padding: 0; border: 0; }
.tsg-line { height: 2px; background: repeating-linear-gradient(90deg, var(--line) 0 5px, transparent 5px 10px); }
.tsg-line i { display: block; height: 100%; width: 0; background: var(--accent); transition: width .3s var(--ease); }
.tsg-wire.linked .tsg-line i { width: 100%; }
.tsg-wire.linked .tsg-end, .tsg-wire.input .in, .tsg-wire.output .out { border-color: var(--accent); }
.tsg-wire.linked code, .tsg-wire.input .in code, .tsg-wire.output .out code { color: var(--accent); }
.tsg-calls { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px; }
.tsg-call { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); padding: 7px 10px; display: grid; gap: 4px; align-content: start; min-width: 0; }
.tsg-call.bad { border-left-color: var(--pain); }
.tsg-top { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.tsg-top b { font-family: var(--f-code); font-size: .66rem; letter-spacing: .05em; text-transform: uppercase; color: var(--good); }
.tsg-call.bad .tsg-top b { color: var(--pain); }
.tsg-run { font-size: .84rem; color: var(--ink-2); }
.tsg-run b { font-family: var(--f-code); color: var(--ink); }
.tsg-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsg-todo li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tsg-line i { transition: none; } }
`;
