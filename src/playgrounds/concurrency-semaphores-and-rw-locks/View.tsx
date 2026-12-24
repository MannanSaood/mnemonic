"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CORES, GAP, HANDOVER_NS, HOLD, MAX_HORIZON, READ_NS, RULES, RULE_NAMES, WINDOW, WRITER_AT, WRITE_MS,
  facts, init, readRate, simulate, step, verdict, type Guess, type Rule, type Run, type State,
} from "./model";

const CSS = `
.crw-ctl { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px 16px; }
.crw-ctl label { display: grid; gap: 4px; font-size: .92rem; }
.crw-ctl b { font-family: var(--f-code); }
.crw-ctl input { width: 100%; accent-color: var(--accent); min-height: 28px; }
.crw-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 4px; min-width: 0; }
.crw-chart svg { display: block; width: 100%; height: auto; }
.crw-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.crw-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.crw-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--accent); }
.crw-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.crw-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.crw-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.crw-tab th, .crw-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.crw-tab th:first-child, .crw-tab td:first-child { text-align: left; }
.crw-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.crw-tab .bad { color: var(--pain); font-weight: 700; }
.crw-tab .good { color: var(--good); font-weight: 700; }
.crw-bar { display: grid; grid-template-columns: 74px 1fr 92px; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .76rem; }
.crw-bar span:nth-child(2) { height: 14px; background: var(--surface-2); }
.crw-bar i { display: block; height: 100%; background: var(--accent); transition: width .25s var(--ease); }
.crw-bar.win i { background: var(--good); }
.crw-costs { display: grid; gap: 6px; width: 100%; }
@media (prefers-reduced-motion: reduce) { .crw-bar i { transition: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "now", label: "When the reads now inside finish" },
  { value: "later", label: "After a while, in the next gap" },
  { value: "never", label: "Never, while this traffic lasts" },
];
const NS: Record<number, string> = { 20: "20 ns", 200: "200 ns", 2000: "2 µs", 20000: "20 µs" };

function Chart({ run, st }: { run: Run; st: State }) {
  const from = st.horizon - WINDOW, W = 600, u = W / WINDOW, H = 12;
  const seen = run.reads.filter((r) => r.start !== null && r.end! > from);
  const lanes = Math.max(4, ...seen.map((r) => r.lane + 1));
  const top = 20, bottom = top + lanes * H + 6;
  const x = (t: number) => (Math.max(from, t) - from) * u;
  const span = (a: number, b: number) => Math.max(0, (Math.min(b, st.horizon) - Math.max(a, from)) * u);
  const w = run.writer;
  const most = Math.max(6, ...run.waiting.slice(from));
  return (
    <div className="crw-chart">
      <span className="label">Who is inside, ms {from} to {st.horizon}</span>
      <svg viewBox={`0 0 ${W} ${bottom + 32}`} role="img" aria-label="Timeline: the write on top, reads inside the lock below it, reads waiting outside at the bottom">
        <rect x={0} y={0} width={W} height={14} fill="var(--surface-2)" />
        {w && <rect x={x(WRITER_AT)} y={1} width={span(WRITER_AT, w.start ?? st.horizon)} height={12} fill="var(--pain-bg)" stroke="var(--pain)" strokeDasharray="4 3" />}
        {w && w.start !== null && <rect x={x(w.start)} y={0} width={span(w.start, w.end!)} height={14} fill="var(--good)" />}
        {seen.map((r) => (
          <rect key={r.arrive} x={x(r.start!) + .8} y={top + r.lane * H} width={Math.max(0, span(r.start!, r.end!) - 1.6)} height={H - 2}
            fill={r.torn ? "var(--pain)" : "var(--hl)"} stroke={r.torn ? "var(--pain)" : "var(--accent)"} />
        ))}
        <line x1={0} x2={W} y1={bottom + 28} y2={bottom + 28} stroke="var(--line)" />
        {run.waiting.slice(from).map((n, i) => n > 0 && <rect key={i} x={i * u} y={bottom + 28 - (n / most) * 26} width={u} height={(n / most) * 26} fill="var(--pain)" opacity={.55} />)}
      </svg>
      <div className="crw-axis"><span>{from} ms</span><span>{from + WINDOW / 2} ms</span><span>{st.horizon} ms</span></div>
      <div className="crw-key">
        <span><i style={{ background: "var(--hl)" }} />a read inside</span>
        <span><i style={{ background: "var(--pain-bg)", borderColor: "var(--pain)", borderStyle: "dashed" }} />the write, waiting</span>
        <span><i style={{ background: "var(--good)", borderColor: "var(--good)" }} />the write, inside</span>
        <span><i style={{ background: "var(--pain)", borderColor: "var(--pain)", opacity: .7 }} />bottom row: reads waiting{seen.some((r) => r.torn) ? ". Solid above: a read of a half-written table" : ""}</span>
      </div>
    </div>
  );
}

function Tried({ st }: { st: State }) {
  return (
    <table className="crw-tab">
      <thead><tr><th scope="col">Same traffic, {WINDOW} ms</th><th scope="col">Write waited</th><th scope="col">Longest read wait</th><th scope="col">Torn reads</th></tr></thead>
      <tbody>
        {st.tried.map((r) => {
          const f = facts(simulate(r, st.gap, st.hold, WINDOW, true), WINDOW);
          return (
            <tr key={r}>
              <td>{RULE_NAMES[r]}</td>
              <td className={f.writerWait === null ? "bad" : "good"}>{f.writerWait === null ? `over ${f.soFar} ms` : `${f.writerWait} ms`}</td>
              <td>{f.stillWaiting > 1 ? "over " : ""}{f.longestRead} ms</td>
              <td className={f.torn ? "bad" : ""}>{f.torn}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Costs({ st, onNs }: { st: State; onNs: (n: number) => void }) {
  const m = readRate("mutex", st.ns), rw = readRate("rw", st.ns), max = Math.max(m, rw);
  const f = (v: number) => `${v < 1 ? v.toFixed(2) : v.toFixed(1)} M/s`;
  return (
    <div className="pg-card">
      <span className="label">What sharing itself costs</span>
      <p className="muted">{CORES} cores read in a loop and nobody writes. Shorten the read.</p>
      <PgChoice<string> label="Length of one read" value={String(st.ns)} options={[...READ_NS].reverse().map((n) => ({ value: String(n), label: NS[n] }))} onChange={(v) => onNs(Number(v))} />
      <div className="crw-costs" aria-live="polite">
        <div className={"crw-bar" + (m > rw ? " win" : "")}><span>mutex</span><span><i style={{ width: `${(m / max) * 100}%` }} /></span><span>{f(m)}</span></div>
        <div className={"crw-bar" + (rw > m ? " win" : "")}><span>RW lock</span><span><i style={{ width: `${(rw / max) * 100}%` }} /></span><span>{f(rw)}</span></div>
      </div>
      <p className="muted">
        {rw > m ? `Reads of ${NS[st.ns]} are long enough to be worth sharing: ${(rw / m).toFixed(1)} times the reads.`
          : `At ${NS[st.ns]} the mutex wins here. Each shared read changes the reader count twice, and the cores queue for the count.`}
      </p>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!st.tried.includes("writer") || !st.tried.includes("readers")) return null;
  const a = facts(simulate("readers", st.gap, st.hold, WINDOW, true), WINDOW), b = facts(simulate("writer", st.gap, st.hold, WINDOW, true), WINDOW);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With a {st.hold} ms read starting every {st.gap} ms, the write {a.writerWait === null ? <>never got in when readers went first</> : <>waited {a.writerWait} ms when readers went first</>}.
        {" "}With new reads held back it waited {b.writerWait} ms, and that cost the unluckiest read {b.longestRead} ms.
        {st.costSeen && <> At {NS[st.ns]} per read, the cost model gives the {readRate("rw", st.ns) > readRate("mutex", st.ns) ? "RW lock" : "plain mutex"} more reads.</>}
      </p>
      <p className="pg-takeaway">Sharing helps when reads are long. The writer gets its turn only because the lock makes new readers wait behind it, so check which rule your lock follows.</p>
    </div>
  );
}

export default function SemaphoresAndRwLocks() {
  const { state: st, dispatch } = useModel(step, init);
  const run = simulate(st.rule, st.gap, st.hold, st.horizon, st.published);
  const v = verdict(st);
  const outside = st.published && run.writer!.start === null;
  return (
    <PgFrame title="One write among many reads" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Requests read the price table all day. An admin now publishes new prices, and replacing the table takes {WRITE_MS} ms alone inside the lock.{" "}
        <b>Publish, then find a rule and a traffic pattern that let the write in.</b>
      </p>
      <PgPredict<Guess>
        question="A read takes 5 ms and a new one starts every 2 ms. Reads may share the lock, and readers go first. When does the write get in?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={st.published}
        answer={ANSWER}
        explain="Each read overlaps the next one, so there is always somebody inside. No single read is slow, and still the write starves."
      />
      <div className="crw-ctl">
        <label><span>One read takes <b>{st.hold} ms</b></span>
          <input type="range" min={HOLD.min} max={HOLD.max} value={st.hold} aria-valuetext={`${st.hold} milliseconds`} onChange={(e) => dispatch({ type: "hold", hold: Number(e.target.value) })} /></label>
        <label><span>A read starts every <b>{st.gap} ms</b></span>
          <input type="range" min={GAP.min} max={GAP.max} value={st.gap} aria-valuetext={`${st.gap} milliseconds`} onChange={(e) => dispatch({ type: "gap", gap: Number(e.target.value) })} /></label>
      </div>
      <PgChoice<Rule> label="Who may be inside" value={st.rule} options={RULES.map((r) => ({ value: r, label: RULE_NAMES[r] }))} onChange={(rule) => dispatch({ type: "rule", rule })} />
      <Chart run={run} st={st} />
      <div className="pg-actions">
        {!st.published && <PgButton primary onClick={() => dispatch({ type: "publish" })}>Publish the new prices</PgButton>}
        {outside && <PgButton onClick={() => dispatch({ type: "wait" })} disabled={st.horizon >= MAX_HORIZON}>Keep waiting {WINDOW} ms more</PgButton>}
      </div>
      {st.published && <p className={"crw-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.published && <Tried st={st} />}
      {st.published && <Costs st={st} onNs={(ns) => dispatch({ type: "ns", ns })} />}
      <Result st={st} />
      <p className="pg-note">
        A model. Reads arrive on a fixed beat. The cost panel charges {HANDOVER_NS} ns each time another core takes over the lock&apos;s cache line, a round figure chosen for the model. Real locks differ, so measure yours before you pick one for very short reads.
      </p>
      <PgSources links={[
        { title: "the NetLogo readers-writers model", href: "https://ccl.northwestern.edu/netlogo/models/community/reader-reader_preference" },
        { title: "Go issue 17973 on RWMutex and CPU count", href: "https://github.com/golang/go/issues/17973" },
      ]} />
    </PgFrame>
  );
}
