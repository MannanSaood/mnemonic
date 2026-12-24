"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, DESIGNS, DESIGN_NAMES, PAGES, SIZE, STEPS, STEP_MS, TRAFFICS, TRAFFIC_NAMES,
  facts, factsOf, init, revealed, simulate, step, verdict, type Bound, type Cell, type Design, type Guess, type Run, type State, type Traffic,
} from "./model";

const CSS = `
.ctp-row { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.ctp-row input { width: min(320px, 100%); accent-color: var(--accent); min-height: 28px; }
.ctp-row b { font-family: var(--f-code); }
.ctp-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 4px; min-width: 0; }
.ctp-chart svg { display: block; width: 100%; height: auto; }
.ctp-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.ctp-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.ctp-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--line); }
.ctp-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.ctp-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ctp-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.ctp-tab th, .ctp-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.ctp-tab th:first-child, .ctp-tab td:first-child { text-align: left; }
.ctp-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.ctp-tab .bad { color: var(--pain); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "little", label: "A little longer" },
  { value: "double", label: "About twice as long" },
  { value: "never", label: "They never finish" },
];
const FILL: Record<Cell, string> = { idle: "transparent", load: "var(--accent)", page: "var(--good)", wait: "url(#ctp-wait)", join: "var(--accent)" };

/** Neighbouring steps with the same work become one box. */
function spans(row: Cell[]) {
  const out: { from: number; to: number; kind: Cell }[] = [];
  row.forEach((kind, i) => { const l = out.at(-1); if (l && l.kind === kind) l.to = i + 1; else out.push({ from: i, to: i + 1, kind }); });
  return out.filter((s) => s.kind !== "idle");
}

function Chart({ run, st }: { run: Run; st: State }) {
  const W = 600, u = W / STEPS, H = 15, size = run.cells.length, base = size * H + 40;
  const most = Math.max(12, ...run.queue);
  return (
    <div className="ctp-chart">
      <span className="label">{size} workers{st.design === "split" ? `, ${size / 2} for statements and ${size / 2} for pages` : ""}</span>
      <svg viewBox={`0 0 ${W} ${base + 2}`} role="img" aria-label="One row per worker over time, and the length of the queue below">
        <defs>
          <pattern id="ctp-wait" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--pain-bg)" /><rect width="2" height="6" fill="var(--pain)" />
          </pattern>
        </defs>
        {run.cells.map((row, i) => (
          <g key={i}>
            <rect x={0} y={i * H} width={W} height={H - 3} fill="var(--surface-2)" />
            {spans(row).map((s) => <rect key={s.from} x={s.from * u + .4} y={i * H} width={(s.to - s.from) * u - .8} height={H - 3} fill={FILL[s.kind]} />)}
          </g>
        ))}
        {st.design === "split" && <line x1={0} x2={W} y1={(size / 2) * H - 1.5} y2={(size / 2) * H - 1.5} stroke="var(--ink-2)" strokeDasharray="4 3" />}
        <line x1={0} x2={W} y1={base} y2={base} stroke="var(--line)" />
        {run.queue.map((n, i) => n > 0 && <rect key={i} x={i * u} y={base - (n / most) * 32} width={u} height={(n / most) * 32} fill="var(--ink-2)" opacity={.6} />)}
      </svg>
      <div className="ctp-axis"><span>0 ms</span><span>{(STEPS * STEP_MS) / 2} ms</span><span>{STEPS * STEP_MS} ms</span></div>
      <div className="ctp-key">
        <span><i style={{ background: "var(--accent)" }} />loads or joins</span>
        <span><i style={{ background: "var(--good)" }} />renders a page</span>
        <span><i style={{ background: "var(--pain-bg)", borderColor: "var(--pain)" }} />striped: holds a worker, only waits</span>
        <span><i style={{ background: "var(--ink-2)", opacity: .6 }} />bottom: tasks in the queue, now {run.queue.at(-1)}</span>
      </div>
    </div>
  );
}

function Tried({ st }: { st: State }) {
  if (st.tried.length < 2) return null;
  return (
    <table className="ctp-tab">
      <thead><tr><th scope="col">{TRAFFIC_NAMES[st.traffic]}, {st.size} workers</th><th scope="col">Finished</th><th scope="col">Refused</th><th scope="col">Slowest</th></tr></thead>
      <tbody>
        {st.tried.map((d) => {
          const f = factsOf(st, d);
          return (
            <tr key={d}>
              <td>{DESIGN_NAMES[d]}</td>
              <td className={f.frozen ? "bad" : ""}>{f.done} of {f.sent}</td>
              <td>{f.refused}</td>
              <td className={f.frozen ? "bad" : ""}>{f.frozen ? "stopped" : `${f.slowest} ms`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  if (!st.stopped || st.tried.length < 2) return null;
  const s = st.stopped, fix = st.tried.find((d) => d !== "same")!;
  const f = facts(simulate(fix, s.traffic, s.size, "none"));
  const stream = (b: Bound) => facts(simulate(fix, "stream", s.size, b));
  const both = st.streamed.length === 2;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        Your pool of {s.size} stopped for good with {TRAFFIC_NAMES[s.traffic]}, while its workers did nothing.
        {s.traffic !== "stream" && <> The same {s.size} threads with “{DESIGN_NAMES[fix]}” finished {f.done} of {f.sent}, the slowest in {f.slowest} ms.</>}
        {both && <> In a steady rush, that design without a bound left {stream("none").open} statements open after {STEPS * STEP_MS} ms, and with a queue of 4 it refused {stream("4").refused} at once.</>}
      </p>
      <p className="pg-takeaway">
        A task must never wait for a task in the same pool. {both ? "And a queue needs a bound, because otherwise too much work looks like slowness instead of an error." : "Now send a steady rush, with and without a bound on the queue."}
      </p>
    </div>
  );
}

export default function ThreadPools() {
  const { state: st, dispatch } = useModel(step, init);
  const run = simulate(st.design, st.traffic, st.size, st.bound);
  const v = verdict(st);
  return (
    <PgFrame title="The pool that waits for itself" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A statement loads its data, has {PAGES} pages rendered, and joins them. Each step is a task for the pool.{" "}
        <b>Send one statement more, then try to get the pool moving again.</b>
      </p>
      <PgPredict<Guess>
        question="4 workers. Each statement hands its pages to the same pool and waits for them. 3 statements at once are done after 150 ms. How long do 4 at once take?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="Each statement holds a worker while it waits. With as many statements as workers, nobody is left to render a page, and nobody ever will be."
      />
      <div className="ctp-row"><span className="label">Statements arrive</span>
        <PgChoice<Traffic> label="How statements arrive" value={st.traffic} options={TRAFFICS.map((t) => ({ value: t, label: TRAFFIC_NAMES[t] }))} onChange={(traffic) => dispatch({ type: "traffic", traffic })} /></div>
      <label className="ctp-row"><span>Workers: <b>{st.size}</b></span>
        <input type="range" min={SIZE.min} max={SIZE.max} step={SIZE.step} value={st.size} aria-valuetext={`${st.size} workers`} onChange={(e) => dispatch({ type: "size", size: Number(e.target.value) })} /></label>
      <div className="ctp-row"><span className="label">A statement and its pages</span>
        <PgChoice<Design> label="Who waits for the pages" value={st.design} options={DESIGNS.map((d) => ({ value: d, label: DESIGN_NAMES[d] }))} onChange={(design) => dispatch({ type: "design", design })} /></div>
      <div className="ctp-row"><span className="label">Queue for new statements</span>
        <PgChoice<Bound> label="Bound of the queue" value={st.bound} options={[{ value: "none", label: "no bound" }, { value: "4", label: "refuse when 4 wait" }]} onChange={(bound) => dispatch({ type: "bound", bound })} /></div>
      <Chart run={run} st={st} />
      <p className={"ctp-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>
      <Tried st={st} />
      <Result st={st} />
      <p className="pg-note">
        A model: loading and joining take 10 ms each and a page takes 20 ms. The bound applies when a statement arrives. Pages of an accepted statement always get into the queue.
      </p>
      <PgSources links={[
        { title: "the thread pool playground", href: "https://threadpoolplayground.pages.dev/" },
        { title: "the deadlock examples in the Python documentation", href: "https://docs.python.org/3/library/concurrent.futures.html" },
      ]} />
    </PgFrame>
  );
}
