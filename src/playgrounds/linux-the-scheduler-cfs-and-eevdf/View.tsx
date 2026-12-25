"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NICES, REQUESTS, TURNS, WINDOW, WORKERS, init, ms, share, simulate, step, window as slowest, type Guess, type Rule } from "./model";

export default function SchedulerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = simulate(st), w = slowest(r);
  const base = simulate({ ...init(), request: st.request });
  const x = (t: number) => `${(100 * (t - w.from)) / WINDOW}%`;
  const rows = ["API thread", ...Array.from({ length: WORKERS }, (_, i) => `Export ${i + 1}`)];
  const cut = w.request.done > w.from + WINDOW;

  return (
    <PgFrame title="How much, and how soon" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Three exports compute all day on one CPU. Now and then an API thread wakes with 1 ms of work and waits up to 8.5 ms to start. You tell the kernel that this thread wants turns of 1 ms and not 3 ms. What changes?"
        options={[{ value: "later", label: "It gets less CPU" }, { value: "same", label: "Nothing" }, { value: "sooner", label: "It starts sooner" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.ran}
        answer="sooner"
        explain="A shorter turn puts the deadline nearer, and the nearest deadline goes first. The share stays the same, because only the weight sets it."
      />
      {!st.ran && <div className="pg-actions"><PgButton primary disabled={!st.prediction} onClick={() => dispatch({ type: "run" })}>Ask for 1 ms turns</PgButton></div>}

      {st.ran && (
        <div className="lse-set">
          <div><span className="label">API asks for turns of</span>
            <PgChoice label="API asks for turns of" value={String(st.turn)} onChange={(v) => dispatch({ type: "turn", value: Number(v) })} options={TURNS.map((t) => ({ value: String(t), label: `${t} ms` }))} /></div>
          <div><span className="label">Exports run at nice</span>
            <PgChoice label="Exports run at nice" value={String(st.nice)} onChange={(v) => dispatch({ type: "nice", value: Number(v) })} options={NICES.map((n) => ({ value: String(n), label: String(n) }))} /></div>
          <div><span className="label">A request needs</span>
            <PgChoice label="A request needs" value={String(st.request)} onChange={(v) => dispatch({ type: "request", value: Number(v) })} options={REQUESTS.map((t) => ({ value: String(t), label: `${t} ms of CPU` }))} /></div>
          <div><span className="label">Who is next</span>
            <PgChoice<Rule> label="Who is next" value={st.rule} onChange={(value) => dispatch({ type: "rule", value })} options={[{ value: "fair", label: "nearest deadline" }, { value: "line", label: "the front of a line" }]} /></div>
        </div>
      )}

      <div className="lse-time" role="img" aria-label={`Slowest of twenty requests: arrives, starts after ${ms(w.request.started - w.request.at)}, is done after ${ms(w.request.done - w.request.at)}`}>
        {rows.map((name, i) => (
          <div key={name} className="lse-row">
            <span>{name}</span>
            <div className="lse-track">
              {w.slices.filter((s) => s.task === i).map((s) => <i key={s.from} className={i === 0 ? "api" : ""} style={{ left: x(s.from), width: `${(100 * (s.to - s.from)) / WINDOW}%` }} />)}
              {i === 0 && <b className="lse-wait" style={{ left: x(w.request.at), width: `${(100 * Math.min(w.request.started - w.request.at, WINDOW - 6)) / WINDOW}%` }} />}
              <em style={{ left: x(w.request.at) }} />
            </div>
          </div>
        ))}
        <p className="lse-axis">One CPU, {WINDOW} ms. The line marks the arrival of the slowest of 20 requests, and the hatched part is its wait.{cut ? " It ends to the right of the picture." : ""}</p>
      </div>

      <dl className="pg-stats">
        <div className={r.wait > 4 ? "bad" : ""}><dt>Longest wait to start</dt><dd>{ms(r.wait)}</dd></div>
        <div><dt>Longest time to finish</dt><dd>{ms(r.finish)}</dd></div>
        <div><dt>API share if all compute</dt><dd>{st.rule === "fair" ? `${Math.round(100 * share(st.nice))}%` : "by turns"}</dd></div>
        <div><dt>Switches a second</dt><dd>{Math.round(r.switches)}</dd></div>
      </dl>

      {st.ran && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your settings did</span>
          <p className="pg-takeaway">
            {st.rule === "line"
              ? `In a line, a request for ${st.request} ms waits behind every export, up to ${ms(r.wait)}. Neither the weight nor the length of its turn helps, because a line knows only who came first.`
              : st.request === 1
                ? `The longest wait went from ${ms(base.wait)} to ${ms(r.wait)}${st.turn === 1 ? " with turns of 1 ms" : ""}${st.nice ? `${st.turn === 1 ? " and" : " with"} exports at nice ${st.nice}` : ""}. ${st.nice === 0 && st.turn === 1 ? "The share is still 25%. A short request needs an early start and hardly any share." : st.nice ? "Now give the request 8 ms of work and see which setting it depends on." : "This is the default. Ask for 1 ms, or raise the nice value of the exports."}`
                : `A request for 8 ms finished in ${ms(r.finish)} at worst, against ${ms(base.finish)} by default. ${st.nice ? "The weight did this. A long request depends on its share." : st.turn === 1 ? "The early start helped little, because the rest of the work has to wait for its share. Raise the nice value of the exports." : "It has a quarter of the CPU, so it takes about four times as long."}`}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Kernel docs: EEVDF Scheduler", href: "https://docs.kernel.org/scheduler/sched-eevdf.html" },
        { title: "LWN: An EEVDF CPU scheduler for Linux", href: "https://lwn.net/Articles/925371/" },
        { title: "CPU scheduling algorithms visualizer", href: "https://cpu-scheduling-algorithms-visualizer.onrender.com/algorithms/" },
      ]} />

      <style>{`
        .lse-set { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
        .lse-set > div { display: grid; gap: 4px; min-width: 0; align-content: start; }
        .lse-time { display: grid; gap: 5px; }
        .lse-row { display: grid; grid-template-columns: 74px minmax(0, 1fr); gap: 8px; align-items: center; }
        .lse-row > span { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
        .lse-track { position: relative; height: 20px; border: 1px solid var(--line); background: var(--bg); overflow: hidden; }
        .lse-track i { position: absolute; top: 3px; bottom: 3px; background: var(--ink-2); opacity: .55; }
        .lse-track i.api { background: var(--accent); opacity: 1; }
        .lse-track em { position: absolute; top: 0; bottom: 0; border-left: 2px solid var(--pain); }
        .lse-wait { position: absolute; top: 3px; bottom: 3px; background: repeating-linear-gradient(135deg, var(--pain) 0 2px, transparent 2px 6px); }
        .lse-axis { margin: 0; font-size: .78rem; color: var(--ink-2); }
      `}</style>
    </PgFrame>
  );
}
