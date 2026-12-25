"use client";
import type { ReactNode } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, BODY, CHALLENGES, HAND_LINE, LIMIT, MACRO_LINE, ORDERS, PLACES, copies, init, step, type Body, type Guess, type Job, type Place, type Way } from "./model";

const CSS = `
.rmac-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 10px; }
.rmac-col { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.rmac-code { margin: 0; font-family: var(--f-code); font-size: .72rem; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.rmac-code mark { background: var(--good-bg); color: var(--good); font-weight: 700; }
.rmac-code mark.rmac-twice { background: var(--pain-bg); color: var(--pain); }
.rmac-row { border: 1px solid var(--line); padding: 5px 8px; display: grid; gap: 4px; justify-items: start; min-width: 0; }
.rmac-row.rmac-in { border-left: 3px solid var(--good); }
.rmac-fresh mark { animation: pg-hop .35s var(--ease) both; }
.rmac-note { margin: 0; border-left: 3px solid var(--good); padding: 5px 9px; font-size: .94rem; overflow-wrap: anywhere; }
.rmac-note.rmac-bad { border-left-color: var(--pain); background: var(--pain-bg); }
.rmac-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rmac-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rmac-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rmac-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rmac-fresh mark { animation: none; } }
`;

const PLACE: Record<Place, { name: string; before: string; old: string; after: string }> = {
  enum: { name: "the enum", before: "pub enum Decline {", old: "    InsufficientFunds, SuspectedFraud,", after: "}" },
  all: { name: "ALL, for the dashboard", before: "pub const ALL: &[Decline] = &[", old: "    Decline::InsufficientFunds, Decline::SuspectedFraud,", after: "];" },
  code: { name: "code(), to the bank", before: "match self {", old: "    Decline::InsufficientFunds => …, Decline::SuspectedFraud => …,", after: "}" },
  parse: { name: "parse(), from the bank", before: "match code {", old: '    "insufficient_funds" => …, "suspected_fraud" => …,', after: "    _ => None,\n}" },
};
const BODY_NAME: Record<Body, string> = { fn: "a function", paste: "a macro, $amount twice", let: "a macro with let" };

/** Show the argument's tokens wherever they were pasted. */
function pasted(lines: string[], twice: boolean): ReactNode[] {
  return lines.join("\n").split("charge(order)").flatMap((part, i) => (i === 0 ? [part] : [<mark key={i} className={twice ? "rmac-twice" : ""}>charge(order)</mark>, part]));
}

export default function Macros() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const b = st.shot?.build;
  const filled = (p: Place) => (st.way === "macro" ? st.macro : st.hand.includes(p));
  const count = PLACES.filter(filled).length;
  const twice = st.runs.find((r) => r.charges === 2);
  const once = st.runs.find((r) => r.charges === 1 && r.order > LIMIT);
  const handWrong = st.shots.filter((x) => x.way === "hand" && x.build.ok && !x.build.known && x.edits > 0);
  const viaMacro = st.shots.find((x) => x.way === "macro" && x.build.ok && x.build.known);
  return (
    <PgFrame title="What the compiler gets" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">A macro pastes the code you give it. <b>Use that to add a decline code in one line. Then see it charge a card twice.</b></p>

      <PgPredict<Guess>
        question="The body of a macro says: if $amount > 400 { alert($amount); }. You call it with charge(order) as the argument, and the order is 500. How often is the card charged?"
        options={[{ value: "once", label: "Once" }, { value: "twice", label: "Twice" }, { value: "error", label: "It does not compile" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="The body names $amount twice, so the call to charge is in the program twice. A function would have got the 500, and a macro gets the code that makes the 500."
      />

      <PgChoice<Job> label="Macro" value={st.job} options={[{ value: "list", label: "1. One line, four places" }, { value: "argument", label: "2. One argument, two places" }]} onChange={(job) => dispatch({ type: "job", job })} />

      {st.job === "list" && (
        <>
          <p className="pg-rule">The bank sends a new code, card_expired. Add it, then let the webhook arrive.</p>
          <PgChoice<Way> label="How you add it" value={st.way} options={[{ value: "hand", label: "By hand" }, { value: "macro", label: "With declines!" }]} onChange={(way) => dispatch({ type: "way", way })} />
          {st.way === "macro" && (
            <div className="rmac-col">
              <span className="label">What you write</span>
              <pre className="rmac-code">{'declines! {\n    InsufficientFunds => "insufficient_funds";\n    SuspectedFraud => "suspected_fraud";\n'}{st.macro && <>    <mark>{MACRO_LINE}</mark>{"\n"}</>}{"}"}</pre>
              <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "line" })}>{st.macro ? "Take the line out" : "Add the line"}</PgButton></div>
            </div>
          )}
          <span className="label">What the compiler gets: your code is in {count} of 4 places</span>
          <div className={"rmac-two" + (reduced ? "" : " rmac-fresh")}>
            {PLACES.map((p) => (
              <div key={p} className={"rmac-row" + (filled(p) ? " rmac-in" : "")}>
                <span className="label">{PLACE[p].name}</span>
                <pre className="rmac-code">{PLACE[p].before}{"\n"}{PLACE[p].old}{"\n"}{filled(p) && <>    <mark>{HAND_LINE[p]}</mark>{"\n"}</>}{PLACE[p].after}</pre>
                {st.way === "hand" && <PgButton onClick={() => dispatch({ type: "add", place: p })}>{filled(p) ? "Take it out" : "Add it here"}</PgButton>}
              </div>
            ))}
          </div>
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "webhook" })}>Build, then send card_expired</PgButton></div>
          <div aria-live="polite">
            {b && !b.ok && <p className="rmac-note rmac-bad"><b>error[{b.code}]</b> {b.text}. {b.code === "E0004" ? "This is the one place that the compiler asks for." : "The enum has to know the name first."}</p>}
            {b?.ok && <p className={"rmac-note" + (b.known ? "" : " rmac-bad")}><b>It builds. {b.known ? "The webhook is recognised." : "parse says None."}</b> {b.known ? "The card is not tried again." : "The expired card is tried again tomorrow, and the day after."} The dashboard has {b.tiles} of 3 tiles.</p>}
          </div>
        </>
      )}

      {st.job === "argument" && (
        <>
          <p className="pg-rule">warn_if_large sends an alert for amounts over {LIMIT}. charge(order) charges the card and returns the amount.</p>
          <PgChoice<Body> label="How warn_if_large is written" value={st.body} options={(["paste", "let", "fn"] as Body[]).map((v) => ({ value: v, label: BODY_NAME[v] }))} onChange={(body) => dispatch({ type: "body", body })} />
          <div className="rmac-two">
            <div className="rmac-col">
              <span className="label">What you write</span>
              <pre className="rmac-code">{BODY[st.body].def.join("\n")}{"\n\n"}warn_if_large{st.body === "fn" ? "" : "!"}(<mark>charge(order)</mark>);</pre>
            </div>
            <div className="rmac-col">
              <span className="label">What the compiler gets: your argument {copies(st.body)} {copies(st.body) === 1 ? "time" : "times"}</span>
              <pre className="rmac-code">{pasted(BODY[st.body].out, copies(st.body) > 1)}</pre>
            </div>
          </div>
          <PgChoice<string> label="Order" value={String(st.order)} options={ORDERS.map((o) => ({ value: String(o), label: `order of ${o}` }))} onChange={(o) => dispatch({ type: "order", order: Number(o) })} />
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run it</PgButton></div>
          <div aria-live="polite">
            {st.run && (
              <p className={"rmac-note" + (st.run.charges > 1 ? " rmac-bad" : "")}>
                <b>The card was charged {st.run.charges === 1 ? "once" : "twice"}, {st.run.charges * st.run.order} in all.</b>{" "}
                {st.run.charges > 1 ? "Once for the comparison, and once more for the alert."
                  : st.run.body === "paste" ? "The second copy is inside the if, and the order was too small to get there. A test with a small order would pass."
                    : st.run.body === "let" ? "The argument is pasted once, into the let. The rest uses the value." : "A function gets the finished value."}
              </p>
            )}
          </div>
        </>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rmac-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {(st.shots.length > 0 || st.runs.length > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            {handWrong.length > 0 && <>By hand, you had a build with {handWrong[0].edits} of 4 edits that compiled and did not know the code. </>}
            {viaMacro && <>With the macro, 1 line reached 4 places. </>}
            {twice && <>One call with an order of {twice.order} charged {twice.charges * twice.order}. </>}
            {once && <>Written as {BODY_NAME[once.body]}, it charged {once.order}. </>}
          </p>
          <p className="pg-takeaway">A macro pastes your code once for each place where its body names it. Use one when you want the copies. Otherwise write a function.</p>
        </div>
      )}

      <PgSources links={[
        { title: "The Rust Book on macros", href: "https://doc.rust-lang.org/book/ch20-05-macros.html" },
        { title: "macro_railroad, which draws macro patterns", href: "https://github.com/lukaslueg/macro_railroad" },
      ]} />
    </PgFrame>
  );
}
