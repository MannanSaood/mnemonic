"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUG, BUGS, CHALLENGES, GUARD, GUARDS, PREDICT_ANSWER,
  callersBreak, caught, challengeDone, init, report, step, stopped,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function TypeTestPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const b = st.bug, held = b ? stopped(st.guards, b) : false, got = caught(st).length;
  return (
    <PgFrame title="Slip a mistake past the tests" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An event bus gives each listener the payload of its event. Someone rewrites <code>on</code> so that a listener can take several events. Four versions of that change are wrong. Choose the checks, then try to ship each version.</p>
      </div>

      <PgPredict
        question="In one version the payload becomes any. The unit test and all existing callers are run against it. How many of them fail?"
        options={[{ value: "none", label: "None" }, { value: "test", label: "The unit test" }, { value: "callers", label: "The callers" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>None. The bus still does the right thing, and any allows whatever the callers write. The loss shows up later, when a field changes and nobody is told.</>}
      />

      <fieldset className="tstt-guards">
        <legend className="label">Checks that run before a release</legend>
        {GUARDS.map((g) => (
          <label key={g} className={st.guards.includes(g) ? "on" : ""}>
            <input type="checkbox" checked={st.guards.includes(g)} onChange={() => dispatch({ type: "guard", guard: g })} />
            <span><b>{GUARD[g].label}</b><code>{GUARD[g].code}</code></span>
          </label>
        ))}
      </fieldset>

      <div className="tstt-bar"><span className="label">Ship a wrong version</span>
        <div className="pg-actions" role="group" aria-label="Wrong versions">
          {BUGS.map((v) => <PgButton key={v} primary={b === v} onClick={() => dispatch({ type: "bug", bug: v })}>{BUG[v].label}</PgButton>)}
        </div></div>

      {b && (
        <div className={"tstt-out " + (held ? "ok" : "bad")} aria-live="polite">
          <code>{BUG[b].signature}</code>
          <ul>
            <li className={callersBreak(b) ? "hit" : ""}>{callersBreak(b) ? "✗ Existing callers: TS2339, 'cents' does not exist." : "✓ Existing callers compile."}</li>
            {GUARDS.filter((g) => st.guards.includes(g)).map((g) => {
              const r = report(g, b);
              return <li key={g} className={r ? "hit" : ""}>{r ? `✗ ${GUARD[g].label}: ${r}` : `✓ ${GUARD[g].label} passes.`}</li>;
            })}
          </ul>
          <p>{held ? "Stopped. It does not get released." : `Released. ${BUG[b].later}`}</p>
        </div>
      )}

      {st.tried.length > 0 && (
        <div className="tstt-scroll">
          <table className="tstt-table">
            <caption className="label">Which check notices which mistake</caption>
            <thead><tr><th scope="col">Mistake</th>{GUARDS.map((g) => <th scope="col" key={g}>{GUARD[g].label}</th>)}</tr></thead>
            <tbody>{st.tried.map((v) => <tr key={v}><th scope="row">{BUG[v].label}</th>
              {GUARDS.map((g) => { const r = report(g, v); return <td key={g} className={(r ? "good" : "bad") + (st.guards.includes(g) ? "" : " off")}>{r ? "notices" : "passes"}</td>; })}</tr>)}</tbody>
          </table>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="tstt-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.tried.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your release</span>
          <p>With {plural(st.guards.length, "check")} you stopped {got} of the {st.tried.length} wrong versions you tried{got < st.tried.length ? `, and ${st.tried.length - got} went out.` : "."}</p>
          <p className="pg-takeaway">A unit test checks what the code does. A type test checks what callers are told, and it has to ask for the exact type. A generic function that others use needs one of each.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Vitest on testing types", href: "https://vitest.dev/guide/testing-types.html" },
        { title: "the Type Challenges collection", href: "https://github.com/type-challenges/type-challenges" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tstt-guards { border: 1px solid var(--line); margin: 0; padding: 8px 10px; display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); min-width: 0; }
.tstt-guards label { display: flex; gap: 8px; align-items: start; border: 1px solid var(--line); padding: 7px 9px; background: var(--bg); min-width: 0; cursor: pointer; }
.tstt-guards label.on { border-color: var(--accent); }
.tstt-guards span { display: grid; gap: 3px; min-width: 0; font-size: .9rem; }
.tstt-guards code { font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.tstt-bar { display: grid; gap: 4px; justify-items: start; }
.tstt-out { border: 1px solid var(--line); border-left-width: 3px; background: var(--bg); padding: 9px 12px; display: grid; gap: 6px; min-width: 0; }
.tstt-out.ok { border-left-color: var(--good); }
.tstt-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.tstt-out code { font-size: .78rem; overflow-wrap: anywhere; }
.tstt-out ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .9rem; }
.tstt-out li.hit { font-weight: 600; }
.tstt-out p { margin: 0; font-weight: 600; font-size: .95rem; }
.tstt-out.ok p { color: var(--good); }
.tstt-out.bad p { color: var(--pain); }
.tstt-scroll { overflow-x: auto; min-width: 0; }
.tstt-table { border-collapse: collapse; width: 100%; font-size: .84rem; }
.tstt-table caption { text-align: left; padding-bottom: 6px; }
.tstt-table th, .tstt-table td { border: 1px solid var(--line); padding: 5px 7px; text-align: left; vertical-align: top; }
.tstt-table thead th { font-size: .74rem; background: var(--surface-2); font-weight: 500; }
.tstt-table tbody th { font-weight: 500; }
.tstt-table td.good { color: var(--good); font-weight: 600; }
.tstt-table td.bad { color: var(--ink-2); }
.tstt-table td.off { opacity: .55; }
.tstt-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.tstt-ch li.done { color: var(--good); }
`;
