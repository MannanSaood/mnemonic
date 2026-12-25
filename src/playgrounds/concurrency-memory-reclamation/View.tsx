"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, READERS, RULES, SIZE, STUCK_FROM, TICKS, has, init, isRun, revealed, same, simulate, step, type Guess, type Rule, type Setting, type State } from "./model";

const CSS = `
.cmr-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.cmr-row > div { display: grid; gap: 4px; justify-items: start; }
.cmr-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 4px; min-width: 0; }
.cmr-chart svg { display: block; width: 100%; height: auto; }
.cmr-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.cmr-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.cmr-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cmr-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.cmr-tab th, .cmr-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.cmr-tab th:first-child, .cmr-tab td:first-child { text-align: left; }
.cmr-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cmr-tab tr.now td { background: var(--hl); }
.cmr-tab td.no { color: var(--pain); font-weight: 600; }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "one", label: "One, the index it reads" }, { value: "few", label: "About 4, as before" }, { value: "all", label: "All since it began" },
];
const NAMES: Record<Rule, string> = { now: "at once", hazard: "hazard pointers", epoch: "epochs" };
const mb = (n: number) => `${(n * SIZE).toLocaleString("en-US")} MB`;

function say(s: Setting): { good: boolean; text: string } {
  const r = simulate(s);
  if (r.crashes) return { good: false, text: `${r.crashes} searches read an index after it was freed. No memory was wasted, and the service crashed.` };
  if (r.peak > 10) return { good: false, text: `No crash, but ${r.peak} old indexes had to stay, ${mb(r.peak)}. The stuck search began at tick ${STUCK_FROM} and may hold any of them, as far as the epochs can tell.` };
  return { good: true, text: `No crash, and never more than ${r.peak} old indexes in memory, ${mb(r.peak)}.${s.stuck ? ` The stuck search has noted index ${r.stuckOn}, so only that one has to stay for it.` : ""}` };
}

function Chart({ s }: { s: Setting }) {
  const r = simulate(s), W = 600, H = 130, top = 50, x = (t: number) => 28 + (t / TICKS) * (W - 32), y = (n: number) => H - 18 - (n / top) * (H - 28);
  return (
    <div className="cmr-chart">
      <span className="label">Old indexes in memory, over time</span>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Old indexes in memory. The most at one time is ${r.peak}.`}>
        {[0, 25, 50].map((n) => <g key={n}><line x1={28} x2={W - 4} y1={y(n)} y2={y(n)} stroke="var(--line)" /><text x={22} y={y(n) + 4} textAnchor="end">{n}</text></g>)}
        {r.kept.map((n, t) => n > 0 && <rect key={t} x={x(t)} y={y(n)} width={(W - 32) / TICKS} height={y(0) - y(n)} fill={r.peak > 10 ? "var(--pain)" : "var(--accent)"} />)}
        {s.stuck && <><line x1={x(STUCK_FROM)} x2={x(STUCK_FROM)} y1={6} y2={y(0)} stroke="var(--ink-2)" strokeDasharray="3 3" /><text x={x(STUCK_FROM) + 5} y={16}>one search hangs</text></>}
        <text x={W - 4} y={H - 4} textAnchor="end">{TICKS} ticks</text>
      </svg>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const now = st.tried.find((t) => t.rule === "now"), epoch = simulate({ rule: "epoch", stuck: true }), hazard = has(st, { rule: "hazard", stuck: true }) ? simulate({ rule: "hazard", stuck: true }) : null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        One stuck search made the epochs keep {epoch.peak} of {epoch.replaced} old indexes, {mb(epoch.peak)}.
        {hazard && <> With hazard pointers there were {hazard.peak} at most.</>}
        {now && <> Freeing at once kept nothing and broke {simulate(now).crashes} searches.</>}
      </p>
      <p className="pg-takeaway">Take it out first, and free it when nobody can still hold it. Epochs make reads cheap, and one stuck reader keeps everything. Hazard pointers cost more per object, and one stuck reader keeps one.</p>
      {!hazard ? <p className="muted">Next: the same stuck search with hazard pointers.</p> : !now && <p className="muted">Next: free at once, and count the broken searches.</p>}
    </div>
  );
}

export default function MemoryReclamation() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), v = say(st);
  return (
    <PgFrame title="When may I free it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">{READERS} searches read the current index without a lock. Every two ticks a new index takes its place, and each old one holds {SIZE} MB. <b>Choose when old ones are freed.</b></p>
      <PgPredict<Guess>
        question="With epochs, one search hangs early on and never finishes. How many old indexes have to stay in memory because of it?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="Epochs only know when a search began, and not what it reads. So nothing that was replaced after that moment can be freed."
      />
      <div className="cmr-row">
        <div><span className="label">Free old ones</span>
          <PgChoice<Rule> label="Free old ones" value={st.rule} onChange={(rule) => dispatch({ type: "rule", rule })} options={RULES.map((r) => ({ value: r, label: NAMES[r] }))} /></div>
        <div><span className="label">Searches</span>
          <PgChoice<string> label="Searches" value={st.stuck ? "stuck" : "fine"} onChange={(s) => dispatch({ type: "stuck", stuck: s === "stuck" })} options={[{ value: "fine", label: "all finish" }, { value: "stuck", label: "one hangs" }]} /></div>
      </div>
      <div className="pg-actions"><PgButton primary disabled={done} onClick={() => dispatch({ type: "run" })}>Run {TICKS} ticks</PgButton></div>
      {done && <Chart s={st} />}
      {done && <p className={"cmr-say" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.tried.length > 1 && (
        <table className="cmr-tab">
          <thead><tr><th scope="col">Your runs</th><th scope="col">Broken searches</th><th scope="col">Most old indexes</th></tr></thead>
          <tbody>{st.tried.map((t) => { const r = simulate(t); return (
            <tr key={`${t.rule}${t.stuck}`} className={same(t, st) ? "now" : ""}><td>{NAMES[t.rule]}{t.stuck ? ", one hangs" : ""}</td><td className={r.crashes ? "no" : ""}>{r.crashes}</td><td className={r.peak > 10 ? "no" : ""}>{r.peak}</td></tr>
          ); })}</tbody>
        </table>
      )}
      <Result st={st} />
      <p className="pg-note">A model. A search takes 3 to 7 ticks and uses one index. A broken search is one whose index was freed before it was done.</p>
      <PgSources links={[
        { title: "What is RCU, fundamentally?", href: "https://lwn.net/Articles/262464/" },
        { title: "crossbeam-epoch", href: "https://docs.rs/crossbeam-epoch/latest/crossbeam_epoch/" },
      ]} />
    </PgFrame>
  );
}
