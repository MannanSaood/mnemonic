"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  EXPR, EXPRS, GOALS, METHODS, METHOD_SRC, OPTIONS, init, score, step, takeaway,
  type Action, type ExprId, type Hop, type State,
} from "./model";

const CSS = `
.dm-class { margin: 0; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .76rem; line-height: 1.5; }
.dm-class > div { padding: 2px 8px; }
.dm-class .dim { color: var(--ink-2); }
.dm-def { display: flex; width: 100%; text-align: left; gap: 6px; align-items: baseline; border: 0; border-left: 3px solid transparent; background: transparent; padding: 3px 8px 3px 14px; font: inherit; color: var(--ink-2); cursor: pointer; }
.dm-def:hover { background: var(--surface-2); }
.dm-def[aria-pressed="true"] { color: var(--ink); border-left-color: var(--accent); }
.dm-def[aria-pressed="false"] span.src { text-decoration: line-through; text-decoration-color: var(--line); opacity: .7; }
.dm-def .box { font-weight: 700; min-width: 1.4em; color: var(--accent); }
.dm-def[aria-pressed="false"] .box { color: var(--ink-2); }
.dm-def.patch[aria-pressed="true"] { border-left-color: var(--pain); }
.dm-def.patch[aria-pressed="true"] .box { color: var(--pain); }
.dm-def .src { overflow-wrap: anywhere; }
.dm-expr { font-family: var(--f-code); font-size: .9rem; font-weight: 600; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); overflow-wrap: anywhere; }
.dm-trace { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; font-family: var(--f-code); font-size: .74rem; }
.dm-trace li { padding: 2px 8px; border-left: 3px solid var(--line); overflow-wrap: anywhere; }
.dm-k-look { color: var(--ink-2); }
.dm-k-miss, .dm-k-skip { color: var(--ink-2); text-decoration: line-through; text-decoration-color: var(--ink-2); }
.dm-k-call, .dm-k-result { border-left-color: var(--good) !important; color: var(--good); }
.dm-k-fallback { border-left-color: var(--accent) !important; color: var(--accent); }
.dm-k-error, .dm-k-bug { border-left-color: var(--pain) !important; color: var(--pain); font-weight: 600; }
.dm-hop { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .dm-hop { animation: none; } }
.dm-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.dm-goals li { font-size: .88rem; padding-left: 1.6em; position: relative; }
.dm-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.dm-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
.dm-legend { font-size: .8rem; color: var(--ink-2); margin: 0; }
`;

const KIND_MARK: Record<Hop["kind"], string> = { look: "?", miss: "✗", skip: "✗", call: "→", fallback: "↪", error: "!", bug: "!", result: "=" };

function ClassSource({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  return (
    <div className="dm-class" role="group" aria-label="class Page: press a line to add or remove that method">
      <div><span className="dim"># billing/pages.py</span></div>
      <div>class Page:</div>
      <div style={{ paddingLeft: 22 }}>def __init__(self, number, rows, next_cursor): ...</div>
      <button className="dm-def patch" aria-pressed={st.patched} onClick={() => dispatch({ type: "patch" })}
        title="A method stored on the instance instead of the class">
        <span className="box">{st.patched ? "+" : "·"}</span>
        <span className="src">    self.__len__ = lambda: len(self.rows)  # in __init__</span>
      </button>
      <div style={{ paddingLeft: 22 }}>def __repr__(self): ...</div>
      {METHODS.map((m) => (
        <button key={m} className="dm-def" aria-pressed={st.defs[m]} onClick={() => dispatch({ type: "toggle", method: m })}>
          <span className="box">{st.defs[m] ? "+" : "·"}</span>
          <span className="src">{METHOD_SRC[m]}</span>
        </button>
      ))}
    </div>
  );
}

function Trace({ hops, reduced, fresh }: { hops: Hop[]; reduced: boolean; fresh: number }) {
  return (
    <ol className="dm-trace" aria-label="What Python looked up, in order">
      {hops.map((h, i) => (
        <li key={`${fresh}-${i}`} className={`dm-k-${h.kind}` + (reduced ? "" : " dm-hop")} style={reduced ? undefined : { animationDelay: `${i * 110}ms` }}>
          {KIND_MARK[h.kind]} {h.text}
        </li>
      ))}
    </ol>
  );
}

export default function DataModel() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const ex = EXPR[st.expr];
  const shown = st.shown;
  const sc = score(st.history);
  const end = takeaway(st.history);
  return (
    <PgFrame title="Which method does Python call?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        <code>Page</code> is one page of invoices from a billing API. Press a line to add or remove a method. Pick an expression,
        <b> predict what Python will call, then run it</b> and read the lookup it actually performed.
      </p>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">class Page (+ defined · removed)</span>
          <ClassSource st={st} dispatch={dispatch} />
          <span className="label">Challenges</span>
          <ul className="dm-goals" aria-label="Challenges">
            {GOALS.map((g) => <li key={g.id} className={g.met(st.history) ? "met" : ""}>{g.text}</li>)}
          </ul>
        </div>

        <div className="pg-card">
          <span className="label">Expression</span>
          <PgChoice<ExprId>
            label="Expression to run"
            value={st.expr}
            options={EXPRS.map((e) => ({ value: e, label: EXPR[e].code.split(":")[0].replace(" ...", ""), note: EXPR[e].context }))}
            onChange={(e) => dispatch({ type: "pick", expr: e })}
          />
          <div className="dm-expr">{ex.code}</div>
          <p className="dm-legend">{ex.context}</p>

          <PgPredict<string>
            question={`What does Python do for ${ex.code}?`}
            options={OPTIONS[st.expr]}
            value={shown ? shown.guess : st.guess}
            onChange={(g) => dispatch({ type: "guess", guess: g })}
            revealed={!!shown}
            answer={shown ? shown.outcome.id : ""}
            explain={shown ? <><code>{shown.outcome.result}</code>. {shown.outcome.why}</> : null}
          />
          {!shown && (
            <div className="pg-actions">
              <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={st.guess === null}
                title={st.guess === null ? "Make a prediction first" : undefined}>
                Run {ex.code.split(":")[0]}
              </PgButton>
            </div>
          )}
          {shown && <Trace hops={shown.outcome.hops} reduced={reduced} fresh={shown.id} />}
          {shown && <p className="dm-legend">Change a method or pick another expression to predict again.</p>}

          <dl className="pg-stats">
            <div><dt>Predicted right</dt><dd>{sc.right} / {sc.runs}</dd></div>
            <div><dt>Fallbacks</dt><dd>{sc.fallbacks}</dd></div>
            <div className={sc.errors ? "bad" : ""}><dt>TypeErrors</dt><dd>{sc.errors}</dd></div>
            <div className={sc.silent ? "bad" : ""}><dt>Silent bugs</dt><dd>{sc.silent}</dd></div>
          </dl>
          <PgLog
            reduced={reduced}
            empty="No runs yet."
            entries={st.history.slice(0, 4).map((r) => ({
              id: r.id,
              ok: !r.outcome.error && !r.outcome.bug,
              text: `${EXPR[r.expr].code.split(":")[0]}: ${r.outcome.result} · you predicted ${r.correct ? "right" : "wrong"}`,
              path: r.outcome.hops.filter((h) => h.kind === "call" || h.kind === "fallback" || h.kind === "error" || h.kind === "bug").slice(0, 3).map((h) => h.text.split(" → ")[0].split(":")[0]),
            }))}
          />
          {end && (
            <div className="pg-result" aria-live="polite">
              <span className="label">Your result</span>
              <p className="pg-takeaway">{end}</p>
            </div>
          )}
        </div>
      </div>

      <PgSources links={[
        { title: "the Python reference's Special method lookup", href: "https://docs.python.org/3/reference/datamodel.html#special-method-lookup" },
        { title: "Fluent Python's chapter 1 card deck", href: "https://www.oreilly.com/library/view/fluent-python/9781491946237/ch01.html" },
        { title: "Python Tutor", href: "https://pythontutor.com/" },
      ]} />
    </PgFrame>
  );
}
