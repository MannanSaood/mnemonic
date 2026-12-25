"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { IDEAS, LIMIT, PART, PREDICT_ANSWER, TESTS, challenges, customers, init, missing, show, step, takeaway, type Part, type Predict, type TestId } from "./model";

const Name = ({ id }: { id: TestId }) => <><code>&quot;{TESTS[id].input}&quot;</code> is {show(TESTS[id].want)}</>;

export default function NextTestPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const need = missing(st, st.open);
  const shipped = st.phase === "shipped";
  return (
    <PgFrame title="Which test next?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="tnt">
        <div className="pg-req">
          <span className="label">The job</span>
          <p>Customers choose how long backups are kept, with a setting such as <code>1w3d</code>. Write the function that turns it into days. Six tests are on the list. Pick one, make it pass, and pick the next.</p>
          <p className="pg-rule">In this model you are sure of a step with up to {LIMIT} new parts of code. A bigger step stays red.</p>
        </div>
        <PgPredict<Predict>
          question="No code exists yet. Which test would you write first?"
          options={[{ value: "mixed", label: "“1w3d”, the real case" }, { value: "blank", label: "“”, so errors are covered" }, { value: "zero", label: "“0d”, almost nothing" }]}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={st.done.length > 0 || st.setAside > 0} answer={PREDICT_ANSWER}
          explain="“0d” is a good starter. It settles the name, the input and the result, and one line of code makes it pass. “1w3d” needs four parts at once. The empty setting would also be a small step, but it says nothing yet about what the function returns."
        />
        <p className={"tnt-now " + st.phase} aria-live="polite">{st.note}</p>
        {st.asking && (
          <div className="tnt-idea" role="group" aria-label="A new idea">
            <span className="label">An idea, while the bar is red</span>
            <p>{IDEAS[st.ideas - 1].text}</p>
            <div className="pg-actions">
              <PgButton onClick={() => dispatch({ type: "idea", what: "list" })}>Put it on the list</PgButton>
              <PgButton onClick={() => dispatch({ type: "idea", what: "now" })}>Start on it now</PgButton>
              <PgButton onClick={() => dispatch({ type: "idea", what: "forget" })}>Not now, I will remember</PgButton>
            </div>
          </div>
        )}
        {(st.phase === "red" || st.phase === "stuck") && (
          <div className="tnt-open">
            <span className="label">{st.open.length === 1 ? "Red now" : `${st.open.length} tests red at once`}</span>
            {st.open.map((id) => <p key={id}><b>✗</b> <Name id={id} /></p>)}
            <p>To write: {need.map((p) => <span key={p} className="tnt-part">{PART[p]}</span>)}</p>
            {st.phase === "red"
              ? <PgButton primary disabled={st.asking} onClick={() => dispatch({ type: "code" })}>Write {need.length === 1 ? "this part" : `these ${need.length} parts`} and run</PgButton>
              : <PgButton primary onClick={() => dispatch({ type: "aside" })}>Put it back and pick a smaller test</PgButton>}
          </div>
        )}
        <div className="pg-grid">
          <div className="pg-card">
            <span className="label">The list · {st.list.length} to go</span>
            {st.list.length === 0 && <p className="pg-empty">Nothing left on the list.</p>}
            <ul className="tnt-list">
              {st.list.map((id) => {
                const size = missing(st, [id]).length;
                return (
                  <li key={id}>
                    <span><span><Name id={id} /></span><small>{size === 0 ? "nothing new" : `${size} new part${size === 1 ? "" : "s"}`}<i aria-hidden="true">{" "}{"■".repeat(size)}</i></small></span>
                    {st.phase === "pick" && <PgButton onClick={() => dispatch({ type: "write", id })}>Write it</PgButton>}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="pg-card">
            <span className="label">Green · {st.done.length}</span>
            {st.done.length === 0 && <p className="pg-empty">No test passes yet.</p>}
            <ul className="tnt-list done">{st.done.map((id) => <li key={id}><span>✓ <Name id={id} /></span></li>)}</ul>
            {st.parts.length > 0 && <p className="tnt-note">The code can do: {st.parts.map((p: Part) => PART[p]).join(", ")}.</p>}
          </div>
        </div>
        {st.phase === "pick" && st.done.length > 0 && <div className="pg-actions"><PgButton primary={st.list.length === 0} onClick={() => dispatch({ type: "ship" })}>{st.list.length ? `Ship now, with ${st.list.length} still on the list` : "Ship it"}</PgButton></div>}
        {shipped && (
          <div className="pg-result" aria-live="polite">
            <span className="label">Five customers and their settings</span>
            <ul className="tnt-list wide">
              {customers(st).map((c) => <li key={c.id} className={c.ok ? "ok" : "bad"}><span>{c.ok ? "✓" : "✗"} <code>&quot;{c.input}&quot;</code> gives {show(c.got)}{c.ok ? "" : `, and should be ${show(c.want)}`}</span></li>)}
            </ul>
            <p className="pg-takeaway">{takeaway(st)}</p>
          </div>
        )}
        <ul className="tnt-goals">{challenges(st).map((c) => <li key={c.text}>{c.done ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "James Grenning: TDD Guided by ZOMBIES", href: "http://blog.wingman-sw.com/tdd-guided-by-zombies" },
        { title: "Kent Beck: Canon TDD", href: "https://newsletter.kentbeck.com/p/canon-tdd" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tnt { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
.tnt p { margin: 0; }
.tnt-now { border-left: 3px solid var(--accent); padding: 4px 10px; background: var(--surface); }
.tnt-now.red, .tnt-now.stuck { border-left-color: var(--pain); }
.tnt-now.stuck { background: var(--pain-bg); }
.tnt-now.shipped { border-left-color: var(--good); }
.tnt-idea { border: 1px dashed var(--accent); background: var(--hl); padding: 10px 12px; display: grid; gap: 8px; }
.tnt-idea p { font-weight: 600; }
.tnt-open { border: 1px solid var(--pain); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; justify-items: start; }
.tnt-part { display: inline-block; border: 1px solid var(--line); background: var(--surface); padding: 1px 7px; margin: 0 4px 4px 0; font-size: .85rem; }
.tnt-list, .tnt-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.tnt-list.wide { width: 100%; }
.tnt-list li { display: flex; justify-content: space-between; align-items: center; gap: 8px; border-left: 3px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .9rem; }
.tnt-list li > span { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.tnt-list.done li > span, .tnt-list.wide li > span { display: block; }
.tnt-list small { font-size: .78rem; color: var(--ink-2); }
.tnt-list small i { font-style: normal; color: var(--accent); letter-spacing: 1px; }
.tnt-list.done li, .tnt-list li.ok { border-left-color: var(--good); }
.tnt-list li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.tnt-list .pg-btn { white-space: nowrap; }
.tnt-note { font-size: .85rem; color: var(--ink-2); }
`;
