"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, BURST, COMPRESSORS, CORES, DEADLINE, RUN, init, isRun, revealed, same, simulate, step, verdict, type Compressors, type Cores, type Guess, type Look, type Setting, type State } from "./model";

const CSS = `
.omr-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.omr-row > div { display: grid; gap: 4px; justify-items: start; }
.omr-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; min-width: 0; }
.omr-lane { display: grid; grid-template-columns: 6.6em minmax(0, 1fr); gap: 8px; align-items: center; font-size: .8rem; }
.omr-lane svg { display: block; width: 100%; height: 18px; }
.omr-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.omr-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; }
.omr-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.omr-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.omr-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.omr-tab th, .omr-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; }
.omr-tab th:first-child, .omr-tab td:first-child { text-align: left; }
.omr-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.omr-tab tr.now td { background: var(--hl); }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "2", label: "2 ms" }, { value: "5", label: "About 5 ms" }, { value: "34", label: "More than 30 ms" },
];
const FILL: Record<Look, string> = { run: "var(--ink-2)", locked: "var(--accent)", "wait-lock": "var(--pain)", "wait-core": "var(--line)", none: "transparent" };

function Chart({ s }: { s: Setting }) {
  const o = simulate(s);
  return (
    <div className="omr-chart">
      <span className="label">{RUN} ms on {s.cores} {s.cores === 1 ? "core" : "cores"}</span>
      {o.lanes.map((l) => (
        <div key={l.name} className="omr-lane">
          <span>{l.name}</span>
          <svg viewBox={`0 0 ${RUN} 10`} preserveAspectRatio="none" role="img" aria-label={`${l.name}: ran ${l.cells.filter((c) => c === "run" || c === "locked").length} ms, waited for the lock ${l.cells.filter((c) => c === "wait-lock").length} ms, waited for a core ${l.cells.filter((c) => c === "wait-core").length} ms`}>
            {l.cells.map((c, i) => <rect key={i} x={i} y={0} width={1.02} height={10} fill={FILL[c]} opacity={c === "wait-lock" ? 0.6 : 1} />)}
          </svg>
        </div>
      ))}
      <div className="omr-key">
        <span><i style={{ background: FILL.run }} />runs</span><span><i style={{ background: FILL.locked }} />runs with the lock</span>
        <span><i style={{ background: FILL["wait-lock"], opacity: 0.6 }} />waits for the lock</span><span><i style={{ background: FILL["wait-core"] }} />waits for a core</span>
      </div>
    </div>
  );
}

const name = (t: Setting) => `${t.cores} ${t.cores === 1 ? "core" : "cores"}, ${t.compressors} ${t.compressors === 1 ? "compressor" : "compressors"}${t.inherit ? ", lent" : ""}`;

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const plain = simulate({ cores: 1, compressors: 1, inherit: false });
  const lent = st.tried.find((t) => t.inherit && t.compressors >= t.cores);
  const more = st.tried.find((t) => t.cores > 1 && !t.inherit && simulate(t).late > 0);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        The heartbeat needs 2 ms of work and took {plain.worst} ms on one core.
        {more && <> With {more.cores} cores and {more.compressors} compressors it was still {simulate(more).worst} ms.</>}
        {lent && <> With a lent priority it took {simulate(lent).worst} ms.</>}
      </p>
      <p className="pg-takeaway">An urgent thread is as fast as the thread it waits for. Share no lock with slower threads, or let the holder inherit your priority.</p>
      {!lent && <p className="muted">Next: {more ? "let the lock lend its priority" : "try more cores, then as many compressors as cores"}.</p>}
    </div>
  );
}

export default function MultiprocessorRealtime() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), v = verdict(st);
  return (
    <PgFrame title="Why is the heartbeat late?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A heartbeat has the highest priority and is due every 10 ms. Compressors come next. A logger comes last, and it shares a lock with the heartbeat.{" "}
        <b>Run it, then find out what keeps the heartbeat on time.</b>
      </p>
      <PgPredict<Guess>
        question={`One core. The logger has just taken the lock when the heartbeat is due, and a compressor starts ${BURST} ms of work. The heartbeat has 2 ms of work. When is it done, counted from when it was due?`}
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="The heartbeat waits for the lock. The logger could free it in 2 ms, but the compressor is more important than the logger and keeps the core until it is done."
      />
      <div className="omr-row">
        <div><span className="label">Cores</span>
          <PgChoice<string> label="Cores" value={String(st.cores)} onChange={(c) => dispatch({ type: "cores", cores: Number(c) as Cores })} options={CORES.map((c) => ({ value: String(c), label: String(c) }))} /></div>
        <div><span className="label">Compressors</span>
          <PgChoice<string> label="Compressors" value={String(st.compressors)} onChange={(c) => dispatch({ type: "compressors", compressors: Number(c) as Compressors })} options={COMPRESSORS.map((c) => ({ value: String(c), label: String(c) }))} /></div>
        <div><span className="label">The lock</span>
          <PgChoice<string> label="The lock" value={st.inherit ? "yes" : "no"} onChange={(v) => dispatch({ type: "inherit", inherit: v === "yes" })} options={[{ value: "no", label: "plain" }, { value: "yes", label: "lends the waiter's priority" }]} /></div>
      </div>
      <div className="pg-actions"><PgButton primary disabled={done} onClick={() => dispatch({ type: "run" })}>Run {RUN} ms</PgButton></div>
      {done && <Chart s={st} />}
      {done && <p className={"omr-say" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.tried.length > 1 && (
        <table className="omr-tab">
          <thead><tr><th scope="col">Your runs</th><th scope="col">Slowest heartbeat</th><th scope="col">Later than {DEADLINE} ms</th></tr></thead>
          <tbody>{st.tried.map((t) => { const o = simulate(t); return (
            <tr key={name(t)} className={same(t, st) ? "now" : ""}><td>{name(t)}</td><td>{o.worst} ms</td><td>{o.late} of {o.beats.length}</td></tr>
          ); })}</tbody>
        </table>
      )}
      <Result st={st} />
      <PgSources links={[
        { title: "What really happened on Mars", href: "https://www.cs.cornell.edu/courses/cs614/1999sp/papers/pathfinder.html" },
        { title: "Operating Systems: Three Easy Pieces on multiprocessor scheduling", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/cpu-sched-multi.pdf" },
      ]} />
    </PgFrame>
  );
}
