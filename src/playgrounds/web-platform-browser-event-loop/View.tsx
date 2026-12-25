"use client";
import { useEffect, useRef } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SLICES, WAYS, init, step, type Order, type Way } from "./model";

const NAME: Record<Way, string> = { loop: "one loop", micro: "await in every step", task: "a new task for every step", worker: "a worker" };
const CODE: Record<Way, string> = {
  loop: "for (const part of job) work(part);",
  micro: "for (const part of job) { work(part); await null; }",
  task: "for (const part of job) { work(part); await new Promise((go) => setTimeout(go)); }",
  worker: "worker.postMessage(job);",
};

const burn = (ms: number) => { const end = performance.now() + ms; while (performance.now() < end) { /* busy on purpose */ } };

async function work(way: Way, ms: number): Promise<void> {
  if (way === "loop") return burn(ms);
  if (way === "worker") {
    const url = URL.createObjectURL(new Blob(["onmessage = (e) => { const end = performance.now() + e.data; while (performance.now() < end) {} postMessage(0); };"], { type: "text/javascript" }));
    const worker = new Worker(url);
    await new Promise((done) => { worker.onmessage = done; worker.onerror = done; worker.postMessage(ms); });
    worker.terminate();
    URL.revokeObjectURL(url);
    return;
  }
  for (let i = 0; i < SLICES; i++) {
    burn(ms / SLICES);
    await (way === "micro" ? null : new Promise((go) => setTimeout(go)));
  }
}

export default function LoopPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const bar = useRef<HTMLElement>(null);
  const gap = useRef({ last: 0, max: 0 });

  // moves once for every picture the browser draws, and remembers the longest pause
  useEffect(() => {
    if (!s.running) return;
    let id = 0;
    const from = performance.now();
    const frame = () => {
      const now = performance.now();
      if (gap.current.last) gap.current.max = Math.max(gap.current.max, now - gap.current.last);
      gap.current.last = now;
      if (bar.current) bar.current.style.left = `${reduced ? 0 : ((now - from) / 12) % 100}%`;
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [s.running, reduced]);

  const lines = () => {
    dispatch({ type: "clearLog" });
    const log = (line: string) => dispatch({ type: "log", line });
    setTimeout(() => log("timer"), 0);
    void Promise.resolve().then(() => log("promise"));
    log("end of the code");
  };

  const start = () => {
    const { way, ms } = s;
    gap.current = { last: 0, max: 0 };
    dispatch({ type: "start" });
    // let the page draw "running" first
    setTimeout(async () => {
      const from = performance.now();
      gap.current.last = from;
      await work(way, ms);
      const total = performance.now() - from;
      // one more picture, so that the pause at the end is measured as well
      requestAnimationFrame(() => setTimeout(() => dispatch({ type: "done", way, total: Math.round(total), gap: Math.round(gap.current.max) }), 60));
    }, 80);
  };

  const now = s.results[s.way];
  const seen = WAYS.filter((w) => s.results[w]?.total);
  const max = Math.max(s.ms, ...seen.map((w) => s.results[w]!.gap));
  const best = seen.filter((w) => s.results[w]!.gap < s.ms / 3);
  const worst = seen.filter((w) => s.results[w]!.gap >= s.ms / 3);

  return (
    <PgFrame title="Freeze the page" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<Order>
        question="The lines below set a timer of 0 ms, then use a finished promise, then log “end of the code”. What comes right after “end of the code”?"
        options={[{ value: "timer", label: "The timer, it was first" }, { value: "promise", label: "The promise" }, { value: "both", label: "It varies" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.ran} answer="promise"
        explain="Both wait for the running code. Then the microtasks are emptied, and only after that the next task is taken. A timer is a task."
      />
      <div className="pg-card">
        <pre className="web-loop-code"><code>{`setTimeout(() => log("timer"), 0);\nPromise.resolve().then(() => log("promise"));\nlog("end of the code");`}</code></pre>
        <div className="web-loop-row"><PgButton primary={!s.ran} onClick={lines}>Run these lines</PgButton>
          <ol className="web-loop-log" aria-live="polite" aria-label="Log">{s.log.map((l, i) => <li key={i}>{l}</li>)}</ol></div>
      </div>

      <div className="pg-card">
        <span className="label">A job of {s.ms} ms, on this page</span>
        <PgChoice<Way> label="How the job runs" value={s.way} options={WAYS.map((w) => ({ value: w, label: NAME[w] }))} onChange={(way) => dispatch({ type: "way", way })} />
        <code className="web-loop-line">{CODE[s.way]}</code>
        <PgChoice<string> label="Length of the job" value={String(s.ms)} options={["400", "1000", "2000"].map((v) => ({ value: v, label: `${v} ms` }))} onChange={(v) => dispatch({ type: "ms", ms: Number(v) })} />
        <div className="web-loop-track" aria-hidden="true"><i ref={bar} /></div>
        <div className="web-loop-row">
          <PgButton primary onClick={start} disabled={s.running}>{s.running ? "Running" : "Start the job"}</PgButton>
          <button className="pg-btn web-loop-count" onClick={(e) => dispatch({ type: "click", waited: Math.round(performance.now() - e.timeStamp) })}>Press me while it runs · {s.clicks}</button>
        </div>
        <p className="pg-explain" aria-live="polite">
          {s.running ? "The job is running." : now?.total ? `The page could not draw for ${now.gap} ms.${now.click !== null ? ` Your press waited ${now.click} ms.` : " You did not press the counter this time."}` : "The bar moves whenever your browser can draw. Start the job, then press the counter at once."}
        </p>
      </div>

      {seen.length > 0 && (
        <div className="pg-card">
          <span className="label">Longest time without a picture</span>
          <div className="web-loop-bars">
            {WAYS.map((w) => {
              const r = s.results[w];
              return (
                <div key={w}><span>{NAME[w]}</span><span className="bar"><i className={r && r.gap < s.ms / 3 ? "good" : ""} style={{ width: r?.total ? `${Math.max(1, (r.gap / max) * 100)}%` : 0 }} /></span>
                  <b>{r?.total ? `${r.gap} ms` : "not yet"}</b><small>{r?.total ? `job took ${r.total} ms${r.click !== null ? `, press waited ${r.click} ms` : ""}` : ""}</small></div>
              );
            })}
          </div>
        </div>
      )}
      {best.length > 0 && worst.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">On your computer</span>
          <p>With {NAME[worst[worst.length - 1]]}, the page stood still for {s.results[worst[worst.length - 1]]!.gap} ms. With {NAME[best[0]]}, the longest pause was {s.results[best[0]]!.gap} ms.</p>
          <p className="pg-takeaway">{s.results.micro && worst.includes("micro") ? `${SLICES} awaits did not help, because each one continued before the page could do anything else. Give way with a new task, or use another thread.` : "Try await in every step as well. It looks like giving way."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "Jake Archibald, Tasks, microtasks, queues and schedules", href: "https://jakearchibald.com/2015/tasks-microtasks-queues-and-schedules/" },
        { title: "MDN, JavaScript execution model", href: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Execution_model" },
      ]} />
      <p className="pg-note">Nothing here is simulated. The numbers change a little from run to run. Do not leave this tab while a job runs, because browsers stop drawing hidden pages.</p>
    </PgFrame>
  );
}

const CSS = `
.web-loop-code { margin: 0; overflow-x: auto; background: var(--surface); border: 1px solid var(--line); padding: 8px 10px; line-height: 1.6; }
.web-loop-code code, .web-loop-line { background: none; padding: 0; font-size: .74rem; }
.web-loop-line { overflow-wrap: anywhere; color: var(--ink-2); }
.web-loop-row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
.web-loop-log { list-style: none; display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; min-height: 26px; font-family: var(--f-code); font-size: .74rem; }
.web-loop-log li { border: 1px solid var(--accent); padding: 2px 8px; background: var(--hl); }
.web-loop-track { position: relative; height: 22px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.web-loop-track i { position: absolute; top: 3px; bottom: 3px; left: 0; width: 14px; background: var(--accent); }
.web-loop-count { min-height: 44px; font-variant-numeric: tabular-nums; }
.web-loop-bars { display: grid; gap: 8px; }
.web-loop-bars > div { display: grid; grid-template-columns: 11em minmax(0, 1fr) 5em; gap: 2px 10px; align-items: center; font-size: .88rem; }
.web-loop-bars .bar { height: 10px; background: var(--surface-2); }
.web-loop-bars .bar i { display: block; height: 100%; background: var(--pain); }
.web-loop-bars .bar i.good { background: var(--good); }
.web-loop-bars b { font-family: var(--f-code); font-size: .76rem; text-align: right; }
.web-loop-bars small { grid-column: 2 / -1; color: var(--ink-2); font-size: .78rem; }
@media (max-width: 560px) { .web-loop-bars > div { grid-template-columns: minmax(0, 1fr) 5em; } .web-loop-bars > div > :first-child, .web-loop-bars small { grid-column: 1 / -1; } }
`;
