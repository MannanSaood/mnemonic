"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CODES, MOMENTS, MS, OPS, SOURCE, TROUBLES,
  init, revealed, step,
  type Code, type Event, type Guess, type Run, type State, type Trouble,
} from "./model";

const CSS = `
.pyea-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pyea-line { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; }
.pyea-line button { border: 1px solid var(--line); background: var(--surface); padding: 6px 0; font-family: var(--f-code); font-size: .78rem; }
.pyea-line button.cache, .pyea-line button.render { background: var(--good-bg); color: var(--good); }
.pyea-line button.crash { background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.pyea-line button[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -2px; }
.pyea-op { font-family: var(--f-code); font-size: .64rem; color: var(--accent); text-align: center; border-top: 2px solid var(--accent); padding-top: 2px; overflow-wrap: anywhere; }
.pyea-trace { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyea-trace li { display: grid; grid-template-columns: 5.4em minmax(0, 1fr); gap: 8px; border-left: 3px solid var(--good); background: var(--surface); padding: 5px 8px; font-size: .84rem; overflow-wrap: anywhere; }
.pyea-trace li.cleanup { border-left-color: var(--accent); }
.pyea-trace li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.pyea-trace li.go { animation: pyea-in .25s ease-out both; }
.pyea-trace b { font-family: var(--f-code); font-size: .62rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); padding-top: .25em; }
@keyframes pyea-in { from { opacity: 0; transform: translateX(-6px); } }
@media (prefers-reduced-motion: reduce) { .pyea-trace li.go { animation: none; } }
.pyea-grid { width: 100%; border-collapse: collapse; font-size: .74rem; table-layout: fixed; }
.pyea-grid th, .pyea-grid td { border: 1px solid var(--line); padding: 4px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.pyea-grid th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); }
.pyea-grid td.ok { background: var(--good-bg); color: var(--good); }
.pyea-grid td.loud { color: var(--ink); font-weight: 700; }
.pyea-grid td.bad { background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.pyea-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyea-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyea-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyea-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const CODE: Record<Code, string> = { check: "check, then read", narrow: "try one line", broad: "try everything" };
const TROUBLE: Record<Trouble, string> = { none: "nothing", deleted: "file is deleted", typo: "typo in from_json()", permission: "no read permission" };
const KIND: Record<Event["kind"], string> = { file: "file", cleanup: "cleanup", code: "code", answer: "answer" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "loud", label: "A 500 and a traceback" },
  { value: "slow", label: "Nothing, reports are just slow" },
  { value: "wrong", label: "Reports with wrong totals" },
];

function cell(runs: Run[]): { cls: string; text: string } {
  if (runs.length === 0) return { cls: "", text: "not run" };
  const bad = runs.find((r) => r.outcome.hidden) ?? runs.find((r) => r.outcome.error);
  if (!bad) return { cls: "ok", text: runs.length > 1 ? `page, ${runs.length} of ${runs.length} runs` : "page" };
  if (bad.outcome.hidden) return { cls: "bad", text: `${bad.outcome.hidden} hidden` };
  if (bad.config.trouble === "deleted") { const n = runs.filter((r) => r.outcome.error).length; return { cls: "bad", text: `500 in ${n} of ${runs.length} runs` }; }
  return { cls: "loud", text: `500, ${bad.outcome.error} in the log` };
}

function why(r: Run): string {
  const o = r.outcome, c = r.config;
  if (o.hidden) return `${o.hidden} has nothing to do with a missing file, but except Exception takes it for one. The cache is useless from now on, every request costs ${MS.render} ms, and nobody is told.`;
  if (o.error === "FileNotFoundError") return "The answer of exists() was true when it was given. The file was deleted before the read. Nothing in the code expects that.";
  if (o.error) return `${o.error} is a real problem, and it is reported as one. ${c.code === "narrow" ? "The try was only about a missing file." : "There is no try that could hide it."}`;
  if (c.trouble === "deleted" && o.page === "render") return c.code === "check" ? "The file was gone before the check, so the check was right." : "The read failed, and that answers the question whether the file is there. There is no second step that could go wrong.";
  if (c.trouble === "deleted") return "The file was read before the cleanup came. Deleting it afterwards does no harm.";
  return "No trouble, no difference. All three versions pass this test.";
}

function Takeaway({ st }: { st: State }) {
  const tried = st.runs.filter((r) => r.config.code === "check" && r.config.trouble === "deleted");
  const crashed = tried.filter((r) => r.outcome.error).length;
  const hidden = st.runs.filter((r) => r.outcome.hidden);
  if (st.runs.length < 3 || new Set(st.runs.map((r) => r.config.code)).size < 2) return <p className="pg-note">Run at least three combinations, with two versions of the code.</p>;
  return (
    <p className="pg-takeaway">
      {tried.length > 0 && `With the check first, the cleanup broke ${crashed} of the ${tried.length} moments you tried. A try has no such moment. `}
      {hidden.length > 0 ? `The broad except hid ${hidden.map((r) => r.outcome.hidden).join(" and ")} behind a page that took ${MS.render} ms. ` : "Now run the version that tries everything with the typo. "}
      Trying closes the gap. Naming the error and keeping the try to one line keeps your bugs visible.
    </p>
  );
}

export default function Eafp() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const c = st.config, last = st.last;
  const ran = (m: number) => st.runs.find((r) => r.config.code === c.code && r.config.trouble === "deleted" && r.config.moment === m);
  return (
    <PgFrame title="The file was there a moment ago" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A request wants a report. If a cached file exists, reading it takes {MS.cached} ms. Without it the report is calculated again in {MS.render} ms. A cleanup job deletes old files at any time. <b>Choose the code and the trouble, then send the request.</b>
      </p>

      <PgPredict<Guess>
        question="The third version puts everything into try, with except Exception. A typo makes from_json() raise KeyError for every cached report. What do you notice?"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="slow"
        explain="KeyError is an Exception, so the code treats it like a missing file and calculates the report again. The page is right, so no test and no customer complains about its content." />

      <div className="pg-card">
        <span className="label">Version of the code</span>
        <PgChoice<Code> label="Version of the code" value={c.code} onChange={(v) => dispatch({ type: "code", code: v })} options={CODES.map((v) => ({ value: v, label: CODE[v] }))} />
        <pre className="pyea-code">{SOURCE[c.code].join("\n")}</pre>
        <span className="label">What goes wrong</span>
        <PgChoice<Trouble> label="What goes wrong" value={c.trouble} onChange={(v) => dispatch({ type: "trouble", trouble: v })} options={TROUBLES.map((v) => ({ value: v, label: TROUBLE[v] }))} />
        {c.trouble === "deleted" && (
          <>
            <span className="label">Click the moment at which the cleanup deletes the file</span>
            <div className="pyea-line">
              {MOMENTS.map((m) => {
                const o = ran(m)?.outcome;
                return (
                  <button key={m} aria-pressed={c.moment === m} aria-label={`Moment ${m}${o ? (o.error ? ", ran, 500" : ", ran, page") : ""}`} className={o ? (o.error ? "crash" : o.page ?? "") : ""} onClick={() => dispatch({ type: "moment", moment: m })}>
                    {o ? (o.error ? "✗" : "✓") : m}
                  </button>
                );
              })}
              {OPS[c.code].map((op) => <span key={op.name} className="pyea-op" style={{ gridColumn: `${op.after} / span 2`, gridRow: 2 }}>{op.name}</span>)}
            </div>
          </>
        )}
        <div className="pg-actions"><button className="pg-btn primary" onClick={() => dispatch({ type: "run" })}>Send the request</button></div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">What happened, in order</span>
        {!last && <p className="pg-empty">Not sent yet with these settings.</p>}
        {last && (
          <>
            <ol className="pyea-trace">
              {last.outcome.events.map((e, i) => (
                <li key={`${last.key}-${i}`} className={[e.kind, e.bad ? "bad" : "", reduced ? "" : "go"].join(" ")} style={reduced ? undefined : { animationDelay: `${i * 160}ms` }}>
                  <b>{KIND[e.kind]}</b><span>{e.text}</span>
                </li>
              ))}
            </ol>
            <p className="pg-note">{why(last)}</p>
          </>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Your runs so far</span>
        <table className="pyea-grid">
          <thead><tr><th scope="col">Trouble</th>{CODES.map((k) => <th key={k} scope="col">{CODE[k]}</th>)}</tr></thead>
          <tbody>
            {TROUBLES.map((t) => (
              <tr key={t}><th scope="row">{TROUBLE[t]}</th>{CODES.map((k) => { const x = cell(st.runs.filter((r) => r.config.code === k && r.config.trouble === t)); return <td key={k} className={x.cls}>{x.text}</td>; })}</tr>
            ))}
          </tbody>
        </table>
        <span className="label">Challenges</span>
        <ul className="pyea-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st.runs) ? "met" : ""}>{ch.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "EAFP and LBYL in the Python glossary", href: "https://docs.python.org/3/glossary.html#term-EAFP" },
        { title: "the errors chapter of the Python tutorial", href: "https://docs.python.org/3/tutorial/errors.html" },
      ]} />
    </PgFrame>
  );
}
