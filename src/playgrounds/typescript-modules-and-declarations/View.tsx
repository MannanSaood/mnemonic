"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  APP, CHALLENGES, FORMS, OUTCOME, PREDICT_ANSWER, SHAPE, SHAPES, TOOLS, count, init, left, step,
  type Form, type Predict, type Release, type Shape, type State,
} from "./model";

const WHY = (r: Release): string => {
  switch (r.verdict) {
    case "works": return "Declaration and code agree, and the call fits both.";
    case "stopped": return r.code === r.decl
      ? "The declaration told the truth, so the compiler found the call that no longer fits."
      : "The build stopped, although the declaration describes another change than the one that was made. The message sends you to the wrong fix.";
    case "broken": return "The compiler read tax.d.ts and found nothing wrong with it. It never opened tax.js.";
    case "alarm": return "The code would have worked. The declaration promises something else, and the compiler believes the declaration.";
  }
};

function takeaway(s: State): string {
  if (s.last?.generated) return "tax.d.ts is now written from the code on every build, so it changes when the code changes.";
  if (count(s, "broken")) return "Nothing compares a hand-written declaration with the code. The person who changes one has to remember the other.";
  return "So far the declaration has been right. Change tax.js and leave tax.d.ts as it is.";
}

export default function DeclarationsPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const r = s.last;
  const err = SHAPE[s.decl].error;
  const n = s.releases.length;

  return (
    <PgFrame title="Promise and code" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>billing.ts calls rateFor from a tax package. The package is JavaScript, with a declaration file next to it. An invoice over €100.00 goes to Switzerland, a country that is not in the table.</p>
        <p className="pg-rule"><b>Change what tax.js does, decide whether tax.d.ts follows, and release.</b></p>
      </div>

      <PgPredict<Predict>
        question="tax.js starts to return null for a country without a rate. tax.d.ts still says number. What does the compiler report?"
        options={[
          { value: "app", label: "An error in billing.ts" },
          { value: "decl", label: "An error in tax.d.ts" },
          { value: "nothing", label: "Nothing" },
        ]}
        value={s.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer={PREDICT_ANSWER}
        explain="Where a .d.ts file exists, the compiler reads it in place of the JavaScript. It cannot notice that the two disagree, because it has seen only one of them."
      />

      <div className="tsdecl-two">
        <div className="tsdecl-file">
          <span className="label">tax.js · what runs</span>
          <PgChoice<Shape> label="What rateFor does" value={s.code} onChange={(value) => dispatch({ type: "code", value })}
            options={SHAPES.map((x) => ({ value: x, label: SHAPE[x].label }))} />
          <pre><code>{SHAPE[s.code].js}</code></pre>
        </div>
        <div className={"tsdecl-file" + (s.decl === s.code ? "" : " differs")}>
          <span className="label">tax.d.ts · what the compiler reads</span>
          <PgChoice<"hand" | "gen"> label="Who writes tax.d.ts" value={s.generated ? "gen" : "hand"} onChange={(v) => dispatch({ type: "generated", value: v === "gen" })}
            options={[{ value: "hand", label: "written by hand" }, { value: "gen", label: "generated from the code" }]} />
          {!s.generated && <PgChoice<Shape> label="What tax.d.ts says about rateFor" value={s.decl} onChange={(value) => dispatch({ type: "decl", value })}
            options={SHAPES.map((x) => ({ value: x, label: SHAPE[x].label }))} />}
          <pre><code>{SHAPE[s.decl].dts}</code></pre>
          {s.decl !== s.code && <p className="tsdecl-diff">Not true: rateFor {SHAPE[s.code].says}.</p>}
        </div>
      </div>

      <div className="tsdecl-file">
        <span className="label">billing.ts</span>
        <pre><code>{APP}</code></pre>
        <p className={err ? "tsdecl-bad" : "tsdecl-good"} aria-live="polite">{err ? `tsc: ${err}` : "tsc: no errors"}</p>
      </div>

      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "release" })}>Release</PgButton></div>

      {r && (
        <ol className={"tsdecl-steps" + (reduced ? "" : " move")} key={n} aria-live="polite">
          <li className={r.verdict === "works" || r.verdict === "broken" ? "good" : "bad"}><b>Build</b> {r.verdict === "works" || r.verdict === "broken" ? "passes. The call fits the declaration." : "stops. Nothing is released."}</li>
          <li className={r.verdict === "works" ? "good" : r.verdict === "broken" ? "bad" : "off"}><b>Customer</b> {r.verdict === "works" || r.verdict === "broken" ? OUTCOME[r.code] : r.verdict === "alarm" ? "waits, although the code would have worked." : "never sees this version."}</li>
          <li className="off">{WHY(r)}</li>
        </ol>
      )}

      <dl className="pg-stats">
        <div><dt>Releases tried</dt><dd>{n}</dd></div>
        <div><dt>Stopped in time</dt><dd>{count(s, "stopped")}</dd></div>
        <div className={count(s, "broken") ? "bad" : ""}><dt>Found by customers</dt><dd>{count(s, "broken")}</dd></div>
        <div><dt>False alarms</dt><dd>{count(s, "alarm")}</dd></div>
      </dl>

      {n > 0 && (
        <div className="pg-result">
          <span className="label">What your releases did</span>
          <p>{n} release{n === 1 ? "" : "s"}: the build stopped {count(s, "stopped") + count(s, "alarm")}, and {count(s, "broken")} went to customers broken with a green build.</p>
          <p className="pg-takeaway">{takeaway(s)}</p>
        </div>
      )}

      <div className="tsdecl-file">
        <span className="label">The other half: an import that is only a type</span>
        <p className="tsdecl-p">billing.ts needs the type Rate for an annotation. Pick a way to import it and see what is left of the line in the output.</p>
        <PgChoice<Form> label="Import line" value={s.form} onChange={(value) => dispatch({ type: "form", value })}
          options={FORMS.map((f) => ({ value: f.id, label: f.text }))} />
        <ul className="tsdecl-left">
          {TOOLS.map((t) => {
            const l = left(s.form, t.id);
            return (
              <li key={t.id} className={l.error ? "bad" : ""}>
                <span>{t.label}</span>
                <code>{l.output ?? (t.id === "verbatim" && l.error ? "error" : "the line is gone")}</code>
                <small>{l.error ?? (l.loads ? "tax.js is still loaded, for no names at all." : "tax.js is not loaded for this line.")}</small>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="tsdecl-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={s.done.includes(c.id) ? "done" : ""}>{s.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Are the types wrong?", href: "https://arethetypeswrong.github.io/" },
        { title: "the TypeScript Handbook on module theory", href: "https://www.typescriptlang.org/docs/handbook/modules/theory.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsdecl-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.tsdecl-file { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; justify-items: start; min-width: 0; }
.tsdecl-file.differs { border-color: var(--pain); }
.tsdecl-file pre { margin: 0; width: 100%; box-sizing: border-box; border: 1px solid var(--line); background: var(--surface); padding: 7px 9px; white-space: pre-wrap; overflow-wrap: anywhere; }
.tsdecl-file code { font-size: .74rem; background: none; border: 0; padding: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.tsdecl-file .pg-choice button { text-align: left; overflow-wrap: anywhere; }
.tsdecl-diff, .tsdecl-bad, .tsdecl-good, .tsdecl-p { margin: 0; font-size: .92rem; overflow-wrap: anywhere; }
.tsdecl-diff, .tsdecl-bad { color: var(--pain); }
.tsdecl-good { color: var(--good); }
.tsdecl-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.tsdecl-steps li { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 7px 10px; font-size: .95rem; }
.tsdecl-steps li.good { border-left-color: var(--good); }
.tsdecl-steps li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.tsdecl-steps li.off { color: var(--ink-2); }
.tsdecl-steps.move li { animation: pg-hop .3s var(--ease) both; }
.tsdecl-steps.move li:nth-child(2) { animation-delay: .15s; }
.tsdecl-steps.move li:nth-child(3) { animation-delay: .3s; }
.tsdecl-left { list-style: none; margin: 0; padding: 0; width: 100%; display: grid; gap: 6px; }
.tsdecl-left li { border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 2px 10px; font-size: .9rem; }
.tsdecl-left small { grid-column: 1 / -1; color: var(--ink-2); font-size: .86rem; overflow-wrap: anywhere; }
.tsdecl-left li.bad { background: var(--pain-bg); }
.tsdecl-left li.bad small { color: var(--pain); }
.tsdecl-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsdecl-todo li.done { color: var(--good); }
@media (max-width: 640px) { .tsdecl-two, .tsdecl-left li { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .tsdecl-steps.move li { animation: none; } }
`;
