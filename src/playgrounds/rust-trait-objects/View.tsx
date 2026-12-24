"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CHALLENGES, MAX_CHECKS, TYPES, WORD, init, kinds, listType, problem, slotSize, step, table,
  type Guess, type Kind, type Method, type Mode, type PaymentId,
} from "./model";

const CSS = `
.rust-trait-objects-slots { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-trait-objects-slots li { display: grid; grid-template-columns: 1.6em minmax(0, 1fr) auto; gap: 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; font-size: .8rem; }
.rust-trait-objects-slots li.odd, .rust-trait-objects-slots li.blocks { border-color: var(--pain); background: var(--pain-bg); }
.rust-trait-objects-slots li.passed { border-color: var(--good); }
.rust-trait-objects-slots li.idle { opacity: .6; }
.rust-trait-objects-slots li > span:first-child { font-family: var(--f-code); color: var(--ink-2); }
.rust-trait-objects-in { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; min-width: 0; }
.rust-trait-objects-in code { font-size: .72rem; border: 1px solid var(--line); background: var(--bg); padding: 2px 6px; overflow-wrap: anywhere; }
.rust-trait-objects-in code.ptr { border-color: var(--accent); }
.rust-trait-objects-in small { flex-basis: 100%; color: var(--ink-2); font-size: .76rem; }
.rust-trait-objects-slots .pg-btn { padding: 2px 8px; font-size: .76rem; }
.rust-trait-objects-tables { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); }
.rust-trait-objects-t { border: 1px dashed var(--accent); background: var(--surface); font-family: var(--f-code); font-size: .7rem; }
.rust-trait-objects-t b { display: block; padding: 4px 8px; border-bottom: 1px solid var(--line); }
.rust-trait-objects-t div { display: grid; grid-template-columns: 5.4em minmax(0, 1fr); gap: 6px; padding: 2px 8px; overflow-wrap: anywhere; }
.rust-trait-objects-t div.used { background: var(--good-bg); font-weight: 700; }
.rust-trait-objects-err { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 8px 10px; font-size: .88rem; }
.rust-trait-objects-err p { margin: 0; overflow-wrap: anywhere; }
.rust-trait-objects-hops { margin: 0; padding-left: 1.4em; font-family: var(--f-code); font-size: .74rem; display: grid; gap: 3px; }
.rust-trait-objects-hops li.no { color: var(--pain); font-weight: 700; }
.rust-trait-objects-fresh li { animation: pg-hop .3s var(--ease) both; }
.rust-trait-objects-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-trait-objects-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-trait-objects-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-trait-objects-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rust-trait-objects-fresh li { animation: none; } }
`;

const MODES: { value: Mode; label: string }[] = [{ value: "one", label: "Vec<C>, one type" }, { value: "dyn", label: "Vec<Box<dyn Check>>" }, { value: "enum", label: "Vec<Rule>, an enum" }];
const METHODS: { value: Method; label: string }[] = [
  { value: "none", label: "none" }, { value: "plain", label: "describe(&self)" }, { value: "generic", label: "record<S: Sink>(&self, ..)" }, { value: "sized", label: "record<S>(..) where Self: Sized" },
];
const PAY: { value: PaymentId; label: string }[] = [
  { value: "fine", label: "€120" }, { value: "big", label: "€900" }, { value: "country", label: "€120 from XX" }, { value: "tries", label: "€120, 7th try" }, { value: "risky", label: "€120, risk 0.9" },
];
const KINDS = Object.keys(TYPES) as Kind[];
const pl = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default function RustTraitObjects() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const bad = problem(st);
  const types = kinds(st);
  const size = slotSize(st);
  const { run } = st;
  return (
    <PgFrame title="One list, many types" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A shop picks its payment checks in a dashboard. Add checks to its list, choose how the list is stored, and send a payment
        through. <b>Watch what is in each slot, and how a call finds its method.</b>
      </p>

      <PgPredict<Guess>
        question="An AmountLimit takes 8 bytes and a BlockedCountry 24. A Vec<Box<dyn Check>> holds one of each. How big are its slots?"
        options={[{ value: "own", label: "8 and 24" }, { value: "largest", label: "24 each" }, { value: "pair", label: "16 each" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="Each slot is two pointers of 8 bytes: one to the check on the heap, one to the method table of its type. The checks can have any size, because the list never holds them."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">The list is a</span>
          <PgChoice<Mode> label="How the list is stored" value={st.mode} options={MODES} onChange={(mode) => dispatch({ type: "mode", mode })} />
          <span className="label">Add a check</span>
          <div className="pg-actions">
            {KINDS.map((k) => <PgButton key={k} onClick={() => dispatch({ type: "add", kind: k })} disabled={st.list.length >= MAX_CHECKS} title={`${TYPES[k].name}: ${TYPES[k].rule}`}>+ {TYPES[k].label}{TYPES[k].ours ? "" : " (other crate)"}</PgButton>)}
          </div>
        </div>
        <div className="pg-card">
          <span className="label">Another method in trait Check</span>
          <PgChoice<Method> label="Extra trait method" value={st.method} options={METHODS} onChange={(method) => dispatch({ type: "method", method })} />
          <span className="label">Payment</span>
          <PgChoice<PaymentId> label="Payment" value={st.payment} options={PAY} onChange={(payment) => dispatch({ type: "payment", payment })} />
          <div className="pg-actions"><PgButton primary disabled={!!bad || st.list.length === 0} onClick={() => dispatch({ type: "run" })}>Check the payment</PgButton></div>
        </div>
      </div>

      <div className="pg-card">
        <span className="label" style={{ textTransform: "none" }}>{listType(st)}: {pl(st.list.length, "slot")}{size > 0 && !bad ? ` of ${size} bytes` : ""}</span>
        <ol className="rust-trait-objects-slots">
          {st.list.map((c, i) => {
            const t = TYPES[c.kind];
            const hop = run?.hops.find((h) => h.slot === i);
            const odd = (bad?.code === "E0308" && c.kind !== st.list[0].kind) || (st.mode === "enum" && !t.ours);
            return (
              <li key={c.id} className={odd ? "odd" : run ? (hop ? (hop.blocks ? "blocks" : "passed") : "idle") : ""}>
                <span>{i}</span>
                <div className="rust-trait-objects-in">
                  {st.mode === "dyn" ? <><code className="ptr">→ {t.name} on the heap, {t.size} B</code><code className="ptr">→ {t.name}&apos;s table</code></>
                    : st.mode === "enum" ? <><code>tag</code><code>{t.name}, {t.size} B</code></> : <code>{t.name}, {t.size} B</code>}
                  <small>{t.rule}{run ? (hop ? (hop.blocks ? " · blocks" : " · passes") : " · not asked") : ""}</small>
                </div>
                <button className="pg-btn" onClick={() => dispatch({ type: "remove", id: c.id })} aria-label={`Remove check ${i}, ${t.name}`}>Remove</button>
              </li>
            );
          })}
        </ol>
        {st.list.length === 0 && <p className="pg-empty">The list is empty. Add a check.</p>}
        <div aria-live="polite">
          {bad && <div className="rust-trait-objects-err"><p><b>{bad.code ? `error[${bad.code}]: ` : "Does not compile: "}{bad.text}</b></p><p>{bad.why}</p></div>}
          {run && (
            <>
              <ol key={st.runs} className={"rust-trait-objects-hops" + (reduced ? "" : " rust-trait-objects-fresh")}>
                {run.hops.map((h, i) => <li key={i} className={h.blocks ? "no" : ""} style={{ animationDelay: `${i * 80}ms` }}>slot {h.slot}: {h.how}</li>)}
              </ol>
              <p className="pg-note">{run.blockedBy ? `Blocked by ${TYPES[run.blockedBy].label}.` : "All checks passed."}{run.skipped > 0 ? ` ${pl(run.skipped, "check")} not asked.` : ""} Table lookups: {run.lookups}.</p>
            </>
          )}
        </div>
      </div>

      {st.mode === "dyn" && !bad && types.length > 0 && (
        <div className="pg-card">
          <span className="label">One table per type: {pl(types.length, "table")} for {pl(st.list.length, "check")}</span>
          <div className="rust-trait-objects-tables">
            {types.map((k) => {
              const rows = table(k, st.method);
              return (
                <div key={k} className="rust-trait-objects-t">
                  <b>{TYPES[k].name} as Check, {rows.length * WORD} B</b>
                  {rows.map((r) => <div key={r.word} className={run?.hops.some((h) => h.kind === k && h.method === r.word) ? "used" : ""}><span>{r.word}</span><span>{r.value}</span></div>)}
                </div>
              );
            })}
          </div>
          {st.method === "sized" && <p className="pg-note">record is not in the tables. You can call it on an AmountLimit, and not on a dyn Check.</p>}
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-trait-objects-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {st.runs > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            {bad ? "Your list does not compile right now." : `Your list holds ${pl(st.list.length, "check")} of ${pl(types.length, "type")} in ${st.list.length * size} bytes of slots${st.mode === "dyn" ? `, with ${pl(types.length, "table")}` : ""}.`}{" "}
            You checked {pl(st.runs, "payment")} with {pl(st.lookups, "table lookup")}.
          </p>
          <p className="pg-takeaway">
            Behind dyn, every value looks the same from outside: a pointer to the data and a pointer to its type&apos;s methods.
            That lets one list mix types, at the price of a lookup per call and a trait whose methods all fit in a table.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "The Rust Book, chapter 18.2", href: "https://doc.rust-lang.org/book/ch18-02-trait-objects.html" },
        { title: "Peeking inside trait objects (Huon Wilson)", href: "https://huonw.github.io/blog/2015/01/peeking-inside-trait-objects" },
      ]} />
    </PgFrame>
  );
}
