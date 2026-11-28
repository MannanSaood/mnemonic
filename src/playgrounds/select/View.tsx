"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  ADDR, ALLOWED, ANSWER, BATCH, CHALLENGES, INTERVALS, avg, caseOrder, effective, flushRun, max, step, init, wasted,
  type Action, type Batch, type CState, type Cid, type Guess, type State, type Winner,
} from "./model";

const CSS = `
.select-stage { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 10px; align-items: start; }
@media (max-width: 680px) { .select-stage { grid-template-columns: 1fr; } }
.select-code { margin: 0; font-family: var(--f-code); font-size: .74rem; line-height: 1.55; background: var(--surface); border: 1px solid var(--line); padding: 6px 0; overflow-x: auto; }
.select-code div { padding: 0 8px; white-space: pre; border-left: 3px solid transparent; }
.select-code div.win { background: var(--hl); border-left-color: var(--accent); }
.select-code div.bad { background: var(--pain-bg); border-left-color: var(--pain); }
.select-code div.off { opacity: .45; text-decoration: line-through; }
.select-chans { display: grid; gap: 6px; }
.select-chan { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 4px; }
.select-chan header { display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
.select-name { font-family: var(--f-code); font-size: .72rem; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; }
.select-addr { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
.select-chan.parked { border-style: dashed; border-color: var(--accent); }
.select-chan .pg-choice button { font-size: .72rem; }
.select-sudog { font-family: var(--f-code); font-size: .66rem; color: var(--accent); }
.select-row { display: flex; gap: 4px; flex-wrap: wrap; align-items: center; }
.select-chip { font-family: var(--f-code); font-size: .7rem; padding: 1px 6px; border: 1px solid var(--line); background: var(--bg); }
.select-chip.ok { border-color: var(--accent); color: var(--accent); font-weight: 700; }
.select-chip.no { color: var(--ink-2); }
.select-chip.fresh { animation: pg-hop .3s var(--ease) both; }
.select-trace p { margin: 2px 0; font-size: .88rem; }
.select-bars { display: grid; gap: 4px; }
.select-bar { display: grid; grid-template-columns: 7.5em minmax(0, 1fr) 3.2em; gap: 6px; align-items: center; font-family: var(--f-code); font-size: .7rem; }
.select-bar span:first-child { text-transform: uppercase; letter-spacing: .05em; }
.select-bar i { display: block; height: 12px; background: var(--accent); transition: width .3s var(--ease); }
.select-bar i.bad { background: var(--pain); }
.select-bar b { text-align: right; font-variant-numeric: tabular-nums; }
.select-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.select-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.select-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.select-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
.select-timers { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
@media (max-width: 420px) { .select-timers { grid-template-columns: 1fr; } }
.select-timer { border: 1px solid var(--line); padding: 6px 8px; display: grid; gap: 2px; }
.select-timer.bad { border-color: var(--pain); background: var(--pain-bg); }
.select-timer code { font-size: .72rem; }
.select-timer p { margin: 0; font-size: .86rem; }
@media (prefers-reduced-motion: reduce) { .select-bar i { transition: none; } .select-chip.fresh { animation: none; } }
`;

const LABEL: Record<CState, string> = { idle: "idle", ready: "ready", closed: "closed", nil: "nil" };
const STATE_LABEL: Record<Cid, Partial<Record<CState, string>>> = {
  done: { idle: "not cancelled", closed: "cancelled", nil: "nil (Background)" },
  jobs: {}, retries: {},
  tick: { idle: "not due", ready: "fired", nil: "nil" },
};
const TITLE: Record<Cid, string> = { done: "ctx.Done()", jobs: "jobs", retries: "retries", tick: "flush.C" };

type Line = { t: string; c?: Cid | "default" };
function codeLines(st: State): Line[] {
  const fixed = st.code === "fixed";
  const block: Record<Cid, Line[]> = fixed ? {
    done: [{ t: "\tcase <-ctx.Done():", c: "done" }],
    jobs: [{ t: "\tcase p, ok := <-jobs:", c: "jobs" }, { t: "\t\tif !ok { jobs = nil; continue }" }, { t: "\t\tb.add(p)" }],
    retries: [{ t: "\tcase p, ok := <-retries:", c: "retries" }, { t: "\t\tif !ok { retries = nil; continue }" }, { t: "\t\tb.add(p)" }],
    tick: [{ t: "\tcase <-tick.C:", c: "tick" }, { t: "\t\tb.flush()" }],
  } : {
    done: [{ t: "\tcase <-ctx.Done(): // listed first, so it wins?", c: "done" }, { t: "\t\tb.flush(); return" }],
    jobs: [{ t: "\tcase p := <-jobs:", c: "jobs" }, { t: "\t\tb.add(p)" }],
    retries: [{ t: "\tcase p := <-retries:", c: "retries" }, { t: "\t\tb.add(p)" }],
    tick: [{ t: "\tcase <-flush.C:", c: "tick" }, { t: "\t\tb.flush()" }],
  };
  const head: Line[] = fixed
    ? [{ t: "for jobs != nil || retries != nil {" }, { t: "\tif ctx.Err() != nil { return }" }, { t: "\tselect {" }]
    : [{ t: "for {" }, { t: "\tselect {" }];
  const body = caseOrder(st.doneLast).flatMap((c) => block[c]);
  const def: Line[] = st.hasDefault ? [{ t: "\tdefault:", c: "default" }, { t: "\t\t// nothing ready: go round again" }] : [];
  return [...head, ...body, ...def, { t: "\t}" }, { t: "}" }].map((l) => ({ ...l, t: l.t.replace(/\t/g, "    ") }));
}

function Code({ st }: { st: State }) {
  const eff = effective(st);
  const tr = st.trace;
  const win: Cid | "default" | null = tr ? (tr.kind === "default" ? "default" : tr.winner) : null;
  return (
    <pre className="select-code" aria-label="The worker loop">
      {codeLines(st).map((l, i) => {
        const off = l.c && l.c !== "default" && eff[l.c] === "nil";
        const hit = l.c && l.c === win;
        const bad = hit && (tr?.effect === "zero" || tr?.effect === "spin");
        return <div key={i} className={(bad ? "bad" : hit ? "win" : "") + (off ? " off" : "")}>{l.t}</div>;
      })}
    </pre>
  );
}

function Chans({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const eff = effective(st);
  return (
    <div className="select-chans" aria-label="Channels">
      {(["done", "jobs", "retries", "tick"] as Cid[]).map((c) => {
        const parked = st.status === "parked" && st.parkedOn.includes(c);
        return (
          <div key={c} className={"select-chan" + (parked ? " parked" : "")}>
            <header>
              <span className="select-name">{TITLE[c]}</span>
              <span className="select-addr">{eff[c] === "nil" ? "nil" : `hchan @ ${ADDR[c]}`}{st.nilled.includes(c) ? " · set to nil by the code" : ""}</span>
            </header>
            <PgChoice<CState> label={`${TITLE[c]} state`} value={st.config[c]}
              options={ALLOWED[c].map((v) => ({ value: v, label: STATE_LABEL[c][v] ?? LABEL[v] }))}
              onChange={(v) => dispatch({ type: "set", c, v })} />
            {parked && <span className="select-sudog">sudog queued here · waiting</span>}
          </div>
        );
      })}
    </div>
  );
}

function Trace({ st, reduced }: { st: State; reduced: boolean }) {
  const tr = st.trace;
  if (!tr) return <p className="pg-empty">Press Run select once to watch one select step by step.</p>;
  const fresh = reduced ? "" : " fresh";
  return (
    <div className="select-trace" aria-live="polite">
      {tr.sel && (
        <>
          <span className="label">Poll order · new random shuffle every select</span>
          <div className="select-row">
            {tr.sel.pollorder.length === 0 && <span className="select-chip no">no non-nil cases</span>}
            {tr.sel.pollorder.map((c, i) => {
              const s = tr.sel!.scanned[i];
              return <span key={c + i} className={"select-chip" + (s ? (s.ready ? " ok" : " no") : "") + fresh}>{TITLE[c]}{s ? (s.ready ? " ✓" : " ✗") : ""}</span>;
            })}
          </div>
          <span className="label">Lock order · by hchan address, same every time</span>
          <div className="select-row">
            {tr.sel.lockorder.map((c) => <span key={c} className="select-chip">{TITLE[c]}</span>)}
          </div>
        </>
      )}
      <p>
        {tr.kind === "check" && "ctx.Err() at the loop top saw the cancel. The worker returned before reaching select."}
        {tr.kind === "case" && <>Pass 1 took <b>{TITLE[tr.winner!]}</b>, the first ready case in this poll order.</>}
        {tr.kind === "default" && <>Pass 1 found nothing ready, so <b>default</b> ran without parking.</>}
        {tr.kind === "park" && <>Nothing ready, no default: pass 2 queued {st.parkedOn.length} sudogs and <b>parked</b>. Make a channel ready to wake it.</>}
        {tr.kind === "forever" && <>Every case is nil and there is no default: parked on <b>nothing</b>. It can never wake.</>}
        {tr.kind === "wake" && <>Woken by <b>{TITLE[tr.winner!]}</b>. Pass 3 removed {tr.dequeued.length} sudog{tr.dequeued.length === 1 ? "" : "s"} from {tr.dequeued.map((c) => TITLE[c]).join(", ") || "no other channel"}.</>}
      </p>
      <p className="muted">Worker: {st.status === "returned" ? "returned (the next run starts a new worker)" : st.status}</p>
    </div>
  );
}

const ROWS: { k: Winner | "check"; label: string }[] = [
  { k: "done", label: "ctx.Done()" }, { k: "jobs", label: "jobs" }, { k: "retries", label: "retries" },
  { k: "tick", label: "flush.C" }, { k: "default", label: "default" }, { k: "check", label: "ctx.Err() check" },
];

function Histogram({ b }: { b: Batch }) {
  const total = Math.max(1, b.selects + b.checks);
  const count = (k: Winner | "check") => (k === "check" ? b.checks : b.wins[k]);
  return (
    <div className="select-bars" role="list" aria-label="Which case won">
      {ROWS.filter((r) => count(r.k) > 0 || (r.k !== "check" && r.k !== "default")).map((r) => {
        const n = count(r.k);
        const bad = (r.k === "default") || ((r.k === "jobs" || r.k === "retries") && b.config[r.k] === "closed" && b.code === "naive");
        return (
          <div key={r.k} className="select-bar" role="listitem" aria-label={`${r.label}: ${n}`}>
            <span>{r.label}</span>
            <span><i className={bad ? "bad" : ""} style={{ width: `${(n / total) * 100}%` }} /></span>
            <b>{n}</b>
          </div>
        );
      })}
    </div>
  );
}

function BatchStats({ b }: { b: Batch }) {
  return (
    <dl className="pg-stats">
      <div><dt>Selects</dt><dd>{b.selects}</dd></div>
      <div><dt>Pushes handled</dt><dd>{b.pushes}</dd></div>
      <div className={b.zeros + b.spins ? "bad" : ""}><dt>Did nothing</dt><dd>{b.zeros + b.spins}</dd></div>
      {b.shutdowns > 0 && <div className={max(b.afterCancel) ? "bad" : ""}><dt>After cancel · avg / worst</dt><dd>{avg(b.afterCancel).toFixed(2)} / {max(b.afterCancel)}</dd></div>}
      {b.parkedAt !== null && <div><dt>Parked at select</dt><dd>{b.parkedAt}</dd></div>}
    </dl>
  );
}

function Timers({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const t = flushRun(st.interval, "ticker");
  const a = flushRun(st.interval, "after");
  const s = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  return (
    <div className="pg-card">
      <span className="label">The flush timer · 10 s of traffic, flush wanted every 1 s</span>
      <div className="select-row">
        <span className="label">A push every</span>
        <PgChoice<string> label="Push interval" value={String(st.interval)}
          options={INTERVALS.map((ms) => ({ value: String(ms), label: `${ms} ms` }))}
          onChange={(v) => dispatch({ type: "interval", ms: Number(v) })} />
      </div>
      <div className="select-timers">
        <div className={"select-timer" + (a.flushes === 0 ? " bad" : "")}>
          <code>case &lt;-time.After(time.Second):</code>
          <p>{a.flushes} flushes · {a.timers} timers made</p>
          <p>Oldest push waited {s(a.maxWaitMs)}{a.stranded ? ` · ${a.stranded} still unsent` : ""}</p>
        </div>
        <div className="select-timer">
          <code>tick := time.NewTicker(time.Second)</code>
          <p>{t.flushes} flushes · {t.timers} timer made</p>
          <p>Oldest push waited {s(t.maxWaitMs)}</p>
        </div>
      </div>
      <p className="muted">time.After starts a new one-second timer each time the loop goes round. Any push that arrives first restarts the wait.</p>
    </div>
  );
}

function Result({ st }: { st: State }) {
  const b = st.batch;
  if (!b) return null;
  const a = flushRun(st.interval, "after");
  const parts: string[] = [];
  if (b.shutdowns > 0 && b.selects > 0) {
    parts.push(`Over your ${b.selects} selects, ctx.Done() won ${b.wins.done} and jobs won ${b.wins.jobs}, so each of your ${b.shutdowns} shutdowns handled ${avg(b.afterCancel).toFixed(2)} more pushes after cancel on average, and the worst handled ${max(b.afterCancel)}.`);
  } else if (b.checks > 0) {
    parts.push(`With the ctx.Err() check at the top of the loop, all ${b.checks} of your shutdowns returned before the select, handling 0 pushes after cancel.`);
  } else {
    parts.push(`Over your ${b.selects} selects the worker handled ${b.pushes} pushes and ${b.flushes} flushes.`);
  }
  if (b.zeros) parts.push(`${b.zeros} selects (${Math.round(wasted(b) * 100)}%) took the zero Push from a closed channel: a core spinning on nothing.`);
  if (b.spins) parts.push(`${b.spins} selects ran default and went straight round: a busy loop.`);
  if (b.nilled) parts.push(`The fixed code set a closed channel to nil ${b.nilled === 1 ? "once" : `${b.nilled} times`}${b.parkedAt !== null ? `, then parked at select ${b.parkedAt}` : ""}.`);
  parts.push(`And with a push every ${st.interval} ms, time.After flushed ${a.flushes} times in 10 s.`);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>{parts.join(" ")}</p>
      <p className="pg-takeaway">
        A select has no first case. The runtime shuffles the ready ones every time, so priority needs a check outside
        the select. A closed channel is always ready and a nil one never is, so set a drained channel to nil.
        And make the timer once, outside the loop.
      </p>
    </div>
  );
}

const GUESSES: { value: Guess; label: string }[] = [
  { value: "all", label: "All 1,000: it is written first" },
  { value: "half", label: "About 500" },
  { value: "few", label: "Almost never: jobs keeps it busy" },
];

export default function SelectPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const b = st.batch;
  return (
    <PgFrame title="One select, four channels" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A push-notification batcher loops over one <code>select</code>. Set each channel ready, idle, closed or nil,
        then run the select once to see the runtime&apos;s steps, or 1,000 times to see the pattern.
        <b> Watch which case wins, and how often.</b>
      </p>

      <PgPredict<Guess>
        question="Shutdown has begun: ctx is cancelled, and jobs still has pushes queued. ctx.Done() is the first case in the source. Over 1,000 selects, how often does it win?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={b !== null}
        answer={ANSWER}
        explain={b && b.selects
          ? `ctx.Done() won ${b.wins.done} of ${b.selects}. Both cases were ready, and selectgo picks among ready cases in a fresh random order every time. Source order counts for nothing.`
          : "Both cases are ready, and selectgo picks among ready cases in a fresh random order every time, so each wins about half. Source order counts for nothing."}
      />

      <div className="pg-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <PgButton primary onClick={() => dispatch({ type: "once" })} disabled={st.status === "parked"}
          title={st.status === "parked" ? "Parked: make a channel ready to wake it" : "Run one select"}>Run select once</PgButton>
        <PgButton onClick={() => dispatch({ type: "batch" })}>Run {BATCH.toLocaleString("en")}×</PgButton>
        <PgChoice<string> label="Code" value={st.code} onChange={(v) => dispatch({ type: "setCode", code: v as State["code"] })}
          options={[{ value: "naive", label: "Naive loop" }, { value: "fixed", label: "Fixed loop" }]} />
        <PgChoice<string> label="Default case" value={st.hasDefault ? "on" : "off"} onChange={(v) => dispatch({ type: "setDefault", on: v === "on" })}
          options={[{ value: "off", label: "No default" }, { value: "on", label: "default:" }]} />
        <PgChoice<string> label="Where ctx.Done() is written" value={st.doneLast ? "last" : "first"} onChange={(v) => dispatch({ type: "setOrder", doneLast: v === "last" })}
          options={[{ value: "first", label: "Done first" }, { value: "last", label: "Done last" }]} />
      </div>

      <div className="select-stage">
        <div style={{ display: "grid", gap: 8 }}>
          <Code st={st} />
          <div className="pg-card">
            <span className="label">What selectgo did</span>
            <Trace st={st} reduced={reduced} />
          </div>
        </div>
        <Chans st={st} dispatch={dispatch} />
      </div>

      {b && (
        <div className="pg-card">
          <span className="label">{BATCH.toLocaleString("en")} selects · which case won</span>
          <Histogram b={b} />
          <BatchStats b={b} />
        </div>
      )}

      <Timers st={st} dispatch={dispatch} />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">What the runtime did, newest first</span>
          <PgLog entries={st.log} empty="Nothing yet." reduced={reduced} />
        </div>
        <div className="pg-card">
          <span className="label">Challenges</span>
          <ul className="select-goals" aria-label="Challenges">
            {CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}
          </ul>
        </div>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "runtime/select.go", href: "https://github.com/golang/go/blob/master/src/runtime/select.go" },
        { title: "Go by Example: Select and Timeouts", href: "https://gobyexample.com/select" },
        { title: "the Go blog's Go Concurrency Patterns: Timing out, moving on", href: "https://go.dev/blog/concurrency-timeouts" },
      ]} />
    </PgFrame>
  );
}
