"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, init, listing, program, resolve, run, step, type Mode } from "./model";

type Guess = "same" | "drift" | "new";
const money = (xs: number[]) => (xs.length ? xs.join(", ") : "nothing");
const NAMES: Record<Mode, string> = { search: "Search while running", settled: "Settle before running" };

export default function ScopePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const lines = listing(st);
  const r = run(st, st.mode);
  const now = st.at > 0 ? r.moments[st.at - 1] : null;
  const charged = r.moments.slice(0, st.at).flatMap((m) => (m.charge === undefined ? [] : [m.charge]));
  const walk = resolve(program(st));
  const fee = walk.bindings["fee-use"];
  const both = st.seen.search && st.seen.settled ? { search: st.seen.search, settled: st.seen.settled } : null;

  return (
    <PgFrame title="Which fee does total mean?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="total(100) is called twice, and nothing inside total changes. Between the calls the script declares a second fee. This interpreter searches for a name when it needs it. What does the customer pay?"
        options={[{ value: "same", label: "102, then 102" }, { value: "drift", label: "102, then 110" }, { value: "new", label: "110, then 110" }]}
        value={guess} onChange={setGuess} revealed={st.goals.drift} answer="drift"
        explain="The second search starts in the same place and stops earlier, because checkout now holds a fee of its own. The call is the same, and the name means something else."
      />

      <PgChoice<Mode> label="When a name is settled" value={st.mode} options={(["search", "settled"] as Mode[]).map((m) => ({ value: m, label: NAMES[m] }))} onChange={(mode) => dispatch({ type: "mode", mode })} />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">The merchant&apos;s script</span>
          <div className="pgc" role="group" aria-label="Pricing script">
            {lines.map((l) => {
              const here = now?.line === (l.gap ? "extra" : l.key) && (!l.gap || st.gap === l.gap);
              if (l.gap && st.gap !== l.gap) return (
                <button key={l.key} className="csn-gap" onClick={() => dispatch({ type: "place", gap: l.gap! })} aria-label={`Move let fee = 10 here, ${l.gap === "first" ? "above total" : l.gap === "middle" ? "just below total" : l.gap === "between" ? "between the two charges" : "after the two charges"}`}>
                  {st.gap === "none" ? "put" : "move"} let fee = 10 here
                </button>
              );
              return (
                <div key={l.key} className={"pgc-line" + (l.gap ? " new" : "") + (l.bad ? " bad" : "") + (here ? " csn-now" : "")} aria-current={here ? "step" : undefined}>
                  <code style={{ paddingLeft: l.indent * 14 }}>{l.text}</code>
                  {l.gap && <PgButton onClick={() => dispatch({ type: "place", gap: "none" })}>Remove</PgButton>}
                </div>
              );
            })}
          </div>
          <div className="pg-actions">
            <button className="pg-btn" aria-pressed={st.typo} onClick={() => dispatch({ type: "typo" })}>Typo in the last call: {st.typo ? "yes" : "no"}</button>
            <button className="pg-btn" aria-pressed={st.express} onClick={() => dispatch({ type: "express" })}>Express order: {st.express ? "yes" : "no"}</button>
          </div>
        </div>

        <div className="pg-card">
          <span className="label">{st.mode === "settled" ? "Before the run" : "While it runs"}</span>
          <p className="csn-small">
            {st.mode === "settled"
              ? walk.errors.length ? `The walk over the text found a mistake: ${walk.errors[0]}.` : `One walk over the text settled every name. The fee inside total is ${fee.hops} ${fee.hops === 1 ? "scope" : "scopes"} out: ${fee.line === "fee" ? "the first line" : "the new line, which stands above total"}.`
              : "Nothing is settled in advance. Each name is searched for, from the innermost scope outward."}
          </p>
          <div className="pg-actions">
            <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={st.finished}>Run it all</PgButton>
            <PgButton onClick={() => dispatch({ type: "step" })} disabled={st.finished}>Next step</PgButton>
          </div>
          <div className="csn-frames" role="group" aria-label="Scopes in memory, innermost first">
            {(now?.frames ?? []).map((f, i) => (
              <div key={`${f.label}-${i}`} className={"csn-frame" + (f.hit ? " hit" : "")} style={{ marginLeft: i * 12 }}>
                <b>{f.label}</b>
                {f.slots.length === 0 && <i>empty</i>}
                {f.slots.map((s) => <code key={s.name} className={f.hit === s.name ? "on" : ""}>{s.name} = {s.value}</code>)}
              </div>
            ))}
            {!now && <p className="pg-empty">Run the script, or step through it, to see its scopes.</p>}
          </div>
          <p className={"csn-why" + (now?.error ? " bad" : "") + (reduced ? "" : " csn-fade")} key={st.at} aria-live="polite">{now ? now.note : "Not started."}</p>
          <p className="csn-small">Charged so far: <b>{money(charged)}</b></p>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="csn-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {(st.seen.search || st.seen.settled) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Same script, two interpreters</span>
          <p>
            {(["search", "settled"] as Mode[]).map((m) => (
              <span key={m} className="csn-row">{NAMES[m]}: <b>{st.seen[m] ? money(st.seen[m]!) : "not run yet"}</b>. </span>
            ))}
          </p>
          {both ? (
            <p className="pg-takeaway">
              {String(both.search) !== String(both.settled)
                ? `Your script charged ${money(both.search)} one way and ${money(both.settled)} the other. `
                : `Both charged ${money(both.search)} here, because nothing was declared between where total is written and where it is called. `}
              The text already says which declaration a name means. Walk outward once, write the answer down, and no later line can change it.
            </p>
          ) : <p className="csn-small">Run it with the other interpreter to compare.</p>}
        </div>
      )}

      <PgSources links={[
        { title: "Crafting Interpreters, Resolving and Binding", href: "https://craftinginterpreters.com/resolving-and-binding.html" },
        { title: "JavaScript Visualized: Scope (Chain)", href: "https://dev.to/lydiahallie/javascript-visualized-scope-chain-13pd" },
      ]} />

      <style>{`
        .csn-small { font-size: .88rem; margin: 0; color: var(--ink-2); }
        .csn-small b { color: var(--ink); }
        .csn-gap { border: 0; border-top: 1px dashed var(--line); background: none; color: var(--ink-2); font-family: var(--f-code); font-size: .64rem; text-align: left; padding: 3px 8px 3px 22px; min-height: 24px; cursor: pointer; }
        .csn-gap:hover, .csn-gap:focus-visible { background: var(--hl); color: var(--ink); }
        .csn-now { background: var(--hl) !important; box-shadow: inset 3px 0 0 var(--accent); }
        .csn-now code { color: var(--ink) !important; }
        .csn-frames { display: grid; gap: 6px; min-height: 118px; align-content: start; }
        .csn-frame { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 5px 8px; display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline; }
        .csn-frame b { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
        .csn-frame i { font-size: .8rem; color: var(--ink-2); }
        .csn-frame code { font-size: .74rem; }
        .csn-frame.hit { border-left-color: var(--accent); }
        .csn-frame code.on { background: var(--accent); color: var(--accent-ink); }
        .csn-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .csn-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .csn-fade { animation: csn-in .25s var(--ease); }
        @keyframes csn-in { from { opacity: .3; } }
        .csn-row { display: block; }
        .csn-goals { list-style: none !important; padding-left: 0 !important; }
        .csn-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .csn-fade { animation: none; } }
      `}</style>
    </PgFrame>
  );
}
