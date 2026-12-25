"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CALLS, CHALLENGES, JOB, LEAVES_FIRST, MODS, PREDICT_ANSWER, ROOT_FIRST,
  challengeDone, checked, compiles, convertAll, finished, hidden, implicitAny, importsOf, init, isChecked, isTs, step, untypedImports,
  type Action, type Mod, type State,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function Module({ m, st, dispatch }: { m: Mod; st: State; dispatch: (a: Action) => void }) {
  const typed = st.run.typed.includes(m), ts = isTs(st, m), flagged = implicitAny(st).includes(m);
  return (
    <div className={"tsm-mod" + (typed ? " typed" : "") + (flagged ? " flagged" : "")}>
      <header><b>{m}{ts ? ".ts" : ".js"}</b><span className={"pg-status" + (typed ? " done" : "")}>{typed ? "typed" : flagged ? "implicit any" : ts ? "any everywhere" : "no types"}</span></header>
      <p>{JOB[m]}</p>
      <ul>
        {importsOf(m).map((c) => {
          const ok = isChecked(st.run, c);
          return <li key={c.to} className={ok ? "ok" : ""}>{ok ? "✓" : "?"} calls {c.to}: {c.passes}{ok ? (c.mistake ? ", fixed" : ", checked") : ", nobody looks"}</li>;
        })}
        {importsOf(m).length === 0 && <li className="ok">imports none of our files</li>}
      </ul>
      <PgButton disabled={typed} onClick={() => dispatch({ type: "convert", mod: m })}>{typed ? "Has types" : `Give ${m} types`}</PgButton>
    </div>
  );
}

export default function MigrationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = st.run, last = r.steps[r.steps.length - 1], lurking = hidden(r), any = implicitAny(st);
  const best = convertAll(LEAVES_FIRST).opened, worst = convertAll(ROOT_FIRST).opened;
  return (
    <PgFrame title="Move seven files to TypeScript" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A billing service in JavaScript. Seven files call each other {CALLS.length} times, and three of those calls pass the wrong thing. Nobody knows which. The file at the top imports the ones below it.</p>
      </div>

      <PgPredict
        question="You rename all seven files to .ts and set the compiler loose enough that it passes. In how many of the 9 calls does it now check what is passed?"
        options={[{ value: "9", label: "All 9" }, { value: "3", label: "The 3 wrong ones" }, { value: "0", label: "None" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>None. A parameter without a type is any, and any accepts everything. The file names changed and the three mistakes are still there. Switch on noImplicitAny to see what is left to do.</>}
      />

      <div className="pg-actions">
        <PgButton disabled={st.renamed || finished(st)} onClick={() => dispatch({ type: "rename" })}>Rename everything to .ts</PgButton>
        <PgButton onClick={() => dispatch({ type: "strict" })}>{st.strict ? "Turn noImplicitAny off" : "Turn noImplicitAny on"}</PgButton>
        <PgButton disabled={!r.typed.length && !st.renamed} onClick={() => dispatch({ type: "again" })}>Start over in JavaScript</PgButton>
      </div>

      <dl className="pg-stats">
        <div><dt>.ts files</dt><dd>{MODS.filter((m) => isTs(st, m)).length} of {MODS.length}</dd></div>
        <div className={checked(r) < CALLS.length ? "bad" : ""}><dt>Calls checked</dt><dd>{checked(r)} of {CALLS.length}</dd></div>
        <div className={compiles(st) ? "" : "bad"}><dt>tsc</dt><dd>{compiles(st) ? "passes" : plural(any.length, "file")}</dd></div>
        <div><dt>Times a file was opened</dt><dd>{r.opened}</dd></div>
      </dl>

      <div className="tsm-text" aria-live="polite">
        {!last ? <p>Pick a file and give it types.</p> : last.found.length === 0
          ? <p>{last.mod} has types now. {untypedImports(r, last.mod).length ? `It imports ${untypedImports(r, last.mod).join(" and ")} without types, so those calls are not checked.` : "Everything it imports has types too."}</p>
          : last.found.map((f) => (
            <p key={f.call.from + f.call.to} className={f.again ? "bad" : "good"}>
              {f.again ? `Typing ${last.mod} exposed a mistake in ${f.call.from}, which you had finished. Open it again: it ${f.call.mistake}.` : `Mistake found in the file you have open: ${f.call.from} ${f.call.mistake}. Fixed on the spot.`}
            </p>
          ))}
        {lurking.length > 0 && <p className="bad">{plural(lurking.length, "mistake")} still sits unseen in a file that already has types.</p>}
      </div>

      <div className="tsm-grid">{MODS.map((m) => <Module key={m} m={m} st={st} dispatch={dispatch} />)}</div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="tsm-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {finished(st) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your migration</span>
          <p>You opened files {r.opened} times to convert {MODS.length} of them. Starting with the files that import nothing takes {best}. Starting at the top takes {worst}.</p>
          <p className="pg-takeaway">Convert a file after everything it imports. Then its types mean something the moment you write them, and each mistake appears while you have the right file open. You are done when noImplicitAny is on and stays on.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the TypeScript handbook on migrating from JavaScript", href: "https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html" },
        { title: "the ts-migrate project", href: "https://github.com/airbnb/ts-migrate" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsm-text { display: grid; gap: 4px; }
.tsm-text p { margin: 0; font-size: .95rem; font-weight: 600; }
.tsm-text .bad { color: var(--pain); }
.tsm-text .good { color: var(--good); }
.tsm-grid { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr)); }
.tsm-mod { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 5px; align-content: start; justify-items: start; min-width: 0; }
.tsm-mod.typed { border-left-color: var(--good); }
.tsm-mod.flagged { border-left-color: var(--pain); background: var(--pain-bg); }
.tsm-mod header { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; width: 100%; flex-wrap: wrap; }
.tsm-mod b { font-family: var(--f-code); font-size: .85rem; }
.tsm-mod p { margin: 0; font-size: .88rem; color: var(--ink-2); }
.tsm-mod ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .84rem; }
.tsm-mod li { color: var(--pain); }
.tsm-mod li.ok { color: var(--good); }
.tsm-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.tsm-ch li.done { color: var(--good); }
@media (max-width: 520px) { .tsm-grid { grid-template-columns: minmax(0, 1fr); } }
`;
