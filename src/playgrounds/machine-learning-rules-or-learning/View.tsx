"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BLOCK, DO_NOTHING, LATER, MISS, SIGNS, SIZES, badIn, cost, euro, init, learnedCost, rule, step, type Cost, type Mode } from "./model";

export default function RulesOrLearning() {
  const { state: s, dispatch } = useModel(step, init);
  const mine = s.picked ? cost(rule(s.picked, s.mode)) : null;
  const names = SIGNS.filter((_, i) => s.picked & (1 << i)).map((x) => x.label);
  const learned = s.seen.filter((n) => n > 0).sort((a, b) => a - b).map((n) => ({ n, c: learnedCost(n)! }));
  const rows: { key: string; label: string; c: Cost; tone: string }[] = [
    { key: "none", label: "Do nothing", c: DO_NOTHING, tone: "" },
    ...(mine ? [{ key: "rule", label: "Your rule", c: mine, tone: "rule" }] : []),
    ...learned.map(({ n, c }) => ({ key: `m${n}`, label: `Model, ${n.toLocaleString("en-US")} answers`, c, tone: "model" })),
  ];
  const max = Math.max(...rows.map((r) => r.c.euros));
  const best = rows.reduce((a, b) => (b.c.euros < a.c.euros ? b : a));
  const small = learned.find((x) => x.n === 50), large = learned.find((x) => x.n === 50_000);
  return (
    <PgFrame title="Write the rule, or learn it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You have 50 old orders with a known answer: false or good. A model learns from them. How does it do against a rule with two conditions?"
        options={[{ value: "model", label: "The model wins" }, { value: "rule", label: "The rule wins" }, { value: "same", label: "About equal" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.seen.includes(50) && !!mine} answer="rule"
        explain={`Among 50 orders only ${badIn(50)} is false. Nobody can learn a pattern from that. You knew the pattern already and wrote it down.`} />

      <div className="pg-req">
        <span className="label">1 · Write your rule: block an order that has</span>
        <div className="mlrl-signs" role="group" aria-label="Signs in your rule">
          {SIGNS.map((x, i) => {
            const on = !!(s.picked & (1 << i));
            return <button key={x.id} className="pg-btn" aria-pressed={on} onClick={() => dispatch({ type: "sign", i })}>{on ? "● " : "○ "}{x.label}</button>;
          })}
        </div>
        <PgChoice<Mode> label="How the signs combine" value={s.mode} options={[{ value: "all", label: "all of these" }, { value: "any", label: "any of these" }]} onChange={(value) => dispatch({ type: "mode", value })} />
      </div>

      <div className="pg-req">
        <span className="label">2 · Let a model learn from orders with known answers</span>
        <div className="pg-actions" role="group" aria-label="Known answers">
          {SIZES.map((n) => <button key={n} className="pg-btn" aria-pressed={s.size === n} onClick={() => dispatch({ type: "learn", n })}>{s.size === n ? "● " : ""}{n.toLocaleString("en-US")}</button>)}
        </div>
        {s.size === 0 && <p>No known answers, so there is nothing to learn from. Your rule works today, and its log collects the answers.</p>}
        {s.size !== null && s.size > 0 && <p>{s.size.toLocaleString("en-US")} orders, {badIn(s.size).toLocaleString("en-US")} of them false. The model counts how each of the 64 combinations of signs turned out.</p>}
      </div>

      <div className="pg-req">
        <span className="label">Cost on the next {LATER.toLocaleString("en-US")} orders · missed {euro(MISS)}, wrongly blocked {euro(BLOCK)}</span>
        <ul className="mlrl-bars" aria-live="polite">
          {rows.map((r) => (
            <li key={r.key} className={r.tone + (r === best ? " best" : "")}>
              <span>{r.label}</span><b>{euro(r.c.euros)}</b>
              <i style={{ width: `${(r.c.euros / max) * 100}%` }} aria-hidden="true" />
              <small>{r.c.missed} missed, {r.c.blocked.toLocaleString("en-US")} wrongly blocked</small>
            </li>
          ))}
        </ul>
      </div>

      {mine && learned.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your comparison</span>
          <p>Your rule ({names.join(s.mode === "all" ? " and " : " or ")}) costs {euro(mine.euros)}.
            {small && <> The model with 50 answers costs {euro(small.c.euros)}.</>}
            {large && <> With 50,000 answers it costs {euro(large.c.euros)}{large.c.euros < mine.euros ? `, which is ${euro(mine.euros - large.c.euros)} less than your rule` : ""}.</>}</p>
          <p className="pg-takeaway">Start with the rule you can write. Let a model take over when you have many known answers and it beats the rule on new orders.</p>
        </div>
      )}
      <PgSources links={[{ title: "Rules of Machine Learning", href: "https://developers.google.com/machine-learning/guides/rules-of-ml" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlrl-signs { display: flex; flex-wrap: wrap; gap: 6px; }
.mlrl-signs .pg-btn[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
.mlrl-bars { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 8px; }
.mlrl-bars li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; font-size: .9rem; }
.mlrl-bars b { font-family: var(--f-code); font-variant-numeric: tabular-nums; }
.mlrl-bars i { grid-column: 1 / -1; height: 8px; background: var(--ink-2); transition: width .3s var(--ease); }
.mlrl-bars li.rule i { background: var(--accent); }
.mlrl-bars li.model i { background: var(--pain); }
.mlrl-bars li.best b { color: var(--good); }
.mlrl-bars li.best b::after { content: " cheapest"; font-size: .7rem; }
.mlrl-bars small { grid-column: 1 / -1; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .mlrl-bars i { transition: none; } }
`;
