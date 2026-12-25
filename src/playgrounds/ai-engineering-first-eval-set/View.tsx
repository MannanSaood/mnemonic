"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DEMOS, KINDS, REPEATS, SIZES, TRUE_A, TRUE_B, init, margin, step, sure, type Many, type Run } from "./model";

const pct = (p: number) => `${Math.round(p * 100)}%`;
const pct1 = (p: number) => `${(p * 100).toFixed(1)}%`;

function Interval({ name, passed, n, truth }: { name: string; passed: number; n: number; truth: number | null }) {
  const p = passed / n, m = margin(passed, n), at = (x: number) => `${Math.max(0, Math.min(1, (x - 0.5) / 0.5)) * 100}%`;
  return (
    <div className="aiev-iv">
      <span><b>{name}</b> {passed} of {n} = {pct(p)}</span>
      <div className="aiev-track" role="img" aria-label={`${name}: ${pct(p)}, likely between ${pct(p - m)} and ${pct(Math.min(1, p + m))}`}>
        <i className="range" style={{ left: at(p - m), right: `calc(100% - ${at(p + m)})` }} /><i className="dot" style={{ left: at(p) }} />{truth !== null && <i className="truth" style={{ left: at(truth) }} />}
      </div>
      <em>{pct(p - m)} to {pct(Math.min(1, p + m))}</em>
    </div>
  );
}

function Histogram({ m, n }: { m: Many; n: number }) {
  const W = 600, H = 130, LO = -0.22, HI = 0.34, BINS = 28;
  const w = (HI - LO) / BINS, bins = Array.from({ length: BINS }, () => 0);
  for (const d of m.diffs) bins[Math.max(0, Math.min(BINS - 1, Math.floor((d - LO) / w + 1e-9)))]++;
  const top = Math.max(...bins), x = (d: number) => 8 + ((d - LO) / (HI - LO)) * (W - 16);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="aiev-chart" role="img" aria-label={`${REPEATS} repeated comparisons with ${n} cases: the worse prompt won ${m.wrong} times and tied ${m.ties} times.`}>
      {bins.map((c, i) => <rect key={i} x={x(LO + i * w) + 0.5} y={100 - (c / top) * 90} width={x(LO + w) - x(LO) - 1} height={(c / top) * 90} className={LO + (i + 0.5) * w < 0 ? "bad" : "good"} />)}
      <line x1={x(0)} x2={x(0)} y1={4} y2={104} />
      <text x={x(0)} y={118} textAnchor="middle">equal</text><text x={8} y={118}>A looks better</text><text x={W - 8} y={118} textAnchor="end">B looks better</text>
    </svg>
  );
}

function Kinds({ r }: { r: Run }) {
  return (
    <div className="aiev-scroll"><table className="aiev-table">
      <thead><tr><th>Kind of case</th><th>Cases</th><th>A passes</th><th>B passes</th></tr></thead>
      <tbody>{KINDS.map((k, i) => { const x = r.kinds[i]; return <tr key={k.name}><td>{k.name}</td><td>{x.n}</td><td>{x.a}</td><td className={x.b < x.a ? "bad" : ""}>{x.b}</td></tr>; })}</tbody>
    </table></div>
  );
}

export default function EvalSetPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = s.run, m = s.many;
  return (
    <PgFrame title="Which prompt is better?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-card">
        <span className="label">Three questions somebody tried</span>
        <table className="aiev-table"><thead><tr><th>Question</th><th>Prompt A</th><th>Prompt B</th></tr></thead>
          <tbody>{DEMOS.map((d) => <tr key={d.q}><td>{d.q}</td><td>{d.a ? "✓ good" : "✗ bad"}</td><td className={d.b ? "" : "bad"}>{d.b ? "✓ good" : "✗ bad"}</td></tr>)}</tbody></table>
      </div>
      <PgPredict question="One of these two prompts is really better for this shop’s customers. Which one would you ship?" options={[{ value: "a", label: "Prompt A" }, { value: "b", label: "Prompt B" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={m !== null} answer="b"
        explain={`Prompt B. Over all customers it is right ${pct1(TRUE_B)} of the time and A ${pct1(TRUE_A)}. Three questions could not show that, and the poem pointed the wrong way.`} />
      <div className="pg-card">
        <span className="label">Run both on stored cases</span>
        <PgChoice<string> label="Number of cases" value={String(s.n)} onChange={(v) => dispatch({ type: "size", n: Number(v) })} options={SIZES.map((n) => ({ value: String(n), label: `${n.toLocaleString("en")} cases` }))} />
        <div className="pg-actions"><PgButton primary={!r} onClick={() => dispatch({ type: "run" })}>{r ? "Run on other cases" : `Run ${s.n} cases`}</PgButton></div>
        {r && (
          <>
            <Interval name="A" passed={r.a} n={r.n} truth={m ? TRUE_A : null} />
            <Interval name="B" passed={r.b} n={r.n} truth={m ? TRUE_B : null} />
            <p className="pg-note">The band is where the true rate probably lies (95%). The scale runs from 50% to 100%.{m ? " The thin line is the true rate, which you never get to see in real life." : ""}</p>
            <Kinds r={r} />
            <p className="pg-note">B repaired {r.fixed} cases and broke {r.broken}. {sure(r) ? "That is more than luck explains." : "A gap this small is often just luck."}</p>
          </>
        )}
      </div>
      {r && !m && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "repeat" })}>Repeat the whole comparison {REPEATS} times</PgButton></div>}
      {r && m && (
        <>
          <div className="pg-card">
            <span className="label">{REPEATS} teams, each with {s.n.toLocaleString("en")} cases of their own</span>
            <Histogram m={m} n={s.n} />
            <dl className="pg-stats">
              <div className={m.wrong > 0 ? "bad" : ""}><dt>A wins, wrongly</dt><dd>{m.wrong} of {REPEATS}</dd></div>
              <div><dt>Tie</dt><dd>{m.ties}</dd></div>
              <div><dt>B wins</dt><dd>{REPEATS - m.wrong - m.ties}</dd></div>
              <div><dt>Could be sure</dt><dd>{m.sureRight + m.sureWrong}</dd></div>
            </dl>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">What {s.n.toLocaleString("en")} cases can tell you</span>
            <p>Your run gave A {pct(r.a / r.n)} and B {pct(r.b / r.n)}. Of {REPEATS} teams with {s.n.toLocaleString("en")} cases each, {m.wrong + m.ties} did not see that B is better, and only {m.sureRight} could rule out luck.</p>
            <p className="pg-takeaway">{s.n >= 1000 ? "With this many cases a six-point gain is clear. Few teams start there, and they do not need to: large failures show up in 50." : "A small set finds big problems. It cannot tell two similar prompts apart, so do not ship because of a few points."}</p>
          </div>
        </>
      )}
      <p className="pg-note">A small simulation. The pass rates are made up, the cases are drawn at random in your browser, and no model is called.</p>
      <PgSources links={[
        { title: "an article on evaluations for agents", href: "https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents" },
        { title: "Adding Error Bars to Evals", href: "https://arxiv.org/abs/2411.00640" },
        { title: "Your AI product needs evals", href: "https://hamel.dev/blog/posts/evals/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aiev-table { border-collapse: collapse; width: 100%; font-size: .86rem; } .aiev-table th, .aiev-table td { text-align: left; border-bottom: 1px solid var(--line); padding: 4px 6px; } .aiev-table th { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); } .aiev-table .bad { color: var(--pain); }
.aiev-scroll { overflow-x: auto; }
.aiev-iv { display: grid; grid-template-columns: 150px minmax(0, 1fr) 96px; gap: 8px; align-items: center; font-size: .86rem; font-variant-numeric: tabular-nums; } .aiev-iv em { font-style: normal; color: var(--ink-2); }
.aiev-track { position: relative; height: 18px; background: var(--surface); border: 1px solid var(--line); }
.aiev-track .range { position: absolute; top: 4px; bottom: 4px; background: var(--hl); border: 1px solid var(--accent); } .aiev-track .dot { position: absolute; top: 1px; bottom: 1px; width: 4px; margin-left: -2px; background: var(--accent); } .aiev-track .truth { position: absolute; top: -3px; bottom: -3px; width: 1px; background: var(--ink); }
.aiev-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); } .aiev-chart .good { fill: var(--accent); } .aiev-chart .bad { fill: var(--pain); } .aiev-chart line { stroke: var(--ink); } .aiev-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
@media (max-width: 560px) { .aiev-iv { grid-template-columns: 1fr auto; } .aiev-track { grid-column: 1 / -1; grid-row: 2; } .aiev-chart text { font-size: 15px; } }
`;
