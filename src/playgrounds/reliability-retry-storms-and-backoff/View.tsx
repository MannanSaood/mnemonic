"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BACK_AT_S, BUDGET_RATIO, CAPACITY, CHALLENGES, CLIENTS, FAULTS, FAULT_AT, HERD_SLOTS, LAYERS, PER_SLOT, RATE, SECONDS, WAIT_NAME,
  blipFailure, challengeDone, herd, init, simulate, step, worstCase,
  type Config, type Herd, type Run, type Wait,
} from "./model";

const num = (k: number) => Math.round(k).toLocaleString("en");

/** One user request as a tree: every box is one call, every row one layer. */
function Tree({ tries }: { tries: number[] }) {
  const W = 560, H = 150, rows = [22, 64, 106];
  const counts = [tries[0], tries[0] * tries[1], worstCase(tries)];
  const x = (row: number, i: number) => 84 + ((i + 0.5) / counts[row]) * (W - 92);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rs-chart" role="img"
      aria-label={`One failing request. The gateway makes ${counts[0]} calls, orders makes ${counts[1]}, and pricing makes ${counts[2]} calls to the database.`}>
      {rows.map((y, r) => <text key={r} x={6} y={y + 4}>{LAYERS[r]}</text>)}
      {[1, 2].map((r) => Array.from({ length: counts[r] }, (_, i) => (
        <line key={`${r}-${i}`} x1={x(r - 1, Math.floor(i / tries[r]))} y1={rows[r - 1] + 8} x2={x(r, i)} y2={rows[r] - 8} className="rs-link" />
      )))}
      {rows.map((y, r) => Array.from({ length: counts[r] }, (_, i) => (
        <rect key={`${r}-${i}`} x={x(r, i) - 6} y={y - 7} width={12} height={14} className={i === 0 ? "rs-first" : "rs-again"} />
      )))}
      <text x={W - 8} y={H - 8} textAnchor="end" className="rs-big">{counts[2]} database {counts[2] === 1 ? "call" : "calls"} for one request</text>
    </svg>
  );
}

function LoadChart({ run }: { run: Run }) {
  const W = 600, H = 210, L = 40, T = 14, B = 142, S = 160;
  const max = Math.max(500, run.peak) * 1.05, bw = (W - L - 6) / SECONDS;
  const y = (v: number) => B - (v / max) * (B - T);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rs-chart" role="img"
      aria-label={`Database calls each second, at most ${num(run.peak)}, against a capacity of ${CAPACITY}. Below, the share of users served each second.`}>
      <rect x={L + FAULT_AT * bw} y={T} width={run.config.fault * bw} height={S + 22 - T} className="rs-fault" />
      <text x={L + FAULT_AT * bw + 3} y={T - 3}>stall</text>
      {run.seconds.map((s) => (
        <g key={s.t}>
          <rect x={L + s.t * bw + 0.8} y={y(s.first)} width={bw - 1.6} height={B - y(s.first)} className="rs-first" />
          <rect x={L + s.t * bw + 0.8} y={y(s.first + s.retries)} width={bw - 1.6} height={y(s.first) - y(s.first + s.retries)} className="rs-again" />
          {s.t < SECONDS - 5 && <rect x={L + s.t * bw} y={S} width={bw - 0.6} height={20} className={s.ok >= RATE * 0.95 ? "rs-ok" : s.ok > RATE * 0.3 ? "rs-part" : "rs-lost"} />}
        </g>
      ))}
      <line x1={L} x2={W - 6} y1={y(CAPACITY)} y2={y(CAPACITY)} className="rs-cap" />
      <text x={W - 8} y={y(CAPACITY) - 4} textAnchor="end">most it can do: {CAPACITY}/s</text>
      <text x={L - 4} y={y(run.peak) + 4} textAnchor="end">{num(run.peak)}</text><text x={L - 4} y={B} textAnchor="end">0</text>
      <text x={L - 4} y={S + 14} textAnchor="end">users</text>
      {[0, 15, 30, 45].map((t) => <text key={t} x={L + t * bw} y={H - 8}>{t}s</text>)}
    </svg>
  );
}

function HerdChart({ h }: { h: Herd }) {
  const W = 600, H = 130, L = 34, T = 12, B = 106, bw = (W - L - 6) / HERD_SLOTS;
  const y = (v: number) => B - (v / CLIENTS) * (B - T);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rs-chart" role="img"
      aria-label={`Connection attempts per tenth of a second. After the database returns at ${BACK_AT_S} seconds, the tallest burst is ${h.peakAfter} attempts.`}>
      <rect x={L} y={T} width={BACK_AT_S * 10 * bw} height={B - T} className="rs-fault" />
      <text x={L + 4} y={T + 10}>database away</text>
      {h.arrivals.map((v, i) => v > 0 && <rect key={i} x={L + i * bw} y={y(v)} width={Math.max(2, bw)} height={B - y(v)} className="rs-again" />)}
      {h.accepted.map((v, i) => v > 0 && <rect key={i} x={L + i * bw} y={y(v)} width={Math.max(2, bw)} height={B - y(v)} className="rs-ok" />)}
      <line x1={L} x2={W - 6} y1={y(PER_SLOT)} y2={y(PER_SLOT)} className="rs-cap" />
      <text x={L - 4} y={T + 4} textAnchor="end">{CLIENTS}</text><text x={L - 4} y={B} textAnchor="end">0</text>
      {[0, 5, 10, 15].map((t) => <text key={t} x={L + t * 10 * bw} y={H - 6}>{t}s</text>)}
    </svg>
  );
}

const back = (r: Run) => (r.recovery === null ? "not within this minute" : r.recovery === 0 ? "at once" : `${r.recovery} s after the database`);

function takeaway(run: Run): string {
  const c = run.config, w = worstCase(c.tries);
  if (run.recovery === null) return `The database was healthy again after ${c.fault} s. It stays down because up to ${w} calls per request leave it no spare capacity to catch up, so calls keep timing out and causing more calls. Try the same ${w === 27 ? "3 tries in one layer only" : "stall with a budget"}.`;
  if (run.failedUsers === 0) return "This is what retries are for: a fault shorter than the retries last, hidden from every user.";
  if (c.budget) return "The budget lets a few retries through and stops the rest, so the database only ever saw a little more than its normal traffic. The outage lasted about as long as the fault.";
  if (w === 1) return "With no retries nothing can multiply. The cost is that every random blip now reaches a user, so keep some tries in one layer and cap them.";
  return `Retrying in fewer places keeps the load at ${w} calls per request at most. That fits what the database can do, so it catches up. A budget would make it quicker.`;
}

export default function RetryStormPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c: Config = st.config;
  const run = useMemo(() => simulate(c), [c]);
  const h = useMemo(() => herd(st.wait), [st.wait]);
  const w = worstCase(c.tries);
  const done = useMemo(() => CHALLENGES.map((ch) => challengeDone(st, ch.id)), [st]);
  const blip = blipFailure(c.tries);

  return (
    <PgFrame title="A short stall, and the retries after it" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Three services call each other in a row, and each tries a failed call 3 times. The database at the bottom stalls for 5 seconds, then is healthy again. When do users get answers again?"
        options={[{ value: "soon", label: "Within 2 s" }, { value: "ten", label: "After about 10 s" }, { value: "never", label: "Not by itself" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.started} answer="never"
        explain={`Not by itself. Each request can turn into 3 × 3 × 3 = 27 database calls, and ${RATE} requests a second become 2,700 calls against a capacity of ${CAPACITY}. The retries keep the database down after its own fault is gone.`}
      />
      {!st.started ? (
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Stall the database</PgButton></div>
      ) : (
        <>
          <div className="pg-card">
            <span className="label">Who retries</span>
            <div className="rs-ctl">
              {LAYERS.map((name, i) => (
                <div key={name}>
                  <span className="rs-k">{name}</span>
                  <PgChoice<string> label={`Tries in ${name}`} value={String(c.tries[i])} onChange={(v) => dispatch({ type: "tries", layer: i, n: Number(v) })}
                    options={[1, 2, 3].map((n) => ({ value: String(n), label: n === 1 ? "1 try" : `${n} tries` }))} />
                </div>
              ))}
            </div>
            <Tree tries={c.tries} />
            <div className="rs-ctl">
              <div><span className="rs-k">Retry budget</span>
                <PgChoice<string> label="Retry budget" value={c.budget ? "on" : "off"} onChange={(v) => dispatch({ type: "set", patch: { budget: v === "on" } })}
                  options={[{ value: "off", label: "None" }, { value: "on", label: `${BUDGET_RATIO * 100}% of calls` }]} /></div>
              <div><span className="rs-k bad">Stall lasts</span>
                <PgChoice<string> label="Length of the stall" value={String(c.fault)} onChange={(v) => dispatch({ type: "set", patch: { fault: Number(v) } })}
                  options={FAULTS.map((f) => ({ value: String(f), label: `${f} s` }))} /></div>
            </div>
          </div>

          <div className="pg-card">
            <span className="label">Calls reaching the database, and users served</span>
            <LoadChart run={run} />
            <span className="rs-legend"><i className="first" />first calls <i className="again" />retries <i className="ok" />users served <i className="lost" />users failing</span>
            <dl className="pg-stats">
              <div className={w > 4 && !c.budget ? "bad" : ""}><dt>Calls per request</dt><dd>up to {w}</dd></div>
              <div className={run.peak > CAPACITY ? "bad" : ""}><dt>Busiest second</dt><dd>{num(run.peak)}</dd></div>
              <div className={run.recovery === null || run.recovery > 3 ? "bad" : ""}><dt>Users back</dt><dd>{run.recovery === null ? "never" : `+${run.recovery} s`}</dd></div>
              <div><dt>Users failed</dt><dd>{num(run.failedUsers)}</dd></div>
            </dl>
            <p className="pg-note">On a normal day, when 1 call in 100 fails at random, {blip < 1e-9 ? "practically no user" : `${num(blip * 1e6)} users in a million`} would see an error. {w === 3 ? "Three tries in one layer is already enough." : w > 4 ? "Three tries in one layer would give 1 in a million, so the extra layers buy almost nothing." : ""}</p>
            <p className="pg-note">Model: a call waits at most 1 s for the database. The caller then moves on, but the database still works through the abandoned call.</p>
          </div>

          <div className="pg-card">
            <span className="label">When everyone fails at once, spread them out</span>
            <p className="pg-note">{CLIENTS} clients lose their connection in the same instant. The database is away for {BACK_AT_S} s, then accepts {PER_SLOT} connections every tenth of a second. Choose how long each client waits between tries.</p>
            <PgChoice<Wait> label="Wait between tries" value={st.wait} onChange={(v) => dispatch({ type: "wait", wait: v })}
              options={(Object.keys(WAIT_NAME) as Wait[]).map((k) => ({ value: k, label: WAIT_NAME[k] }))} />
            <HerdChart h={h} />
            <p className="rs-line" aria-live="polite">Biggest burst after it returns: <b>{h.peakAfter}</b> at once. Everyone connected after <b>{h.allIn === null ? "more than 16" : h.allIn.toFixed(1)} s</b>. {st.wait === "jitter" ? "The random part turns one wall of clients into a trickle the database can take." : st.wait === "doubling" ? "Longer waits, but all 600 clients still wait the same time and arrive together." : "All 600 clients keep the same rhythm, so most are turned away each time."}</p>
          </div>

          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="rs-ch">{CHALLENGES.map((ch, i) => <li key={ch.id} className={done[i] ? "done" : ""}>{done[i] ? "✓ " : ""}{ch.text}</li>)}</ol>
          </div>

          <div className="pg-result" aria-live="polite">
            <span className="label">What your {c.fault}-second stall cost</span>
            <p>With {c.tries.join(" × ")} tries{c.budget ? " and a budget" : ""}, {num(run.failedUsers)} users failed. Users were back {back(run)}.</p>
            <p className="pg-takeaway">{takeaway(run)}</p>
          </div>
        </>
      )}
      <PgSources links={[
        { title: "the AWS simulations of backoff and jitter", href: "https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/" },
        { title: "the SRE book's chapter on cascading failures", href: "https://sre.google/sre-book/addressing-cascading-failures/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rs-ctl { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.rs-ctl > div { display: grid; gap: 3px; justify-items: start; }
.rs-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.rs-k.bad { color: var(--pain); }
.rs-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.rs-chart text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.rs-chart text.rs-big { font-size: 12px; font-weight: 600; fill: var(--ink); }
.rs-link { stroke: var(--line); }
.rs-first { fill: var(--accent); } .rs-again { fill: var(--pain); }
.rs-ok { fill: var(--good); } .rs-part { fill: var(--pain-bg); } .rs-lost { fill: var(--pain); }
.rs-fault { fill: var(--pain-bg); }
.rs-cap { stroke: var(--ink); stroke-dasharray: 5 3; }
.rs-legend { font-size: .82rem; color: var(--ink-2); display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: center; }
.rs-legend i { width: 10px; height: 10px; }
.rs-legend .first { background: var(--accent); } .rs-legend .again, .rs-legend .lost { background: var(--pain); } .rs-legend .ok { background: var(--good); }
.rs-line { margin: 0; font-size: .95rem; }
.rs-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.rs-ch li.done { color: var(--good); }
@media (max-width: 560px) { .rs-chart text { font-size: 15px; } .rs-chart text.rs-big { font-size: 17px; } }
`;
