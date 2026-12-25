"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, ORDER, RULES, challengeDone, init, rows, step, unnoticed, wrongIn, wrongOut } from "./model";

export default function ImageSupplyChainPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const on = s.on, bad = wrongIn(on), lost = wrongOut(on), blind = unnoticed(on);
  return (
    <PgFrame title="Six pods at the door" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Your cluster scans each image before a pod starts and refuses known severe flaws. Somebody pushes an image from a laptop, and it has no known flaw. Does it start?"
        options={[{ value: "yes", label: "Yes, it starts" }, { value: "no", label: "No, the scan stops it" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.sent} answer="yes"
        explain="It starts. A scan compares parts with a list of known flaws. It does not ask who built the image. Only a signature answers that." />
      <div className="pg-card">
        <span className="label">Rules of the cluster</span>
        <div className="isc-rules">
          {ORDER.map((r) => <button key={r} aria-pressed={on[r]} onClick={() => dispatch({ type: "toggle", rule: r })}><b>{on[r] ? "✓ " : ""}{RULES[r].name}</b><span>{RULES[r].note}</span></button>)}
        </div>
        {on.vendor && !on.signed && <p className="pg-note">This exception does nothing yet, because no signature is required.</p>}
        {!s.sent && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "send" })}>Send the six pods</PgButton></div>}
      </div>
      {s.sent && <>
        <div className="pg-card">
          <span className="label">The six pods</span>
          <ul className="isc-pods">
            {rows(on).map((r) => (
              <li key={r.pod.id} className={r.right ? "" : "wrong"}>
                <span><b>{r.pod.name}</b><small>{r.pod.note}</small></span>
                <span className="isc-out"><b>{r.by ? "refused" : "runs"}{r.right ? "" : r.by ? ", but you need it" : ", and should not"}</b>
                  <small>{r.by ? RULES[r.by].name : r.pod.flaw === "none" ? "no rule objects" : r.noticed ? "flaw reported by the daily scan" : "nobody knows about the flaw"}</small></span>
              </li>))}
          </ul>
          <dl className="pg-stats">
            <div className={bad ? "bad" : ""}><dt>Wrong ones running</dt><dd>{bad}</dd></div>
            <div className={lost ? "bad" : ""}><dt>Right ones refused</dt><dd>{lost}</dd></div>
            <div className={blind ? "bad" : ""}><dt>Unnoticed flaws</dt><dd>{blind}</dd></div>
            <div><dt>Rules on</dt><dd>{ORDER.filter((r) => on[r]).length} of 5</dd></div>
          </dl>
        </div>
        <div className="pg-card"><span className="label">Challenges</span>
          <ol className="isc-ch">{CHALLENGES.map((c) => { const ok = challengeDone(s, c.id); return <li key={c.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{c.text}</li>; })}</ol></div>
        <div className="pg-result" aria-live="polite">
          <span className="label">What your rules decide</span>
          <p>{bad} wrong {bad === 1 ? "image runs" : "images run"}, {lost} right {lost === 1 ? "one is" : "ones are"} refused, and {blind} known {blind === 1 ? "flaw goes" : "flaws go"} unnoticed after a week.</p>
          <p className="pg-takeaway">{!bad && !lost && !blind ? "Origin, content and time are three questions, and you now have an answer to each."
            : !bad && !lost ? "The door is right. The search service still gets a flaw next week, and only a scan of what is running can tell you."
            : lost ? "A rule that refuses what people need will be switched off soon. Add a narrow exception for one signer."
            : on.signed ? "Every image now has a known origin. Your own build can still ship an old library, so keep the scan on."
            : on.digest ? "A digest makes sure that you always get the same image. It can always be the same wrong one."
            : "Ask where an image comes from, and not only what is inside it."}</p>
        </div>
      </>}
      <PgSources links={[{ title: "the SLSA overview of supply chain threats", href: "https://slsa.dev/spec/v1.0/threats-overview" }, { title: "the Sigstore documentation", href: "https://docs.sigstore.dev/" }]} />
    </PgFrame>
  );
}

const CSS = `
.isc-rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 6px; }
.isc-rules button { text-align: left; display: grid; gap: 2px; padding: 7px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .9rem; }
.isc-rules span { font-size: .8rem; color: var(--ink-2); } .isc-rules button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.isc-pods { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.isc-pods li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 14px; padding: 6px 10px; border-left: 3px solid var(--good); background: var(--surface); font-size: .93rem; }
.isc-pods li > span { display: grid; } .isc-pods small { font-size: .8rem; color: var(--ink-2); } .isc-out > b { color: var(--good); font-size: .85rem; }
.isc-pods .wrong { border-color: var(--pain); background: var(--pain-bg); } .isc-pods .wrong .isc-out > b { color: var(--pain); }
.isc-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .isc-ch li.done { color: var(--good); }
`;
