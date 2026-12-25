"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ACT, FAILS, init, result, step, why } from "./model";

export default function ErrorsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  const f = FAILS.find((x) => x.id === s.picked)!, reply = s.replies[f.id];
  const mine = r.acts.find((a) => a.id === f.id)!;
  const header = f.details[0] === "Retry-After";
  return (
    <PgFrame title="A client that cannot read sentences" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The bank declines a card. Your API answers with status 200 and the text &quot;Card declined&quot;. What does the checkout do?"
        options={[{ value: "card", label: "Asks for another card" }, { value: "retry", label: "Tries again" }, { value: "sale", label: "Shows \"Done!\"" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.ran}
        answer="sale"
        explain="Programs look at the status first. 200 means success, so the order is shipped and nobody reads the text."
      />
      {!s.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Let the client meet all eight</PgButton></div>}
      <div className="pg-card">
        <span className="label">Eight failures · pick one and edit your reply</span>
        <div className="ade-list" role="group" aria-label="Failures">
          {FAILS.map((x) => {
            const a = r.acts.find((y) => y.id === x.id)!;
            return <button key={x.id} aria-pressed={x.id === s.picked} className={s.ran ? (a.ok ? "ok" : "bad") : ""} onClick={() => dispatch({ type: "pick", id: x.id })}>
              <b>{s.ran ? (a.ok ? "✓ " : "✕ ") : ""}{x.name}</b>{s.ran && <span>{ACT[a.act]}</span>}
            </button>;
          })}
        </div>
      </div>
      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Your reply · {f.name}</span>
          <PgChoice<string> label="Status" value={String(reply.status)} options={f.statuses.map((x) => ({ value: String(x), label: String(x) }))} onChange={(v) => dispatch({ type: "status", value: Number(v) })} />
          <div className="pg-actions">
            <button className="pg-btn" aria-pressed={reply.code} onClick={() => dispatch({ type: "part", part: "code" })}>{reply.code ? "✓ " : "+ "}stable code</button>
            <button className="pg-btn" aria-pressed={reply.details} onClick={() => dispatch({ type: "part", part: "details" })}>{reply.details ? "✓ " : "+ "}{f.details[0]}</button>
          </div>
          <pre className="ade-reply">{[
            `HTTP/1.1 ${reply.status}`,
            ...(reply.details && header ? [`Retry-After: ${f.details[1]}`] : []),
            "", "{",
            ...(reply.code ? [`  "code": "${f.code}",`] : []),
            ...(reply.details && !header ? [`  "${f.details[0]}": ${f.details[1]},`] : []),
            `  "message": "${f.text}"`, "}",
          ].join("\n")}</pre>
        </div>
        <div className="pg-card">
          <span className="label">What the client does</span>
          {s.ran ? (
            <div aria-live="polite" className={"pg-entry" + (mine.ok ? "" : " fail")}>
              <p><b>{ACT[mine.act]}.</b></p>
              <p>{why(f.id, reply)}</p>
              {!mine.ok && <p>A person would want: {ACT[f.right].toLowerCase()}.</p>}
            </div>
          ) : <p className="pg-empty">Predict, then let the client run.</p>}
          <p className="pg-note">The client reads status, code and details. The message is shown to people and never compared.</p>
        </div>
      </div>
      {s.ran && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your eight replies</span>
          <p>The client did the right thing {r.right} of 8 times. It made {r.wasted} useless extra calls, and took {r.falseSales} {r.falseSales === 1 ? "failure" : "failures"} for a success.</p>
          <p className="pg-takeaway">{r.right === 8
            ? "Eight of eight, and you did not touch one sentence. Status says whose turn it is, the code says what happened, and the details say what to do."
            : "Look at a wrong one and ask what the client is missing: whose fault, when to come back, or what to change."}</p>
        </div>
      )}
      <PgSources links={[{ title: "RFC 9457, problem details", href: "https://www.rfc-editor.org/rfc/rfc9457" }, { title: "AIP-193, errors", href: "https://google.aip.dev/193" }]} />
      <p className="pg-note">A small simulation of a client library with simple rules. Real ones have more, and look at the same three things.</p>
    </PgFrame>
  );
}

const CSS = `
.ade-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.ade-list button { text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 6px 9px; display: grid; gap: 2px; align-content: start; font-size: .88rem; min-width: 0; }
.ade-list button span { font-size: .78rem; color: var(--ink-2); }
.ade-list button.ok { border-left: 3px solid var(--good); }
.ade-list button.bad { border-left: 3px solid var(--pain); }
.ade-list button[aria-pressed="true"] { outline: 2px solid var(--accent); }
.ade-reply { margin: 0; padding: 8px 10px; background: var(--surface); border: 1px solid var(--line); font-size: .76rem; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 560px) { .ade-list { grid-template-columns: minmax(0, 1fr); } }
`;
