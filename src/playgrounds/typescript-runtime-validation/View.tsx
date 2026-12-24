"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CHOICES, FIELDS, PREDICT_ANSWER, RIGHT_CENTS, WAY, WAYS, init, isTrue, json, kind, money, run, step, valueOf,
  type Action, type FieldId, type Predict, type Run, type State, type StepRun, type Way,
} from "./model";

function Field({ f, st, dispatch }: { f: FieldId; st: State; dispatch: (a: Action) => void }) {
  const v = valueOf(f, st.payload);
  const ok = isTrue(f, v);
  const why = CHOICES[f].values.find((x) => x.id === st.payload[f])!.why;
  return (
    <li className={"tsv-field" + (ok ? "" : " bad")}>
      <b>{f}</b>
      <PgChoice label={`${f} in the JSON`} value={st.payload[f]} onChange={(value) => dispatch({ type: "field", field: f, value })}
        options={CHOICES[f].values.map((x) => ({ value: x.id, label: x.id }))} />
      <span>the type says <code>{CHOICES[f].type}</code>, memory holds <code>{f === "plan" ? st.payload.plan : kind(v)}</code></span>
      <em>{ok ? "The type is true." : `The type is false: ${why}.`}</em>
    </li>
  );
}

function Step({ s, stopped }: { s: StepRun; stopped: boolean }) {
  return (
    <li className={"tsv-step" + (s.ran ? (s.ok ? " ok" : " bad") : " skipped") + (stopped ? " stop" : "")}>
      <code>{s.code}</code>
      <span>{s.result}</span>
    </li>
  );
}

function outcome(r: Run): string {
  if (r.stoppedAt === "edge") return "The program stopped where the JSON arrived. No money moved, and the error names the field.";
  if (r.sent === null) return `The payment provider received an amount of null${r.stoppedAt ? ", and then the program crashed" : ", and the program carried on"}.`;
  const wrong = r.sent !== RIGHT_CENTS;
  return `The customer was charged ${money(r.sent!)}${wrong ? `. The right bill is ${money(RIGHT_CENTS)}` : ""}${r.stoppedAt ? ", and then the program crashed" : ""}.`;
}

function takeaway(st: State, r: Run): string {
  const bad = FIELDS.filter((f) => !isTrue(f, valueOf(f, st.payload)));
  if (!bad.length) return st.way === "as"
    ? "It works, because today the service happens to send what the type says. Nothing in the program would notice if that changed. Change a field."
    : "The check passed, so everything after it can rely on the type. Change a field to see it do its work.";
  if (r.stoppedAt === "edge") return st.way === "schema"
    ? "The type was derived from the check, so there is no field that one knows and the other does not. After parse returns, the type is true."
    : "The hand-written check knew this field. Now send a wrong renewsOn, which was added to the type later.";
  if (st.way === "hand") return "The type lists renewsOn and the check does not. The compiler accepted return x, because x is any. Two lists of the same fields drift apart; deriving one from the other removes the second list.";
  if (r.stoppedAt === "receipt") return "The error appears at the receipt, after the charge and far from the cause. The stack trace points at the mail code, and the wrong value came in five steps earlier.";
  return `No step failed. as Account changed what the compiler believes about ${bad.join(" and ")}, and JavaScript went on calculating with what was really there.`;
}

export default function RuntimeValidationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = run(st.way, st.payload);
  const lies = FIELDS.filter((f) => !isTrue(f, valueOf(f, st.payload))).length;

  return (
    <PgFrame title="Is the type true?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A customer on the pro plan has 5 seats at $9.00 and invites one person. Your program loads the account from another team&apos;s service and charges for 6 seats, {money(RIGHT_CENTS)}. It compiles with no errors.</p>
        <p className="pg-rule"><b>Change what the service sends, and watch where your program notices.</b></p>
      </div>

      <PgPredict<Predict>
        question={'The service starts to send seats as "5", a string. The code says (await res.json()) as Account. What happens to the bill?'}
        options={[
          { value: "right", label: "It stays $54.00" },
          { value: "tenfold", label: "It becomes $459.00" },
          { value: "throws", label: "An error, no bill" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.done.includes("tenfold")}
        answer={PREDICT_ANSWER}
        explain={<>&quot;5&quot; + 1 joins two strings and gives &quot;51&quot;. Multiplying turns that into the number 51 again, so 51 seats are billed and every line succeeds.</>}
      />

      <div>
        <span className="label">What the service sends</span>
        <ul className="tsv-fields">{FIELDS.map((f) => <Field key={f} f={f} st={st} dispatch={dispatch} />)}</ul>
        <pre className="tsv-code"><code>{json(st.payload)}</code></pre>
      </div>

      <div className="tsv-in">
        <span className="label">How it enters your program</span>
        <div className="tsv-row">
          <PgChoice<Way> label="How the JSON enters" value={st.way} onChange={(value) => dispatch({ type: "way", value })}
            options={WAYS.map((w) => ({ value: w, label: WAY[w].label }))} />
          <PgChoice<"ts" | "js"> label="Which code to show" value={st.erased ? "js" : "ts"} onChange={(v) => dispatch({ type: "erased", value: v === "js" })}
            options={[{ value: "ts", label: "what you wrote" }, { value: "js", label: "what runs" }]} />
        </div>
        <pre className="tsv-code"><code>{st.erased ? WAY[st.way].runs : WAY[st.way].code}</code></pre>
      </div>

      <ol className="tsv-steps" aria-label="What the program does with the account">
        {r.steps.map((s) => <Step key={s.id} s={s} stopped={r.stoppedAt === s.id} />)}
      </ol>

      <dl className="pg-stats">
        <div className={lies ? "bad" : ""}><dt>Fields that lie</dt><dd>{lies}/3</dd></div>
        <div><dt>Compile errors</dt><dd>0</dd></div>
        <div className={r.sent !== undefined && r.sent !== RIGHT_CENTS ? "bad" : ""}><dt>Amount sent</dt><dd>{r.sent === undefined ? "none" : r.sent === null ? "null" : money(r.sent)}</dd></div>
        <div className={r.cachedBad ? "bad" : ""}><dt>Bad data cached</dt><dd>{r.cachedBad ? "yes" : "no"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What happened to this customer</span>
        <p aria-live="polite">{outcome(r)}</p>
        <p className="pg-takeaway">{takeaway(st, r)}</p>
      </div>

      <div className="tsv-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Parse, don't validate", href: "https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/" },
        { title: "the Zod documentation", href: "https://zod.dev/basics" },
        { title: "the TypeScript Playground's JS tab", href: "https://www.typescriptlang.org/play" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsv-fields { list-style: none; margin: 4px 0 8px; padding: 0; display: grid; gap: 8px; }
.tsv-field { border-left: 3px solid var(--good); background: var(--bg); padding: 6px 10px; display: grid; gap: 4px; justify-items: start; }
.tsv-field.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.tsv-field b { font-family: var(--f-code); font-size: .76rem; }
.tsv-field .pg-choice button { font-family: var(--f-code); font-size: .74rem; }
.tsv-field span { font-size: .84rem; color: var(--ink-2); }
.tsv-field em { font-style: normal; font-size: .84rem; color: var(--good); }
.tsv-field.bad em { color: var(--pain); }
.tsv-field code { font-size: .74rem; }
.tsv-code { margin: 0; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.tsv-in { display: grid; gap: 6px; }
.tsv-row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; }
.tsv-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.tsv-step { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 2px 12px; border-left: 3px solid var(--good); background: var(--surface); padding: 5px 10px; transition: opacity .2s var(--ease); }
.tsv-step code { font-size: .74rem; background: none; border: 0; padding: 0; overflow-wrap: anywhere; }
.tsv-step span { font-family: var(--f-code); font-size: .74rem; overflow-wrap: anywhere; color: var(--good); }
.tsv-step.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.tsv-step.bad span { color: var(--pain); }
.tsv-step.stop { outline: 2px solid var(--ink); outline-offset: -1px; }
.tsv-step.skipped { border-left-color: var(--line); opacity: .55; }
.tsv-step.skipped span { color: var(--ink-2); }
.tsv-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsv-todo li.done { color: var(--good); }
@media (max-width: 560px) { .tsv-step { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .tsv-step { transition: none; } }
`;
