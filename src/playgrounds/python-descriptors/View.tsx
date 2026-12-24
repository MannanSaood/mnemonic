"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, ENTRIES, STOPS, STORED,
  init, isData, revealed, step, totalCalls,
  type Entry, type Guess, type Op, type State, type Stop,
} from "./model";

const CSS = `
.pydesc-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pydesc-stops { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.pydesc-stops li { display: grid; grid-template-columns: 1.6em minmax(0, 1fr); gap: 2px 8px; border: 1px solid var(--line); background: var(--surface); padding: 7px 9px; }
.pydesc-stops li > b { font-family: var(--f-code); grid-row: 1 / 3; }
.pydesc-stops strong { font-size: .88rem; }
.pydesc-stops span { font-size: .82rem; color: var(--ink-2); overflow-wrap: anywhere; }
.pydesc-stops .passed { border-style: dashed; }
.pydesc-stops .hit { border-color: var(--accent); background: var(--accent); color: var(--accent-ink); }
.pydesc-stops .hit span { color: var(--accent-ink); }
.pydesc-stops .fail { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.pydesc-stops .fail span { color: var(--pain); }
.pydesc-stops .unseen { opacity: .6; }
.pydesc-out { display: grid; gap: 4px; border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; }
.pydesc-out.fail { border-left-color: var(--pain); }
.pydesc-out code { overflow-wrap: anywhere; justify-self: start; }
.pydesc-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pydesc-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pydesc-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pydesc-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const ENTRY: Record<Entry, string> = { property: "@property", cached: "@cached_property", method: "method", value: "plain value", none: "nothing" };
const CODE: Record<Entry, string> = {
  property: "class Invoice:\n    @property\n    def tax(self):\n        return tax_service.quote(self)",
  cached: "class Invoice:\n    @cached_property\n    def tax(self):\n        return tax_service.quote(self)",
  method: "class Invoice:\n    def tax(self):\n        return tax_service.quote(self)",
  value: "class Invoice:\n    tax = 0",
  none: "class Invoice:\n    pass",
};
const OP: Record<Op, string> = { read: "invoice.tax", assign: `invoice.tax = ${STORED}`, delete: "del invoice.tax", stash: `vars(invoice)["tax"] = ${STORED}` };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "stored", label: `${STORED}, its own value` },
  { value: "fresh", label: "A new quote" },
  { value: "error", label: "An AttributeError" },
];

function stopText(stop: Stop, st: State, justStored: boolean): { title: string; body: string } {
  const e = st.entry;
  switch (stop) {
    case "data": return { title: "Data descriptor on the class", body: isData(e) ? "property, it defines __set__" : `none: ${e === "none" ? "the class has no tax" : e === "value" ? "0 is not a descriptor" : e === "method" ? "a function only has __get__" : "cached_property only has __get__"}` };
    case "dict": return { title: "The instance dict", body: st.dict === null ? "{ }" : `{ "tax": ${st.dict} }${justStored ? ", stored just now" : ""}` };
    case "class": return { title: "The rest of the class", body: isData(e) ? "already asked at step 1" : e === "none" ? "no tax here" : e === "method" ? "a function, bound by its __get__" : e === "cached" ? "cached_property, it computes and stores" : "0" };
    case "error": return { title: "Not found", body: "AttributeError, unless the class has __getattr__" };
  }
}

function Takeaway({ st }: { st: State }) {
  const p = st.tally.property, c = st.tally.cached;
  if (p.reads === 0 || c.reads === 0) return <p className="pg-note">Read tax a few times as a property, then as a cached_property.</p>;
  return (
    <p className="pg-takeaway">
      As a property, {p.reads} {p.reads === 1 ? "read" : "reads"} made {p.calls} {p.calls === 1 ? "call" : "calls"} to the tax service. As a cached_property, {c.reads} {c.reads === 1 ? "read" : "reads"} made {c.calls}. The function is the same. A property is asked before the instance dict and a cached_property after it, and that order explains the difference.
    </p>
  );
}

export default function Descriptors() {
  const { state: st, dispatch } = useModel(step, init);
  const last = st.log[0] && st.log[0].entry === st.entry ? st.log[0] : null;
  const shown = last?.op === "read" ? last : null;
  const at = shown?.stop ? STOPS.indexOf(shown.stop) : -1;
  return (
    <PgFrame title="Who answers invoice.tax?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        An invoice was loaded from the database, and its own dict already holds a tax of {STORED}. The class has something called tax as well. <b>Read it, then swap what the class holds and read it again.</b>
      </p>

      <PgPredict<Guess>
        question={`tax is a @property on the class, and the invoice's own dict says "tax": ${STORED}. What does invoice.tax give?`}
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="fresh"
        explain="A property is a data descriptor, and those are asked before the instance dict. The getter runs, and the stored value is never seen." />

      <div className="pg-card">
        <span className="label">What the class holds</span>
        <PgChoice<Entry> label="What the class holds under tax" value={st.entry} onChange={(e) => dispatch({ type: "entry", entry: e })} options={ENTRIES.map((e) => ({ value: e, label: ENTRY[e] }))} />
        <pre className="pydesc-code">{CODE[st.entry]}</pre>
        <span className="label">Do something with this invoice</span>
        <div className="pg-actions">
          <button className="pg-btn primary" onClick={() => dispatch({ type: "read" })}>{OP.read}</button>
          <button className="pg-btn" onClick={() => dispatch({ type: "assign" })}>{OP.assign}</button>
          <button className="pg-btn" onClick={() => dispatch({ type: "delete" })}>{OP.delete}</button>
          <button className="pg-btn" onClick={() => dispatch({ type: "stash" })}>{OP.stash}</button>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The order of a read</span>
        <ol className="pydesc-stops">
          {STOPS.map((s, i) => {
            const t = stopText(s, st, st.entry === "cached" && shown?.stop === "class");
            const cls = at < 0 ? "" : i < at ? "passed" : i === at ? (s === "error" ? "fail" : "hit") : "unseen";
            return <li key={s} className={cls}><b>{i + 1}</b><strong>{t.title}{at >= 0 && i === at && s !== "error" ? ": answers" : ""}</strong><span>{t.body}</span></li>;
          })}
        </ol>
        <div aria-live="polite">
          {last
            ? <div className={"pydesc-out" + (last.ok ? "" : " fail")}><code>{OP[last.op]}  →  {last.result}</code><p className="pg-note">{last.note}</p></div>
            : <p className="pg-empty">Nothing done yet with this class.</p>}
        </div>
        <dl className="pg-stats">
          <div><dt>Reads, this class</dt><dd>{st.tally[st.entry].reads}</dd></div>
          <div className={st.tally[st.entry].calls > 1 ? "bad" : ""}><dt>Service calls, this class</dt><dd>{st.tally[st.entry].calls}</dd></div>
          <div><dt>In the instance dict</dt><dd>{st.dict ?? "empty"}</dd></div>
          <div><dt>Service calls, all</dt><dd>{totalCalls(st)}</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pydesc-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st) ? "met" : ""}>{ch.text}</li>)}</ul>
        <p className="pg-note">The invoice and its dict stay the same when you swap the class entry. Each new quote is one cent higher than the last, so you can tell a fresh one from a stored one.</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "Raymond Hettinger's Descriptor Guide", href: "https://docs.python.org/3/howto/descriptor.html" },
        { title: "the data model reference on invoking descriptors", href: "https://docs.python.org/3/reference/datamodel.html#invoking-descriptors" },
      ]} />
    </PgFrame>
  );
}
