"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CHALLENGES, CHANGES, ORDER, init, results, staleDoc, step, verdict, type Change, type Doc, type Guess, type Place, type Verdict } from "./model";

const CSS = `
.rust-testing-diff { font-family: var(--f-code); font-size: .76rem; border: 1px solid var(--line); background: var(--bg); padding: 6px 8px; margin: 0; overflow-wrap: anywhere; }
.rust-testing-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-testing-rows li { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; font-size: .84rem; }
.rust-testing-rows li.fails { border-color: var(--pain); background: var(--pain-bg); }
.rust-testing-rows li.passes { border-color: var(--good); }
.rust-testing-rows li.absent, .rust-testing-rows li.not { border-style: dashed; color: var(--ink-2); }
.rust-testing-rows code { font-size: .74rem; overflow-wrap: anywhere; }
.rust-testing-fresh li { animation: pg-hop .3s var(--ease) both; }
.rust-testing-v { border-left: 3px solid var(--good); padding: 6px 10px; font-size: .9rem; margin: 0; }
.rust-testing-v.escaped { border-color: var(--pain); background: var(--pain-bg); }
.rust-testing-v.alarm { border-color: var(--accent); }
.rust-testing-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-testing-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-testing-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-testing-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rust-testing-fresh li { animation: none; } }
`;

const DOCS: { value: Doc; label: string }[] = [{ value: "none", label: "none" }, { value: "text", label: "text only" }, { value: "prints", label: "code that prints" }, { value: "asserts", label: "code that asserts" }];
const ONOFF: { value: "on" | "off"; label: string }[] = [{ value: "off", label: "none" }, { value: "on", label: "one test" }];
const PLACE: Record<Place, { cmd: string; what: string }> = {
  unit: { cmd: "cargo test --lib", what: "In the file. Checks that div_round(5, 2) is 3." },
  outside: { cmd: "cargo test --test invoices", what: "In tests/invoices.rs. Checks that a full month at 2999 costs 2999." },
  doc: { cmd: "cargo test --doc", what: "In the docs of prorate. Shows 10 days of 30, at 3000." },
};
const SAY: Record<Verdict, string> = {
  caught: "Caught before the release.", escaped: "Every test passes, and the release goes out.",
  alarm: "A red test, and nothing is wrong for anybody.", quiet: "Every test passes, and rightly so.",
};
const SHORT: Record<Place, string> = { unit: "the file", outside: "tests/", doc: "the docs" };
const pl = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default function RustTesting() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const fact = CHANGES[st.change];
  const v = verdict(st);
  const harmful = st.history.filter((h) => CHANGES[h.change].hurts);
  const escaped = harmful.filter((h) => h.verdict === "escaped");
  return (
    <PgFrame title="Which test would have noticed?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        The library <code>billing</code> has one public function, <code>prorate</code>, and a private helper, <code>div_round</code>.
        Choose where its tests live, pick a change, and run them. <b>Find out which place notices what.</b>
      </p>

      <PgPredict<Guess>
        question="Somebody deletes the line pub use prorate::prorate. There is a test in the file, one in tests/, and an example in the docs. Which ones notice?"
        options={[{ value: "unit", label: "The test in the file" }, { value: "outer", label: "tests/ and the docs" }, { value: "all", label: "All three" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="The test in the file is part of the module. It never goes through the front door, so it cannot see that the door is gone. The other two enter as a user does."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Test in the file</span>
          <PgChoice<"on" | "off"> label="Test in the file" value={st.unit ? "on" : "off"} options={ONOFF} onChange={(x) => dispatch({ type: "unit", on: x === "on" })} />
          <span className="label">Test in tests/</span>
          <PgChoice<"on" | "off"> label="Test in the tests folder" value={st.outside ? "on" : "off"} options={ONOFF} onChange={(x) => dispatch({ type: "outside", on: x === "on" })} />
          <span className="label">Example in the docs</span>
          <PgChoice<Doc> label="Example in the docs" value={st.doc} options={DOCS} onChange={(doc) => dispatch({ type: "doc", doc })} />
        </div>
        <div className="pg-card">
          <span className="label">Change the library</span>
          <PgChoice<Change> label="Change" value={st.change} options={ORDER.map((c) => ({ value: c, label: CHANGES[c].label }))} onChange={(change) => dispatch({ type: "change", change })} />
          <p className="rust-testing-diff">{fact.diff}</p>
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the tests</PgButton></div>
        </div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">Results</span>
        <ul key={st.runs} className={"rust-testing-rows" + (st.ran && !reduced ? " rust-testing-fresh" : "")}>
          {results(st).map((r, i) => (
            <li key={r.place} className={st.ran ? r.status : r.status === "absent" ? "absent" : ""} style={{ animationDelay: `${i * 90}ms` }}>
              <code>{PLACE[r.place].cmd}</code>
              <span>{r.status === "absent" ? "No test here." : PLACE[r.place].what}</span>
              {st.ran && r.status !== "absent" && <b>{r.status === "fails" ? `Fails. ${r.detail}` : r.status === "not run" ? "Not run. A text block is never compiled." : "Passes."}</b>}
            </li>
          ))}
        </ul>
        {st.ran && <p className={`rust-testing-v ${v}`}><b>{SAY[v]}</b> What users meet: {fact.user}{staleDoc(st) ? " The example in the docs is now wrong, and nothing told you." : ""}</p>}
      </div>

      {st.history.length > 0 && (
        <div className="pg-card">
          <span className="label">This setup so far</span>
          <ul className="rust-testing-rows">
            {st.history.map((h) => <li key={h.change} className={h.verdict === "escaped" ? "fails" : "passes"}><span><b>{CHANGES[h.change].label}:</b> {h.verdict === "escaped" ? "reached the users" : h.verdict === "quiet" ? "harmless, all green" : `${h.verdict === "alarm" ? "harmless, yet red in" : "noticed by"} ${h.by.map((p) => SHORT[p]).join(" and ")}`}</span></li>)}
          </ul>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-testing-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {harmful.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>With this setup you tried {pl(harmful.length, "harmful change")}. {harmful.length - escaped.length} of them turned a test red, and {escaped.length} reached the users{escaped.length ? ` (${escaped.map((h) => CHANGES[h.change].label.toLowerCase()).join(", ")})` : ""}.</p>
          <p className="pg-takeaway">
            A test notices what it can see. In the file it sees the private parts and no front door. In tests/ and in the docs it sees the front door and nothing behind it.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "The Rust Book, chapter 11.3", href: "https://doc.rust-lang.org/book/ch11-03-test-organization.html" },
        { title: "The rustdoc book on documentation tests", href: "https://doc.rust-lang.org/rustdoc/write-documentation/documentation-tests.html" },
        { title: "Delete Cargo Integration Tests (matklad)", href: "https://matklad.github.io/2021/02/27/delete-cargo-integration-tests.html" },
      ]} />
    </PgFrame>
  );
}
