"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CASE, CASES, CHALLENGES, init, step, tally, verdict,
  type Action, type CaseId, type Guess, type Mode, type Row, type State,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

function Declarations({ st }: { st: State }) {
  const lines = st.mode === "nominal"
    ? [
      "struct UserId(String);   struct OrderId(String);",
      "struct Cents(i64);",
      "struct ChargeRequest { order_id: OrderId, amount: Cents,",
      "  currency: String, idempotency_key: Option<String> }",
    ]
    : st.branded
      ? [
        "declare const orderIdBrand: unique symbol;  // and userIdBrand, centsBrand",
        "type OrderId = string & { readonly [orderIdBrand]: true };",
        "type UserId  = string & { readonly [userIdBrand]: true };",
        "type Cents   = number & { readonly [centsBrand]: true };",
      ]
      : ["type UserId = string;", "type OrderId = string;", "type Cents = number;"];
  return (
    <div className="pgc" aria-label="Declarations">
      <div className="pgc-line file"><code>{st.mode === "nominal" ? "types.rs (same data, nominal rules)" : "types.ts"}</code></div>
      {lines.map((l) => <div key={l} className={"pgc-line" + (st.branded && st.mode === "structural" ? " new" : "")}><code>{l}</code></div>)}
      {st.mode === "structural" && (
        <>
          <div className="pgc-line"><code>{"interface ChargeRequest { orderId: OrderId; amount: Cents;"}</code></div>
          <div className="pgc-line"><code>{"  currency: string; idempotencyKey?: string }"}</code></div>
        </>
      )}
    </div>
  );
}

const STATUS: Record<Row["status"], { text: string; good: boolean }> = {
  ok: { text: "fits", good: true },
  optional: { text: "optional", good: true },
  extra: { text: "ignored", good: true },
  missing: { text: "missing", good: false },
  excess: { text: "excess", good: false },
  mismatch: { text: "mismatch", good: false },
  name: { text: "other name", good: false },
};

function Fields({ rows }: { rows: Row[] }) {
  return (
    <ul className="stt-rows" aria-label="Field by field">
      {rows.map((r) => (
        <li key={r.field} className={STATUS[r.status].good ? "good" : "bad"}>
          <span className="stt-field"><code>{r.field}</code></span>
          <span className="stt-chip">{STATUS[r.status].text}</span>
          <span className="stt-types">has <code>{r.src}</code> · wants <code>{r.tgt}</code></span>
          <span className="stt-note">{r.note}</span>
        </li>
      ))}
    </ul>
  );
}

function Detail({ st, dispatch, reduced }: { st: State; dispatch: (a: Action) => void; reduced: boolean }) {
  const c = CASE[st.selected];
  const pred = st.predictions[c.id];
  const v = verdict(c.id, st);
  const draftFix = c.id === "draft" && st.satisfies && st.mode === "structural";
  return (
    <section className="stt-detail" aria-label={`Call ${CASES.indexOf(c) + 1}: ${c.title}`}>
      <span className="label">Call {CASES.indexOf(c) + 1} of {CASES.length} · {c.title}</span>
      <div className="pgc">
        {c.setup(st).map((l, i) => <div key={i} className={"pgc-line" + (draftFix && l.includes("satisfies") ? " new" : "")}><code>{l}</code></div>)}
        <div className="pgc-line head"><code>{c.call}</code></div>
      </div>
      <PgPredict<Guess>
        question={`Does the checker accept this call? It expects ${c.target === "ChargeRequest" ? "a ChargeRequest" : `an argument of type ${c.target}`}.`}
        options={[{ value: "accept", label: "Accepts it" }, { value: "reject", label: "Rejects it" }]}
        value={pred?.guess ?? null}
        onChange={(g) => dispatch({ type: "predict", id: c.id, guess: g })}
        revealed={!!pred}
        answer={pred?.answer ?? "accept"}
        explain={<>Under the settings when you guessed, it {pred?.answer === "accept" ? "compiled" : "did not compile"}.</>}
      />
      {pred && (
        <div className={"pg-entry " + (v.ok ? "ok" : "fail") + (reduced ? "" : " stt-in")} aria-live="polite" key={`${c.id}-${st.mode}-${st.branded}-${st.satisfies}`}>
          <span className="label">{st.mode === "nominal" ? "Nominal checker" : "tsc"} says: {v.ok ? "compiles" : "error"}</span>
          {v.error && <p className="stt-err"><code>{v.error}</code></p>}
          <Fields rows={v.rows} />
          <p><b>Why:</b> {v.rule}</p>
          {c.bug && v.ok && <p className="stt-harm"><b>In production:</b> {c.harm}</p>}
          {c.bug && !v.ok && <p className="stt-saved"><b>Caught before deploy.</b> Had it compiled: {c.harm.charAt(0).toLowerCase() + c.harm.slice(1)}</p>}
          {!c.bug && !v.ok && <p className="stt-harm"><b>Correct code rejected.</b> You now write a conversion from OrderRow to ChargeRequest by hand.</p>}
          {!c.bug && v.ok && <p className="stt-saved"><b>Correct, and it compiles.</b> This is what structural typing is for: pass what you have if it has what is needed.</p>}
        </div>
      )}
    </section>
  );
}

function Result({ st }: { st: State }) {
  const t = tally(st);
  const where = st.mode === "nominal" ? "Under nominal rules" : `In TypeScript${st.branded ? " with brands" : ""}${st.satisfies ? " and satisfies" : ""}`;
  let take: string;
  if (st.mode === "nominal") take = "Nominal rules catch every mix-up, and also reject the database row that was fine. Every crossing between two declared types becomes a conversion you write.";
  else if (t.bugsCompile.length === 0) take = "Brands put a name back into the shape exactly where mixing two types is a bug, and satisfies brings the literal check to the place the object is written. The row with extra columns still fits.";
  else if (st.branded) take = "Brands caught the id and money mix-ups. The typo in the draft still compiles: a variable is never checked for extra properties. Try satisfies.";
  else take = "TypeScript compares shapes, never names. UserId and OrderId are both string, so they mix freely, and extra properties pass unless they are written in a fresh object literal.";
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your calls showed</span>
      <p>
        {t.predicted > 0 ? <>You called {t.right} of {t.predicted} correctly{t.predicted < CASES.length ? ` (${CASES.length - t.predicted} left)` : ""}. </> : <>Predict a call to start your score. </>}
        {where}, {n(t.bugsCompile.length, "bug")} of {t.bugs} compile{t.bugsCompile.length === 1 ? "s" : ""}
        {t.bugsCompile.length ? <> ({t.bugsCompile.map((id) => CASES.findIndex((c) => c.id === id) + 1).join(", ")})</> : null}
        {" "}and {n(t.goodRejected.length, "correct call")} {t.goodRejected.length === 1 ? "is" : "are"} rejected.
      </p>
      <p className="pg-takeaway">{take}</p>
    </div>
  );
}

export default function StructuralTypingPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const t = tally(st);
  const structural = st.mode === "structural";

  return (
    <PgFrame title="Will the checker accept it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Six calls from a billing service. Some are bugs, one is fine. For each, predict whether the type checker accepts it, then read the check field by field.</p>
        <p className="pg-rule"><b>TypeScript asks one question: does the value have every property the target needs, with fitting types?</b></p>
      </div>

      <div className="stt-controls">
        <PgChoice<Mode> label="Type rules" value={st.mode}
          options={[{ value: "structural", label: "TypeScript (structural)" }, { value: "nominal", label: "Nominal, like Rust" }]}
          onChange={(m) => dispatch({ type: "mode", mode: m })} />
        <div className="stt-toggles">
          <button className="pg-btn" aria-pressed={st.branded} disabled={!structural} onClick={() => dispatch({ type: "brands" })}>
            {st.branded ? "✓ " : ""}Brand ids and money
          </button>
          <button className="pg-btn" aria-pressed={st.satisfies} disabled={!structural} onClick={() => dispatch({ type: "satisfies" })}>
            {st.satisfies ? "✓ " : ""}Declare the draft with satisfies
          </button>
        </div>
      </div>

      <Declarations st={st} />

      <div className="stt-cases" role="group" aria-label="Calls">
        {CASES.map((c, i) => {
          const pred = st.predictions[c.id];
          const ok = verdict(c.id, st).ok;
          return (
            <button key={c.id} className={"stt-case" + (pred ? (ok ? " compiles" : " fails") : "")} aria-pressed={st.selected === c.id}
              onClick={() => dispatch({ type: "select", id: c.id as CaseId })}>
              <span className="stt-num">{i + 1}</span>
              <span className="stt-title">{c.title}</span>
              <span className="stt-flag">{pred ? (ok ? (c.bug ? "compiles · bug" : "compiles") : "error") : "predict"}</span>
            </button>
          );
        })}
      </div>

      <Detail st={st} dispatch={dispatch} reduced={reduced} />

      <dl className="pg-stats">
        <div><dt>Predicted right</dt><dd>{t.right}/{t.predicted}</dd></div>
        <div className={t.bugsCompile.length ? "bad" : ""}><dt>Bugs that compile</dt><dd>{t.bugsCompile.length}/{t.bugs}</dd></div>
        <div className={t.goodRejected.length ? "bad" : ""}><dt>Correct code rejected</dt><dd>{t.goodRejected.length}/1</dd></div>
      </dl>

      <Result st={st} />

      <div className="stt-challenges">
        <span className="label">Challenges</span>
        <ul>
          {CHALLENGES.map((c) => <li key={c.id} className={c.done(st) ? "done" : ""}>{c.done(st) ? "✓ " : "○ "}{c.text}</li>)}
        </ul>
      </div>

      <PgButton onClick={() => dispatch({ type: "reset" })}>Start over</PgButton>

      <PgSources links={[
        { title: "the TypeScript Handbook on type compatibility", href: "https://www.typescriptlang.org/docs/handbook/type-compatibility.html" },
        { title: "the Handbook's excess property checks", href: "https://www.typescriptlang.org/docs/handbook/2/objects.html#excess-property-checks" },
        { title: "the TypeScript Playground's nominal typing example", href: "https://www.typescriptlang.org/play/typescript/language-extensions/nominal-typing.ts.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.stt-controls { display: grid; gap: 8px; }
.stt-controls .pg-choice { flex-wrap: wrap; }
.stt-toggles { display: flex; flex-wrap: wrap; gap: 6px; }
.stt-toggles .pg-btn[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); color: var(--ink); }
.stt-cases { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
.stt-case { display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; cursor: pointer; font: inherit; font-size: .88rem; }
.stt-case[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -1px; background: var(--hl); }
.stt-num { font-family: var(--f-code); font-weight: 700; grid-row: span 2; }
.stt-flag { font-family: var(--f-code); font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.stt-case.compiles .stt-flag { color: var(--good); }
.stt-case.fails .stt-flag { color: var(--pain); }
.stt-detail { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; min-width: 0; }
.stt-detail .pgc { overflow-x: auto; }
.stt-err { margin: 0; font-size: .85rem; overflow-wrap: anywhere; color: var(--pain); }
.stt-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.stt-rows li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; border-left: 3px solid var(--good); padding: 3px 8px; background: var(--surface); font-size: .88rem; }
.stt-rows li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.stt-field code { font-weight: 600; }
.stt-chip { font-family: var(--f-code); font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; align-self: center; }
.stt-rows li.good .stt-chip { color: var(--good); }
.stt-rows li.bad .stt-chip { color: var(--pain); }
.stt-types, .stt-note { grid-column: 1 / -1; color: var(--ink-2); overflow-wrap: anywhere; }
.stt-note { font-size: .82rem; }
.stt-harm { margin: 0; color: var(--pain); }
.stt-saved { margin: 0; color: var(--good); }
.stt-in { animation: stt-fade .25s var(--ease); }
@keyframes stt-fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.stt-challenges ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.stt-challenges li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .stt-in { animation: none !important; } }
`;
