"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MESSAGES, PARTS, commitsOf, init, revertCost, step, tidy, type Message } from "./model";

export default function CommitsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const commits = commitsOf(s), cost = revertCost(s), m = MESSAGES[s.message], good = tidy(s);
  const undone = new Set(s.reverted ? PARTS.filter((p) => p.idea === "timeout" || cost.extra.includes(p)).map((p) => p.id) : []);
  return (
    <PgFrame title="Seven changes from one afternoon" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="All seven changes are in one commit. Someone must take back only the timeout and runs git revert. How many other changes go with it?"
        options={[{ value: "0", label: "None" }, { value: "all", label: "Several, all the others" }, { value: "asks", label: "Git asks which ones" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.reverted} answer="all"
        explain="A revert takes back a whole commit. The unit you can undo is the unit you committed."
      />
      <p className="pg-explain">Press the number of a change to put it into another commit.</p>
      <ul className="gmsg-parts">
        {PARTS.map((p) => (
          <li key={p.id} className={undone.has(p.id) ? (p.idea === "timeout" ? "meant" : "extra") : ""}>
            <button className="pg-btn" onClick={() => dispatch({ type: "move", id: p.id })} aria-label={`${p.text}: in commit ${s.box[p.id]}. Move to the next commit`}>{s.box[p.id]}</button>
            <span>{p.text}{undone.has(p.id) && <em> {p.idea === "timeout" ? "taken back" : "taken back too"}</em>}</span>
          </li>
        ))}
      </ul>
      <div className="gmsg-commits">
        {commits.map((c) => (
          <div key={c.box} className={"pg-card" + (c.broken ? " gmsg-broken" : "")}>
            <span className="label">Commit {c.box}</span>
            <span>{c.parts.length} {c.parts.length === 1 ? "change" : "changes"}, {c.ideas.length} {c.ideas.length === 1 ? "idea" : "ideas"}</span>
            {c.broken && <span className="gmsg-warn">does not build: the module and its imports are apart</span>}
          </div>
        ))}
      </div>
      <div className="gmsg-messages" role="radiogroup" aria-label="Message for the timeout">
        {(Object.keys(MESSAGES) as Message[]).map((k) => (
          <button key={k} role="radio" aria-checked={s.message === k} onClick={() => dispatch({ type: "message", value: k })}><b>{MESSAGES[k].subject}</b>{MESSAGES[k].body && <span>{MESSAGES[k].body}</span>}</button>
        ))}
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "revert" })}>Take back the timeout</PgButton>
        <PgButton onClick={() => dispatch({ type: "ask" })}>A year later: why 45 minutes?</PgButton>
      </div>
      {s.asked && <p className={"gmsg-answer" + (m.good ? " ok" : "")} aria-live="polite">{m.answer}</p>}
      {(s.reverted || s.asked) && (
        <div className="pg-result">
          <span className="label">Your afternoon</span>
          <p>{commits.length} {commits.length === 1 ? "commit" : "commits"} for 4 ideas. {s.reverted && `Taking back the timeout needs ${cost.commits} ${cost.commits === 1 ? "revert" : "reverts"} and undoes ${cost.extra.length} other ${cost.extra.length === 1 ? "change" : "changes"}.`} The message {m.good ? "gives the reason" : "gives no reason"}.</p>
          <p className="pg-takeaway">
            {good && m.good ? "Each idea can be undone alone, and the number has a reason next to it. That took you one minute, today."
              : cost.extra.length > 0 && s.reverted ? "The other changes did nothing wrong. They were only in the same commit. Give each idea its own."
              : cost.commits > 1 ? "The timeout is spread over two commits, so a revert has to find both. A change and its test belong together."
              : !m.good ? "What changed is in the diff. Write what is in your head: why it had to change."
              : "The timeout is on its own now. Look at the other commits: does each hold one idea, and would it build?"}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Git documentation, SubmittingPatches", href: "https://git-scm.com/docs/SubmittingPatches" },
        { title: "Pro Git, Interactive Staging", href: "https://git-scm.com/book/en/v2/Git-Tools-Interactive-Staging" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.gmsg-parts { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.gmsg-parts li { display: grid; grid-template-columns: 40px 1fr; gap: 9px; align-items: center; margin: 0; }
.gmsg-parts li.meant { background: var(--good-bg); }
.gmsg-parts li.extra { background: var(--pain-bg); }
.gmsg-parts em { font-style: normal; font-weight: 600; font-size: .84rem; }
.gmsg-commits { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr)); gap: 8px; font-size: .88rem; }
.gmsg-broken { border-color: var(--pain); }
.gmsg-warn { color: var(--pain); }
.gmsg-messages { display: grid; gap: 5px; }
.gmsg-messages button { text-align: left; display: grid; gap: 2px; border: 1px solid var(--line); background: var(--surface); padding: 7px 10px; font-size: .88rem; }
.gmsg-messages button[aria-checked="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.gmsg-answer { margin: 0; border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 6px 10px; }
.gmsg-answer.ok { border-left-color: var(--good); background: var(--good-bg); }
`;
