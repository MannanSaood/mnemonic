"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { VALUES, asserts, call, init, isNil, pack, results, step, valid, wrongly, type State, type Value, type Version, type Words } from "./model";

type Guess = "true" | "false" | "panic";

function TwoWords({ w, small }: { w: Words; small?: boolean }) {
  return (
    <span className={"giif-words" + (small ? " small" : "")} role="img" aria-label={`type word ${w.type ?? "empty"}, data word ${w.data ?? "nil"}`}>
      <span className={w.type ? "set" : ""}><small>type</small>{w.type ?? "0"}</span>
      <span className={w.data ? "set" : ""}><small>data</small>{small && w.data ? "0xc0…" : w.data ?? "0"}</span>
    </span>
  );
}

const CODE: Record<Version, string[]> = {
  before: ["func validate(o Order) *ValidationError", "err := validate(o)   // *ValidationError", "if err != nil { return err }"],
  changed: ["func validate(o Order) *ValidationError", "err := s.limits.Check(ctx, o)   // error", "if err == nil { err = validate(o) }", "if err != nil { return err }"],
  fixed: ["func validate(o Order) error", "err := s.limits.Check(ctx, o)   // error", "if err == nil { err = validate(o) }", "if err != nil { return err }"],
};
const WHY: Record<Version, string> = {
  before: "err has the pointer type, so the check compares one pointer with nil. No interface is involved until a real error is returned.",
  changed: "Storing the nil pointer in an error variable fills the type word. Every good order now carries an error that is not nil and has nothing in it.",
  fixed: "validate returns error and says return nil. That is the nil interface, with both words empty. The type is only set when there is an error to report.",
};

function Result({ st }: { st: State }) {
  const goods = st.orders.filter(valid).length, n = wrongly(st);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your batch, in your numbers</span>
      <p>{st.orders.length} orders, {goods} of them good. This version turned away <b>{n}</b> good {n === 1 ? "order" : "orders"}{st.orders.length - goods > 0 ? ` and caught ${st.orders.length - goods} bad ${st.orders.length - goods === 1 ? "one" : "ones"}` : ""}.</p>
      <p className="pg-takeaway">{WHY[st.version]}</p>
    </div>
  );
}

export default function InterfacesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const w = pack(st.value);
  const c = call(w);
  const goals: [string, boolean][] = [
    ["Make err != nil true with an empty data word", st.found.typed],
    ["Make err.Error() panic on an error that is not nil", st.found.panic],
    ["Turn away every good order", st.found.all],
    ["Accept every good order and still catch a bad one, with err an error", st.found.fixed],
  ];
  return (
    <PgFrame title="Two words" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="validate found no problem and returned a nil *ValidationError. The caller stores it in a variable of type error. What does err != nil give?"
        options={[{ value: "false", label: "false, there is no error" }, { value: "true", label: "true" }, { value: "panic", label: "It panics" }]}
        value={guess} onChange={setGuess} revealed={st.found.typed || st.found.all} answer="true"
        explain={<>The type word now says *ValidationError. An interface is nil only when that word is empty, so err != nil is true although the pointer inside is nil.</>}
      />

      <div className="pg-card">
        <span className="label">Store something in var err error</span>
        <PgChoice<Value> label="Value stored in err" value={st.value} onChange={(value) => dispatch({ type: "store", value })} options={VALUES.map((v) => ({ value: v.id, label: v.code }))} />
        <TwoWords w={w} />
        <dl className="pg-stats giif-stats" aria-live="polite">
          <div className={st.value === "nilptr" ? "bad" : ""}><dt>err != nil</dt><dd>{String(!isNil(w))}</dd></div>
          <div><dt>err holds a *ValidationError</dt><dd>{String(asserts(w))}</dd></div>
        </dl>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "call" })}>Call err.Error()</PgButton></div>
        {st.called && (
          <div className={"pg-entry" + (c.ok ? " ok" : " fail")} aria-live="polite">
            <div className="pg-path" aria-hidden="true">{c.path.map((p) => <span key={p}>{p}</span>)}</div>
            <p>{c.text}</p>
          </div>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Run a batch of orders through three versions</span>
        <PgChoice<Version> label="Version of the code" value={st.version} onChange={(version) => dispatch({ type: "version", version })}
          options={[{ value: "before", label: "Before the change" }, { value: "changed", label: "After the change" }, { value: "fixed", label: "Fixed" }]} />
        <div className="pgc">{CODE[st.version].map((l, i) => <div key={i} className={"pgc-line" + (st.version === "changed" && l.includes("err = validate") ? " bad" : st.version === "fixed" && i === 0 ? " new" : "")}><code>{l}</code></div>)}</div>
        <ul className="giif-orders">
          {results(st).map((r, i) => (
            <li key={r.id} className={r.valid === r.rejected ? "bad" : ""}>
              <PgButton onClick={() => dispatch({ type: "toggle", id: r.id })} title="Switch between a good and a bad amount">#{r.id}: ${st.orders[i].amount}</PgButton>
              {r.words ? <TwoWords w={r.words} small /> : <span className="giif-words small"><span className={r.valid ? "" : "set"}><small>pointer</small>{r.valid ? "0" : "0xc0…"}</span></span>}
              <b>{r.rejected ? "rejected" : "charged"}</b>
            </li>
          ))}
        </ul>
        <p className="pg-note">Click an order to switch it between a good amount and $0, which validate refuses.</p>
      </div>
      <Result st={st} />

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="giif-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "Russ Cox on interface values", href: "https://research.swtch.com/interfaces" },
        { title: "the Go FAQ on nil errors", href: "https://go.dev/doc/faq#nil_error" },
      ]} />
      <style>{`
        .giif-words { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 2px; min-width: 0; }
        .giif-words > span { border: 1px dashed var(--ink-2); padding: 6px 8px; font-family: var(--f-code); font-size: .78rem; display: grid; min-width: 0; overflow-wrap: anywhere; }
        .giif-words > span.set { border-style: solid; background: var(--accent); color: var(--accent-ink); }
        .giif-words small { font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; }
        .giif-words.small > span { padding: 2px 6px; font-size: .64rem; }
        .giif-stats { grid-template-columns: 1fr 1fr; }
        .giif-orders { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .giif-orders li { display: grid; grid-template-columns: 7em minmax(0, 1fr) 5em; gap: 8px; align-items: center; border-left: 3px solid var(--good); padding-left: 8px; }
        .giif-orders li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .giif-orders li.bad b { color: var(--pain); }
        .giif-orders b { font-size: .84rem; }
        .giif-goals { list-style: none; padding-left: 0 !important; }
        .giif-goals li.done { color: var(--good); }
        @media (max-width: 480px) { .giif-orders li { grid-template-columns: 1fr auto; } .giif-orders li > .giif-words { grid-column: 1 / -1; grid-row: 2; } }
      `}</style>
    </PgFrame>
  );
}
