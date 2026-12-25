"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX, danger, init, result, step, type Design, type Keys, type Run } from "./model";

const SPAN = 1240;
const pc = (v: number) => `${(Math.min(v, SPAN) / SPAN) * 100}%`;
function Lane({ name, run }: { name: string; run: Run }) {
  return (
    <div className="adi-lane">
      <b>{name}</b>
      <div className="adi-track" role="img" aria-label={`${name}: ${run.marks.map((m) => `${m.at} ms ${m.text}`).join(", ")}`}>
        <i className="adi-run" style={{ left: pc(run.start), width: pc(run.end - run.start) }} />
        {run.marks.map((m) => <i key={`${m.at}${m.text}`} className={`adi-mark ${m.kind}`} style={{ left: pc(m.at) }} />)}
      </div>
      <ol>{run.marks.map((m) => <li key={`${m.at}${m.text}`} className={m.kind}><code>{m.at} ms</code> {m.text}</li>)}</ol>
    </div>
  );
}

export default function KeysPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), d = danger(s), bad = d.filter(Boolean).length;
  return (
    <PgFrame title="Find the moment that pays twice" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The server looks for the key, pays (this takes 300 ms), then saves the key. A retry with the same key arrives after 150 ms. How many payments?"
        options={[{ value: "one", label: "One, the key is checked" }, { value: "two", label: "Two" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.found > 0}
        answer="two"
        explain="The retry looks for a key that has not been saved yet. It finds nothing, and that is true. Both requests checked, and both paid."
      />
      <div className="pg-card">
        <span className="label">The server</span>
        <PgChoice<Design> label="Design of the server" value={s.design} options={[{ value: "separate", label: "Check, pay, then save" }, { value: "together", label: "One transaction, key first" }]} onChange={(value) => dispatch({ type: "design", value })} />
        <span className="label">The client</span>
        <PgChoice<Keys> label="Keys of the client" value={s.keys} options={[{ value: "same", label: "Same key for the retry" }, { value: "fresh", label: "New key for each try" }]} onChange={(value) => dispatch({ type: "keys", value })} />
        <label className="adi-slide"><span>The retry arrives at {s.retry} ms</span>
          <input type="range" min={0} max={MAX} step={10} value={s.retry} onChange={(e) => dispatch({ type: "retry", at: Number(e.target.value) })} />
        </label>
        {s.found > 0 && <div className="adi-danger" role="img" aria-label={`${bad} of ${d.length} retry times pay twice`}>{d.map((x, i) => <i key={i} className={x ? "bad" : ""} />)}</div>}
        {s.found > 0 && <p className="pg-note">Red marks each retry time that pays twice with the settings above.</p>}
        <label className="adi-slide"><span>{s.crash === null ? "No crash" : `The first server crashes at ${s.crash} ms`}</span>
          <input type="range" min={0} max={MAX} step={10} value={s.crash ?? MAX} onChange={(e) => dispatch({ type: "crash", at: Number(e.target.value) })} aria-label="Time of the crash" />
        </label>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "crash", at: s.crash === null ? 320 : null })}>{s.crash === null ? "Crash after the payment" : "No crash"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "retry", at: 150 })}>Retry while it is busy</PgButton>
        </div>
      </div>
      <div className="pg-card" aria-live="polite">
        <Lane name="First try" run={r.first} />
        <Lane name="Retry" run={r.second} />
        <p className={"adi-sum" + (r.payments > 1 ? " bad" : "")}><b>{r.payments} {r.payments === 1 ? "payment" : "payments"}</b> {r.why}</p>
      </div>
      {(s.moved || s.found > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your settings</span>
          <p>Of the {d.length} retry times on the slider, {bad} pay the invoice twice.</p>
          <p className="pg-takeaway">{s.keys === "fresh"
            ? "A key names the wish, not the request. Make it once, before the first try."
            : s.design === "separate"
              ? bad ? "The check was there and did not help. Between looking and saving there is a gap, and a slow payment makes it wider. Try the other design." : "With this crash nothing was paid the first time. Move the crash or take it away, and the gap is back."
              : "No retry time pays twice, with or without a crash. The key is claimed before the money moves, and both are saved or undone together."}</p>
        </div>
      )}
      <PgSources links={[{ title: "the Idempotency-Key draft of the IETF", href: "https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/" }, { title: "Stripe, idempotent requests", href: "https://docs.stripe.com/api/idempotent_requests" }]} />
      <p className="pg-note">A small simulation with fixed times. The retry reaches another copy of the server, which is up. A crash after 360 ms only loses the reply.</p>
    </PgFrame>
  );
}

const CSS = `
.adi-slide { display: grid; gap: 3px; font-family: var(--f-code); font-size: .78rem; }
.adi-slide input { width: 100%; accent-color: var(--accent); min-height: 24px; margin: 0; }
.adi-danger { display: flex; height: 8px; margin: -4px 8px 0; }
.adi-danger i { flex: 1; background: var(--good); opacity: .45; }
.adi-danger i.bad { background: var(--pain); opacity: 1; }
.adi-lane { display: grid; grid-template-columns: 5em minmax(0, 1fr); gap: 4px 8px; align-items: center; font-size: .88rem; }
.adi-track { position: relative; height: 18px; background: var(--surface); border: 1px solid var(--line); }
.adi-run { position: absolute; top: 5px; height: 6px; background: var(--accent); opacity: .45; }
.adi-mark { position: absolute; top: 1px; width: 4px; height: 14px; margin-left: -2px; background: var(--ink-2); }
.adi-mark.pay { background: var(--good); width: 8px; margin-left: -4px; }
.adi-mark.crash { background: var(--pain); width: 6px; }
.adi-lane ol { grid-column: 2; list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; font-size: .84rem; }
.adi-lane li.crash { color: var(--pain); }
.adi-lane li.pay { color: var(--good); }
.adi-lane code { font-size: .72rem; }
.adi-sum { margin: 0; border-left: 3px solid var(--good); padding-left: 8px; }
.adi-sum.bad { border-left-color: var(--pain); }
.adi-sum.bad b { color: var(--pain); }
`;
