"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CHALLENGES, NEEDS, code, fields, init, sizeOf, step, traits,
  type BodyUse, type Caller, type Guess, type Trait, type TriesUse,
} from "./model";

const CSS = `
.rust-closures-code { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .76rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.rust-closures-struct { border: 1px solid var(--accent); background: var(--surface); display: grid; }
.rust-closures-struct > div { display: flex; justify-content: space-between; gap: 8px; padding: 5px 10px; font-family: var(--f-code); font-size: .76rem; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.rust-closures-struct > div:first-child { border-top: 0; font-weight: 700; }
.rust-closures-struct .lent { border-left: 3px dashed var(--accent); }
.rust-closures-struct .own { border-left: 3px solid var(--accent); }
.rust-closures-traits { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; }
.rust-closures-traits li { border: 1px solid var(--line); padding: 5px 6px; font-size: .76rem; color: var(--ink-2); display: grid; gap: 1px; }
.rust-closures-traits li b { font-family: var(--f-code); font-size: .78rem; }
.rust-closures-traits li.has { border-color: var(--good); background: var(--good-bg); color: var(--ink); }
.rust-closures-traits li:not(.has) b { text-decoration: line-through; }
.rust-closures-out { border-left: 3px solid var(--good); background: var(--surface); padding: 8px 10px; display: grid; gap: 4px; font-size: .88rem; }
.rust-closures-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.rust-closures-out p { margin: 0; overflow-wrap: anywhere; }
.rust-closures-out ol { margin: 0; padding: 0; list-style: none; font-family: var(--f-code); font-size: .74rem; display: grid; gap: 2px; }
.rust-closures-out li.no { color: var(--pain); }
.rust-closures-fresh { animation: pg-hop .3s var(--ease) both; }
.rust-closures-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-closures-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-closures-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-closures-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rust-closures-fresh { animation: none; } }
`;

const BODY: { value: BodyUse; label: string }[] = [
  { value: "none", label: "not used" }, { value: "read", label: "read" }, { value: "change", label: "change" }, { value: "consume", label: "give away" },
];
const TRIES: { value: TriesUse; label: string }[] = [
  { value: "none", label: "not used" }, { value: "read", label: "read" }, { value: "change", label: "add 1" },
];
const CALLERS: { value: Caller; label: string }[] = [
  { value: "once", label: "call once" }, { value: "retry", label: "retry 3 times" }, { value: "fan", label: "4 threads at once" }, { value: "spawn", label: "background thread" },
];
const TRAITS: { t: Trait; note: string }[] = [
  { t: "FnOnce", note: "once" }, { t: "FnMut", note: "again, one at a time" }, { t: "Fn", note: "again, even at once" },
];
const pl = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default function RustClosures() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const fs = fields(st);
  const has = traits(st);
  const r = st.result;
  const runs = st.accepted + st.rejected;
  return (
    <PgFrame title="What is inside the closure" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Your function has <code>body: Vec&lt;u8&gt;</code> (42 bytes) and <code>tries: u32</code> (0). Choose what the closure does
        with them, and hand it to a caller. <b>The struct below is what the compiler builds.</b>
      </p>

      <PgPredict<Guess>
        question="This closure says move and sends &body. The body moves into it. How often may retry call it?"
        options={[{ value: "once", label: "Once: body has been moved" }, { value: "many", label: "As often as it likes" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="body moved once, when the closure was made. Since then it is a field of the closure, and each call only reads it. A closure is limited to one call when its body gives a captured value away."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">What it does with body</span>
          <PgChoice<BodyUse> label="Use of body" value={st.body} options={BODY} onChange={(use) => dispatch({ type: "body", use })} />
          <span className="label">What it does with tries</span>
          <PgChoice<TriesUse> label="Use of tries" value={st.tries} options={TRIES} onChange={(use) => dispatch({ type: "tries", use })} />
          <span className="label">How the values get in</span>
          <PgChoice<"plain" | "move"> label="move keyword" value={st.move ? "move" : "plain"} options={[{ value: "plain", label: "|| as needed" }, { value: "move", label: "move ||" }]} onChange={(v) => dispatch({ type: "move", on: v === "move" })} />
          <pre className="rust-closures-code">{code(st).join("\n")}</pre>
        </div>
        <div className="pg-card" aria-live="polite">
          <span className="label">The struct behind it</span>
          <div className="rust-closures-struct">
            <div><span>closure</span><span>{pl(sizeOf(st), "byte")}</span></div>
            {fs.length === 0 && <div><span>no fields</span></div>}
            {fs.map((f) => <div key={f.name} className={f.borrowed ? "lent" : "own"}><span>{f.name}: {f.type}</span><span>{f.borrowed ? "borrowed" : f.name === "tries" ? "a copy" : "owned"}</span></div>)}
          </div>
          <span className="label">How it may be called</span>
          <ul className="rust-closures-traits">
            {TRAITS.map(({ t, note }) => <li key={t} className={has.includes(t) ? "has" : ""}><b>{t}</b><span>{has.includes(t) ? note : "no"}</span></li>)}
          </ul>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Hand it to</span>
        <PgChoice<Caller> label="Caller" value={st.caller} options={CALLERS} onChange={(caller) => dispatch({ type: "caller", caller })} />
        <p className="pg-note">This caller asks for <code>{NEEDS[st.caller]}{st.caller === "fan" ? " + Sync" : st.caller === "spawn" ? " + Send + 'static" : ""}</code>.</p>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Compile and run</PgButton></div>
        <div aria-live="polite">
          {!r && <p className="pg-empty">Not compiled yet.</p>}
          {r && (
            <div key={runs} className={"rust-closures-out" + (r.code ? " bad" : "") + (reduced ? "" : " rust-closures-fresh")}>
              <p><b>{r.code ? `error[${r.code}]: ${r.message}` : "Compiles."}</b></p>
              <p>{r.why}</p>
              {r.calls.length > 0 && <ol>{r.calls.map((c) => <li key={c.n} className={c.ok ? "" : "no"}>{r.caller === "fan" ? "thread" : "call"} {c.n}: {c.text}</li>)}</ol>}
              {r.outer && <p>Afterwards, in your function: body is {r.outer.body}, tries is {r.outer.tries}.</p>}
            </div>
          )}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-closures-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {runs > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            You compiled {pl(runs, "closure")}: {st.accepted} accepted, {st.rejected} rejected, {pl(st.calls, "call")} made.
            {st.moveMany > 0 && ` ${st.moveMany} of those calls went to move closures under retry, which kept what they had taken in.`}
          </p>
          <p className="pg-takeaway">
            A closure is a struct of what it uses. Reading, changing or giving away a field decides how it may be called.
            move decides only whether the field is a reference or the value.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "The Rust Reference on closure types", href: "https://doc.rust-lang.org/reference/types/closure.html" },
        { title: "Comprehensive Rust, closure traits", href: "https://google.github.io/comprehensive-rust/closures/traits.html" },
      ]} />
    </PgFrame>
  );
}
