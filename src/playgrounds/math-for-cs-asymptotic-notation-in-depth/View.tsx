"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CLAIMS, PROBES, RTTS, SIZES, crossover, init, judge, nanos, step, steps, winner,
  type Batch, type ClaimId, type Method, type State,
} from "./model";

const num = (n: number) => Math.round(n).toLocaleString("en");
function big(n: number): string {
  for (const [size, name] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"]] as const)
    if (n >= size) return `${Number((n / size).toPrecision(3))} ${name}`;
  return num(n);
}
function time(ns: number): string {
  if (ns < 1e3) return `${Math.round(ns)} ns`;
  if (ns < 1e6) return `${Number((ns / 1e3).toPrecision(2))} µs`;
  if (ns < 1e9) return `${Number((ns / 1e6).toPrecision(3))} ms`;
  if (ns < 120e9) return `${Number((ns / 1e9).toPrecision(2))} s`;
  return `${num(ns / 60e9)} min`;
}
function ratio(r: number): string {
  if (r >= 100) return num(r);
  return r >= 0.001 ? String(Number(r.toPrecision(2))) : r.toFixed(7).replace(/0+$/, "");
}
const NAMES: Record<Method, { name: string; label: string; unit: string }> = {
  loop: { name: "Loop over kept ids", label: "O(n²)", unit: "comparisons" },
  redis: { name: "One Redis call per id", label: "O(n)", unit: "round trips" },
  set: { name: "Set in this process", label: "O(n)", unit: "inserts" },
};
const METHODS: Method[] = ["loop", "redis", "set"];

const W = 320, H = 190, L = 34, B = 20, X = (n: number) => L + ((Math.log10(n) - 1) / 5) * (W - L - 8);
const Y = (ns: number) => H - B - ((Math.log10(Math.max(ns, 10)) - 1) / 12) * (H - B - 8);

function Chart({ st }: { st: State }) {
  const n = SIZES[st.size];
  return (
    <svg className="mas-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Time against batch size for three methods. At ${num(n)} ids: ${METHODS.map((m) => `${NAMES[m].name} ${time(nanos(m, n, st.batch, st.rtt))}`).join(", ")}.`}>
      {[[1e3, "1 µs"], [1e6, "1 ms"], [1e9, "1 s"], [1e12, "17 min"]].map(([v, t]) => (
        <g key={t}><line className="mas-grid" x1={L} x2={W - 8} y1={Y(v as number)} y2={Y(v as number)} /><text x={L - 3} y={Y(v as number) + 3} textAnchor="end">{t}</text></g>
      ))}
      {[10, 1000, 100_000, 1_000_000].map((v) => <text key={v} x={X(v)} y={H - 6} textAnchor={v === 1_000_000 ? "end" : "middle"}>{num(v)}</text>)}
      <line className="mas-now" x1={X(n)} x2={X(n)} y1={4} y2={H - B} />
      {METHODS.map((m) => <polyline key={m} className={`mas-${m}`} points={SIZES.map((v) => `${X(v)},${Y(nanos(m, v, st.batch, st.rtt))}`).join(" ")} />)}
      {METHODS.map((m) => <circle key={m} className={`mas-${m}`} cx={X(n)} cy={Y(nanos(m, n, st.batch, st.rtt))} r="3.5" />)}
    </svg>
  );
}

export default function AsymptoticsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const n = SIZES[st.size], cost = (m: Method) => nanos(m, n, st.batch, st.rtt), w = winner(st);
  const slow = w === "loop" ? cost("redis") : cost("loop"), fast = Math.min(cost("loop"), cost("redis")), times = slow / fast;
  const claim = CLAIMS.find((c) => c.id === st.claim)!, j = judge(st.claim, st.batch);
  return (
    <PgFrame title="What the label leaves out" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A webhook drops repeated event ids from each batch. The old code compares every id with those already kept, O(n²). The new code asks Redis once per id, O(n). A batch has 500 ids. Which is faster?"
        options={[{ value: "linear", label: "The O(n) one" }, { value: "quadratic", label: "The O(n²) one" }, { value: "same", label: "About the same" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="quadratic"
        explain={<>500 ids need 124,750 comparisons, about 1.2 ms. They also need 500 round trips, about 250 ms. Both labels are correct, and neither says what one step costs.</>}
      />
      {!st.revealed && <div><PgButton primary onClick={() => dispatch({ type: "size", value: SIZES.indexOf(500) })}>Run a batch of 500</PgButton></div>}

      <div className="pg-card">
        <span className="label">Time for one batch. Each line up is 1,000 times longer</span>
        <Chart st={st} />
        <ul className="mas-key">
          {METHODS.map((m) => (
            <li key={m}><i className={`mas-${m}`} aria-hidden="true" /><span>{NAMES[m].name}<small>{big(steps(m, n, st.batch))} {NAMES[m].unit}</small></span><b>{time(cost(m))}</b></li>
          ))}
        </ul>
        <div className="mas-controls">
          <label className="mas-range"><span className="label">{num(n)} ids in the batch</span>
            <input type="range" min={0} max={SIZES.length - 1} step={1} value={st.size} aria-valuetext={`${num(n)} ids`} onChange={(e) => dispatch({ type: "size", value: Number(e.target.value) })} /></label>
          <div><span className="label">One round trip takes</span>
            <PgChoice<string> label="One round trip takes" value={String(st.rtt)} onChange={(v) => dispatch({ type: "rtt", value: Number(v) as State["rtt"] })} options={RTTS.map((r) => ({ value: String(r), label: `${r} ms` }))} /></div>
          <div><span className="label">The ids in a batch</span>
            <PgChoice<Batch> label="The ids in a batch" value={st.batch} onChange={(value) => dispatch({ type: "batch", value })} options={[{ value: "distinct", label: "All different" }, { value: "same", label: "All the same" }]} /></div>
        </div>
        <p className="mas-note">Assumed prices: 10 ns per comparison, 100 ns per insert into a set. Your own machine will differ.</p>
      </div>

      <div className="pg-card">
        <span className="label">What may you say about the loop on such batches?</span>
        <PgChoice<ClaimId> label="Claim about the loop" value={st.claim} onChange={(value) => dispatch({ type: "claim", value })} options={CLAIMS.map((c) => ({ value: c.id, label: `It is ${c.label}` }))} />
        <table className="mas-table">
          <thead><tr><th scope="col">ids</th>{PROBES.map((p) => <th scope="col" key={p}>{num(p)}</th>)}</tr></thead>
          <tbody><tr><th scope="row">comparisons ÷ {claim.label.slice(2, -1)}</th>{j.ratios.map((r, i) => <td key={i}>{ratio(r)}</td>)}</tr></tbody>
        </table>
        <p className={"mas-verdict " + (j.holds ? "ok" : "bad")} aria-live="polite">
          <b>{j.holds ? "True. " : "False. "}</b>
          {j.trend === "climbs" ? "The ratio keeps climbing, so no constant can hold it down."
            : j.trend === "level" ? `The ratio settles, so the loop grows exactly like ${claim.label.slice(2, -1)}.${claim.kind === "O" ? " O claims only the upper side of that. Θ would claim both." : ""}`
            : claim.kind === "O" ? "The ratio falls towards zero. The bound is far above the real cost, and O allows that."
            : "The ratio falls towards zero. Θ also needs a lower bound, and there is none."}
        </p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">At your size</span>
        <p>With {num(n)} ids, the {w === "loop" ? "loop in memory" : "Redis version"} is <b>{times < 1.05 ? "level with the other" : `${times >= 10 ? num(times) : Number(times.toPrecision(2))} times faster`}</b>{times < 1.05 ? "" : ` (${time(fast)} against ${time(slow)})`}.</p>
        <p className="pg-takeaway">
          {st.batch === "same"
            ? <>When all ids are the same, the loop makes one comparison per id. It is still correct to call it O(n²), and it is as fast as a linear method. An upper bound alone does not say that code is slow.</>
            : <>At {st.rtt} ms per round trip the two are level at about {num(crossover(st.rtt) - 1)} ids. The labels tell you that such a point exists. Only the price of a step tells you where, so compare at the size you have.</>}
        </p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mas-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[{ title: "Sam Rose's Big O", href: "https://samwho.dev/big-o/" }]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mas-chart { width: 100%; max-width: 560px; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.mas-chart text { font-family: var(--f-code); font-size: 8px; fill: var(--ink-2); }
.mas-grid { stroke: var(--grid); } .mas-now { stroke: var(--ink-2); stroke-dasharray: 3 3; }
.mas-chart polyline { fill: none; stroke-width: 2; }
.mas-chart polyline.mas-loop { stroke: var(--accent); } .mas-chart polyline.mas-redis { stroke: var(--pain); stroke-dasharray: 6 3; } .mas-chart polyline.mas-set { stroke: var(--ink-2); stroke-dasharray: 2 2; }
.mas-chart circle.mas-loop { fill: var(--accent); } .mas-chart circle.mas-redis { fill: var(--pain); } .mas-chart circle.mas-set { fill: var(--ink-2); }
.mas-key { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 4px; font-size: .86rem; max-width: 560px; }
.mas-key li { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 8px; align-items: center; margin: 0; }
.mas-key small { display: block; color: var(--ink-2); font-size: .76rem; }
.mas-key b { font-family: var(--f-code); font-variant-numeric: tabular-nums; }
.mas-key i { height: 0; border-top: 3px solid; }
.mas-key i.mas-loop { border-color: var(--accent); } .mas-key i.mas-redis { border-color: var(--pain); border-top-style: dashed; } .mas-key i.mas-set { border-color: var(--ink-2); border-top-style: dotted; }
.mas-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px 14px; }
.mas-controls > div, .mas-range { display: grid; gap: 4px; align-content: start; }
.mas-range input { width: 100%; accent-color: var(--accent); }
.mas-note { margin: 0; font-size: .8rem; color: var(--ink-2); }
.mas-table { width: 100%; max-width: 560px; border-collapse: collapse; font-family: var(--f-code); font-size: .72rem; font-variant-numeric: tabular-nums; }
.mas-table th, .mas-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: right; }
.mas-table tr > :first-child { text-align: left; }
.mas-verdict { margin: 0; border-left: 3px solid var(--good); padding-left: 10px; }
.mas-verdict.bad { border-color: var(--pain); }
.mas-list { list-style: none; padding-left: 0 !important; }
.mas-list li.got { color: var(--good); }
`;
