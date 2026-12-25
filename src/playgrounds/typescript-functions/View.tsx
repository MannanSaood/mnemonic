"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, FN, FNS, INVOICES, PREDICT_ANSWER, callLine, casesOf, hasRun, init, latest, message, received, revealed, run, silent, step, why, wrong,
  type Fn, type Pass, type Predict, type State,
} from "./model";

function takeaway(s: State): string {
  if (!hasRun(s)) return "Look at what arrives in the first call. Then run it.";
  if (s.pass === "arrow") return "In the arrow you decide what the function receives. A new parameter later changes nothing in this line.";
  if (s.fn === "id") return "All is well, and it depends on the function taking one parameter. Add versionsBack and leave the call as it is.";
  if (s.fn === "back") return s.count === 1
    ? "Nothing looks wrong with one invoice. Send all three."
    : "Nobody touched the line with map, and its meaning changed. Pass an arrow, or make the new parameter something an index cannot be.";
  if (s.fn === "method") return "this is one more thing that the caller supplies. Pass (id) => archive.load(id) and the caller is you again.";
  return "The type of the new parameter decided whether you hear about it. A plain number would have fitted.";
}

export default function FunctionsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const ran = hasRun(s);
  const o = run(s);
  const msg = message(s.fn, s.pass);
  const cases = casesOf(s);
  const quiet = cases.filter(silent).length;
  const rows = INVOICES.slice(0, s.count);

  return (
    <PgFrame title="Who fills the parameters" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A nightly job mails the latest version of each invoice. It turns ids into totals with <code>ids.map(…)</code>. The function that loads an invoice gets a new setting for the support team.</p>
        <p className="pg-rule"><b>Change the function, keep the job, and see which totals go out.</b></p>
      </div>

      <PgPredict<Predict>
        question="load gets a second parameter, versionsBack = 0. The job still says ids.map(load). What do the three customers get?"
        options={[
          { value: "refused", label: "Nothing: it no longer compiles" },
          { value: "ignored", label: "The latest versions, as before" },
          { value: "old", label: "Some get an old version" },
        ]}
        value={s.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)}
        answer={PREDICT_ANSWER}
        explain={<><code>map</code> always passed the index as the second argument. It used to be dropped. Now it lands in <code>versionsBack</code>: 0, 1 and 2.</>}
      />

      <div className="tsfn-fns" role="radiogroup" aria-label="The function">
        {FNS.map((f: Fn) => (
          <button key={f} role="radio" aria-checked={s.fn === f} className="tsfn-fn" onClick={() => dispatch({ type: "fn", value: f })}>{FN[f].label}</button>
        ))}
      </div>

      <div className="tsfn-opts">
        <div><span className="label">How the job passes it</span>
          <PgChoice<Pass> label="How the job passes it" value={s.pass} onChange={(value) => dispatch({ type: "pass", value })}
            options={[{ value: "direct", label: "directly" }, { value: "arrow", label: "in an arrow" }]} /></div>
        <div><span className="label">Invoices tonight</span>
          <PgChoice<"1" | "3"> label="Invoices tonight" value={s.count === 1 ? "1" : "3"} onChange={(v) => dispatch({ type: "count", value: v === "1" ? 1 : 3 })}
            options={[{ value: "1", label: "1" }, { value: "3", label: "3" }]} /></div>
      </div>

      <div className="tsfn-case">
        <pre className="tsfn-code" aria-label="The program">
          {FN[s.fn].lines.map((l, i) => <code key={i}>{l}</code>)}
          <code className={"call" + (msg ? " err" : "")}>{callLine(s.fn, s.pass)}</code>
        </pre>
        <p className={"tsfn-line " + (msg ? "no" : "ok")}><span className="label">Compiler</span>{msg ?? "no message."}</p>

        <table className="tsfn-calls">
          <caption className="label">What arrives in each call</caption>
          <thead><tr><th scope="col">Call</th><th scope="col">Arrives</th><th scope="col">Mailed</th><th scope="col">Latest</th></tr></thead>
          <tbody>
            {rows.map((inv, i) => {
              const total = ran && o.kind === "sent" ? o.totals[i] : null;
              const bad = ran && (o.kind === "throws" || total !== latest(i));
              return (
                <tr key={inv.id} className={ran ? (bad ? "bad" : "good") : ""}>
                  <th scope="row">{inv.id}</th>
                  <td><span className="tsfn-args">{received(s, i).map((a, j) => (
                    <span key={j} className={a.used ? "used" : "drop"}><b>{a.name}</b>{a.value}</span>
                  ))}</span></td>
                  <td>{!ran ? "…" : total === null ? "none" : `$${total}`}</td>
                  <td>${latest(i)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="pg-actions">
          <button className="pg-btn primary" onClick={() => dispatch({ type: "run" })} disabled={ran}>{msg ? "Run it anyway" : "Run the job"}</button>
        </div>
        <div aria-live="polite">
          {ran && (
            <p className={"tsfn-line " + (wrong(s) ? "no" : "ok")}>
              <span className="label">Run</span>
              {o.kind === "throws" ? `TypeError: ${o.message}. ` : wrong(s) ? `${wrong(s)} of ${s.count} customers get a wrong total. ` : "Every customer gets the latest version. "}
              {why(s)}
            </p>
          )}
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Runs</dt><dd>{cases.length}</dd></div>
        <div className={quiet ? "bad" : ""}><dt>Wrong, no message</dt><dd>{quiet}</dd></div>
        <div><dt>Compiler</dt><dd>{msg ? "refuses" : "accepts"}</dd></div>
        <div className={ran && wrong(s) ? "bad" : ""}><dt>Wrong now</dt><dd>{ran ? `${wrong(s)} of ${s.count}` : "not run"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{cases.length === 0 ? "Nothing has run yet." : `You ran the job ${cases.length} ${cases.length === 1 ? "time" : "times"}. ${quiet} ${quiet === 1 ? "run went" : "runs went"} wrong without a word from the compiler, and ${cases.filter((k) => k.pass === "arrow" && wrong(k)).length} of those used an arrow.`}</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>

      <div className="tsfn-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={s.done.includes(c.id) ? "done" : ""}>{s.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "the callback pitfalls page of 30 seconds of code", href: "https://www.30secondsofcode.org/js/s/callback-pitfalls/" },
        { title: "the MDN notes on map and parseInt", href: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsfn-fns { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 6px; }
.tsfn-fn { text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 7px 9px; font-size: .9rem; }
.tsfn-fn[aria-checked="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.tsfn-opts { display: flex; flex-wrap: wrap; gap: 10px 24px; }
.tsfn-opts > div { display: grid; gap: 4px; }
.tsfn-case { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 10px; min-width: 0; }
.tsfn-case > * { min-width: 0; }
.tsfn-code { margin: 0; display: grid; gap: 3px; background: var(--surface); border: 1px solid var(--line); padding: 8px 10px; white-space: normal; }
.tsfn-code code { font-size: .75rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsfn-code .call { margin-top: 5px; }
.tsfn-code .err { text-decoration: underline wavy var(--pain); text-underline-offset: 3px; }
.tsfn-line { margin: 0; border-left: 3px solid var(--good); padding-left: 10px; font-size: .97rem; overflow-wrap: anywhere; }
.tsfn-line.no { border-left-color: var(--pain); }
.tsfn-line .label { margin-right: 8px; }
.tsfn-calls { width: 100%; border-collapse: collapse; }
.tsfn-calls caption { text-align: left; padding-bottom: 4px; }
.tsfn-calls th, .tsfn-calls td { border: 1px solid var(--line); padding: 5px 6px; text-align: left; font-size: .84rem; vertical-align: middle; }
.tsfn-calls thead th { font-family: var(--f-code); font-size: .62rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); font-weight: 500; }
.tsfn-calls tr.bad td:nth-child(3) { background: var(--pain-bg); color: var(--pain); }
.tsfn-calls tr.good td:nth-child(3) { background: var(--good-bg); color: var(--good); }
.tsfn-args { display: flex; flex-wrap: wrap; gap: 4px; }
.tsfn-args > span { border: 1px solid var(--accent); padding: 2px 5px; font-family: var(--f-code); font-size: .68rem; overflow-wrap: anywhere; }
.tsfn-args > span.drop { border: 1px dashed var(--line); color: var(--ink-2); text-decoration: line-through; }
.tsfn-args b { display: block; font-weight: 500; font-size: .6rem; color: var(--ink-2); text-decoration: none; }
.tsfn-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsfn-todo li.done { color: var(--good); }
`;
