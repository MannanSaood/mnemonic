"use client";
import { memo, useEffect, useRef, useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CUSTOMERS, DEPS, GOALS, KIND, PREDICT_ANSWER, TASKS, extra, init, revealed, right, step, type Action, type Customer, type Deps, type Kind, type Predict } from "./model";

let lastId = 0;

interface ChatProps { customer: Customer; cleanup: boolean; deps: Deps; send: (a: Action) => void }
/** The component under test. memo keeps the reports to the playground from rendering it again. */
const Chat = memo(function Chat({ customer, cleanup, deps, send }: ChatProps) {
  const [draft, setDraft] = useState("");
  const draftOfLastRun = useRef(draft);

  // The list is chosen by the reader. The component gets a new key when the choice changes.
  const list = deps === "missing" ? undefined : deps === "none" ? [] : [customer, send, cleanup];
  useEffect(() => {
    const id = ++lastId;
    send({ type: "opened", id, customer, typing: draftOfLastRun.current !== draft });
    draftOfLastRun.current = draft;
    if (cleanup) return () => send({ type: "closed", id });
  }, list);

  return (
    <label className="reff-draft">Reply to {customer}
      <input value={draft} placeholder="Type a few letters" onChange={(e) => setDraft(e.target.value)} />
    </label>
  );
});

export default function EffectsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [game, setGame] = useState(0);
  const [send] = useState(() => dispatch);
  const answered = Object.keys(s.answers).length;
  const over = extra(s);
  const connected = s.open.some((c) => c.customer === s.customer);

  return (
    <PgFrame title="Watch the connections" onReset={() => { dispatch({ type: "reset" }); setGame((g) => g + 1); }}>
      <style>{CSS}</style>
      <div className="pg-card">
        <span className="label">First: does it need an effect? {right(s)} of {TASKS.length} right</span>
        <ul className="reff-tasks">
          {TASKS.map((t) => {
            const a = s.answers[t.id];
            return (
              <li key={t.id} className={a ? (a === t.kind ? "good" : "bad") : ""}>
                <span>{t.text}</span>
                <PgChoice<Kind | ""> label={t.text} value={a ?? ""} onChange={(kind) => { if (kind) dispatch({ type: "answer", id: t.id, kind }); }}
                  options={(Object.keys(KIND) as Kind[]).map((k) => ({ value: k, label: KIND[k] }))} />
                {a && <p>{a === t.kind ? t.why : "Ask why it happens: it follows from state, the user did something, or something outside has to follow the screen."}</p>}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="pg-req">
        <span className="label">Then: a support chat</span>
        <p>The component below runs a real <code>useEffect</code>. The chat server is a small simulation in this page that only counts connections.</p>
        <p className="pg-rule"><b>Switch between the customers. At any time there should be one connection, to the customer on the screen.</b></p>
      </div>

      <PgPredict<Predict>
        question="The effect follows the customer and has no cleanup. You visit all three customers. How many connections are open?"
        options={[{ value: "one", label: "1" }, { value: "three", label: "3" }, { value: "none", label: "0" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>React does not know how to close a connection. Each run opened one, and nobody told React how to undo it.</>}
      />

      <div className="reff-set">
        <div><span className="label">Cleanup</span><PgChoice<"off" | "on"> label="Cleanup" value={s.cleanup ? "on" : "off"} onChange={(v) => dispatch({ type: "cleanup", value: v === "on" })}
          options={[{ value: "off", label: "None" }, { value: "on", label: "Close it" }]} /></div>
        <div><span className="label">Dependencies</span><PgChoice<Deps> label="Dependencies" value={s.deps} onChange={(value) => dispatch({ type: "deps", value })}
          options={(Object.keys(DEPS) as Deps[]).map((d) => ({ value: d, label: DEPS[d] }))} /></div>
      </div>
      <pre className="reff-code" aria-label="The effect"><code>{`useEffect(() => {\n  const c = connect(customer);\n${s.cleanup ? "  return () => c.close();\n" : ""}}${s.deps === "missing" ? "" : s.deps === "none" ? ", []" : ", [customer]"});`}</code></pre>

      <div className="pg-sides">
        <div className="pg-side">
          <span className="label">The screen</span>
          <PgChoice<Customer> label="Customer" value={s.customer} onChange={(value) => dispatch({ type: "customer", value })} options={CUSTOMERS.map((c) => ({ value: c, label: c }))} />
          <Chat key={`${game}/${s.cleanup}/${s.deps}`} customer={s.customer} cleanup={s.cleanup} deps={s.deps} send={send} />
          <button className="pg-btn" disabled={s.open.length === 0} onClick={() => dispatch({ type: "write" })}>Every customer writes once</button>
          <ul className="reff-inbox" aria-live="polite">
            {s.inbox?.length === 0 && <li>Nothing arrived.</li>}
            {s.inbox?.map((c, i) => <li key={i} className={c === s.customer ? "" : "bad"}>{c}: &quot;Hello?&quot;{c === s.customer ? "" : ` in the window of ${s.customer}`}</li>)}
          </ul>
        </div>
        <div className="pg-side">
          <span className="label">Open connections</span>
          <ul className="reff-open">{s.open.map((c) => <li key={c.id} className={c.customer === s.customer ? "" : "bad"}>{c.customer}</li>)}</ul>
          <ol className="reff-log">{s.log.map((l) => <li key={l.id}>{l.text}</li>)}</ol>
        </div>
      </div>

      <dl className="pg-stats">
        <div className={over ? "bad" : ""}><dt>Open now</dt><dd>{s.open.length}</dd></div>
        <div className={s.most > 1 ? "bad" : ""}><dt>Most at once</dt><dd>{s.most}</dd></div>
        <div><dt>Connected in total</dt><dd>{s.connects}</dd></div>
        <div className={connected ? "" : "bad"}><dt>Right customer</dt><dd>{connected ? "yes" : "no"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>You visited {s.visited.length} {s.visited.length === 1 ? "customer" : "customers"} with this effect. It connected {s.connects} {s.connects === 1 ? "time" : "times"}, and {over === 0 ? "no connection is left over" : `${over} ${over === 1 ? "connection is" : "connections are"} of no use to the agent`}.{answered ? ` You sorted ${right(s)} of ${answered} tasks correctly.` : ""}</p>
        <p className="pg-takeaway">{s.deps === "none" && !connected ? "The effect reads the customer and does not follow it. The list has to name what the code reads."
          : s.deps === "missing" && s.byTyping > 0 ? "Without a list the effect runs after every render. Typing has nothing to do with the connection, and still it is opened again."
            : !s.cleanup ? "What an effect starts, it also has to stop. React calls the cleanup, and you have to write it."
              : "Start, stop, and the values that both follow. With these three it does not matter how often the customer changes."}</p>
      </div>

      <div className="reff-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "You Might Not Need an Effect", href: "https://react.dev/learn/you-might-not-need-an-effect" },
        { title: "Lifecycle of Reactive Effects", href: "https://react.dev/learn/lifecycle-of-reactive-effects" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.reff-tasks, .reff-inbox, .reff-open, .reff-log, .reff-todo ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.reff-tasks li { border-left: 3px solid var(--line); padding: 2px 0 2px 10px; display: grid; gap: 4px; justify-items: start; }
.reff-tasks li.good { border-left-color: var(--good); }
.reff-tasks li.bad { border-left-color: var(--pain); }
.reff-tasks span { font-size: .95rem; }
.reff-tasks p { margin: 0; font-size: .88rem; color: var(--ink-2); }
.reff-set { display: flex; flex-wrap: wrap; gap: 10px 24px; }
.reff-set > div { display: grid; gap: 4px; justify-items: start; }
.reff-code { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; font-size: .82rem; overflow-x: auto; min-height: 7.6em; }
.reff-draft { display: grid; gap: 3px; font-size: .88rem; color: var(--ink-2); }
.reff-draft input { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--bg); color: var(--ink); padding: 6px 8px; font: inherit; font-size: .95rem; }
.reff-inbox li { font-size: .9rem; overflow-wrap: anywhere; }
.reff-inbox li.bad { color: var(--pain); }
.reff-open { display: flex; flex-wrap: wrap; align-content: flex-start; min-height: 2em; }
.reff-open li { border: 1px solid var(--good); color: var(--good); padding: 1px 8px; font-size: .86rem; }
.reff-open li.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.reff-log { gap: 2px; font-size: .84rem; color: var(--ink-2); min-height: 11em; align-content: start; }
.reff-log li:first-child { color: var(--ink); }
.reff-todo ul { margin-top: 4px; gap: 3px; font-size: .95rem; }
.reff-todo li.done { color: var(--good); }
`;
