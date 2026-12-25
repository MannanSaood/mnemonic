"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CONNECTED, COUNTS, CORES, DESIGNS, HEAVY_MS, LATE, NORMAL, REQUESTS, SPAN, WAIT, canMove, init, simulate, step, threadsWaiting,
  type Cell, type Count, type Design, type Guess, type Heavy, type State, type Try,
} from "./model";

const CSS = `
.osth-ctl { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.osth-chart { display: grid; gap: 4px; min-width: 0; }
.osth-chart svg { display: block; width: 100%; height: auto; }
.osth-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.osth-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.osth-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--line); }
.osth-dots { display: flex; flex-wrap: wrap; gap: 3px; }
.osth-dots i { width: 13px; height: 13px; background: var(--good); }
.osth-dots i.late { background: var(--pain); height: 13px; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.osth-t { border-collapse: collapse; width: 100%; font-size: .86rem; }
.osth-t th, .osth-t td { border-top: 1px solid var(--line); padding: 4px 5px; text-align: left; vertical-align: top; font-variant-numeric: tabular-nums; }
.osth-t th { font-weight: 500; color: var(--ink-2); }
.osth-t .bad { color: var(--pain); font-weight: 600; }
`;

const NAMES: Record<Design, string> = {
  threads: "A thread for each request", loop: "Event loop", coop: `${CORES} threads, tasks must yield`, pre: `${CORES} threads, tasks are stopped`,
};
const WORDS: Record<Design, string> = {
  threads: "The kernel shares the cores among all threads. Classic servers work like this.",
  loop: "One thread runs every task, and changes task only when one waits. Node.js and Python's asyncio work like this.",
  coop: "A runtime spreads the tasks over a thread for each core. A task keeps its thread until it waits. Tokio in Rust works like this.",
  pre: "The same, but the runtime takes a thread away from a task that runs too long, and starts another thread when one is stuck in a call. Go works like this.",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "one", label: "Only the statement" }, { value: "few", label: "About 5" }, { value: "most", label: "More than half" },
];
const what = (t: Try) => `${t.count} that ${t.heavy === "computes" ? (t.count === 1 ? "computes" : "compute") : t.count === 1 ? "blocks" : "block"}${t.own ? ", own thread" : ""}`;

function spans(row: Cell[]) {
  const out: { from: number; to: number; kind: Cell }[] = [];
  row.forEach((kind, i) => { const l = out.at(-1); if (l && l.kind === kind) l.to = i + 1; else out.push({ from: i, to: i + 1, kind }); });
  return out.filter((s) => s.kind !== "idle");
}

function Chart({ s }: { s: State }) {
  const o = simulate(s.design, s.heavy, s.count, s.own);
  const W = 540, u = W / SPAN, H = 24, base = CORES * H + 46, most = Math.max(10, ...o.waiting);
  return (
    <div className="pg-card">
      <span className="label">The two cores, and below them who waits for one</span>
      <div className="osth-chart">
        <svg viewBox={`0 0 ${W} ${base + 2}`} role="img" aria-label={`Two cores over ${SPAN} ms. At most ${Math.max(...o.waiting)} status requests waited for a thread or a core at the same time.`}>
          {o.cores.map((row, c) => (
            <g key={c}>
              <rect x={0} y={c * H} width={W} height={H - 5} fill="var(--surface-2)" />
              {spans(row).map((b) => <rect key={b.from} x={b.from * u} y={c * H} width={Math.max((b.to - b.from) * u, 1.4)} height={H - 5} fill={b.kind === "heavy" ? "var(--pain)" : "var(--accent)"} />)}
            </g>
          ))}
          <line x1={0} x2={W} y1={base} y2={base} stroke="var(--line)" />
          {o.waiting.map((n, i) => n > 0 && <rect key={i} x={i * u} y={base - (n / most) * 36} width={u + .2} height={(n / most) * 36} fill="var(--ink-2)" opacity={.6} />)}
        </svg>
        <div className="osth-axis" aria-hidden="true"><span>0 ms</span><span>{SPAN / 2}</span><span>{SPAN} ms</span></div>
        <div className="osth-key">
          <span><i style={{ background: "var(--accent)" }} />a status request works</span>
          <span><i style={{ background: "var(--pain)" }} />the statement computes</span>
          <span><i style={{ background: "var(--surface-2)" }} />core idle</span>
          <span><i style={{ background: "var(--ink-2)", opacity: .6 }} />bottom: status requests that could go on</span>
        </div>
      </div>
      <span className="label">The {REQUESTS} status requests, by arrival</span>
      <div className="osth-dots" role="img" aria-label={`${o.late} of ${REQUESTS} status requests are late`}>
        {o.latency.map((l, i) => <i key={i} className={l > LATE ? "late" : ""} title={`${l} ms`} />)}
      </div>
      <p role="status">
        <b>{o.late === 0 ? "Nobody is late." : `${o.late} of ${REQUESTS} are late.`}</b> The slowest answer took {o.longest} ms, and {NORMAL} ms is normal.{" "}
        {why(s, o.late)}
      </p>
    </div>
  );
}

function why(s: State, late: number) {
  if (s.count === 0) return "Everybody mostly waits for the bank, and waiting needs no core.";
  if (late) return s.heavy === "blocks"
    ? "Both cores are idle for most of that time. The requests lack a thread, and every thread they could use is stuck in a call."
    : s.design === "loop" ? "The second core is free, and the loop cannot use it." : "Each statement keeps one of the two threads until it is done.";
  if (s.own) return "The statement has its own thread, and the kernel shares the cores between them.";
  if (s.design === "coop") return "One of the two threads is gone, and the other one can do the work of this small load.";
  if (s.design === "threads") return s.heavy === "blocks" ? "A blocked thread uses no core." : "The kernel takes the core away from the statement every few milliseconds.";
  return s.heavy === "blocks" ? "The runtime started another thread for each one that is stuck." : "The runtime stops the statement after 10 ms and lets others go first.";
}

export default function ConcurrencyModelsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const worst = s.tried.map((t) => ({ t, o: simulate(t.design, t.heavy, t.count, t.own) })).filter((x) => x.o.late > 0).at(-1);
  const calm = worst && s.tried.map((t) => ({ t, o: simulate(t.design, t.heavy, t.count, t.own) }))
    .filter((x) => x.o.late === 0 && x.t.count === worst.t.count && x.t.heavy === worst.t.heavy).at(-1);
  return (
    <PgFrame title="One task that does not give way" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        {REQUESTS} status requests arrive, one every 5 ms. Each works 1 ms, waits {WAIT} ms for the bank, and works 1 ms more. <b>Add a statement that keeps its thread for {HEAVY_MS} ms, and see who pays for it in each design.</b>
      </p>

      <PgPredict<Guess>
        question={`One event loop, two cores. One statement computes for ${HEAVY_MS} ms. How many of the ${REQUESTS} status requests are late?`}
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.seenLoop} answer="most"
        explain="All that arrive in those 200 ms, and all whose answer from the bank comes in then. They need 1 ms each, and the only thread is taken."
      />

      <div className="osth-ctl"><span className="label">Statements</span>
        <PgChoice label="Statements" value={String(s.count)} onChange={(v) => dispatch({ type: "count", count: Number(v) as Count })}
          options={COUNTS.map((c) => ({ value: String(c), label: c === 0 ? "none" : String(c) }))} /></div>
      <div className="osth-ctl"><span className="label">What a statement does for {HEAVY_MS} ms</span>
        <PgChoice<Heavy> label="What a statement does" value={s.heavy} onChange={(heavy) => dispatch({ type: "heavy", heavy })}
          options={[{ value: "computes", label: "Computes" }, { value: "blocks", label: "Waits in a blocking call" }]} /></div>
      <div className="osth-ctl"><span className="label">Design</span>
        <PgChoice<Design> label="Design" value={s.design} onChange={(design) => dispatch({ type: "design", design })}
          options={DESIGNS.map((d) => ({ value: d, label: NAMES[d] }))} />
        <p className="pg-note">{WORDS[s.design]}</p></div>
      {canMove(s.design) && s.count > 0 && (
        <div className="osth-ctl"><span className="label">Where the statement runs</span>
          <PgChoice label="Where the statement runs" value={s.own ? "own" : "in"} onChange={(v) => dispatch({ type: "own", own: v === "own" })}
            options={[{ value: "in", label: "With the requests" }, { value: "own", label: "On a thread of its own" }]} /></div>
      )}

      <Chart s={s} />

      {s.tried.length > 1 && (
        <table className="osth-t">
          <thead><tr><th scope="col">Design</th><th scope="col">Statements</th><th scope="col">Late</th><th scope="col">Slowest</th></tr></thead>
          <tbody>
            {s.tried.slice(-8).map((t) => {
              const o = simulate(t.design, t.heavy, t.count, t.own);
              return <tr key={`${t.design}${t.heavy}${t.count}${t.own}`}><td>{NAMES[t.design]}</td><td>{what(t)}</td><td className={o.late ? "bad" : ""}>{o.late}</td><td className={o.late ? "bad" : ""}>{o.longest} ms</td></tr>;
            })}
          </tbody>
        </table>
      )}

      <div className="pg-card">
        <span className="label">While {CONNECTED.toLocaleString("en-US")} requests only wait</span>
        <p>This design needs <b>{threadsWaiting(s.design).toLocaleString("en-US")} {threadsWaiting(s.design) === 1 ? "thread" : "threads"}</b> for them. {s.design === "threads" ? "Each has a stack and uses no core. That memory is the price of this design." : "The waiting requests are small objects in memory."}</p>
      </div>

      {worst && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            <b>{worst.o.late} of {REQUESTS} requests were late</b> because of {worst.t.count === 1 ? "one statement" : `${worst.t.count} statements`} on “{NAMES[worst.t.design]}”.
            {calm && <> With {calm.t.own ? "a thread of its own for each statement" : `“${NAMES[calm.t.design]}”`}, the same {worst.t.count === 1 ? "statement" : "statements"} made nobody late.</>}
          </p>
          <p className="pg-takeaway">
            {calm ? "All designs are good at waiting. Ask what happens when a task keeps its thread: does somebody take the core away from it, and is there another thread for the rest?"
              : worst.t.design === "loop" ? "The loop has one thread, so one task is enough. Now try the other designs, or give the statement a thread of its own."
              : "Two threads can lose two. The number of threads only says how many such tasks it takes."}
          </p>
        </div>
      )}
      <p className="pg-note">A model: changing threads costs nothing, and the kernel gives each thread 3 ms at a time if others are ready. A request is late after {LATE} ms.</p>

      <PgSources links={[
        { title: "the thread pool playground", href: "https://threadpoolplayground.pages.dev/" },
        { title: "a visual walk through Go's scheduler", href: "https://yoichiozaki.github.io/en/blog/go-scheduler-gmp" },
        { title: "the Node.js guide on not blocking the event loop", href: "https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop" },
      ]} />
    </PgFrame>
  );
}
