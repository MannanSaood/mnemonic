"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CALLERS, CELLS, CHALLENGES, RATES, attacks, init, overruns, step, type Caller, type Check, type Fields, type Guess, type Kind, type Sig } from "./model";

const CSS = `
.rus-code { font-family: var(--f-code); font-size: .72rem; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; margin: 0; list-style: none; display: grid; gap: 2px; overflow-wrap: anywhere; white-space: pre-wrap; }
.rus-code b { color: var(--accent); }
.rus-code li.un { border-left: 3px solid var(--accent); padding-left: 6px; background: var(--hl); }
.rus-knobs { display: grid; gap: 6px; align-content: start; }
.rus-mem { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; }
.rus-cell { border: 1px solid var(--line); background: var(--surface); padding: 6px 1px; text-align: center; font-family: var(--f-code); font-size: .7rem; font-variant-numeric: tabular-nums; min-width: 0; }
.rus-cell small { display: block; color: var(--ink-2); font-size: .6rem; }
.rus-cell.other { border-style: dashed; color: var(--ink-2); }
.rus-cell.hit { border: 2px solid var(--good); }
.rus-cell.over { border: 2px solid var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.rus-legend { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; font-size: .74rem; color: var(--ink-2); margin: 0; }
.rus-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rus-rows li { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; font-size: .86rem; }
.rus-rows li.right, .rus-rows li.none { border-left-color: var(--good); }
.rus-rows li.refused { border-left-color: var(--accent); }
.rus-rows li.overrun { border-color: var(--pain); background: var(--pain-bg); }
.rus-rows code { font-size: .72rem; overflow-wrap: anywhere; }
.rus-fresh li { animation: pg-hop .3s var(--ease) both; }
.rus-v { border-left: 3px solid var(--good); padding: 6px 10px; font-size: .92rem; margin: 0; }
.rus-v.bad { border-color: var(--pain); background: var(--pain-bg); }
.rus-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rus-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rus-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rus-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rus-fresh li { animation: none; } }
`;

const SIGS: { value: Sig; label: string }[] = [{ value: "safe", label: "pub fn" }, { value: "unsafe", label: "pub unsafe fn" }];
const CHECKS: { value: Check; label: string }[] = [{ value: "none", label: "no check" }, { value: "count", label: "check card < count" }];
const FIELDS: { value: Fields; label: string }[] = [{ value: "pub", label: "pub count" }, { value: "private", label: "private count" }];
const WHO: Record<Caller, { name: string; code: string }> = {
  plain: { name: "The usual caller", code: "rates.rate(2)" },
  careless: { name: "The careless caller", code: "rates.rate(6)   // a new card type" },
  meddler: { name: "The helpful caller", code: "rates.count = 9; rates.rate(6)" },
  alias: { name: "The optimist", code: "unsafe { let a = &mut rates; let b = &mut rates; .. }" },
};
const WORD: Record<Kind, string> = { right: "Fine", none: "Fine", refused: "Does not compile", overrun: "Undefined behaviour" };
const name = (d: { sig: Sig; check: Check; fields: Fields }) => `${d.sig === "safe" ? "pub fn" : "pub unsafe fn"}, ${d.check === "none" ? "no check" : "check"}, ${d.fields === "pub" ? "pub count" : "private count"}`;

export default function Unsafe() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const res = attacks(st);
  const over = res.find((r) => r.kind === "overrun");
  const n = overruns(st);
  const open = st.rows.filter((r) => r.overruns > 0);
  const closed = st.rows.filter((r) => r.overruns === 0);
  return (
    <PgFrame title="Can anybody misuse it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A C library hands you a pointer to four rates. One line of <code>unsafe</code> reads them, and it is right only if <code>card</code> is below 4.{" "}
        <b>Design the wrapper around that line, then let four callers try it.</b>
      </p>

      <PgPredict<Guess>
        question="rate(card) is a safe function and checks card < self.count before the unsafe line. count is a pub field. Can a caller who never writes unsafe still read past the end?"
        options={[{ value: "no", label: "No, it is checked" }, { value: "yes", label: "Yes" }, { value: "unsafe", label: "Only from an unsafe block" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="The check compares with count, and anyone may change count. So the proof of the unsafe line depends on every line in the program that can reach that field."
      />

      <div className="pg-grid">
        <div className="pg-card rus-knobs">
          <span className="label">The function</span>
          <PgChoice<Sig> label="Function" value={st.sig} options={SIGS} onChange={(sig) => dispatch({ type: "sig", sig })} />
          <PgChoice<Check> label="Check" value={st.check} options={CHECKS} onChange={(check) => dispatch({ type: "check", check })} />
          <span className="label">The field</span>
          <PgChoice<Fields> label="Field" value={st.fields} options={FIELDS} onChange={(fields) => dispatch({ type: "fields", fields })} />
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Let the callers in</PgButton></div>
        </div>
        <div className="pg-card">
          <span className="label">Your wrapper</span>
          <ol className="rus-code">
            <li>{"pub struct Rates { start: *const u32, "}<b>{st.fields === "pub" ? "pub " : ""}count</b>{": usize }"}</li>
            {st.sig === "unsafe" && <li>{"/// # Safety: card must be below the number of rates."}</li>}
            <li><b>{st.sig === "safe" ? "pub fn" : "pub unsafe fn"}</b>{" rate(&self, card: usize) -> Option<u32> {"}</li>
            {st.check === "count" && <li>{"    "}<b>{"if card >= self.count { return None; }"}</b></li>}
            <li className="un">{"    Some(unsafe { *self.start.add(card) })"}</li>
            <li>{"}"}</li>
          </ol>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Memory</span>
        <div className="rus-mem" role="img" aria-label={`Four rates, ${RATES.join(", ")}, followed by numbers that belong to another part of the program.${st.ran && over ? ` A caller read cell ${over.cell}, past the end.` : ""}`}>
          {CELLS.map((v, i) => (
            <div key={i} className={`rus-cell${i >= RATES.length ? " other" : ""}${st.ran && i === 2 ? " hit" : ""}${st.ran && over?.cell === i ? " over" : ""}`}><small>{i}</small>{v}</div>
          ))}
        </div>
        <p className="rus-legend"><span>the table</span><span>somebody&apos;s card number</span></p>
      </div>

      {st.ran && (
        <div className="pg-card" aria-live="polite">
          <span className="label">What happened</span>
          <ul key={st.runs} className={"rus-rows" + (reduced ? "" : " rus-fresh")}>
            {CALLERS.map((c, i) => {
              const r = res[i];
              return (
                <li key={c} className={r.kind} style={{ animationDelay: `${i * 90}ms` }}>
                  <span><b>{WHO[c].name}.</b> <code>{WHO[c].code}</code></span>
                  {r.kind === "refused" ? <code>{r.text}</code> : <span><b>{WORD[r.kind]}.</b> {r.text[0].toUpperCase() + r.text.slice(1)}</span>}
                </li>
              );
            })}
          </ul>
          <p className={"rus-v" + (n ? " bad" : "")} role="status">
            {n ? (st.sig === "safe" ? "Not sound. Code without any unsafe of its own can cause undefined behaviour." : "Not sound. A caller who checked carefully is let down by somebody else's safe line.")
              : st.sig === "safe" ? "Sound. No safe code can break it, so nobody else has to think about the pointer." : "Sound, and the work is handed on. Each caller now writes unsafe and proves that the number is small enough."}
          </p>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rus-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {st.rows.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>You tried {st.rows.length} of 8 designs around the same line. {open.length} let somebody read past the end{open.length ? ` (${name(open[open.length - 1].design)})` : ""}, and {closed.length} did not{closed.length ? ` (${name(closed[closed.length - 1].design)})` : ""}. The optimist failed {st.runs} times out of {st.runs}, since unsafe does not switch off the borrow checker.</p>
          <p className="pg-takeaway">The unsafe line was the same each time. What makes it right is around it: a check, and private fields that the check can rely on.</p>
        </div>
      )}

      <p className="pg-note">The overrun shows one possible result. The behaviour is undefined, so a crash, another number or a removed check are possible too.</p>
      <PgSources links={[
        { title: "The Rustonomicon on working with unsafe", href: "https://doc.rust-lang.org/nomicon/working-with-unsafe.html" },
        { title: "Aquascope", href: "https://cel.cs.brown.edu/aquascope/" },
      ]} />
    </PgFrame>
  );
}
