"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, LINES, PREDICT_ANSWER, PRESETS, derive, init, presetOf, propText, recipeText, source, step, verdict,
  type Mod, type Predict, type PresetId, type State,
} from "./model";

function takeaway(s: State): string {
  if (!s.added) {
    if (s.recipe.ro === "add" && !s.recipe.deep) return "The loop marked every key of Endpoint, and it did not go into retry. Read-only stops at the first level.";
    if (s.recipe.deep) return "The type calls itself for objects, so the loop runs again for the keys inside retry.";
    return "Now add timeoutMs to Endpoint and watch which column gets it.";
  }
  return verdict("old", s.recipe, true).ok
    ? "timeoutMs is optional in your type. It is accepted wherever it is sent, and no line has to change."
    : "timeoutMs is required in your type, so every place that builds one is an error until it supplies the field. That list of errors is your work list.";
}

export default function MappedTypesPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const src = source(st.added);
  const out = derive(st.recipe, src);
  const copy = derive(st.recipe, source(false));
  const checks = LINES.map((l) => ({ ...l, v: verdict(l.id, st.recipe, st.added) }));
  const errors = checks.filter((c) => !c.v.ok).length;
  const part = (p: Partial<State["recipe"]>) => dispatch({ type: "part", part: p });

  return (
    <PgFrame title="One source, many versions" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Customers configure a webhook endpoint. The API needs a patch, the page needs a read-only view, and the form holds text.</p>
        <p className="pg-rule"><b>Choose a version, then add a field to the source. See who hears about it.</b></p>
      </div>

      <PgPredict<Predict>
        question="Patch makes every field optional. Form requires a string for each field. Both are mapped over Endpoint. You add timeoutMs to Endpoint. Which one gives you a compile error where the old code builds it?"
        options={[{ value: "none", label: "Neither" }, { value: "form", label: "Form" }, { value: "both", label: "Both" }]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>Both types have the new field. An optional field may be left out, so the old patches still fit. A required one may not.</>}
      />

      <div className="tsm-opts">
        <div><span className="label">Version</span>
          <PgChoice<PresetId | "own"> label="Version" value={presetOf(st.recipe) ?? "own"} onChange={(v) => { if (v !== "own") dispatch({ type: "preset", id: v }); }}
            options={PRESETS.map((p) => ({ value: p.id, label: p.label }))} /></div>
        <div><span className="label">readonly</span>
          <PgChoice<Mod> label="readonly" value={st.recipe.ro} onChange={(ro) => part({ ro })}
            options={[{ value: "keep", label: "as in source" }, { value: "add", label: "add" }, { value: "remove", label: "remove" }]} /></div>
        <div><span className="label">Optional</span>
          <PgChoice<Mod> label="Optional" value={st.recipe.opt} onChange={(opt) => part({ opt })}
            options={[{ value: "keep", label: "as in source" }, { value: "add", label: "add ?" }, { value: "remove", label: "remove ?" }]} /></div>
        <div><span className="label">Value</span>
          <PgChoice<"same" | "string"> label="Value" value={st.recipe.val} onChange={(val) => part({ val })}
            options={[{ value: "same", label: "same type" }, { value: "string", label: "string" }]} /></div>
        <div><span className="label">Depth</span>
          <PgChoice<"top" | "all"> label="Depth" value={st.recipe.deep ? "all" : "top"} onChange={(v) => part({ deep: v === "all" })}
            options={[{ value: "top", label: "one level" }, { value: "all", label: "calls itself" }]} /></div>
      </div>

      <div className="tsm-rule">
        <code>type Out&lt;T&gt; = {recipeText(st.recipe)};</code>
        <code>type Result = Out&lt;Endpoint&gt;;</code>
      </div>

      <button className="pg-btn primary" aria-pressed={st.added} onClick={() => dispatch({ type: "add", value: !st.added })}>
        {st.added ? "Take timeoutMs out of Endpoint" : "Add timeoutMs: number to Endpoint"}
      </button>

      <div className="tsm-cols">
        <section aria-label="Source"><span className="label">Endpoint, the source</span>
          <ul>{src.map((p) => <li key={p.key} className={p.fresh ? "fresh" : ""}><code>{propText(p)}</code></li>)}</ul></section>
        <section aria-label="Mapped type"><span className="label">Result, mapped</span>
          <ul key={recipeText(st.recipe) + st.added} className={reduced ? "" : "move"}>
            {out.map((p, i) => <li key={p.key} className={p.fresh ? "fresh" : ""} style={{ animationDelay: `${i * 70}ms` }}><code>{propText(p)}</code></li>)}
          </ul></section>
        <section aria-label="Copy written by hand"><span className="label">Copy written by hand</span>
          <ul>{copy.map((p) => <li key={p.key}><code>{propText(p)}</code></li>)}
            {st.added && <li className="lost">timeoutMs is not here, and no error says so</li>}</ul></section>
      </div>

      <div aria-live="polite">
        <span className="label">What the compiler says about code that uses Result</span>
        <ul className="tsm-lines">
          {checks.map((c) => (
            <li key={c.id} className={c.v.ok ? "ok" : "bad"}>
              <span>{c.says}</span><code>{c.code}</code>
              <span className="tsm-v"><b>{c.v.ok ? "Compiles." : "Error."}</b> {c.v.why}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="pg-result">
        <span className="label">What your loop did</span>
        <p>One line of type code went through {src.length} keys. The mapped type has {out.length} of them and the copy has {copy.length}. {errors} of {LINES.length} lines are errors.</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tsm-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "the TypeScript Handbook on mapped types", href: "https://www.typescriptlang.org/docs/handbook/2/mapped-types.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsm-opts { display: flex; flex-wrap: wrap; gap: 10px 20px; }
.tsm-opts > div { display: grid; gap: 4px; justify-items: start; }
.tsm-rule { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 3px; }
.tsm-rule code, .tsm-cols code, .tsm-lines code { font-size: .78rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsm-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
.tsm-cols ul, .tsm-lines, .tsm-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 4px; }
.tsm-cols li { border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; }
.tsm-cols li.fresh { border-color: var(--good); border-left-width: 3px; }
.tsm-cols li.lost { border-style: dashed; background: none; color: var(--ink-2); font-size: .88rem; }
.tsm-cols .move li { animation: pg-hop .3s var(--ease) both; }
.tsm-lines li { display: grid; gap: 2px; border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; font-size: .92rem; }
.tsm-lines li.bad { border-left-color: var(--accent); border-left-style: dashed; }
.tsm-lines li.ok .tsm-v b { color: var(--good); }
.tsm-v { color: var(--ink-2); }
.tsm-v b { color: var(--ink); }
.tsm-todo ul { font-size: .95rem; gap: 3px; }
.tsm-todo li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tsm-cols .move li { animation: none; } }
`;
