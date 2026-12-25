"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CLAIMS, EDITS, INVOICES, STYLES, WHY, current, exampleRun, init, report, step, type Code, type Style } from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
const money = (c: number) => (c / 100).toFixed(2);
type Guess = "red" | "nothing" | "reviewer";
const NAME: Record<Style, string> = { what: "File A: repeats the code", why: "File B: reason and example" };

const code = (c: Code): string[] => {
  const src = c.freeUnder ? "lines.filter(x => x >= 1.00)" : "lines";
  if (!c.perLine) return [`net = sum(${src})`, `return round(net * ${c.rate}%)`];
  return c.loop
    ? ["tax = 0", `for line in ${src}:`, `  tax += round(line * ${c.rate}%)`, "return tax"]
    : [`return sum(${src}`, `  .map(x => round(x * ${c.rate}%)))`];
};

export default function CommentsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const f = st.files[st.style], e = current(f), rep = report(st.style, f);
  const a = report("what", st.files.what), b = report("why", st.files.why);
  const run = e && st.style === "why" ? exampleRun(f, e) : null;
  const lastEdit = EDITS[f.verdicts.length - 1], last = f.verdicts[f.verdicts.length - 1];

  let note = "";
  if (lastEdit && last === "reject") note = lastEdit.good ? "You sent it back, but this change was wanted. The invoices no longer match what was asked for." : st.style === "what" ? "You sent it back. The file gave you no reason to, so another reviewer may well have merged it." : "You sent it back, and the comment gives you the reason to write in the review.";
  else if (lastEdit && !lastEdit.good) note = `Merged. The tax office adds up the printed lines, so ${n(rep.wrongInvoices, "sample invoice")} of ${INVOICES.length} no longer match. ${st.style === "what" ? "Nothing in the file said that the rounding was on purpose." : "The comment gave the reason and the example was red."}`;
  else if (lastEdit && st.style === "what") note = "Merged and correct. The comment still says what it said before.";
  else if (lastEdit) note = lastEdit.id === "rate" ? "Merged. The example went red, so its expected value was updated in the same change." : lastEdit.id === "free" ? "Merged. The example stayed green because it has no line under 1.00. An example only notices what it runs. This rule needs one of its own." : "Merged. Same result, so the example stayed green, and the reason still holds.";

  return (
    <PgFrame title="Review four edits, twice" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="A comment says “takes 20% of every line”. Somebody changes the rate in the code to 21% and forgets the comment. What tells the team that the comment is now false?"
        options={[{ value: "red", label: "A failing test" }, { value: "reviewer", label: "The compiler" }, { value: "nothing", label: "Nothing" }]}
        value={guess} onChange={setGuess} revealed={st.files.what.verdicts.length > 1 || st.files.why.verdicts.length > 1} answer="nothing"
        explain="No tool compares a sentence with the code. The comment stays, and the next reader has to work out which of the two is right."
      />
      <PgChoice<Style> label="Which file" value={st.style} onChange={(v) => dispatch({ type: "style", style: v })} options={STYLES.map((s) => ({ value: s, label: NAME[s] }))} />
      <p className="pg-rule"><b>You are the reviewer.</b> The same four edits arrive for both files. Merge each one or send it back, using only what the file tells you.</p>

      <div className="pg-sides ccsdc-sides">
        <div className="pg-side">
          <header><h4>invoiceTax</h4><span className={"pg-status" + (rep.falseClaims ? "" : " done")}>{rep.falseClaims ? `${n(rep.falseClaims, "false statement")}` : "comment is true"}</span></header>
          <div className="ccsdc-code">
            <p className="ccsdc-comment">
              {"// "}{st.style === "what"
                ? CLAIMS.map((c) => <span key={c.text} className={c.holds(f.code) ? "" : "ccsdc-false"}>{c.text}{c.holds(f.code) ? "" : " [false]"} </span>)
                : <span className={f.code.perLine ? "" : "ccsdc-false"}>{WHY}</span>}
            </p>
            {code(f.code).map((l) => <pre key={l}>{l}</pre>)}
            {st.style === "why" && <p className="ccsdc-example">example: invoiceTax([1.03, 1.03]) gives {money(f.expect)}</p>}
          </div>
          <p className="pg-note">{st.style === "what" ? "The marks are for you. In a real file nothing marks a false comment." : "The example runs with the tests."}</p>
        </div>

        <div className="pg-side">
          <header><h4>{e ? `Edit ${f.verdicts.length + 1} of ${EDITS.length}` : "All reviewed"}</h4></header>
          {e ? (
            <>
              <p className="ccsdc-ask"><b>{e.from}:</b> &ldquo;{e.text}&rdquo;</p>
              <p className={"ccsdc-ci" + (run && !run.ok ? " bad" : "")}>
                {run ? (run.ok ? "Example: green." : `Example: red. It expects ${money(run.want)} and gets ${money(run.got)}.`) : "Checks: the code compiles. There is no example."}
              </p>
              <div className="pg-actions">
                <PgButton primary onClick={() => dispatch({ type: "decide", verdict: "merge" })}>Merge</PgButton>
                <PgButton onClick={() => dispatch({ type: "decide", verdict: "reject" })}>Send back</PgButton>
              </div>
            </>
          ) : !(a.done && b.done) && <PgButton primary onClick={() => dispatch({ type: "style", style: st.style === "what" ? "why" : "what" })}>Same edits, other file</PgButton>}
          {note && <p className={"ccsdc-note" + (rep.wrongInvoices ? " bad" : "")} aria-live="polite">{note}</p>}
        </div>
      </div>

      <div className="ccsdc-table" role="table" aria-label="Both files so far">
        <div role="row"><span role="columnheader">So far</span><span role="columnheader">File A</span><span role="columnheader">File B</span></div>
        <div role="row"><span role="rowheader">False statements in the comment</span><b role="cell">{a.falseClaims}</b><b role="cell">{b.falseClaims}</b></div>
        <div role="row"><span role="rowheader">Edits that raised an alarm</span><b role="cell">{a.redRuns}</b><b role="cell">{b.redRuns}</b></div>
        <div role="row"><span role="rowheader">Sample invoices now wrong</span><b role="cell">{a.wrongInvoices} of {INVOICES.length}</b><b role="cell">{b.wrongInvoices} of {INVOICES.length}</b></div>
      </div>

      {a.done && b.done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Four edits later</span>
          <p className="pg-takeaway">
            In file A the comment now makes {n(a.falseClaims, "false statement")}, and nothing reported it. In file B the comment makes {b.falseClaims === 0 ? "none" : n(b.falseClaims, "false statement")}, and the example raised {n(b.redRuns, "alarm")}. You left {n(a.wrongInvoices, "wrong invoice")} in A and {b.wrongInvoices} in B.
            Let the code say what it does. Write down why, because the code cannot, and turn anything that can be checked into an example that runs.
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "The Go Blog, Testable Examples in Go", href: "https://go.dev/blog/examples" },
        { title: "Python documentation, doctest", href: "https://docs.python.org/3/library/doctest.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ccsdc-code { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 2px; font-family: var(--f-code); font-size: .76rem; }
.ccsdc-code pre { margin: 0; font: inherit; overflow-x: auto; background: none; border: 0; padding: 0; }
.ccsdc-comment { margin: 0 0 4px; color: var(--ink-2); line-height: 1.55; }
.ccsdc-false { color: var(--pain); background: var(--pain-bg); }
.ccsdc-example { margin: 6px 0 0; border-top: 1px dashed var(--line); padding-top: 6px; color: var(--accent); }
.ccsdc-ask, .ccsdc-ci, .ccsdc-note { margin: 0; }
.ccsdc-ci { font-family: var(--f-code); font-size: .76rem; border-left: 3px solid var(--good); padding: 3px 8px; }
.ccsdc-ci.bad, .ccsdc-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ccsdc-note { border-left: 3px solid var(--good); padding: 4px 8px; font-size: .92rem; }
.ccsdc-table { border: 1px solid var(--line); font-size: .9rem; }
.ccsdc-table > div { display: grid; grid-template-columns: minmax(0, 1fr) 4.5em 4.5em; gap: 8px; padding: 4px 8px; }
.ccsdc-table > div + div { border-top: 1px solid var(--line); }
@media (max-width: 760px) { .ccsdc-sides { grid-template-columns: minmax(0, 1fr); } }
`;
