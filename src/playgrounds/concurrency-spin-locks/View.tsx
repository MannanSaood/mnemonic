"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, HOLDS, HOLD_NAMES, RUN, TICK_US, WAYS, WAY_NAMES, WORKERS,
  coresFor, init, isRun, revealed, same, simulate, step, verdict, view,
  type Guess, type Hold, type Settings, type State, type Way, type Workers,
} from "./model";

const CSS = `
.csl-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.csl-row > div { display: grid; gap: 4px; justify-items: start; }
.csl-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; min-width: 0; }
.csl-chart svg { display: block; width: 100%; height: auto; }
.csl-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.csl-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--line); }
.csl-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.csl-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.csl-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.csl-tab th, .csl-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.csl-tab th:first-child, .csl-tab td:first-child { text-align: left; }
.csl-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.csl-tab tr.now td { background: var(--hl); font-weight: 600; }
.csl-tab td small { display: block; color: var(--ink-2); font-weight: 400; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "four", label: "About four times as many" }, { value: "same", label: "About the same" }, { value: "third", label: "About a third" },
];
const num = (n: number) => n.toLocaleString("en-US");
const pct = (x: number) => `${Math.round(x * 100)}%`;
const setup = (w: number) => `${w} workers, ${coresFor(w)} cores`;
const HELD = "var(--accent)", SPIN = "var(--pain)", CALL = "var(--ink-2)", WORK = "var(--surface-2)";

function Timeline({ s }: { s: Settings }) {
  const r = simulate(s), { from, to } = view(s), cores = coresFor(s.workers);
  const W = 600, H = cores > 4 ? 9 : 20, x = (t: number) => ((Math.max(from, Math.min(to, t)) - from) / (to - from)) * W;
  const cut = <T extends { from: number; to: number }>(list: T[]) => list.filter((a) => a.to > from && a.from < to);
  return (
    <div className="csl-chart">
      <span className="label">{cores} cores, {Math.round((to - from) * TICK_US)} µs out of the run</span>
      <svg viewBox={`0 0 ${W} ${cores * H}`} role="img" aria-label={`Timeline of ${cores} cores: holding the lock, other work, waiting in a loop, system calls, unused`}>
        {cut(r.spans).filter((a) => a.kind !== "idle").map((a, i) => (
          <rect key={i} x={x(a.from)} y={a.core * H + 1} width={x(a.to) - x(a.from)} height={H - 2}
            fill={a.held ? HELD : a.kind === "spin" ? SPIN : a.kind === "call" ? CALL : WORK} opacity={a.kind === "spin" && !a.held ? 0.45 : 1} />
        ))}
        {cut(r.gaps).map((g, i) => <rect key={`g${i}`} x={x(g.from)} y={0.75} width={x(g.to) - x(g.from)} height={cores * H - 1.5} fill="none" stroke={SPIN} strokeWidth={1.5} strokeDasharray="5 3" />)}
      </svg>
      <div className="csl-key">
        <span><i style={{ background: HELD }} />holds the lock</span>
        <span><i style={{ background: SPIN, opacity: 0.45 }} />waits in a loop</span>
        <span><i style={{ background: WORK }} />other work</span>
        {r.call > 0 && <span><i style={{ background: CALL }} />going to sleep or waking somebody</span>}
        {r.idle > 0.01 && <span><i />unused</span>}
        {cut(r.gaps).length > 0 && <span><i style={{ borderColor: SPIN, borderStyle: "dashed" }} />the holder has no core</span>}
      </div>
    </div>
  );
}

function Tried({ st }: { st: State }) {
  return (
    <table className="csl-tab">
      <thead><tr><th scope="col">Your runs, 1 ms each</th><th scope="col">Takes</th><th scope="col">Writes per take</th><th scope="col">Time in loops</th></tr></thead>
      <tbody>
        {st.tried.map((t) => {
          const r = simulate(t);
          return (
            <tr key={`${t.workers}/${t.hold}/${t.way}`} className={same(t, st) ? "now" : ""}>
              <td>{WAY_NAMES[t.way]}<small>{setup(t.workers)}, held {HOLD_NAMES[t.hold]}</small></td>
              <td>{num(r.takes)}</td><td>{r.writes < 10 ? r.writes.toFixed(1) : num(Math.round(r.writes))}</td><td>{pct(r.spin)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const last = (f: (s: Settings) => boolean) => [...st.tried].reverse().find(f);
  const polite = last((t) => t.workers === 16 && t.hold === 2 && (t.way === "back" || t.way === "mix"));
  const lost = last((t) => simulate(t).stalled > 0.1 * RUN);
  const loop = simulate({ workers: 16, hold: 2, way: "swap" });
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With 16 workers that swap in a loop, the lock was taken {num(loop.takes)} times.
        {polite && <> When they read first and backed off, {num(simulate(polite).takes)} times.</>}
        {lost && <> With {setup(lost.workers)}, the holder had no core for {pct(simulate(lost).stalled / RUN)} of the time while others waited in loops.</>}
      </p>
      <p className="pg-takeaway">
        Wait in a loop only if the lock is held for less time than a sleep and a wake-up cost, and the holder runs on another core. Read before you swap, back off, and go to sleep when it takes too long.
      </p>
      {!lost && <p className="muted">Next: 8 workers on 4 cores, held for 1 µs.</p>}
    </div>
  );
}

export default function SpinLocks() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), v = verdict(st);
  return (
    <PgFrame title="Wait in a loop, or sleep?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Workers take the same lock again and again, with about 1 µs of other work in between.{" "}
        <b>Run it with 4 workers, then with 16. Then change how they wait.</b>
      </p>
      <PgPredict<Guess>
        question="Four workers on 4 cores take the lock about 3,400 times in a millisecond. How often do 16 workers on 16 cores take it, if they swap in a loop?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="Every try is a write to the lock's cache line, and the line serves one write at a time. The holder needs the same line to free the lock, so it stands in line behind the ones who wait for it."
      />
      <div className="csl-row">
        <div><span className="label">Workers and cores</span>
          <PgChoice<string> label="Workers and cores" value={String(st.workers)} options={WORKERS.map((w) => ({ value: String(w), label: `${w} on ${coresFor(w)}` }))} onChange={(w) => dispatch({ type: "workers", workers: Number(w) as Workers })} /></div>
        <div><span className="label">Lock held for</span>
          <PgChoice<string> label="Lock held for" value={String(st.hold)} options={HOLDS.map((h) => ({ value: String(h), label: HOLD_NAMES[h] }))} onChange={(h) => dispatch({ type: "hold", hold: Number(h) as Hold })} /></div>
        <div><span className="label">How a worker waits</span>
          <PgChoice<Way> label="How a worker waits" value={st.way} options={WAYS.map((w) => ({ value: w, label: WAY_NAMES[w] }))} onChange={(way) => dispatch({ type: "way", way })} /></div>
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })} disabled={done}>Run 1 ms</PgButton></div>
      {done && <Timeline s={st} />}
      {done && <p className={"csl-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.tried.length > 0 && <Tried st={st} />}
      <Result st={st} />
      <p className="pg-note">
        A model with round figures: a write to a shared line takes 50 ns, a system call to sleep or to wake somebody 1 µs, and a sleeper runs 5 µs after the call. With more workers than cores, a turn on a core lasts 100 µs. Turns in a real system are usually longer.
      </p>
      <PgSources links={[
        { title: "Erik Rigtorp on spinlocks", href: "https://rigtorp.se/spinlock/" },
        { title: "Spinlocks Considered Harmful", href: "https://matklad.github.io/2020/01/02/spinlocks-considered-harmful.html" },
      ]} />
    </PgFrame>
  );
}
