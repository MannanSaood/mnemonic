"use client";
import { useEffect, useMemo, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CORES, G_STACK, N, POOL_OPTIONS, RATE_PER_SEC, THREAD_STACK, TICK_MS,
  bytes, cells, designName, exitName, fmt, init, step, why,
  type Config, type Design, type Exit, type Guess, type LoopVar, type RunResult, type State,
} from "./model";

const CSS = `
.gb-controls { display: grid; gap: 6px; }
.gb-controls > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.gb-sub { font-family: var(--f-code); font-size: .6rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); min-width: 9.5em; }
.gb-code { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--bg); font-family: var(--f-code); font-size: .74rem; line-height: 1.45; overflow-x: auto; white-space: pre; }
.gb-code .hot { color: var(--pain); font-weight: 700; }
.gb-code .cm { color: var(--ink-2); }
.gb-board { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 2px; }
.gb-cell { position: relative; aspect-ratio: 1; border: 1px solid var(--line); background: var(--bg); overflow: hidden; }
.gb-cell i { position: absolute; left: 0; right: 0; display: block; transition: height .15s var(--ease), bottom .15s var(--ease); }
.gb-cell i.sent { bottom: 0; background: var(--accent); }
.gb-cell i.rej { background: var(--pain); }
.gb-cell i.lost { background: repeating-linear-gradient(45deg, var(--pain-bg), var(--pain-bg) 3px, transparent 3px, transparent 6px); }
.gb-cell.hot { outline: 2px solid var(--pain); outline-offset: -2px; }
.gb-legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: .78rem; color: var(--ink-2); }
.gb-legend span::before { content: ""; display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; border: 1px solid var(--line); }
.gb-legend .sent::before { background: var(--accent); }
.gb-legend .rej::before { background: var(--pain); }
.gb-legend .lost::before { background: repeating-linear-gradient(45deg, var(--pain-bg), var(--pain-bg) 2px, transparent 2px, transparent 4px); }
.gb-runs { width: 100%; border-collapse: collapse; font-size: .8rem; }
.gb-runs th, .gb-runs td { border: 1px solid var(--line); padding: 3px 5px; text-align: right; font-variant-numeric: tabular-nums; }
.gb-runs th:first-child, .gb-runs td:first-child { text-align: left; }
.gb-runs th { font-family: var(--f-code); font-size: .56rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.gb-runs td.bad { color: var(--pain); font-weight: 700; }
.gb-wrap { overflow-x: auto; }
.gb-why { margin: 0; font-size: .92rem; }
@media (prefers-reduced-motion: reduce) { .gb-cell i { transition: none; } }
`;

const secs = (ticks: number) => `${((ticks * TICK_MS) / 1000).toFixed(1)} s`;

function Code({ c }: { c: Config }) {
  const old = c.loopvar === "go121" && c.design !== "threads";
  const wait = c.exit === "wait";
  const L: { t: string; hot?: boolean; cm?: boolean }[] = [];
  L.push({ t: `// go.mod: go ${old ? "1.21" : "1.22"}`, cm: true, hot: old });
  if (c.design === "threads") {
    L.push({ t: "for _, inv := range invs { // one OS thread each" });
    L.push({ t: "    t := startThread(send, inv)" });
    if (wait) L.push({ t: "    threads = append(threads, t)" });
    L.push({ t: "}" });
    if (wait) L.push({ t: "joinAll(threads)" });
  } else if (c.design === "goroutines") {
    if (wait) L.push({ t: "var wg sync.WaitGroup" });
    L.push({ t: "for _, inv := range invs {" });
    if (wait) {
      L.push({ t: "    wg.Add(1)" });
      L.push({ t: "    go func() { defer wg.Done(); send(inv) }()", hot: old });
    } else L.push({ t: "    go func() { send(inv) }()", hot: old });
    L.push({ t: "}" });
    if (wait) L.push({ t: "wg.Wait()" });
  } else {
    L.push({ t: "var g errgroup.Group" });
    L.push({ t: `g.SetLimit(${c.pool}) // g.Go blocks while ${c.pool} are in flight` });
    L.push({ t: "for _, inv := range invs {" });
    L.push({ t: "    g.Go(func() error { return send(inv) })", hot: old });
    L.push({ t: "}" });
    if (wait) L.push({ t: "g.Wait()" });
  }
  if (c.exit === "sleep") L.push({ t: "time.Sleep(2 * time.Second) // let the sends finish", hot: true });
  if (c.exit === "return") L.push({ t: "return // main returns", hot: true });
  return (
    <pre className="gb-code" aria-label="The code this run executes">
      {L.map((l, i) => <div key={i} className={l.hot ? "hot" : l.cm ? "cm" : undefined}>{l.t}</div>)}
    </pre>
  );
}

function Board({ st }: { st: State }) {
  const run = st.run;
  const t = st.cursor;
  const data = useMemo(() => (run ? cells(run, t) : null), [run, t]);
  // the customer who received the most email, when the loop variable was shared
  const hot = useMemo(() => {
    if (!run || run.result.maxToOne <= 1 || t < run.endTick) return -1;
    let best = 0;
    for (let r = 0; r < N; r++) if (run.received[r] > run.received[best]) best = r;
    return Math.floor(best / 100);
  }, [run, t]);
  return (
    <div>
      <div className="gb-board" role="img" aria-label={data ? `Customers: ${data.reduce((a, c) => a + c.sent, 0)} emailed, ${data.reduce((a, c) => a + c.rejected, 0)} got a 429, ${data.reduce((a, c) => a + c.lost, 0)} lost` : "No run yet"}>
        {Array.from({ length: 100 }, (_, i) => {
          const c = data?.[i];
          return (
            <span key={i} className={"gb-cell" + (i === hot ? " hot" : "")} title={`Customers ${fmt(i * 100 + 1)} to ${fmt(i * 100 + 100)}`}>
              {c && <i className="sent" style={{ height: `${c.sent}%` }} />}
              {c && <i className="rej" style={{ bottom: `${c.sent}%`, height: `${c.rejected}%` }} />}
              {c && <i className="lost" style={{ bottom: `${c.sent + c.rejected}%`, height: `${c.lost}%` }} />}
            </span>
          );
        })}
      </div>
      <div className="gb-legend" aria-hidden="true">
        <span className="sent">emailed</span><span className="rej">429, not sent</span><span className="lost">lost when main returned</span>
      </div>
    </div>
  );
}

function Stats({ st }: { st: State }) {
  const run = st.run;
  const f = run ? run.frames[st.cursor] : null;
  const threads = st.config.design === "threads";
  const r = run?.result;
  return (
    <dl className="pg-stats">
      <div><dt>Time</dt><dd>{run ? secs(st.cursor) : "0.0 s"}</dd></div>
      <div className={threads && (f?.osThreads ?? 0) > 100 ? "bad" : ""}><dt>OS threads</dt><dd>{f ? fmt(f.osThreads) : "1"}</dd></div>
      <div><dt>{threads ? "Threads sending" : "Goroutines sending"}</dt><dd>{f ? fmt(f.alive) : "0"}</dd></div>
      <div className={threads && (f?.stack ?? 0) > 1024 ** 3 ? "bad" : ""}><dt>Stack reserved</dt><dd>{f ? bytes(f.stack) : "0 KiB"}</dd></div>
      <div><dt>Emails sent</dt><dd>{f ? fmt(f.delivered) : 0} / {fmt(N)}</dd></div>
      <div className={(f?.rejected ?? 0) > 0 ? "bad" : ""}><dt>429 rejected</dt><dd>{f ? fmt(f.rejected) : 0}</dd></div>
      <div className={run && st.cursor >= run.endTick && (r?.lost ?? 0) > 0 ? "bad" : ""}><dt>Lost at exit</dt><dd>{run && st.cursor >= run.endTick ? fmt(r!.lost) : "0"}</dd></div>
      <div className={run && st.cursor >= run.endTick && r!.reached < N ? "bad" : ""}><dt>Customers reached</dt><dd>{run && st.cursor >= run.endTick ? fmt(r!.reached) : "…"}</dd></div>
    </dl>
  );
}

function Runs({ runs }: { runs: RunResult[] }) {
  if (!runs.length) return null;
  return (
    <div className="gb-wrap">
      <table className="gb-runs">
        <caption className="label" style={{ textAlign: "left" }}>Your runs</caption>
        <thead><tr><th>Design</th><th>main</th><th>Limit</th><th>Time</th><th>Peak stack</th><th>Sent</th><th>429</th><th>Lost</th><th>Reached</th></tr></thead>
        <tbody>
          {runs.map((r, i) => (
            <tr key={i}>
              <td>{designName(r.config)}{r.config.loopvar === "go121" && r.config.design !== "threads" ? " (go 1.21)" : ""}</td>
              <td>{exitName(r.config.exit)}</td>
              <td>{r.config.limit ? `${RATE_PER_SEC}/s` : "none"}</td>
              <td>{r.seconds.toFixed(1)} s</td>
              <td className={r.peakStack > 1024 ** 3 ? "bad" : ""}>{bytes(r.peakStack)}</td>
              <td>{fmt(r.delivered)}</td>
              <td className={r.rejected ? "bad" : ""}>{fmt(r.rejected)}</td>
              <td className={r.lost ? "bad" : ""}>{fmt(r.lost)}</td>
              <td className={r.reached < N ? "bad" : ""}>{fmt(r.reached)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ runs }: { runs: RunResult[] }) {
  const last = runs[runs.length - 1];
  if (!last) return null;
  const g = [...runs].reverse().find((r) => r.config.design === "goroutines");
  const th = [...runs].reverse().find((r) => r.config.design === "threads");
  const clean = [...runs].reverse().find((r) => r.config.limit && r.rejected === 0 && r.lost === 0 && r.reached === N);
  const parts: string[] = [];
  if (g && th) parts.push(`For the same ${fmt(N)} emails your thread run reserved ${bytes(th.peakStack)} of stack on ${fmt(th.peakThreads)} OS threads; your goroutine run reserved ${bytes(g.peakStack)} on ${g.peakThreads}.`);
  if (clean) parts.push(`With the ${RATE_PER_SEC}/s limit on, ${designName(clean.config)} sent all ${fmt(N)} in ${clean.seconds.toFixed(0)} s with no 429s.`);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your result</span>
      <p className="gb-why">{why(last)}</p>
      {parts.length > 0 && <p>{parts.join(" ")}</p>}
      <p className="pg-takeaway">
        Goroutines make starting work almost free ({bytes(G_STACK)} of stack against {bytes(THREAD_STACK)} for a thread), so the limits move:
        main must wait for them, each closure needs its own value, and the fan-out must be bounded by what is downstream. Here that is
        {" "}{RATE_PER_SEC} requests a second × 0.2 s per call = 20 in flight.
      </p>
    </div>
  );
}

const GUESSES: { value: Guess; label: string }[] = [
  { value: "mb20", label: "About 20 MB" },
  { value: "mb800", label: "About 800 MB" },
  { value: "gb80", label: "About 80 GB" },
];

export default function InvoiceMailer() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [playing, setPlaying] = useState(false);
  const c = st.config;
  const done = st.recorded;
  const per = st.run ? Math.max(1, Math.ceil(st.run.endTick / 50)) : 1;
  useEffect(() => {
    if (!playing || done) { if (done) setPlaying(false); return; }
    const t = setInterval(() => dispatch({ type: "advance", ticks: per }), 80);
    return () => clearInterval(t);
  }, [playing, done, per, dispatch]);

  const run = () => {
    setPlaying(false);
    if (reduced) { dispatch({ type: "finish" }); return; }
    dispatch({ type: "start" });
    setPlaying(true);
  };
  const set = (patch: Partial<Config>) => { setPlaying(false); dispatch({ type: "config", patch }); };
  const revealed = st.runs.some((r) => r.config.design === "goroutines");

  return (
    <PgFrame title="Invoice mailer" onReset={() => { setPlaying(false); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Month end: email {fmt(N)} customers that their invoice is ready. Each send is an HTTP call to an email API that takes 200 ms
        (one in 20 takes 3 s). <b>Choose how the sends are started, then break it: let main return early, use an old go.mod, or turn on
        the provider&apos;s limit of {RATE_PER_SEC} requests a second.</b> Each square is 100 customers.
      </p>

      <PgPredict<Guess>
        question={`One goroutine per email: ${fmt(N)} goroutines alive at once, each waiting on the network. How much stack do they reserve in total?`}
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed}
        answer="mb20"
        explain={`A goroutine starts with ${bytes(G_STACK)} of stack, so ${fmt(N)} of them reserve about 20 MB. A thread reserves ${bytes(THREAD_STACK)} of address space by default, so ${fmt(N)} threads reserve about 80 GB of it. Run the thread design to see it.`}
      />

      <div className="gb-controls">
        <div><span className="gb-sub">Start each send as</span>
          <PgChoice<Design> label="Start each send as" value={c.design}
            options={[{ value: "threads", label: "Thread per email" }, { value: "goroutines", label: "Goroutine per email" }, { value: "pool", label: "errgroup + SetLimit" }]}
            onChange={(v) => set({ design: v })} />
        </div>
        {c.design === "pool" && (
          <div><span className="gb-sub">SetLimit</span>
            <PgChoice label="SetLimit" value={String(c.pool)} options={POOL_OPTIONS.map((n) => ({ value: String(n), label: String(n) }))}
              onChange={(v) => set({ pool: +v })} />
          </div>
        )}
        <div><span className="gb-sub">After the loop, main</span>
          <PgChoice<Exit> label="After the loop, main" value={c.exit}
            options={[{ value: "wait", label: "waits for all sends" }, { value: "sleep", label: "sleeps 2 s" }, { value: "return", label: "returns" }]}
            onChange={(v) => set({ exit: v })} />
        </div>
        <div><span className="gb-sub">Email API limit</span>
          <PgChoice label="Email API limit" value={c.limit ? "on" : "off"}
            options={[{ value: "off", label: "none" }, { value: "on", label: `${RATE_PER_SEC} requests/s` }]}
            onChange={(v) => set({ limit: v === "on" })} />
        </div>
        <div><span className="gb-sub">go.mod says</span>
          <PgChoice<LoopVar> label="go.mod says" value={c.loopvar}
            options={[{ value: "go122", label: "go 1.22 or later" }, { value: "go121", label: "go 1.21" }]}
            onChange={(v) => set({ loopvar: v })} disabledOptions={c.design === "threads" ? ["go121"] : []} />
          {c.design === "threads" && <span className="gb-sub" style={{ minWidth: 0 }}>no closure here: the thread gets inv as an argument</span>}
        </div>
        <div>
          <PgButton primary onClick={run}>{st.run ? "Run again" : "Send the invoices"}</PgButton>
          <PgButton onClick={() => { setPlaying(false); dispatch({ type: "finish" }); }} disabled={done}>Skip to the end</PgButton>
        </div>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">The code this run executes</span>
          <Code c={c} />
          <span className="label">{fmt(N)} customers</span>
          <Board st={st} />
        </div>
        <div className="pg-card">
          <Stats st={st} />
          {st.run && done && <p className="gb-why" aria-live="polite">{why(st.run.result)}</p>}
          <Runs runs={st.runs} />
          <Result runs={st.runs} />
          <p className="pg-note">
            A model. One tick is {TICK_MS} ms, played back faster. Goroutines run on GOMAXPROCS {CORES} plus a spare thread; a goroutine waiting on
            the network holds no thread. Creating a thread is a system call (modelled as 20 µs each); a goroutine costs well under a microsecond.
            Stack sizes are what is reserved: a thread&apos;s 8 MiB is address space, filled in page by page.
          </p>
        </div>
      </div>

      <PgSources links={[
        { title: "Ivan Daniluk, Visualizing Concurrency in Go", href: "https://divan.dev/posts/go_concurrency_visualize/" },
        { title: "the Go blog, Fixing For Loops in Go 1.22", href: "https://go.dev/blog/loopvar-preview" },
        { title: "Go by Example, Rate Limiting", href: "https://gobyexample.com/rate-limiting" },
      ]} />
    </PgFrame>
  );
}
