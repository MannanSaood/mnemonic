"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CALLS, init, outcome, result, step, type Method, type Verdict } from "./model";

const WORD: Record<Verdict, string> = { good: "fine", early: "too early", double: "twice", stuck: "stuck", ask: "ask first" };

export default function MethodsPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const r = result(s);
  return (
    <PgFrame title="Who else sends your requests?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="An email holds a link that approves a refund with GET. The manager has not opened the email. Is the refund approved?"
        options={[{ value: "no", label: "No, nobody clicked" }, { value: "yes", label: "Yes" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.ran && outcome({ ...s, methods: { ...s.methods, approve: "GET" }, scanner: true }, "approve").verdict === "early"}
        answer="yes"
        explain="The mail scanner opens links to check them. GET says that opening changes nothing, so the scanner is allowed to. Your server approved the refund for a robot."
      />
      <div className="pg-card">
        <span className="label">The network today</span>
        <div className="pg-actions">
          <button className="pg-btn" aria-pressed={s.scanner} onClick={() => dispatch({ type: "toggle", what: "scanner" })}>{s.scanner ? "✓ " : ""}A scanner opens every GET link first</button>
          <button className="pg-btn" aria-pressed={s.lost} onClick={() => dispatch({ type: "toggle", what: "lost" })}>{s.lost ? "✓ " : ""}The first reply gets lost</button>
        </div>
        <span className="label">Six calls · each person presses once</span>
        <ul className="ams-rows">
          {CALLS.map((c) => {
            const o = outcome(s, c.id);
            return (
              <li key={c.id} className={s.ran ? o.verdict : ""}>
                <b>{c.name}</b>
                <PgChoice<Method> label={`Method for: ${c.name}`} value={s.methods[c.id]} options={c.methods.map((m) => ({ value: m, label: m }))} onChange={(value) => dispatch({ type: "method", id: c.id, value })} />
                {s.ran && (
                  <div className="ams-out" aria-live="polite">
                    <span className="pg-path">{o.sent.map((x, i) => <span key={x} className={x === "person" ? "" : "ams-robot"} style={reduced ? undefined : { animationDelay: `${i * 120}ms` }}>{x}</span>)}</span>
                    <p><em>{WORD[o.verdict]}</em> {o.text}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!s.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the day</PgButton></div>}
      </div>
      {s.ran && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your day</span>
          <p>{r.early} done before a person acted, {r.double} done twice, {r.stuck} stopped with an error for no reason, {r.good + r.ask} as intended.</p>
          <p className="pg-takeaway">{!r.clean
            ? "Nobody on the way read your documentation. They read the method. Change it until it says what the call really does."
            : !s.scanner && !s.lost
              ? "A quiet network forgives every choice. Turn the scanner and the lost reply on again to see what your methods promise."
              : `Every method now tells the truth, so the scanner and the proxy do no harm. ${r.ask} ${r.ask === 1 ? "call still asks" : "calls still ask"} a person to check after a lost reply. An idempotency key removes that last doubt.`}</p>
        </div>
      )}
      <PgSources links={[{ title: "RFC 9110, sections 9.2.1 and 9.2.2", href: "https://www.rfc-editor.org/rfc/rfc9110#section-9.2" }]} />
      <p className="pg-note">A small simulation. Real proxies and clients differ in what they repeat. None of them should repeat a POST by default.</p>
    </PgFrame>
  );
}

const CSS = `
.ams-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.ams-rows li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; align-items: center; border-left: 3px solid var(--line); padding-left: 8px; }
.ams-rows li.good, .ams-rows li.ask { border-left-color: var(--good); }
.ams-rows li.early, .ams-rows li.double, .ams-rows li.stuck { border-left-color: var(--pain); }
.ams-out { grid-column: 1 / -1; display: grid; gap: 3px; }
.ams-out p { margin: 0; font-size: .9rem; }
.ams-out em { font-style: normal; font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; letter-spacing: .06em; color: var(--good); }
.ams-rows li.early em, .ams-rows li.double em, .ams-rows li.stuck em { color: var(--pain); }
.ams-out .ams-robot { border-style: dashed; }
@media (max-width: 520px) { .ams-rows li { grid-template-columns: minmax(0, 1fr); } .ams-rows .pg-choice { justify-self: start; } }
`;
