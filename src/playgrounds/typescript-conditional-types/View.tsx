"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, MEMBERS, NAME, PREDICT_ANSWER, RECIPE, RECIPES, init, inputText, recipeText, result, runs, step,
  type Predict, type Recipe, type Setup,
} from "./model";

function takeaway(s: Setup): string {
  const n = s.members.length;
  const rs = runs(s);
  if (n === 0) return s.wrapped
    ? "never fits into every type, so the wrapped check says yes. It still runs once."
    : "An empty union has no members, so the check never runs. No results joined together give never.";
  if (n === 1) return "With one member both forms agree. Add another member that takes the other branch to see them part.";
  if (!s.wrapped) {
    const gone = rs.filter((r) => r.output === "never").length;
    if (gone) return `${gone} of ${n} runs gave never, and never adds nothing to a union. That is how Exclude removes a member.`;
    if (s.recipe === "unwrap") return "Each run decides for its own member, and infer names the inside of the promises that match.";
    return "Each member got its own answer, and the answers were joined into a new union.";
  }
  if (s.recipe === "list") return "One run saw the whole union, so you get one list that may mix the members. One by one gives a separate list type for each.";
  if (rs[0].fits) return "Every member fits, so the union as a whole fits, and one answer covers all of them.";
  return "The check asks whether the whole union fits. One member that does not is enough for a no, and the union goes through that branch in one piece.";
}

export default function ConditionalTypesPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const rs = runs(st);
  const res = result(st);
  const other = result({ ...st, wrapped: !st.wrapped });
  const key = `${st.recipe}${st.wrapped}${st.members.join()}`;

  return (
    <PgFrame title="One check per member" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A cache accepts loaders. A loader may give an invoice, a promise or null, and the cache needs the type of what it stores.</p>
        <p className="pg-rule"><b>Put members into the union, pick a rule and watch each member go through it.</b></p>
      </div>

      <PgPredict<Predict>
        question="T extends null ? never : T removes null from Invoice | null. Now both sides are wrapped: [T] extends [null] ? never : T. What comes out?"
        options={[
          { value: "invoice", label: "Invoice" },
          { value: "same", label: "Invoice | null" },
          { value: "never", label: "never" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>The wrapped check runs once, for the whole union. <code>Invoice | null</code> does not fit into <code>null</code>, so the answer is no and T comes back complete, null included.</>}
      />

      <div className="tsc-opts">
        <div><span className="label">Members of the union</span>
          <div className="tsc-members" role="group" aria-label="Members of the union">
            {MEMBERS.map((m) => (
              <button key={m} aria-pressed={st.members.includes(m)} onClick={() => dispatch({ type: "toggle", id: m })}>{st.members.includes(m) ? "− " : "+ "}{NAME[m]}</button>
            ))}
          </div></div>
        <div><span className="label">Rule</span>
          <PgChoice<Recipe> label="Rule" value={st.recipe} onChange={(value) => dispatch({ type: "recipe", value })}
            options={RECIPES.map((r) => ({ value: r, label: RECIPE[r].title }))} /></div>
        <div><span className="label">The check looks at</span>
          <PgChoice<"each" | "whole"> label="The check looks at" value={st.wrapped ? "whole" : "each"} onChange={(v) => dispatch({ type: "wrapped", value: v === "whole" })}
            options={[{ value: "each", label: "each member: T" }, { value: "whole", label: "the whole union: [T]" }]} /></div>
      </div>

      <div className="tsc-rule">
        <code>type Rule&lt;T&gt; = {recipeText(st)};</code>
        <code>type Result = Rule&lt;{inputText(st)}&gt;;</code>
      </div>

      <ol className={"tsc-runs" + (reduced ? "" : " move")} key={key} aria-label="Runs of the check">
        {rs.length === 0 && <li className="none">No members, so there is no run.</li>}
        {rs.map((r, i) => (
          <li key={r.input} className={r.output === "never" ? "gone" : ""} style={{ animationDelay: `${i * 110}ms` }}>
            <code>{r.input}</code>
            <span className={"tsc-ans " + (r.fits ? "yes" : "no")}>{r.fits ? "fits" : "does not fit"}{r.infer ? `, V = ${r.infer}` : ""}</span>
            <code className="tsc-out">{r.output}</code>
          </li>
        ))}
      </ol>
      <p className="tsc-res" aria-live="polite"><span className="label">Result</span><code>{res}</code></p>

      <dl className="pg-stats">
        <div><dt>Members</dt><dd>{st.members.length}</dd></div>
        <div><dt>Runs</dt><dd>{rs.length}</dd></div>
        <div><dt>Took the yes branch</dt><dd>{rs.filter((r) => r.fits).length}</dd></div>
        <div><dt>Runs that gave never</dt><dd>{rs.filter((r) => r.output === "never").length}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What your rule did</span>
        <p>{st.members.length} member{st.members.length === 1 ? "" : "s"}, {rs.length} run{rs.length === 1 ? "" : "s"}, result <code>{res}</code>. {other === res
          ? "The other form of the check gives the same type here."
          : <>With {st.wrapped ? "a check per member" : "the wrapped check"} you would get <code>{other}</code>.</>}</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tsc-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Conditional Types in TypeScript by Marius Schulz", href: "https://mariusschulz.com/blog/conditional-types-in-typescript" },
        { title: "the TypeScript Handbook on conditional types", href: "https://www.typescriptlang.org/docs/handbook/2/conditional-types.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsc-opts { display: grid; gap: 10px; }
.tsc-opts > div { display: grid; gap: 4px; justify-items: start; }
.tsc-members { display: flex; flex-wrap: wrap; gap: 6px; }
.tsc-members button { border: 1px dashed var(--line); background: transparent; color: var(--ink-2); font-family: var(--f-code); font-size: .76rem; padding: 4px 9px; }
.tsc-members button[aria-pressed="true"] { border-style: solid; border-color: var(--accent); background: var(--surface); color: var(--ink); }
.tsc-rule { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 3px; }
.tsc-rule code, .tsc-runs code, .tsc-res code { font-size: .78rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsc-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.tsc-runs li { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr); gap: 10px; align-items: center; border: 1px solid var(--line); border-left: 3px solid var(--accent); background: var(--surface); padding: 7px 10px; }
.tsc-runs li.none { display: block; color: var(--ink-2); font-size: .95rem; border-left-color: var(--line); }
.tsc-runs li.gone { border-left-color: var(--line); border-style: dashed; }
.tsc-runs li.gone .tsc-out { color: var(--ink-2); text-decoration: line-through; }
.tsc-runs.move li { animation: pg-hop .3s var(--ease) both; }
.tsc-ans { font-size: .86rem; overflow-wrap: anywhere; }
.tsc-ans.yes { color: var(--good); }
.tsc-ans.no { color: var(--ink-2); }
.tsc-out { color: var(--accent); }
.tsc-out::before { content: "→ "; color: var(--ink-2); }
.tsc-res { margin: 0; border: 1px solid var(--accent); padding: 8px 10px; display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; }
.tsc-res code { font-weight: 600; }
.tsc-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsc-todo li.done { color: var(--good); }
@media (max-width: 520px) { .tsc-runs li { grid-template-columns: minmax(0, 1fr); gap: 2px; } }
@media (prefers-reduced-motion: reduce) { .tsc-runs.move li { animation: none; } }
`;
