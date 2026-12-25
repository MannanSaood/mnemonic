"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, WORKERS, init, isRun, revealed, same, simulate, speedup, step, verdict, type End, type Guess, type Kind, type Merge, type Setting, type State, type Workers } from "./model";

const CSS = `
.cws-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.cws-row > div { display: grid; gap: 4px; justify-items: start; }
.cws-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; min-width: 0; }
.cws-chart svg { display: block; width: 100%; height: auto; }
.cws-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.cws-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--line); }
.cws-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.cws-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cws-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.cws-tab th, .cws-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.cws-tab th:first-child, .cws-tab td:first-child { text-align: left; }
.cws-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cws-tab tr.now td { background: var(--hl); }
.cws-tab small { display: block; color: var(--ink-2); }
`;
const FILL: Record<Kind, string> = { sort: "var(--accent)", merge: "var(--ink-2)", steal: "var(--pain)", idle: "transparent" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "15", label: "About 15 times" }, { value: "12", label: "About 12 times" }, { value: "4", label: "About 4 times" },
];
const MERGES: Record<Merge, string> = { whole: "one task each", split: "split too" };
const ENDS: Record<End, string> = { old: "the oldest", new: "the newest" };

function Chart({ s }: { s: Setting }) {
  const r = simulate(s), W = 600, H = s.workers > 4 ? 10 : 22, x = (t: number) => (t / r.time) * W;
  return (
    <div className="cws-chart">
      <span className="label">{s.workers} {s.workers === 1 ? "worker" : "workers"}, {r.time.toLocaleString("en-US")} ticks from left to right</span>
      <svg viewBox={`0 0 ${W} ${s.workers * H}`} role="img" aria-label={`Timeline of ${s.workers} workers, idle ${Math.round(r.idle * 100)} percent of the time`}>
        {Array.from({ length: s.workers }, (_, i) => <rect key={i} x={0} y={i * H + 1} width={W} height={H - 2} fill="none" stroke="var(--line)" strokeWidth={0.7} />)}
        {r.spans.filter((a) => a.kind !== "idle").map((a, i) => <rect key={i} x={x(a.from)} y={a.worker * H + 1} width={x(a.to - a.from)} height={H - 2} fill={FILL[a.kind]} />)}
      </svg>
      <div className="cws-key">
        <span><i style={{ background: FILL.sort }} />sorts</span><span><i style={{ background: FILL.merge }} />merges</span>
        <span><i style={{ background: FILL.steal }} />steals</span><span><i />idle</span>
      </div>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const whole = st.tried.find((t) => t.workers === 16 && t.merge === "whole")!, split = st.tried.find((t) => t.workers === 16 && t.merge === "split");
  const pair = (["old", "new"] as const).map((end) => st.tried.find((t) => t.workers === 4 && t.merge === "whole" && t.end === end));
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        16 workers were {speedup(whole).toFixed(1)} times as fast as one, with a longest chain of {simulate(whole).span} ticks.
        {split && <> With split merges the chain was {simulate(split).span} ticks, and they were {speedup(split).toFixed(1)} times as fast.</>}
        {pair[0] && pair[1] && <> Four thieves that took the oldest task stole {simulate(pair[0]).steals} times, and {simulate(pair[1]).steals} times when they took the newest.</>}
      </p>
      <p className="pg-takeaway">Stealing spreads the work without a plan, and the oldest task is the best one to steal. What it cannot shorten is the longest chain, so split the long step at the end.</p>
      {!split ? <p className="muted">Next: split the merges too.</p> : !(pair[0] && pair[1]) && <p className="muted">Next: 4 workers and whole merges, once for each end.</p>}
    </div>
  );
}

export default function WorkStealing() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), v = verdict(st);
  return (
    <PgFrame title="Who steals what?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Workers sort a million records. Each one splits its part in half, puts one half aside and goes on with the other. An idle worker steals what somebody has put aside. <b>Run it, and find what keeps the workers waiting.</b></p>
      <PgPredict<Guess>
        question="16 workers. Two sorted halves are merged by one worker. How much faster than a single worker will they be?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="The last merge goes over all records, and one worker does it alone. The two before that go over half each. While they run, there is nothing to steal."
      />
      <div className="cws-row">
        <div><span className="label">Workers</span>
          <PgChoice<string> label="Workers" value={String(st.workers)} onChange={(w) => dispatch({ type: "workers", workers: Number(w) as Workers })} options={WORKERS.map((w) => ({ value: String(w), label: String(w) }))} /></div>
        <div><span className="label">Merges are</span>
          <PgChoice<Merge> label="Merges are" value={st.merge} onChange={(merge) => dispatch({ type: "merge", merge })} options={(["whole", "split"] as const).map((m) => ({ value: m, label: MERGES[m] }))} /></div>
        <div><span className="label">A thief takes</span>
          <PgChoice<End> label="A thief takes" value={st.end} onChange={(end) => dispatch({ type: "end", end })} options={(["old", "new"] as const).map((e) => ({ value: e, label: ENDS[e] }))} /></div>
      </div>
      <div className="pg-actions"><PgButton primary disabled={done} onClick={() => dispatch({ type: "run" })}>Sort a million records</PgButton></div>
      {done && <Chart s={st} />}
      {done && <p className={"cws-say" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.tried.length > 1 && (
        <table className="cws-tab">
          <thead><tr><th scope="col">Your runs</th><th scope="col">Ticks</th><th scope="col">Faster than one</th><th scope="col">Thefts</th></tr></thead>
          <tbody>{st.tried.map((t) => { const r = simulate(t); return (
            <tr key={`${t.workers}${t.merge}${t.end}`} className={same(t, st) ? "now" : ""}>
              <td>{t.workers} {t.workers === 1 ? "worker" : "workers"}<small>merges {MERGES[t.merge]}, steal {ENDS[t.end]}</small></td><td>{r.time.toLocaleString("en-US")}</td><td>{speedup(t).toFixed(1)}x</td><td>{r.steals}<small>{r.steals ? `${r.loot},000 records` : ""}</small></td></tr>
          ); })}</tbody>
        </table>
      )}
      <Result st={st} />
      <p className="pg-note">A model. One tick goes over 4,000 records once, a theft takes two ticks, and memory is never the limit.</p>
      <PgSources links={[
        { title: "Rayon: data parallelism in Rust", href: "https://smallcultfollowing.com/babysteps/blog/2015/12/18/rayon-data-parallelism-in-rust/" },
      ]} />
    </PgFrame>
  );
}
