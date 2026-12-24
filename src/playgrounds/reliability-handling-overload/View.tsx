"use client";
import { useEffect, useMemo, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BASE, CAPACITY, CHALLENGES, CLASSES, FLOOD_AT, MAX_EXPORTS, POLICY_NAME, SECONDS, TIMEOUT_S,
  challengeDone, init, simulate, step, sweep,
  type Config, type Policy, type RejectCost, type Run, type Second,
} from "./model";

const n = (k: number) => Math.round(k).toLocaleString("en");
const total = (s: Second) => s.good.reduce((a, b) => a + b, 0);

/** One hundred cells: one second of the server's CPU, coloured by what it was spent on. */
function CpuGrid({ s }: { s: Second }) {
  const parts: [string, number][] = [["pay", s.good[0]], ["dash", s.good[1]], ["exp", s.good[2]], ["late", s.late], ["rej", s.rejecting]];
  const cells: string[] = [];
  let acc = 0;
  for (const [k, v] of parts) { acc += v; while (cells.length < Math.round(acc) && cells.length < 100) cells.push(k); }
  while (cells.length < 100) cells.push("idle");
  return (
    <div className="ho-grid" role="img" aria-label={`Second ${s.t}, where the CPU went: payments ${n(s.good[0])}%, dashboards ${n(s.good[1])}%, exports ${n(s.good[2])}%, answers nobody waited for ${n(s.late)}%, writing refusals ${n(s.rejecting)}%, idle ${n(s.idle)}%.`}>
      {cells.map((k, i) => <i key={i} className={k} />)}
    </div>
  );
}

function Timeline({ run, at }: { run: Run; at: number }) {
  const W = 600, H = 120, L = 34, B = 100, T = 10;
  const bw = (W - L - 4) / SECONDS;
  const y = (v: number) => B - (Math.min(v, CAPACITY) / CAPACITY) * (B - T);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="ho-chart" role="img" aria-label={`Answers in time per second over ${SECONDS} seconds. The exports start at second ${FLOOD_AT}.`}>
      <rect x={L + at * bw} y={T} width={bw} height={B - T} className="ho-now" />
      {run.seconds.map((s) => {
        let base = 0;
        return s.good.map((g, i) => { const y0 = y(base + g), h = y(base) - y0; base += g; return <rect key={`${s.t}-${i}`} x={L + s.t * bw + 1} y={y0} width={bw - 2} height={Math.max(0, h)} className={["f-pay", "f-dash", "f-exp"][i]} />; });
      })}
      <line x1={L + FLOOD_AT * bw} x2={L + FLOOD_AT * bw} y1={T - 6} y2={B} className="ho-mark" />
      <text x={L + FLOOD_AT * bw + 4} y={T + 2}>exports start</text>
      <text x={L - 4} y={T + 4} textAnchor="end">100</text><text x={L - 4} y={B} textAnchor="end">0</text>
      {[0, 10, 20, 30].map((t) => <text key={t} x={L + t * bw} y={H - 6}>{t}s</text>)}
    </svg>
  );
}

function Curve({ c }: { c: Config }) {
  const W = 600, H = 190, L = 34, B = 160, T = 14;
  const x = (o: number) => L + ((o - 60) / 240) * (W - L - 14), y = (v: number) => B - (v / 110) * (B - T);
  const all = useMemo(() => sweep({ policy: "all", exports: 0, reject: "cheap", throttle: false }), []);
  const { policy, reject, throttle } = c;
  const mine = useMemo(() => sweep({ policy, reject, throttle, exports: 0 }), [policy, reject, throttle]);
  const here = useMemo(() => simulate({ policy, reject, throttle, exports: c.exports }).end, [policy, reject, throttle, c.exports]);
  const line = (pts: { offered: number; goodput: number; payments: number }[], k: "goodput" | "payments") => pts.map((p) => `${x(p.offered)},${y(p[k])}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="ho-chart" role="img" aria-label={`Answers in time against requests sent. At ${n(here.offered)} requests a second this server answers ${n(here.goodput)} in time, ${n(here.payments)} of them payments.`}>
      <line x1={x(CAPACITY)} x2={x(CAPACITY)} y1={T} y2={B} className="ho-mark" />
      <text x={x(CAPACITY) + 4} y={B - 6}>capacity</text>
      {policy !== "all" && <polyline points={line(all, "goodput")} className="ho-ghost" />}
      <polyline points={line(mine, "goodput")} className="ho-good" />
      <polyline points={line(mine, "payments")} className="ho-pay" />
      <circle cx={x(here.offered)} cy={y(here.goodput)} r={6} className="ho-dot" />
      <circle cx={x(here.offered)} cy={y(here.payments)} r={4} className="ho-dot2" />
      <text x={L - 4} y={y(100) + 3} textAnchor="end">100</text><text x={L - 4} y={B} textAnchor="end">0</text>
      {[60, 100, 200, 300].map((o) => <text key={o} x={x(o)} y={B + 14} textAnchor={o === 300 ? "end" : "middle"}>{o}</text>)}
      <text x={W / 2} y={H - 4} textAnchor="middle">requests sent per second</text>
    </svg>
  );
}

function takeaway(run: Run): string {
  const { config: c, end: e } = run;
  if (e.offered <= CAPACITY + 0.5) return "Below capacity every policy looks the same. Overload handling only shows when more arrives than the server can do.";
  if (c.policy === "all") return `The server never stopped working. It spent every second on requests that had already waited more than ${TIMEOUT_S} s, so their callers had gone. Accepting everything served nobody.`;
  if (e.goodput < 1) return "Saying no cost half as much as saying yes, so the refusals alone used up the server. Reject before the expensive work, or have the clients hold back.";
  if (c.policy === "full") return `Refusing early keeps the queue short, so what gets in is answered in time. But the refusals are blind: only ${n((e.payments / BASE[0]) * 100)}% of payments got through, because exports take most of the places.`;
  if (c.reject === "dear" && !c.throttle) return "Payments are safe for now, but refusals are eating the CPU. Send more exports and watch the curve reach zero.";
  if (c.throttle && c.reject === "dear") return "The clients noticed they were being refused and stopped sending most of it. A request that never leaves the client costs the server nothing.";
  return "Goodput stays flat however much arrives, and the work you gave up is the work that can wait. That is what load shedding by priority buys.";
}

export default function HandlingOverloadPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [playing, setPlaying] = useState(false);
  const c = st.config;
  const run = useMemo(() => simulate(c), [c]);
  const s = run.seconds[st.at];
  const set = (patch: Partial<Config>) => dispatch({ type: "set", patch });

  useEffect(() => {
    if (!playing) return;
    if (st.at >= SECONDS - 1) { setPlaying(false); return; }
    const id = setTimeout(() => dispatch({ type: "at", t: st.at + 1 }), 220);
    return () => clearTimeout(id);
  }, [playing, st.at, dispatch]);

  return (
    <PgFrame title="One server, twice the traffic" onReset={() => { setPlaying(false); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict
        question="A server can do 100 requests a second. An export job pushes traffic to 200, and callers hang up after 2 seconds. If the server accepts everything, how many get an answer in time each second?"
        options={[{ value: "100", label: "About 100" }, { value: "50", label: "About 50" }, { value: "0", label: "About 0" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.started} answer="0"
        explain="About 0. The queue grows by 100 requests every second. After a couple of seconds, whatever reaches the front has waited longer than its caller did, so the server works flat out on answers nobody reads."
      />
      {!st.started ? (
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Start the exports</PgButton></div>
      ) : (
        <>
          <div className="pg-card">
            <span className="label">The payments server</span>
            <label className="ho-slide">
              <span>Exports: <b>{c.exports}</b> a second, plus {BASE[0]} payments and {BASE[1]} dashboards = <b>{c.exports + BASE[0] + BASE[1]}</b></span>
              <input type="range" min={0} max={MAX_EXPORTS} step={20} value={c.exports} onChange={(e) => set({ exports: Number(e.target.value) })} />
            </label>
            <div className="ho-ctl">
              <span className="ho-k">When busy</span>
              <PgChoice<Policy> label="What the server does when busy" value={c.policy} onChange={(v) => set({ policy: v })}
                options={(Object.keys(POLICY_NAME) as Policy[]).map((p) => ({ value: p, label: POLICY_NAME[p] }))} />
              <span className="ho-k bad">Break it</span>
              <PgChoice<RejectCost> label="What one rejection costs" value={c.reject} onChange={(v) => set({ reject: v })}
                options={[{ value: "cheap", label: "Cheap rejections (2%)" }, { value: "dear", label: "Costly rejections (50%)" }]} />
              <span className="ho-k">Clients</span>
              <PgChoice<string> label="Client throttling" value={c.throttle ? "on" : "off"} onChange={(v) => set({ throttle: v === "on" })}
                options={[{ value: "off", label: "Keep sending" }, { value: "on", label: "Hold back when refused" }]} />
            </div>
            <p className="pg-note">A rejection costs that share of a served request. It gets costly when the server authenticates, parses and logs before it says no.{c.throttle && c.policy === "all" ? " Nothing is refused right now, so the clients have no reason to hold back." : ""}</p>
          </div>

          <div className="pg-card">
            <span className="label">Answers in time, as traffic grows</span>
            <Curve c={c} />
            <span className="ho-legend"><i className="good" />all requests <i className="pay" />payments{c.policy !== "all" && <> <i className="ghost" />accept everything</>}</span>
          </div>

          <div className="pg-card">
            <span className="label">Second {st.at}: where 100 units of CPU went</span>
            <div className="ho-split">
              <CpuGrid s={s} />
              <ul className="ho-key">
                <li><i className="pay" />Payments: {n(s.good[0])}</li>
                <li><i className="dash" />Dashboards: {n(s.good[1])}</li>
                <li><i className="exp" />Exports: {n(s.good[2])}</li>
                <li><i className="late" />Caller already gone: {n(s.late)}</li>
                <li><i className="rej" />Saying no: {n(s.rejecting)}</li>
                <li><i className="idle" />Idle: {n(s.idle)}</li>
              </ul>
            </div>
            <Timeline run={run} at={st.at} />
            <div className="ho-scrub">
              <PgButton onClick={() => { if (playing) return setPlaying(false); if (st.at >= SECONDS - 1) dispatch({ type: "at", t: 0 }); setPlaying(true); }}>{playing ? "Pause" : "Play"}</PgButton>
              <input type="range" min={0} max={SECONDS - 1} value={st.at} aria-label="Second to show" onChange={(e) => { setPlaying(false); dispatch({ type: "at", t: Number(e.target.value) }); }} />
            </div>
            <dl className="pg-stats">
              <div className={total(s) < 50 ? "bad" : ""}><dt>In time</dt><dd>{n(total(s))}/s</dd></div>
              <div className={s.wait > TIMEOUT_S ? "bad" : ""}><dt>Wait in queue</dt><dd>{s.wait.toFixed(1)} s</dd></div>
              <div><dt>Refused</dt><dd>{n(s.rejected)}/s</dd></div>
              <div><dt>Never sent</dt><dd>{n(s.heldBack)}/s</dd></div>
            </dl>
          </div>

          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="ho-ch">{CHALLENGES.map((ch) => { const d = challengeDone(st, ch.id); return <li key={ch.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{ch.text}</li>; })}</ol>
          </div>

          <div className="pg-result" aria-live="polite">
            <span className="label">What your server did</span>
            <p>With {n(run.end.offered)} requests a second and “{POLICY_NAME[c.policy].toLowerCase()}”, it settled at {n(run.end.goodput)} answers in time a second, including {n(run.end.payments)} of {BASE[0]} {CLASSES[0].toLowerCase()}.</p>
            <p className="pg-takeaway">{takeaway(run)}</p>
          </div>
        </>
      )}
      <PgSources links={[
        { title: "Encore's interactive guide to queueing", href: "https://encore.dev/blog/queueing" },
        { title: "the AWS article on load shedding", href: "https://builder.aws.com/content/3Eun1EEyX6p2e3VYNyRLSJzLuMV/using-load-shedding-to-avoid-overload" },
        { title: "the SRE book's chapter on handling overload", href: "https://sre.google/sre-book/handling-overload/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ho-slide { display: grid; gap: 4px; font-size: .95rem; }
.ho-slide input, .ho-scrub input { width: 100%; min-width: 0; accent-color: var(--accent); }
.ho-ctl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.ho-ctl .pg-choice { justify-self: start; }
.ho-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.ho-k.bad { color: var(--pain); }
.ho-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.ho-chart text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.ho-now { fill: var(--hl); }
.ho-mark { stroke: var(--ink-2); stroke-dasharray: 4 3; }
.ho-good { fill: none; stroke: var(--accent); stroke-width: 2.5; }
.ho-pay { fill: none; stroke: var(--ink); stroke-width: 1.6; }
.ho-ghost { fill: none; stroke: var(--pain); stroke-width: 1.6; stroke-dasharray: 5 4; }
.ho-dot { fill: var(--accent); stroke: var(--surface); stroke-width: 2; }
.ho-dot2 { fill: var(--ink); stroke: var(--surface); stroke-width: 1.5; }
.ho-split { display: grid; grid-template-columns: minmax(0, 190px) minmax(0, 1fr); gap: 14px; align-items: center; }
.ho-grid { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 2px; }
.ho-grid i { aspect-ratio: 1; transition: background .2s; }
.ho-key { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; font-size: .9rem; font-variant-numeric: tabular-nums; }
.ho-key i, .ho-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 6px; }
.ho-legend { font-size: .82rem; color: var(--ink-2); display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: center; }
.ho-legend i.good { background: var(--accent); } .ho-legend i.pay { background: var(--ink); } .ho-legend i.ghost { height: 0; border-top: 2px dashed var(--pain); }
.ho-grid .pay, .ho-key .pay { background: var(--ink); }
.ho-grid .dash, .ho-key .dash { background: var(--accent); }
.ho-grid .exp, .ho-key .exp { background: color-mix(in srgb, var(--accent) 40%, var(--surface)); }
.ho-grid .late, .ho-key .late { background: var(--pain); }
.ho-grid .rej, .ho-key .rej { background: repeating-linear-gradient(45deg, var(--pain) 0 2px, var(--pain-bg) 2px 5px); }
.ho-grid .idle, .ho-key .idle { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--line); }
.f-pay { fill: var(--ink); } .f-dash { fill: var(--accent); } .f-exp { fill: color-mix(in srgb, var(--accent) 40%, var(--surface)); }
.ho-scrub { display: flex; gap: 10px; align-items: center; }
.ho-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.ho-ch li.done { color: var(--good); }
@media (max-width: 560px) { .ho-ctl { grid-template-columns: 1fr; } .ho-split { grid-template-columns: minmax(0, 130px) minmax(0, 1fr); } .ho-chart text { font-size: 15px; } }
@media (prefers-reduced-motion: reduce) { .ho-grid i { transition: none; } }
`;
