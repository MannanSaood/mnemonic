"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { IDS, MANY, PICKS, canDefend, init, load, longest, step, summary, type Defence, type Prediction } from "./model";

const RULE: Record<Defence, string> = {
  none: "worker = id mod 10",
  add: "worker = (id mod 10 + secret) mod 10",
  multiply: "worker = ((secret₁ × id + secret₂) mod 10,007) mod 10",
};

export default function BeTheAttackerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const queues = load(st.picked, st.defence, st.secret), top = longest(queues), n = st.picked.length;
  const ready = canDefend(st), locked: Defence[] = ready ? [] : ["add", "multiply"];
  return (
    <PgFrame title="Be the attacker" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="You have found 8 ids that all go to worker 7. The team now adds a secret random number to every result before it picks the worker. Where do your 8 ids go?"
        options={[{ value: "spread", label: "They spread over the workers" }, { value: "together", label: "All to one other worker" }, { value: "stay", label: "Still to worker 7" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="together"
        explain="Your ids gave the same result before the secret came in. Equal numbers plus the same secret are equal again."
      />

      <div className="pg-card">
        <span className="label">Your {PICKS} ids. The last digit is the worker.</span>
        <div className="uha-ids" role="group" aria-label="Account ids to send">
          {IDS.map((id) => (
            <button key={id} className="uha-id" aria-pressed={st.picked.includes(id)} disabled={st.defence !== "none" || (n >= PICKS && !st.picked.includes(id))} onClick={() => dispatch({ type: "toggle", id })}>{id}</button>
          ))}
        </div>
        <div className="pg-actions">
          <PgButton primary={!n} onClick={() => dispatch({ type: "attack" })} disabled={st.defence !== "none"}>Pick 8 that end in 7</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The queues of 10 workers</span>
        <code className="uha-rule">{RULE[st.defence]}</code>
        <div className="uha-queues" role="img" aria-label={`Queue lengths for workers 0 to 9: ${queues.map((q) => q.length).join(", ")}`}>
          {queues.map((q, w) => (
            <div key={w} className={q.length === top && top > 4 ? "full" : ""}>
              <span className="uha-slots">{q.map((id) => <i key={id}>{id}</i>)}</span>
              <b>{w}</b>
            </div>
          ))}
        </div>
        <PgChoice<Defence> label="Defence" value={st.defence} disabledOptions={locked} onChange={(defence) => dispatch({ type: "defence", defence })}
          options={[{ value: "none", label: "Public rule" }, { value: "add", label: "Add a secret at the end" }, { value: "multiply", label: "Multiply by a secret first" }]} />
        {!ready && <p className="uha-hint">The defences open when five or more ids share one queue.</p>}
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "restart" })} disabled={st.defence === "none"}>Restart with a new secret</PgButton>
          <PgButton onClick={() => dispatch({ type: "many" })} disabled={st.defence === "none"}>Restart {MANY} times</PgButton>
        </div>
        <dl className="pg-stats">
          <div><dt>Ids sent</dt><dd>{n}</dd></div>
          <div className={top > 4 ? "bad" : ""}><dt>Longest queue</dt><dd>{top}</dd></div>
          <div><dt>Mean of {MANY}</dt><dd>{st.many ? st.many.mean.toFixed(1) : "-"}</dd></div>
          <div><dt>Worst of {MANY}</dt><dd>{st.many ? st.many.worst : "-"}</dd></div>
        </dl>
        {st.starts.length > 1 && <p className="uha-hint">Longest queue after each restart: {st.starts.join(", ")}</p>}
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your attack</span>
        <p className="pg-takeaway">{summary(st)}</p>
      </div>

      <PgSources links={[
        { title: "Hashing by Sam Rose", href: "https://samwho.dev/hashing/" },
        { title: "Let's flood a HashMap! by MoonBit", href: "https://www.moonbitlang.com/pearls/hash-flood" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.uha-ids { display: grid; grid-template-columns: repeat(auto-fill, minmax(52px, 1fr)); gap: 4px; }
.uha-id { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 3px 0; font-family: var(--f-code); font-size: .78rem; cursor: pointer; min-width: 0; }
.uha-id[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.uha-id:disabled { cursor: default; } .uha-id:disabled[aria-pressed="false"] { opacity: .5; }
.uha-rule { font-size: .78rem; overflow-wrap: anywhere; }
.uha-queues { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 3px; width: 100%; }
.uha-queues div { display: grid; grid-template-rows: 152px auto; gap: 3px; min-width: 0; }
.uha-queues b { text-align: center; font-family: var(--f-code); font-size: .78rem; }
.uha-slots { display: flex; flex-direction: column-reverse; gap: 2px; border-bottom: 2px solid var(--ink-2); min-width: 0; }
.uha-slots i { font-style: normal; text-align: center; height: 17px; line-height: 17px; font-family: var(--f-code); font-size: .6rem; background: var(--hl); color: var(--ink); overflow: hidden; }
.uha-queues .full i { background: var(--pain-bg); color: var(--pain); } .uha-queues .full b { color: var(--pain); }
.uha-hint { margin: 0; font-size: .9rem; color: var(--ink-2); }
@media (max-width: 480px) { .uha-slots i { font-size: .5rem; letter-spacing: -.04em; } }
`;
