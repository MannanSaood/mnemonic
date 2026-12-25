"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ACCOUNTS, MOVES, REQUESTS, allSolved, init, step, type Invoice, type Move, type Request, type Try } from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
const money = (c: number) => (c / 100).toFixed(2);
type Guess = "nothing" | "misread" | "slow";

const ASK: Record<Request, { tab: string; text: string }> = {
  copy: { tab: "1 · Copy for Finance", text: "Send Finance a copy of every invoice over 1,000." },
  billed: { tab: "2 · Billed already", text: "Do not bill lines that the old system has billed already." },
  charity: { tab: "3 · Charities", text: "Charities pay no tax." },
};
const MOVE: Record<Move, { name: string; how: string }> = {
  inside: { name: "Edit inside", how: "Write it straight into the old function." },
  sprout: { name: "Sprout", how: "New tested function, called from the old one." },
  wrap: { name: "Wrap", how: "New function around the old one, which stays as it is." },
  cover: { name: "Cover first", how: "Pass in 3 dependencies, test today's behaviour, then change." },
};
const CODE: { text: string; touch?: Request }[] = [
  { text: "lines = db.lines(account)", touch: "billed" },
  { text: "net   = sum(lines)" },
  { text: "tax   = abroad ? 0 : 20% of net", touch: "charity" },
  { text: "if tax == 0: add 2.00 and a note" },
  { text: "db.save(net + tax + extra)" },
  { text: "if not paper: mail.send(invoice)", touch: "copy" },
  { text: "else:         printer.queue(invoice)" },
];

function why(r: Request, t: Try): string {
  if (!t.fits) return "A wrapper only sees the account go in and the finished invoice come out. This rule has to act in the middle, so wrapping does not fit.";
  if (t.wrong.length) {
    if (r === "copy") return `The new line went next to the mail line, and that line only runs for customers who get email.${t.move === "sprout" ? " The new function has a green test. The line that calls it has none." : " Nothing could run the function to show it."}`;
    if (r === "billed") return "The old system writes 0042 where we write 42, so the comparison missed it. A test with one real number would have shown it, and no test can run this function.";
    return `Two lines further down, the old code reads a tax of zero as "this customer is abroad". It adds 2.00 and the wrong note.${t.move === "sprout" ? " The new function is right and its tests are green. They never run the line that misreads it." : ""}`;
  }
  if (t.covered) return "The function is under test now, so a red test showed the mistake before anything was sent. Covering was paid for once.";
  if (t.move === "cover") return `${r === "charity" ? "The test for a charity got 2.00 too much and went red before anything was sent." : "The tests ran the whole function, and the first version was corrected before anything was sent."} It took three edits that no test could check.`;
  if (t.move === "wrap") return "Nothing in the old code needs the copy, so the new code goes after it. No old line was edited.";
  return "The rule hands the old code a list of lines, which is what it always gets. The new function could be tested with a real number from the old system, 0042.";
}
const describe = (i: Invoice, r: Request) => (r === "copy" ? (i.copied ? "copy sent" : "no copy") : money(i.total));

export default function LegacyPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const r = st.request, t = st.last[r], done = allSolved(st);
  const next = REQUESTS.find((x) => !st.solved[x]);

  return (
    <PgFrame title="Where does the new code go?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="Charities pay no tax. You put the rule in a new function, test it well, and call it from an old function that has no tests. What can still go wrong?"
        options={[{ value: "nothing", label: "Nothing, it is tested" }, { value: "misread", label: "Old lines may misread the result" }, { value: "slow", label: "It only gets slower" }]}
        value={guess} onChange={setGuess} revealed={!!st.last.charity} answer="misread"
        explain="The old code treats a tax of zero as a sign that the customer is abroad. Tests of the new function pass and never reach that line."
      />
      <PgChoice<Request> label="Change request" value={r} onChange={(v) => dispatch({ type: "pick", request: v })} options={REQUESTS.map((x) => ({ value: x, label: ASK[x].tab + (st.solved[x] ? " ✓" : "") }))} />
      <div className="pg-req"><span className="label">The request</span><p>&ldquo;{ASK[r].text}&rdquo;</p></div>
      <p className="pg-rule"><b>Pick a way to make the change.</b> It ships at once and bills {ACCOUNTS.length} accounts. If something goes wrong, try another way.</p>

      <div className="pg-sides cclca-sides">
        <div className="pg-side">
          <header><h4>bill(account)</h4><span className={"pg-status" + (st.covered ? " done" : "")}>{st.covered ? "under test" : "no tests"}</span></header>
          <ol className="cclca-code">
            {CODE.map((c) => <li key={c.text} className={c.touch === r ? "hit" : ""}><code>{c.text}</code></li>)}
          </ol>
          <p className="pg-note">The marked line is where the request points.</p>
        </div>
        <div className="pg-side">
          <header><h4>Your move</h4></header>
          <div className="cclca-moves">
            {MOVES.map((m) => (
              <button key={m} className={"cclca-move" + (t?.move === m ? " on" : "")} disabled={!!st.solved[r]} onClick={() => dispatch({ type: "do", move: m })}>
                <b>{MOVE[m].name}</b><span>{m === "cover" && st.covered ? "Already covered: write a test, then change." : MOVE[m].how}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={"cclca-out" + (t && (t.wrong.length || !t.fits) ? " bad" : "")} aria-live="polite">
        {!t && <p>Nothing shipped for this request yet.</p>}
        {t && <p><b>{!t.fits ? "Does not fit." : t.wrong.length ? `${n(t.wrong.length, "wrong invoice")} sent.` : `All ${ACCOUNTS.length} accounts are right.`}</b> {why(r, t)}</p>}
        {t && t.wrong.length > 0 && <ul>{t.wrong.map((w) => <li key={w.name}>{w.name}: {describe(w.got, r)}, should be {describe(w.want, r)}</li>)}</ul>}
        {t && !!st.solved[r] && next && <PgButton primary onClick={() => dispatch({ type: "pick", request: next })}>Next request</PgButton>}
      </div>

      <dl className="pg-stats cclca-stats">
        <div className={st.sent ? "bad" : ""}><dt>Wrong invoices sent</dt><dd>{st.sent}</dd></div>
        <div><dt>Untested edits to old code</dt><dd>{st.untested}</dd></div>
        <div><dt>Requests done</dt><dd>{Object.keys(st.solved).length} of 3</dd></div>
      </dl>

      {done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your three changes</span>
          <p className="pg-takeaway">
            You sent {n(st.sent, "wrong invoice")} and made {n(st.untested, "edit")} to old code that no test could check. You used {REQUESTS.map((x) => MOVE[st.solved[x]!].name.toLowerCase()).join(", then ")}.
            Before you add code to a function without tests, ask what the old lines do with it. Nothing: wrap. They get the kind of value they always get: sprout. They may read a meaning into it: cover first.
          </p>
          <p className="pg-rule">{st.covered && st.untested > 3 ? "Reset and cover on the first request. The other two then run on tests as well." : "Reset and try another order. Covering costs the same three edits whether one change uses it or ten."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "Michael Feathers, Working Effectively with Legacy Code, chapter 6", href: "https://www.oreilly.com/library/view/working-effectively-with/0131177052/" },
        { title: "Martin Fowler, Legacy Seam", href: "https://martinfowler.com/bliki/LegacySeam.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cclca-code { margin: 0; padding: 6px 0; border: 1px solid var(--line); background: var(--surface); list-style: none; overflow-x: auto; }
.cclca-code li { padding: 1px 8px; border-left: 3px solid transparent; width: max-content; min-width: 100%; box-sizing: border-box; }
.cclca-code li.hit { background: var(--hl); border-left-color: var(--accent); }
.cclca-code code { font-size: .74rem; white-space: pre; background: none; border: 0; padding: 0; }
.cclca-moves { display: grid; gap: 6px; }
.cclca-move { width: 100%; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; display: grid; gap: 1px; font-size: .9rem; }
.cclca-move span { font-size: .85rem; color: var(--ink-2); }
.cclca-move:hover:not(:disabled), .cclca-move.on { border-color: var(--accent); }
.cclca-move:disabled { opacity: .6; cursor: default; }
.cclca-out { border-left: 3px solid var(--good); padding: 6px 10px; display: grid; gap: 6px; justify-items: start; }
.cclca-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cclca-out p, .cclca-out ul { margin: 0; }
.cclca-out ul { padding-left: 1.1em; }
.cclca-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
@media (max-width: 760px) { .cclca-sides { grid-template-columns: minmax(0, 1fr); } }
`;
