"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { RULES, TRUTH, init, result, step, type OrderId } from "./model";

const WORD = { refused: "refused", ignored: "ignored", shipped: "parcel sent", stopped: "stopped", nothing: "nothing to do" };

export default function WebhooksPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), next = r.msgs[s.at];
  return (
    <PgFrame title="Be the receiver" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Order 83 was paid and then refunded. The refund message arrives first and the payment message second. Your shop checks signatures, ages and ids. What does it do?"
        options={[{ value: "ship", label: "Ships it" }, { value: "stop", label: "Does not ship it" }, { value: "refuse", label: "Refuses the second message" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.sawOrder}
        answer="ship"
        explain="Both messages are genuine, fresh and new. The last one says paid, so the parcel goes out. No check of a single message can find that."
      />
      <div className="pg-card">
        <span className="label">Your receiver</span>
        <div className="awh-rules">
          {RULES.map((x) => <label key={x.id}><input type="checkbox" checked={s.rules[x.id]} onChange={() => dispatch({ type: "rule", rule: x.id })} /> {x.label}</label>)}
        </div>
      </div>
      <div className="pg-card">
        <span className="label">Messages · {s.at} of {r.msgs.length} arrived</span>
        <ol className="awh-list" aria-live="polite">
          {r.done.map((d, i) => (
            <li key={i} className={d.bad ? "bad" : d.verdict}>
              <p><code>{d.msg.event}</code> <b>{d.msg.type}</b> {d.msg.order}, {d.msg.age} old</p>
              <p className="awh-story">{d.msg.story}</p>
              <p><span className={"pg-status" + (d.bad ? "" : " done")}>{d.bad ? "wrong parcel" : WORD[d.verdict]}</span> {d.why}</p>
            </li>
          ))}
        </ol>
        {next && <p className="pg-note">Next: {next.type} for {next.order}</p>}
        <div className="pg-actions">
          <PgButton primary disabled={r.finished} onClick={() => dispatch({ type: "next" })}>Take the next message</PgButton>
          <PgButton disabled={r.finished} onClick={() => dispatch({ type: "all" })}>Take all</PgButton>
          <PgButton disabled={s.at === 0} onClick={() => dispatch({ type: "rewind" })}>From the start</PgButton>
        </div>
      </div>
      <div className="awh-orders">
        {(Object.keys(TRUTH) as OrderId[]).map((o) => {
          const n = r.parcels[o], want = TRUTH[o].parcels;
          return <div key={o} className={n > want ? "bad" : ""}><b>{o}</b><span>{TRUTH[o].state === "open" ? "not paid" : TRUTH[o].state}</span><span>parcels: {n}{n > want ? `, should be ${want}` : ""}</span></div>;
        })}
      </div>
      {s.at > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your shop</span>
          <p>{r.done.length} messages, {r.refused} refused, {r.lookups} questions to the API, and {r.wrong} {r.wrong === 1 ? "parcel" : "parcels"} too many.</p>
          <p className="pg-takeaway">{!r.finished ? "Let the rest arrive."
            : r.wrong === 0 ? s.rules.signature ? "Checks keep strangers and repeats away. Asking the API makes your data right, in whatever order the news came in." : "All right, without a single check. The message is only a hint, and the API knows the truth. Still check the signature, or strangers decide how often you ask."
              : s.rules.signature && s.rules.time && s.rules.ids ? "Every message was genuine, fresh and new, and one parcel is still wrong. The two came in the wrong order."
                : "Each message looks fine by itself. Look at the red ones and ask what would have given them away."}</p>
        </div>
      )}
      <PgSources links={[{ title: "Standard Webhooks", href: "https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md" }, { title: "receiving webhook events", href: "https://docs.stripe.com/webhooks" }]} />
      <p className="pg-note">A small simulation with a fixed list of messages. No signature is computed here. The code in this lesson does that.</p>
    </PgFrame>
  );
}

const CSS = `
.awh-rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 6px 12px; font-size: .92rem; }
.awh-rules label { display: inline-flex; align-items: center; gap: 6px; }
.awh-rules input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; flex: none; }
.awh-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.awh-list li { border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; display: grid; gap: 2px; }
.awh-list li.refused, .awh-list li.ignored, .awh-list li.nothing { border-left-color: var(--line); }
.awh-list li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.awh-list p { margin: 0; font-size: .88rem; line-height: 1.4; overflow-wrap: anywhere; }
.awh-list .awh-story { color: var(--ink-2); font-size: .82rem; }
.awh-orders { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px; }
.awh-orders div { border: 1px solid var(--line); background: var(--bg); padding: 6px 10px; display: grid; font-size: .82rem; }
.awh-orders b { font-family: var(--f-code); font-size: .78rem; }
.awh-orders div.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
`;
