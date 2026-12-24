"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  EVENTS, PREDICT_ANSWER, PRESETS, board, compared, expectedCalls, init, nameOf, predictRevealed, reading, same, solved, step,
  type EventId, type Part, type Predict, type Setup,
} from "./model";

const EVENT: Record<EventId, { label: string; short: string }> = {
  refactor: { label: "Refactor: fetch fees in one batch", short: "Refactor" },
  bug: { label: "Plant a rounding bug in the fees", short: "Fee bug" },
  order: { label: "Run the tests in another order", short: "Other order" },
};
const PARTS: { id: Part; name: string; what: string; options: { value: string; label: string }[] }[] = [
  { id: "fees", name: "Fee schedule", what: "Your own class, in memory", options: [{ value: "real", label: "Real" }, { value: "double", label: "Mock" }] },
  { id: "reserve", name: "Reserve rule", what: "Your own class, in memory", options: [{ value: "real", label: "Real" }, { value: "double", label: "Mock" }] },
  { id: "store", name: "Payout store", what: "Remembers earlier payouts", options: [{ value: "own", label: "One per test" }, { value: "shared", label: "One shared table" }] },
  { id: "bank", name: "Bank", what: "Outside your program", options: [{ value: "real", label: "Real" }, { value: "double", label: "Mock" }] },
];
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const walled = (p: Part, s: Setup) => s[p] === "double" || s[p] === "own";

export default function UnitBoundaryPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const { last } = st;
  const rows = board(st);
  const { mocked, real } = compared(st);
  return (
    <PgFrame title="Where do the walls go?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={"wut" + (reduced ? " still" : "")}>
        <div className="pg-req">
          <span className="label">The setup</span>
          <p>A payout service takes a merchant&apos;s payments, subtracts the fees, holds back 10% of a first payout and tells the bank to send the rest. Four tests cover it. You choose what each test is walled off from. Then something happens to the code.</p>
        </div>
        <PgPredict<Predict>
          question="A refactoring fetches all fees in one call. Every payout stays the same to the cent. Which suite goes red?"
          options={[
            { value: "classes", label: "The one that mocks every class" },
            { value: "tests", label: "The one that isolates every test" },
            { value: "both", label: "Both" }, { value: "neither", label: "Neither" },
          ]}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={predictRevealed(st)} answer={PREDICT_ANSWER}
          explain="A mock of your own class is told in advance which calls to expect. Change the calls and it objects, whatever the result. A wall between two tests says nothing about calls, so it has nothing to object to."
        />
        <div className="pg-grid">
          <div className="pg-card">
            <span className="label">The walls</span>
            <div className="pg-actions">
              {PRESETS.map((p) => <PgButton key={p.id} primary={same(p.setup, st.setup)} onClick={() => dispatch({ type: "preset", setup: p.setup })}>{p.label}</PgButton>)}
            </div>
            <ul className="wut-parts">
              {PARTS.map((p) => (
                <li key={p.id} className={walled(p.id, st.setup) ? "wall" : ""}>
                  <span><b>{p.name}</b><small>{p.what}</small></span>
                  <PgChoice label={p.name} value={st.setup[p.id] as string} options={p.options} onChange={(v) => dispatch({ type: "set", part: p.id, value: v as "real" })} />
                </li>
              ))}
            </ul>
            <p className="wut-note">These tests spell out {expectedCalls(st.setup)} calls between your own classes in advance.</p>
          </div>
          <div className="pg-card">
            <span className="label">{last.event ? `After: ${EVENT[last.event].short.toLowerCase()}` : "Today's code"} · {last.red} of {last.tests.length} red</span>
            <ol className="wut-tests" aria-live="polite">
              {last.tests.map((t) => (
                <li key={t.name} className={t.ok ? "ok" : "no"}>
                  <b><span aria-hidden="true">{t.ok ? "✓" : "✗"}</span> {t.name}</b>
                  <span>{t.ok ? "" : "Red. "}{t.why}</span>
                </li>
              ))}
            </ol>
            {last.sent > 0 && <p className="wut-sent">This run sent {money(last.sent)} of real money.</p>}
          </div>
        </div>
        <div className="pg-actions">
          {EVENTS.map((e) => <PgButton key={e} primary={e === "refactor"} onClick={() => dispatch({ type: "event", event: e })}>{EVENT[e].label}</PgButton>)}
        </div>
        <p className="wut-read" aria-live="polite">{reading(last)}</p>
        {rows.length > 0 && (
          <div className="pg-result">
            <span className="label">Red tests, by where you put the walls</span>
            <table className="wut-table">
              <thead><tr><th>Walls</th>{EVENTS.map((e) => <th key={e}>{EVENT[e].short}</th>)}<th>Money sent</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={JSON.stringify(r.setup)} className={same(r.setup, st.setup) ? "now" : ""}>
                    <td>{nameOf(r.setup)}</td>
                    {EVENTS.map((e) => <td key={e} className={r.red[e] === null ? "" : (e === "bug") === (r.red[e]! > 0) ? "good" : "bad"}>{r.red[e] ?? "?"}</td>)}
                    <td className={r.sent ? "bad" : ""}>{r.sent ? money(r.sent) : "$0"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {mocked && real && (
              <p className="pg-takeaway">The same refactoring turned {mocked.red} of {mocked.tests.length} tests red when the fee schedule was mocked and {real.red} when it was real, and no merchant was paid a different cent. Keep tests apart from each other. Let your own classes work together.</p>
            )}
          </div>
        )}
        <p className="wut-goal">{solved(st) ? "✓ " : "○ "}Challenge: find walls where only the bug turns a test red, and no money is sent. Run all three.</p>
        <p className="wut-note">The shared table is emptied before each run. The fee and reserve rules are examples.</p>
      </div>
      <PgSources links={[
        { title: "Martin Fowler: Unit Test", href: "https://martinfowler.com/bliki/UnitTest.html" },
        { title: "Martin Fowler: Mocks Aren't Stubs", href: "https://martinfowler.com/articles/mocksArentStubs.html" },
        { title: "Vladimir Khorikov: When to Mock", href: "https://enterprisecraftsmanship.com/posts/when-to-mock/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wut { display: grid; gap: 12px; }
.wut p { margin: 0; }
.wut-parts, .wut-tests { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.wut-parts li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; padding: 6px 8px; border: 2px dashed var(--line); background: var(--surface); transition: border-color .2s var(--ease); }
.wut-parts li.wall { border-style: solid; border-color: var(--ink-2); }
.wut-parts li > span { display: grid; }
.wut-parts small { font-size: .78rem; color: var(--ink-2); }
.wut-tests li { display: grid; gap: 2px; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); font-size: .9rem; }
.wut-tests li > span { font-size: .82rem; color: var(--ink-2); overflow-wrap: anywhere; }
.wut-tests li.no { border-left-color: var(--pain); background: var(--pain-bg); }
.wut-tests li.no b { color: var(--pain); }
.wut-sent { color: var(--pain); font-weight: 600; font-size: .9rem; }
.wut-read { border-left: 3px solid var(--accent); padding-left: 10px; }
.wut-note { font-size: .85rem; color: var(--ink-2); }
.wut-goal { font-size: .95rem; }
.wut-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.wut-table th, .wut-table td { border-bottom: 1px solid var(--line); padding: 4px; text-align: right; }
.wut-table th:first-child, .wut-table td:first-child { text-align: left; }
.wut-table tr.now td:first-child { font-weight: 700; }
.wut-table td.good { color: var(--good); font-weight: 700; }
.wut-table td.bad { color: var(--pain); font-weight: 700; }
.wut.still * { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .wut-parts li { transition: none; } }
`;
