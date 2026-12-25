"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  B_MAX, B_MIN, CHALLENGES, IDS, ORDERS, at, attempt, counts, gap, init, key, mistakes, refunds, same, step,
  type Id, type Rule, type State,
} from "./model";

const RULES: { value: Rule; label: string }[] = [
  { value: "window", label: "Within 5 s of each other" },
  { value: "slot", label: "Same 5 s slot" },
  { value: "chain", label: "Linked by a chain" },
  { value: "attempt", label: "Same attempt id" },
];
const PAIRS = IDS.flatMap((x, i) => IDS.slice(i + 1).map((y) => [x, y] as const));
const list = (ids: readonly Id[]) => ids.length < 2 ? ids.join("") : `${ids.slice(0, -1).join(", ")} and ${ids[ids.length - 1]}`;
const plural = (n: number) => `${n} refund${n === 1 ? "" : "s"}`;

const W = 320, X = (t: number) => 18 + (t / 20) * (W - 36), Y = 78;

function Timeline({ st }: { st: State }) {
  const out = refunds(st.order, st);
  const pairs = PAIRS.filter(([x, y]) => same(x, y, st));
  return (
    <svg className="msr-line" viewBox={`0 0 ${W} 112`} role="img" aria-label={`Charges at ${IDS.map((i) => `${i} ${at(i, st)} seconds`).join(", ")}. Called the same: ${pairs.map((p) => p.join(" and ")).join("; ") || "none"}.`}>
      {st.rule === "slot" && [0, 5, 10, 15, 20].map((t) => <line key={t} className="msr-slot" x1={X(t)} x2={X(t)} y1={18} y2={Y + 14} />)}
      <line className="msr-axis" x1={X(0)} x2={X(20)} y1={Y} y2={Y} />
      {pairs.map(([x, y]) => {
        const a = X(at(x, st)), b = X(at(y, st)), h = 14 + Math.min(44, Math.abs(b - a) * 0.5);
        return <path key={x + y} className="msr-same" d={`M ${a} ${Y - 10} Q ${(a + b) / 2} ${Y - 10 - h} ${b} ${Y - 10}`} />;
      })}
      {IDS.map((id) => (
        <g key={id} className={"msr-dot" + (out.includes(id) ? " out" : st.order.includes(id) ? " kept" : "")}>
          <rect x={X(at(id, st)) - 9} y={Y - 9} width="18" height="18" /><text x={X(at(id, st))} y={Y + 4}>{id}</text>
          <text className="msr-t" x={X(at(id, st))} y={Y + 24}>{at(id, st)} s</text>
        </g>
      ))}
    </svg>
  );
}

function verdict(st: State): string {
  const c = counts(st), m = mistakes(st), g = gap(st);
  if (c.min !== c.max) return `${g![0]} matches ${g![1]}, and ${g![1]} matches ${g![2]}, but ${g![0]} does not match ${g![2]}. The rule links pairs without forming groups, so whichever charge comes first decides. A database that returns the rows in another order changes how much money goes back.`;
  if (st.rule === "attempt" && m.merged.length) return "C and D have nothing in common except a missing id. An empty key is still a key, and equal keys mean one group. Give a record without an id a key of its own.";
  if (st.rule === "slot" && m.merged.length) return "The groups are the same every time, and they are wrong. A slot border now runs between A and B, and B shares a slot with C. A fixed grid is an equivalence relation that knows nothing about purchases.";
  if (st.rule === "slot" && m.split.length) return "The groups are the same every time, and they are wrong. The slot border runs between A and B, so the duplicate is not refunded. A fixed grid is an equivalence relation that knows nothing about purchases.";
  if (st.rule === "chain" && m.merged.length) return "Following the links makes real groups, so the order no longer changes the number. The group stretches as far as the chain does, and here it includes C, which the customer meant to buy.";
  if (st.rule === "slot" || st.rule === "chain") return "The groups are the same in every order, and with these times they happen to be right. Move B or C a little and they are not. The rule asks about time, and the question is about purchases.";
  if (st.rule === "window") return `With these times the rule links only pairs, so every order gives the same number of refunds. ${m.merged.length ? "It is still a rule about closeness, and here it calls B and C the same purchase." : "Move B to 3 seconds and that ends."}`;
  return "Equal keys are reflexive, symmetric and transitive for free, so the groups cannot depend on the order. The key also names the thing you mean: one attempt to pay.";
}

export default function RelationsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const out = refunds(st.order, st), full = st.order.length === IDS.length, c = counts(st), g = gap(st), m = mistakes(st);
  const twos = ORDERS.filter((o) => refunds(o, st).length === c.max).length;
  return (
    <PgFrame title="Which charges are the same?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A job refunds duplicate charges. Two charges count as the same when they are within 5 seconds of each other. One card has charges at 0, 4, 8 and 20 seconds. The job keeps the first of each group and refunds the rest. How many does it refund?"
        options={[{ value: "one", label: "Always 1" }, { value: "two", label: "Always 2" }, { value: "depends", label: "It depends on the order they arrive" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="depends"
        explain={<>If A comes first, B is refunded and C stays, because C is 8 seconds from A. If B comes first, A and C are both within 5 seconds of it, and both are refunded.</>}
      />

      <div className="pg-card">
        <span className="label">Feed the charges to the job. An arc means “the same”</span>
        <Timeline st={st} />
        <div className="msr-row">
          {IDS.map((id) => <PgButton key={id} disabled={st.order.includes(id)} onClick={() => dispatch({ type: "feed", id })}>Charge {id}</PgButton>)}
          <PgButton disabled={st.order.length === 0} onClick={() => dispatch({ type: "clear" })}>Clear</PgButton>
        </div>
        <div className="msr-row">
          <PgButton primary onClick={() => dispatch({ type: "order", value: ["A", "B", "C", "D"] })}>All, A first</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "order", value: ["B", "A", "C", "D"] })}>All, B first</PgButton>
        </div>
        <p className="msr-out" aria-live="polite">{st.order.length === 0 ? "Nothing has arrived yet." : <>Arrived: {st.order.join(", ")}. Refunded: <b>{out.length ? list(out) : "none so far"}</b>.{full ? ` ${plural(out.length)}.` : ""}</>}</p>
      </div>

      <div className="msr-controls">
        <div><span className="label">Two charges are the same when</span>
          <PgChoice<Rule> label="Two charges are the same when" value={st.rule} onChange={(value) => dispatch({ type: "rule", value })} options={RULES} /></div>
        <label className="msr-range"><span className="label">Charge B at {st.b} s</span>
          <input type="range" min={B_MIN} max={B_MAX} step={1} value={st.b} aria-valuetext={`${st.b} seconds`} onChange={(e) => dispatch({ type: "b", value: Number(e.target.value) })} /></label>
        <div><span className="label">Attempt ids</span>
          <div className="msr-row">
            <button className="pg-btn" aria-pressed={st.missing} onClick={() => dispatch({ type: "missing" })}>{st.missing ? "■" : "□"} C and D have none</button>
            <button className="pg-btn" aria-pressed={st.own} onClick={() => dispatch({ type: "own" })}>{st.own ? "■" : "□"} No id: own group</button>
          </div></div>
      </div>

      <div className="pg-card">
        <span className="label">Is the rule fit for grouping?</span>
        <table className="msr-table">
          <tbody>
            <tr><th scope="row">All 24 orders</th><td><span className="msr-orders" aria-hidden="true">{ORDERS.map((o) => <i key={o.join("")} className={c.min !== c.max && refunds(o, st).length === c.max ? "hi" : ""} />)}</span> {c.min === c.max ? `always ${plural(c.min)}` : `${plural(c.min)} in ${ORDERS.length - twos}, ${plural(c.max)} in ${twos}`}</td></tr>
            <tr><th scope="row">Transitive</th><td className={g ? "bad" : "ok"}>{g ? `No: ${g[0]} = ${g[1]}, ${g[1]} = ${g[2]}, ${g[0]} ≠ ${g[2]}` : "Yes, on these charges"}</td></tr>
            <tr><th scope="row">Key of each charge</th><td>{key("A", st) === null ? "none, the rule only compares pairs" : IDS.map((id) => <span key={id} className="msr-k">{id}: {key(id, st)}</span>)}</td></tr>
            <tr><th scope="row">Merges two purchases</th><td className={m.merged.length ? "bad" : "ok"}>{m.merged.length ? m.merged.map((p) => p.join(" with ")).join(", ") : "No"}</td></tr>
            <tr><th scope="row">Splits one purchase</th><td className={m.split.length ? "bad" : "ok"}>{m.split.length ? m.split.map((p) => p.join(" from ")).join(", ") : "No"}</td></tr>
          </tbody>
        </table>
        <p className="msr-note">A and B are one click that was sent twice, with one attempt id. C and D are separate purchases{attempt("C", st) === "" ? " from an old app that sends no id" : ""}.</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your rule</span>
        <p>“{RULES.find((r) => r.value === st.rule)!.label}” makes {c.min === c.max ? <b>{plural(c.min)} in every order</b> : <b>{c.min} or {plural(c.max)}, by order of arrival</b>}. One is right.</p>
        <p className="pg-takeaway">{verdict(st)}</p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((x) => st.done[x.id]).length} of {CHALLENGES.length}</span>
        <ul className="msr-list">
          {CHALLENGES.map((x) => <li key={x.id} className={st.done[x.id] ? "got" : ""}><span aria-hidden="true">{st.done[x.id] ? "■" : "□"}</span> {x.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Cornell CS 2800 on equivalence relations", href: "https://www.cs.cornell.edu/courses/cs2800/2017sp/lectures/lec07-equivalence.html" },
        { title: "the equivalence relation lab of IIIT Hyderabad", href: "https://dm1-iiith.vlabs.ac.in/exp/equivalence-relation/procedure.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.msr-line { width: 100%; max-width: 560px; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.msr-axis { stroke: var(--line); stroke-width: 2; } .msr-slot { stroke: var(--ink-2); stroke-dasharray: 3 3; }
.msr-same { fill: none; stroke: var(--accent); stroke-width: 2; }
.msr-dot rect { fill: var(--bg); stroke: var(--ink-2); stroke-width: 1.5; } .msr-dot text { font-family: var(--f-code); font-size: 11px; text-anchor: middle; fill: var(--ink); }
.msr-dot .msr-t { font-size: 9px; fill: var(--ink-2); }
.msr-dot.kept rect { stroke: var(--good); stroke-width: 2.5; } .msr-dot.out rect { stroke: var(--pain); stroke-width: 2.5; stroke-dasharray: 4 2; fill: var(--pain-bg); }
.msr-row { display: flex; flex-wrap: wrap; gap: 6px; }
.msr-out, .msr-note { margin: 0; } .msr-note { font-size: .82rem; color: var(--ink-2); }
.msr-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px 14px; }
.msr-controls > div, .msr-range { display: grid; gap: 4px; align-content: start; }
.msr-range input { width: 100%; accent-color: var(--accent); }
.msr-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.msr-table th, .msr-table td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; vertical-align: top; }
.msr-table th { font-weight: 400; color: var(--ink-2); width: 34%; }
.msr-table td.bad { color: var(--pain); } .msr-table td.ok { color: var(--good); }
.msr-orders { display: inline-grid; grid-template-columns: repeat(12, 8px); gap: 2px; vertical-align: middle; margin-right: 6px; }
.msr-orders i { width: 8px; height: 8px; background: var(--accent); } .msr-orders i.hi { background: var(--pain); }
.msr-k { display: inline-block; margin-right: 10px; font-family: var(--f-code); font-size: .76rem; }
.msr-list { list-style: none; padding-left: 0 !important; }
.msr-list li.got { color: var(--good); }
`;
