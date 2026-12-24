"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  DEPLOY_AT, ORDER, QUESTIONS, RULES, SECONDS, SLOW_MS,
  answers, bill, counters, findTrace, fmtBytes, fmtShare, found, init, profile, revealed, step, used,
  type Guess, type State, type StepName, type Tool,
} from "./model";

const TOOLS: { id: Tool; name: string; keeps: string }[] = [
  { id: "counters", name: "Counters", keeps: "keeps totals" },
  { id: "profile", name: "CPU profile", keeps: "keeps stack samples" },
  { id: "traces", name: "Traces", keeps: "keeps each request's steps" },
  { id: "calls", name: "Log every call", keeps: `keeps ${RULES.toLocaleString("en")} lines a request` },
];
const NAME = Object.fromEntries(TOOLS.map((t) => [t.id, t.name])) as Record<Tool, string>;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "timeout", label: "A wide box for the 1 s card timeout" },
  { value: "tax", label: "Mostly tax rules, almost no card call" },
  { value: "timeline", label: "The slow order, step by step" },
];
const W = 600;

function CounterView() {
  const c = counters();
  const h = 130, base = 108, bw = W / SECONDS;
  return (
    <>
      <svg viewBox={`0 0 ${W} ${h}`} className="ctp-chart" role="img" aria-label={`Requests per second stay at 100. Slow requests: ${c.slowBefore} before the deploy, ${c.slowAfter} after.`}>
        <line x1={0} x2={W} y1={24} y2={24} className="ctp-total" />
        <text x={4} y={18}>all checkouts: 100 a second</text>
        {c.slow.map((n, i) => n > 0 && <rect key={i} x={i * bw + 1} y={base - n * 26} width={bw - 2} height={n * 26} className="ctp-slow" />)}
        <line x1={0} x2={W} y1={base} y2={base} className="ctp-axis" />
        <line x1={DEPLOY_AT * bw} x2={DEPLOY_AT * bw} y1={34} y2={base} className="ctp-deploy" />
        <text x={DEPLOY_AT * bw - 6} y={46} textAnchor="end">deploy 14:30:30</text>
        <text x={4} y={h - 6}>14:30:00</text>
        <text x={W - 4} y={h - 6} textAnchor="end">slower than {SLOW_MS} ms, per second</text>
      </svg>
      <p className="ctp-raw"><code>checkout_requests_total {c.requests}</code><code>checkout_slow_total {c.slowAfter}</code></p>
    </>
  );
}

function ProfileView() {
  const p = profile();
  const rows = (Object.entries(p.counts) as [StepName, number][]).sort((a, b) => b[1] - a[1]);
  return (
    <ul className="ctp-bars" aria-label={`${p.samples} stack samples by step`}>
      {rows.map(([n, c]) => (
        <li key={n}>
          <code>{n}</code>
          <span className="ctp-track"><i className={n === "taxRules" ? "hot" : ""} style={{ width: `${(100 * c) / p.samples}%` }} /></span>
          <b>{Math.round((100 * c) / p.samples)}%</b>
        </li>
      ))}
    </ul>
  );
}

function TraceView({ sampling }: { sampling: State["sampling"] }) {
  const t = findTrace(ORDER, sampling);
  if (!t) return <p className="ctp-missing">No trace found for order {ORDER}.</p>;
  return (
    <ul className="ctp-bars" aria-label={`Trace of order ${ORDER}, ${Math.round(t.ms)} ms`}>
      {t.spans.map((s, i) => (
        <li key={i}>
          <code>{s.name}</code>
          <span className="ctp-track">
            <i className={s.note?.startsWith("timed") ? "late" : ""} style={{ marginLeft: `${(100 * s.start) / t.ms}%`, width: `max(3px, ${(100 * s.ms) / t.ms}%)` }} />
          </span>
          <b>{Math.round(s.ms)} ms</b>
          {s.note && <small>{s.note}</small>}
        </li>
      ))}
    </ul>
  );
}

function CallView() {
  return (
    <pre className="ctp-log">{`order=${ORDER} rule=0001 region=EU matched=false
order=${ORDER} rule=0002 region=US matched=false
order=${ORDER} rule=0003 region=IN matched=true
… ${(RULES - 3).toLocaleString("en")} more lines for this order`}</pre>
  );
}

export default function ThreeToolsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const shown = used(st);
  const verdict = answers(st.question, st.tool, st.sampling);
  const b = bill(st.tool, st.sampling, st.traffic);
  const got = found(st);
  const n = Object.keys(got).length;
  const total = Object.values(got).reduce((a, t) => a + bill(t, "all", st.traffic).share, 0);

  return (
    <PgFrame title="One slow minute, three tools" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Checkout serves 100 requests a second. Since a deploy at 14:30:30, customers report slow orders, and order <b>{ORDER}</b> took
        over a second. All tools below watched the <b>same minute</b>. Pick a question, then a tool, and see what that tool kept.
      </p>

      <PgPredict<Guess>
        question="You take a CPU profile of this minute. What will it show?"
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={revealed(st)} answer="tax"
        explain="A profiler samples running code. A request waiting on the card provider runs nothing, so a one-second timeout leaves almost no samples. The tax rules burn CPU on every request, slow or fast, so they fill the profile."
      />

      <div className="pg-card">
        <span className="label">1 · Your question</span>
        <PgChoice label="Question" value={st.question} onChange={(v) => dispatch({ type: "question", value: v })}
          options={QUESTIONS.map((q) => ({ value: q.id, label: q.text }))} />
        <span className="label">2 · Your tool</span>
        <div className="ctp-tools">
          {TOOLS.map((t) => (
            <button key={t.id} className={"ctp-tool" + (shown && st.tool === t.id ? " on" : "")} aria-pressed={shown && st.tool === t.id}
              onClick={() => dispatch({ type: "use", tool: t.id })}>
              <b>{t.name}</b><small>{t.keeps}</small>
            </button>
          ))}
        </div>
      </div>

      {shown ? (
        <div className="pg-card" aria-live="polite">
          <span className="label">What {NAME[st.tool].toLowerCase()} {st.tool === "calls" ? "gives" : "kept"}</span>
          {st.tool === "counters" && <CounterView />}
          {st.tool === "profile" && <ProfileView />}
          {st.tool === "traces" && (
            <>
              <TraceView sampling={st.sampling} />
              <div className="ctp-row">
                <span className="ctp-k">Break it</span>
                <PgChoice label="Trace sampling" value={st.sampling} onChange={(v) => dispatch({ type: "sampling", value: v })}
                  options={[{ value: "all", label: "Keep every trace" }, { value: "1in100", label: "Keep 1 in 100" }]} />
              </div>
            </>
          )}
          {st.tool === "calls" && <CallView />}
          <p className={"ctp-verdict " + (verdict.ok ? "ok" : "no")}><b>{verdict.ok ? "Answers it. " : "Cannot answer it. "}</b>{verdict.why}</p>
          <dl className="pg-stats">
            <div><dt>Records written</dt><dd>{b.events.toLocaleString("en")}</dd></div>
            <div className={b.bytes > 1e9 ? "bad" : ""}><dt>Data per minute</dt><dd>{fmtBytes(b.bytes)}</dd></div>
            <div className={b.share > 0.05 ? "bad" : ""}><dt>Extra CPU</dt><dd>{fmtShare(b.share)}</dd></div>
            <div><dt>Traffic</dt><dd>{st.traffic}×</dd></div>
          </dl>
          <div className="ctp-row">
            <span className="ctp-k">Grow traffic</span>
            <PgChoice label="Traffic" value={String(st.traffic)} onChange={(v) => dispatch({ type: "traffic", value: v === "10" ? 10 : 1 })}
              options={[{ value: "1", label: "100 a second" }, { value: "10", label: "1,000 a second" }]} />
          </div>
          <p className="ctp-small">Cost per record is a round figure picked for this model. How each cost grows is the part to take away.</p>
        </div>
      ) : (
        <p className="pg-empty">Press a tool to look at the minute through it.</p>
      )}

      <div className="pg-card">
        <span className="label">Challenge: find a tool for each question</span>
        <ul className="ctp-found">
          {QUESTIONS.map((q) => <li key={q.id} className={got[q.id] ? "done" : ""}><span>{q.text}</span><b>{got[q.id] ? `✓ ${NAME[got[q.id]!]}` : "not yet"}</b></li>)}
        </ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your investigation</span>
        <p>
          {st.runs.length === 0
            ? "No tool used yet."
            : `${st.runs.length} look${st.runs.length > 1 ? "s" : ""}, ${n} of 3 questions answered${n ? `, for ${fmtShare(total)} extra CPU` : ""}. Logging every call would have cost ${fmtShare(bill("calls", "all", st.traffic).share)}.`}
        </p>
        <p className="pg-takeaway">
          {n === 3
            ? "Three questions, three tools. The counter said how much, the profile said where the CPU went, and the trace said which call and in what order. None of them held the other two answers."
            : "Each tool throws most of the minute away to stay cheap. Decide what you are asking, then pick the tool that keeps that part."}
        </p>
      </div>

      <PgSources links={[
        { title: "Peter Bourgon, Metrics, tracing, and logging", href: "https://peter.bourgon.org/blog/2017/02/21/metrics-tracing-and-logging.html" },
        { title: "Julia Evans, Linux tracing systems and how they fit together", href: "https://jvns.ca/blog/2017/07/05/linux-tracing-systems/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ctp-tools { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.ctp-tool { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 2px; text-align: left; align-content: start; }
.ctp-tool.on { border-color: var(--accent); box-shadow: inset 0 3px 0 var(--accent); }
.ctp-tool small { color: var(--ink-2); font-size: .78rem; }
.ctp-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.ctp-chart text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.ctp-total { stroke: var(--accent); stroke-width: 2; }
.ctp-slow { fill: var(--pain); }
.ctp-axis { stroke: var(--line); }
.ctp-deploy { stroke: var(--ink-2); stroke-dasharray: 3 3; }
.ctp-raw { margin: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.ctp-raw code { font-size: .74rem; }
.ctp-bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.ctp-bars li { display: grid; grid-template-columns: 6.6em minmax(0, 1fr) 4.4em; gap: 2px 8px; align-items: center; }
.ctp-bars code { font-size: .74rem; }
.ctp-bars b { font-family: var(--f-code); font-size: .76rem; text-align: right; font-variant-numeric: tabular-nums; }
.ctp-bars small { grid-column: 2 / -1; color: var(--ink-2); font-size: .8rem; }
.ctp-track { display: block; height: 16px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.ctp-track i { display: block; height: 100%; background: var(--accent); }
.ctp-track i.hot, .ctp-track i.late { background: var(--pain); }
.ctp-missing { margin: 0; padding: 14px; border: 1px dashed var(--pain); color: var(--pain); }
.ctp-log { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .72rem; overflow-x: auto; }
.ctp-verdict { margin: 0; padding: 6px 10px; border-left: 3px solid var(--good); }
.ctp-verdict.no { border-left-color: var(--pain); background: var(--pain-bg); }
.ctp-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.ctp-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.ctp-small { margin: 0; font-size: .84rem; color: var(--ink-2); }
.ctp-found { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.ctp-found li { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--line); padding: 3px 0; }
.ctp-found b { white-space: nowrap; color: var(--ink-2); font-weight: 400; }
.ctp-found li.done b { color: var(--good); font-weight: 600; }
@media (max-width: 560px) { .ctp-tools { grid-template-columns: 1fr 1fr; } .ctp-chart text { font-size: 15px; } }
`;
