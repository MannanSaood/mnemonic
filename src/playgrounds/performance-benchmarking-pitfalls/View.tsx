"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import type { Dispatch } from "react";
import {
  ANSWER, BENCHES, CACHE, FREEZES, FREEZE_AT, KEYS, PLANNED, RULES, TEST_MS, honest, init, loadTest, lookup, priceNs, report, step,
  type Action, type Bench, type Guess, type Keys, type Sample, type Send, type State,
} from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "5", label: "5 ms" }, { value: "200", label: "About 200 ms" }, { value: "1800", label: "About 1.8 s" },
];
const NAME: Record<Bench, string> = { load: "Load test", lookup: "Product lookup", price: "Price rules" };
const show = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : ms >= 1 ? `${Math.round(ms * 10) / 10} ms` : ms >= 0.1 ? `${ms.toFixed(1)} ms` : ms * 1e6 >= 10 ? `${Math.round(ms * 1e6)} ns` : `${(ms * 1e6).toFixed(1)} ns`);
const WHAT: Record<Bench, string> = { load: "p99", lookup: "mean", price: "per price" };

function Dots({ title, samples, freeze, top, missing }: { title: string; samples: Sample[]; freeze: number; top: number; missing: number }) {
  const W = 600, H = 112, L = 46, T = 18, B = 20;
  const x = (t: number) => L + (t / TEST_MS) * (W - L), y = (v: number) => T + (1 - v / top) * (H - T - B);
  const slow = samples.filter((s) => s.ms > 50).length;
  const d = (keep: (s: Sample, i: number) => boolean) => samples.filter(keep).map((s) => `M${x(s.due).toFixed(1)} ${y(s.ms).toFixed(1)}h1.6`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="pbp-chart" role="img" aria-label={`${title}: ${samples.length} requests, ${slow} of them slow${missing ? `, ${missing} never sent` : ""}.`}>
      {freeze > 0 && <rect x={x(FREEZE_AT)} y={T} width={x(FREEZE_AT + freeze) - x(FREEZE_AT)} height={H - T - B} className="pbp-freeze" />}
      <text x={0} y={11} className="strong">{title}</text>
      <text x={W} y={11} textAnchor="end">{samples.length} recorded, {slow} slow</text>
      <text x={L - 5} y={T + 9} textAnchor="end">{show(top)}</text><text x={L - 5} y={H - B} textAnchor="end">0</text>
      <line x1={L} x2={W} y1={H - B} y2={H - B} className="pbp-axis" />
      <path d={d((s, i) => s.ms <= 50 && i % 5 === 0)} className="pbp-ok" />
      <path d={d((s) => s.ms > 50)} className="pbp-slow" />
      {missing > 0 && <text x={x(FREEZE_AT) + 8} y={T + 46} className="miss">{missing} never sent</text>}
      <text x={L} y={H - 6}>0 s</text><text x={x(FREEZE_AT)} y={H - 6}>{freeze ? "server frozen" : ""}</text><text x={W} y={H - 6} textAnchor="end">20 s</text>
    </svg>
  );
}

function Load({ st, dispatch }: { st: State; dispatch: Dispatch<Action> }) {
  const mine = loadTest(st.send, st.freeze), users = loadTest("schedule", st.freeze), top = Math.max(1000, st.freeze);
  return (
    <>
      <div className="pbp-line"><code>next request goes out</code>
        <PgChoice<Send> label="When the next request goes out" value={st.send} onChange={(v) => dispatch({ type: "send", value: v })}
          options={[{ value: "reply", label: "after the last reply" }, { value: "schedule", label: "every 10 ms, no matter what" }]} /></div>
      <div className="pbp-line"><code>server freezes for</code>
        <PgChoice label="Length of the freeze" value={String(st.freeze)} onChange={(v) => dispatch({ type: "freeze", value: Number(v) as State["freeze"] })}
          options={FREEZES.map((f) => ({ value: String(f), label: f ? `${f / 1000} s` : "never" }))} /></div>
      <Dots title="Your tool" samples={mine} freeze={st.freeze} top={top} missing={PLANNED - mine.length} />
      <Dots title="Users" samples={users} freeze={st.freeze} top={top} missing={0} />
      <p className="pbp-small">{st.freeze === 0 ? "A server that never stalls gives both the same answer. The mistake hides until something goes wrong."
        : st.send === "reply" ? `During the freeze your tool waited for one reply and sent nothing. ${PLANNED - mine.length} requests that users would have made are missing, and they are the slow ones.`
          : "Each request goes out on time and its clock starts then, so every slow one is recorded."}</p>
    </>
  );
}

function LookupBench({ st, dispatch }: Parameters<typeof Load>[0]) {
  const mine = lookup(st.keys), real = lookup("log");
  return (
    <>
      <div className="pbp-line"><code>key = </code>
        <PgChoice<Keys> label="Keys the benchmark asks for" value={st.keys} onChange={(v) => dispatch({ type: "keys", value: v })}
          options={KEYS.map((k) => ({ value: k, label: k === "log" ? "taken from the production log" : k === "1" ? "always the same" : `${Number(k).toLocaleString("en-US")} in turn` }))} /></div>
      {[["Your benchmark", mine.hits] as const, ["Users", real.hits] as const].map(([n, h]) => (
        <div key={n} className="pbp-hit"><span>{n}</span><div className="pbp-bar" role="img" aria-label={`${n}: ${Math.round(h * 100)}% cache hits`}><i style={{ width: `${h * 100}%` }} /></div><span>{Math.round(h * 100)}% hits</span></div>
      ))}
      <p className="pbp-small">The cache holds {CACHE.toLocaleString("en-US")} of 40,000 products. A hit takes 0.2 ms, a miss 8 ms. {st.keys === "log" ? "Now the cache sees what it sees in production."
        : st.keys === "10000" ? "This one looks slower than production. Keys in a fixed cycle that does not fit are always evicted just before they are needed again."
          : "Every key is in the cache after the first round, so you measured the cache and never the database."}</p>
    </>
  );
}

function Price({ st, dispatch }: Parameters<typeof Load>[0]) {
  return (
    <>
      <div className="pbp-line"><code>result of price()</code>
        <PgChoice label="What happens to the result" value={st.used ? "used" : "ignored"} onChange={(v) => dispatch({ type: "used", value: v === "used" })}
          options={[{ value: "ignored", label: "is ignored" }, { value: "used", label: "is kept alive" }]} /></div>
      <div className="pbp-line"><code>discount rules</code>
        <PgChoice label="Number of discount rules" value={String(st.rules)} onChange={(v) => dispatch({ type: "rules", value: Number(v) as State["rules"] })}
          options={RULES.map((r) => ({ value: String(r), label: r.toLocaleString("en-US") }))} /></div>
      <p className="pbp-big">{priceNs(st.rules, st.used).toLocaleString("en-US")} ns per price</p>
      <p className="pbp-small">{st.used ? "Ten times the rules, ten times the time. The benchmark reacts to the work, so it measures the work."
        : "Change the number of rules. The result does not move, because nobody reads the price and the compiler removed the calculation. You timed an empty loop."}</p>
    </>
  );
}

export default function BenchmarkingPitfalls() {
  const { state: st, dispatch } = useModel(step, init);
  const good = BENCHES.filter((b) => honest(st, b)), Panel = st.bench === "load" ? Load : st.bench === "lookup" ? LookupBench : Price;
  const now = report(st, st.bench);
  return (
    <PgFrame title="Three benchmarks before the sale" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Checkout must stay fast in the sale. The load test sends 100 requests a second for 20 seconds from one client, which <b>waits for each reply</b> before it sends the next. Replies take 5 ms. At 8 seconds the server <b>freezes for 2 seconds</b>.
      </p>

      <PgPredict<Guess>
        question="Users keep arriving during the freeze, and their p99 is 1.8 s. What p99 does the load test report?"
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={st.ran} answer={ANSWER}
        explain="The client was stuck on one reply, so it recorded one slow request among 1,800. That is far below 1%, so the p99 does not see it. The 200 requests users would have sent in those 2 seconds were never sent."
      />

      {!st.ran ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the load test</PgButton></div> : (
        <>
          <div className="pg-card">
            <PgChoice<Bench> label="Benchmark" value={st.bench} onChange={(v) => dispatch({ type: "bench", value: v })}
              options={BENCHES.map((b) => ({ value: b, label: `${honest(st, b) ? "✓ " : ""}${NAME[b]}` }))} />
            <Panel st={st} dispatch={dispatch} />
          </div>
          <div className="pg-card">
            <span className="label">Make all three agree with what users get</span>
            <table className="pbp-table">
              <thead><tr><th>Benchmark</th><th>It says</th><th>Users get</th><th>Verdict</th></tr></thead>
              <tbody>{BENCHES.map((b) => { const r = report(st, b), ok = honest(st, b); return (
                <tr key={b} className={b === st.bench ? "on" : ""}><td>{NAME[b]}, {WHAT[b]}</td><td>{show(r.said)}</td><td>{show(r.real)}</td><td className={ok ? "ok" : "bad"}>{ok ? "agrees" : r.said < r.real ? "too fast" : "too slow"}</td></tr>
              ); })}</tbody>
            </table>
          </div>
        </>
      )}

      <div className="pg-result" aria-live="polite">
        <span className="label">Your numbers</span>
        <p>{!st.ran ? "Nothing has run yet." : `${NAME[st.bench]}: your benchmark says ${show(now.said)}, users get ${show(now.real)}. ${good.length} of 3 benchmarks agree with production.`}</p>
        <p className="pg-takeaway">{!st.ran ? "Predict, then run it."
          : good.length === 3 ? "The system never changed. You changed the question each benchmark asked: keep the result, use real keys, and send on schedule."
            : "The number is correct for the code you wrote. Find the line that makes it answer a different question from the one you asked."}</p>
      </div>

      <PgSources links={[
        { title: "Gil Tene, wrk2", href: "https://github.com/giltene/wrk2" },
        { title: "k6, open and closed models", href: "https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/" },
        { title: "The Go Blog, testing.B.Loop", href: "https://go.dev/blog/testing-b-loop" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pbp-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); padding: 4px; }
.pbp-chart text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.pbp-chart text.strong { fill: var(--ink); font-weight: 700; }
.pbp-chart text.miss { fill: var(--pain); font-weight: 700; }
.pbp-freeze { fill: var(--pain-bg); }
.pbp-axis { stroke: var(--line); }
.pbp-ok { stroke: var(--accent); stroke-width: 3; }
.pbp-slow { stroke: var(--pain); stroke-width: 3; }
.pbp-line { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.pbp-line code { font-size: .85rem; }
.pbp-small { margin: 0; font-size: .92rem; color: var(--ink-2); }
.pbp-big { margin: 0; font-family: var(--f-code); font-size: 1.3rem; font-weight: 700; }
.pbp-hit { display: grid; grid-template-columns: 8.6em minmax(0, 1fr) 5.4em; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .74rem; }
.pbp-bar { height: 14px; border: 1px solid var(--line); background: var(--pain-bg); }
.pbp-bar i { display: block; height: 100%; background: var(--accent); }
.pbp-table { width: 100%; border-collapse: collapse; font-size: .86rem; }
.pbp-table th, .pbp-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.pbp-table th:first-child, .pbp-table td:first-child { text-align: left; }
.pbp-table th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.pbp-table tr.on td { background: var(--hl); }
.pbp-table td.ok { color: var(--good); font-weight: 700; }
.pbp-table td.bad { color: var(--pain); font-weight: 700; }
@media (max-width: 560px) { .pbp-chart text { font-size: 14px; } .pbp-table { font-size: .76rem; } }
`;
