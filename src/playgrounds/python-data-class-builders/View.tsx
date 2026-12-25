"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES,
  allGood, hashKind, init, methods, money, revealed, source, step,
  type Default, type Guess, type Run, type State,
} from "./model";

const CSS = `
.pydcb-code { margin: 0; font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pydcb-pick { display: grid; gap: 4px; justify-items: start; }
.pydcb-methods { margin: 0; padding: 0; list-style: none; display: grid; gap: 3px; }
.pydcb-methods li { display: grid; grid-template-columns: 7.2em minmax(0, 1fr); gap: 8px; border-left: 3px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .84rem; }
.pydcb-methods li.written { border-left-color: var(--accent); }
.pydcb-methods li.none { border-left-color: var(--pain); }
.pydcb-methods code { background: none; padding: 0; font-size: .72rem; }
.pydcb-methods small { color: var(--ink-2); font-size: .78rem; }
.pydcb-steps { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
.pydcb-steps li { border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; display: grid; gap: 4px; font-size: .9rem; overflow-wrap: anywhere; }
.pydcb-steps li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.pydcb-steps code { font-size: .74rem; }
.pydcb-bill { margin: 0; display: grid; gap: 2px; font-family: var(--f-code); font-size: .8rem; }
.pydcb-bill span { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px dotted var(--line); max-width: 20em; }
.pydcb-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pydcb-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pydcb-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pydcb-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "merged", label: "One row, quantity 2" },
  { value: "apart", label: "Two rows, quantity 1" },
  { value: "error", label: "A TypeError" },
];
const LINES: Record<Default, string> = { literal: "[]", object: "Basket()", factory: "default_factory=list" };
const BY = { written: "written for you", inherited: "from object", none: "switched off" };

function mergeNote(r: Run): string {
  const o = r.options, rows = r.outcome.rows;
  if (!rows) return "eq gave the class a comparison by fields. A line can still change, so a hash of its fields could go stale, and Python switches the hash off.";
  if (hashKind(o) === "identity") return "Without eq, a line equals only itself. All three are different to the Counter, and nothing is merged.";
  if (rows.length === 1) return "Currency is left out of the comparison, so the euro line counts as a third dollar line.";
  return "Equal fields mean the same line. The two dollar lines are merged, and the euro line stays apart.";
}

function Steps({ run }: { run: Run }) {
  const o = run.outcome;
  if (o.classError) {
    return (
      <ul className="pydcb-steps"><li className="bad"><code>class Invoice</code><span>{o.classError}</span>
        <span>The list would be made once and shared by every invoice, so @dataclass refuses. The error comes when the module is imported, before any invoice exists.</span></li></ul>
    );
  }
  return (
    <ul className="pydcb-steps">
      <li className={o.billOk ? "" : "bad"}>
        <code>Counter([line_1, line_2, line_3])</code>
        {o.rows
          ? <span className="pydcb-bill">{o.rows.map((r, i) => <span key={i}><b>{r.quantity} x {r.line.plan}</b>{money(r.line, r.quantity)}</span>)}</span>
          : <span>{o.mergeError}</span>}
        <span>{mergeNote(run)}</span>
      </li>
      <li className={o.assign === "refused" ? "" : "bad"}>
        <code>line_1.cents = 2500</code>
        <span>{o.assign === "refused" ? "FrozenInstanceError: cannot assign to field 'cents'" : "The price changes after the line was billed, for everyone who holds this line."}</span>
      </li>
      <li className={o.april === 0 ? "" : "bad"}>
        <code>march.lines gets one line</code>
        <span>{o.april === 0 ? "April's invoice stays empty. default_factory ran once for each invoice." : "April's invoice has it too. Basket() ran once, when the class was made. Python lets it pass, because a Basket is hashable and only unhashable defaults are refused."}</span>
      </li>
    </ul>
  );
}

function Takeaway({ st }: { st: State }) {
  const n = st.runs.length, good = st.runs.filter((r) => allGood(r.outcome)).length;
  const silent = st.runs.filter((r) => { const o = r.outcome; return !o.classError && !o.mergeError && !allGood(o); }).length;
  if (n < 2) return <p className="pg-note">Run the job with two or more versions of the class.</p>;
  return (
    <p className="pg-takeaway">
      You ran {n} versions of these two classes. {silent} did something wrong without an error, and {good} got everything right.{" "}
      The decorator writes the methods, and you answer three questions: when are two of these the same (eq), may one change (frozen), and does each get its own list (default_factory).
    </p>
  );
}

export default function DataClassBuilders() {
  const { state: st, dispatch } = useModel(step, init);
  const o = st.options, last = st.last;
  const yesNo = (yes: string, no: string) => [{ value: "yes", label: yes }, { value: "no", label: no }];
  return (
    <PgFrame title="Three questions for a class" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A billing job sold the Team plan twice for $30 and once for €30. Equal lines should become one row. <b>Set the options and run the job.</b>
      </p>

      <PgPredict<Guess>
        question="Line is a plain @dataclass with no options. Two lines with the same values go into a Counter. What comes out?"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="error"
        explain="The two lines are equal, and they can still change. Python then sets __hash__ to None, and a Counter needs a hash. frozen=True brings it back." />

      <div className="pg-card">
        <div className="pydcb-pick">
          <span className="label">Lines are the same when</span>
          <PgChoice label="Lines are the same when" value={o.eq ? "yes" : "no"} onChange={(v) => dispatch({ type: "eq", on: v === "yes" })} options={yesNo("fields are equal", "eq=False")} />
        </div>
        <div className="pydcb-pick">
          <span className="label">May a line change?</span>
          <PgChoice label="May a line change" value={o.frozen ? "yes" : "no"} onChange={(v) => dispatch({ type: "frozen", on: v === "yes" })} options={[{ value: "no", label: "it may" }, { value: "yes", label: "frozen=True" }]} />
        </div>
        <div className="pydcb-pick">
          <span className="label">Does the currency count?</span>
          <PgChoice label="Does the currency count" value={o.currency ? "yes" : "no"} onChange={(v) => dispatch({ type: "currency", on: v === "yes" })} options={yesNo("it counts", "compare=False")} />
        </div>
        <div className="pydcb-pick">
          <span className="label">An invoice starts with</span>
          <PgChoice<Default> label="An invoice starts with" value={o.lines} onChange={(lines) => dispatch({ type: "lines", lines })} options={(["factory", "literal", "object"] as Default[]).map((v) => ({ value: v, label: LINES[v] }))} />
        </div>
        <pre className="pydcb-code">{source(o).join("\n")}</pre>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the billing job</PgButton></div>
      </div>

      <div className="pg-card">
        <span className="label">The methods of Line</span>
        <ul className="pydcb-methods">
          {methods(o).map((m) => <li key={m.name} className={m.by}><code>{m.name}</code><span>{m.does} <small>({BY[m.by]})</small></span></li>)}
        </ul>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">What happened</span>
        {last ? <Steps run={last} /> : <p className="pg-empty">Not run yet with these options.</p>}
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pydcb-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "PEP 557", href: "https://peps.python.org/pep-0557/" },
        { title: "the dataclasses documentation", href: "https://docs.python.org/3/library/dataclasses.html" },
      ]} />
    </PgFrame>
  );
}
