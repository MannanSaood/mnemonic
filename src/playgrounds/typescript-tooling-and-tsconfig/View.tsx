"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUG, BUGS, CHALLENGES, FLAGS, PREDICT_ANSWER, STRICT, errorText, errors, init, openBugs, step, strictOn,
  type Predict, type State,
} from "./model";

function takeaway(s: State): string {
  const r = s.ship!;
  if (r.stopped) return "tsc stopped the release, so no customer saw these. Fix them and ship again. Whatever tsc did not report is still in the file.";
  if (!r.checked) return r.live.length === 0
    ? "Nothing is left to find, so the missing check did no harm this time."
    : strictOn(s.flags)
      ? "strict is on in tsconfig.json, and it made no difference. The options tell tsc what to look for, and tsc did not run."
      : "The tool removed the types and never compared them with the code. Add tsc to the pipeline.";
  if (r.live.length === 0) return "Every mistake was found before the release. It took the check, strict, and the option for lookups.";
  if (strictOn(s.flags)) return "strict does not look at array lookups. open[0] counts as an invoice until noUncheckedIndexedAccess is on.";
  return "tsc ran and passed, because the switches for these mistakes are off. A pass means that nothing was found among the things it looks for.";
}

export default function ToolingPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const errs = errors(s);
  const left = openBugs(s);
  const r = s.ship;

  return (
    <PgFrame title="Five mistakes, one pipeline" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>billing.ts has five functions, and each one contains a mistake. You decide what stands between the file and your customers.</p>
        <p className="pg-rule"><b>Ship the file as it is. Then build a pipeline that lets none of the five through.</b></p>
      </div>

      <PgPredict<Predict>
        question="amount() returns text where its type says number. The build uses a tool that strips types. What does the build do?"
        options={[
          { value: "stops", label: "Stops with an error" },
          { value: "warns", label: "Warns and goes on" },
          { value: "passes", label: "Passes" },
        ]}
        value={s.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer={PREDICT_ANSWER}
        explain="Stripping deletes the annotations and keeps the rest. It works on one file at a time and never asks whether a type is right, so it has nothing to report."
      />

      <div className="tstool-opts">
        <div><span className="label">Pipeline</span>
          <PgChoice<"strip" | "check"> label="Pipeline" value={s.tsc ? "check" : "strip"} onChange={(v) => dispatch({ type: "tsc", value: v === "check" })}
            options={[{ value: "strip", label: "strip types only" }, { value: "check", label: "tsc, then strip types" }]} /></div>
        <div><span className="label">tsconfig.json</span>
          <div className="tstool-flags" role="group" aria-label="Compiler options">
            <button className="tstool-strict" aria-pressed={strictOn(s.flags)} onClick={() => dispatch({ type: "strict" })}>strict</button>
            {FLAGS.map((f) => (
              <button key={f} aria-pressed={s.flags[f]} onClick={() => dispatch({ type: "flag", flag: f })}>{STRICT.includes(f) ? "· " : ""}{f}</button>
            ))}
          </div>
          <span className="pg-note">The three with a dot are part of strict. The last one is not.
            {s.flags.noUncheckedIndexedAccess && !s.flags.strictNullChecks ? " It has no effect while strictNullChecks is off." : ""}</span></div>
      </div>

      <ol className={"tstool-pipe" + (reduced ? "" : " move")} aria-label="The pipeline" key={r ? `${r.checked}${r.stopped}${r.live.length}` : "idle"}>
        <li className="on">billing.ts</li>
        <li className={s.tsc ? (errs.length ? "bad" : "on") : "off"}>{s.tsc ? (errs.length ? `tsc: ${errs.length} error${errs.length === 1 ? "" : "s"}` : "tsc: no errors") : "no check"}</li>
        <li className={r?.stopped ? "off" : "on"}>strip types: passes</li>
        <li className={r ? (r.stopped ? "off" : r.live.length ? "bad" : "good") : "off"}>{r ? (r.stopped ? "not released" : "released") : "customers"}</li>
      </ol>

      <ul className="tstool-file" aria-label="billing.ts">
        {BUGS.map((b) => {
          const fixed = s.fixed.includes(b);
          const err = errs.includes(b);
          const live = !!r && !r.stopped;
          return (
            <li key={b} className={err ? "err" : live && !fixed ? "live" : fixed ? "fixed" : ""}>
              <code>{fixed ? BUG[b].good : BUG[b].bad}</code>
              {err && <p className="tstool-msg">error {errorText(b, s.flags)}</p>}
              {live && <p className={fixed ? "tstool-ok" : "tstool-msg"}><b>{BUG[b].request}.</b> {fixed ? "Works." : BUG[b].crash ? `Crash: ${BUG[b].live}` : BUG[b].live}</p>}
            </li>
          );
        })}
      </ul>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "ship" })}>Ship it</PgButton>
        <PgButton disabled={errs.length === 0} onClick={() => dispatch({ type: "fix" })}>Fix what tsc reports</PgButton>
      </div>

      <dl className="pg-stats">
        <div><dt>Mistakes in the file</dt><dd>{left.length}</dd></div>
        <div><dt>tsc reports</dt><dd>{s.tsc ? errs.length : "not run"}</dd></div>
        <div><dt>Fixed</dt><dd>{s.fixed.length}</dd></div>
        <div className={r && r.live.length ? "bad" : ""}><dt>Found by customers</dt><dd>{r ? r.live.length : "not shipped"}</dd></div>
      </dl>

      {r && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your release did</span>
          <p>{r.stopped
            ? `The release stopped with ${r.errors.length} error${r.errors.length === 1 ? "" : "s"}. ${left.length - r.errors.length} more mistake${left.length - r.errors.length === 1 ? " is" : "s are"} in the file and not reported.`
            : `Of five mistakes, the compiler helped you fix ${s.fixed.length}, and customers found ${r.live.length}.`}</p>
          <p className="pg-takeaway">{takeaway(s)}</p>
        </div>
      )}

      <div className="tstool-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={s.done.includes(c.id) ? "done" : ""}>{s.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "the TypeScript TSConfig reference", href: "https://www.typescriptlang.org/tsconfig/" },
        { title: "the esbuild notes on TypeScript", href: "https://esbuild.github.io/content-types/#typescript-caveats" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tstool-opts { display: grid; gap: 10px; }
.tstool-opts > div { display: grid; gap: 4px; justify-items: start; }
.tstool-flags { display: flex; flex-wrap: wrap; gap: 6px; }
.tstool-flags button { border: 1px dashed var(--line); background: transparent; color: var(--ink-2); font-family: var(--f-code); font-size: .74rem; padding: 4px 8px; }
.tstool-flags button[aria-pressed="true"] { border-style: solid; border-color: var(--accent); background: var(--surface); color: var(--ink); }
.tstool-flags button[aria-pressed="true"]::before { content: "✓ "; color: var(--accent); }
.tstool-strict { font-weight: 600; }
.tstool-pipe { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.tstool-pipe li { position: relative; border: 1px solid var(--line); background: var(--bg); padding: 8px 6px; text-align: center; font-family: var(--f-code); font-size: .72rem; overflow-wrap: anywhere; display: grid; place-items: center; }
.tstool-pipe li + li::before { content: "→"; position: absolute; left: -15px; top: 50%; transform: translateY(-50%); color: var(--ink-2); }
.tstool-pipe li.on { border-color: var(--accent); }
.tstool-pipe li.off { border-style: dashed; color: var(--ink-2); }
.tstool-pipe li.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.tstool-pipe li.good { border-color: var(--good); color: var(--good); }
.tstool-pipe.move li { animation: pg-hop .3s var(--ease) both; }
.tstool-pipe.move li:nth-child(2) { animation-delay: .1s; }
.tstool-pipe.move li:nth-child(3) { animation-delay: .2s; }
.tstool-pipe.move li:nth-child(4) { animation-delay: .3s; }
.tstool-file { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.tstool-file li { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 7px 10px; display: grid; gap: 4px; }
.tstool-file code { font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; border: 0; padding: 0; }
.tstool-file p { margin: 0; font-size: .92rem; overflow-wrap: anywhere; }
.tstool-file li.err, .tstool-file li.live { border-left-color: var(--pain); background: var(--pain-bg); }
.tstool-file li.fixed { border-left-color: var(--good); }
.tstool-msg { color: var(--pain); }
.tstool-ok { color: var(--good); }
.tstool-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tstool-todo li.done { color: var(--good); }
@media (max-width: 520px) {
  .tstool-pipe { grid-template-columns: minmax(0, 1fr); }
  .tstool-pipe li + li::before { content: "↓"; left: 50%; top: -9px; transform: translate(-50%, -50%); }
}
@media (prefers-reduced-motion: reduce) { .tstool-pipe.move li { animation: none; } }
`;
