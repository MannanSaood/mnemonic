"use client";
import { PgChoice, PgFrame, PgSources, useModel } from "../kit";
import {
  CHALLENGES, GUESS, KEYS, LINK_BITS, METRICS, PHOTOS_PER_VIEW, QPS_PER_SERVER, SPEC,
  allGuessed, bits, bytes, challengeDone, count, estimate, metricValue, orders, perSec, planned, rightGuesses, shortfall, step, summary, init,
  type Estimate, type Key, type Metric, type State,
} from "./model";

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const pow = (n: number) => "10" + String(n).split("").map((d) => SUP[Number(d)]).join("");
const RANGE: Record<Metric, [number, number]> = { qps: [0, 6], storage: [11, 20], egress: [7, 15] };
const W = 300;

function ratio(o: number): string {
  if (Math.abs(o) < 0.005) return "unchanged";
  const r = 10 ** o;
  return r >= 1 ? `×${+r.toPrecision(2)}` : `÷${+(1 / r).toPrecision(2)}`;
}

function show(m: Metric, v: number): string {
  return m === "qps" ? perSec(v) : m === "storage" ? bytes(v) : bits(v);
}

/** An order-of-magnitude ruler: one tick per power of ten, a marker at the value. */
function Ruler({ m, value, prev, plan, guess, reduced }: { m: Metric; value: number; prev: number | null; plan: number | null; guess: number; reduced: boolean }) {
  const [lo, hi] = RANGE[m];
  const x = (v: number) => 8 + ((Math.min(hi, Math.max(lo, Math.log10(v))) - lo) / (hi - lo)) * (W - 16);
  const tickX = (e: number) => 8 + ((e - lo) / (hi - lo)) * (W - 16);
  const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const move = reduced ? undefined : { transition: "transform .35s var(--ease)" };
  return (
    <svg viewBox={`0 0 ${W} 40`} className="be-ruler" role="img"
      aria-label={`${show(m, value)}, between ${pow(Math.floor(Math.log10(value)))} and ${pow(Math.floor(Math.log10(value)) + 1)}. Your guess was the band from ${pow(guess)}.`}>
      <rect x={tickX(guess)} y={6} width={tickX(guess + 1) - tickX(guess)} height={16} className="be-band" />
      <line x1={8} x2={W - 8} y1={22} y2={22} className="be-axis" />
      {ticks.map((e) => (
        <g key={e}>
          <line x1={tickX(e)} x2={tickX(e)} y1={18} y2={26} className="be-axis" />
          {(hi - lo <= 6 || (e - lo) % 2 === 0) && <text x={tickX(e)} y={37} textAnchor="middle" className="be-tick">{pow(e)}</text>}
        </g>
      ))}
      {prev !== null && Math.abs(Math.log10(prev / value)) > 0.005 && <line x1={x(prev)} x2={x(prev)} y1={6} y2={22} className="be-prev" />}
      {plan !== null && <line x1={x(plan)} x2={x(plan)} y1={4} y2={24} className="be-plan" />}
      <g style={{ transform: `translateX(${x(value)}px)`, ...move }}>
        <path d="M -5 4 L 5 4 L 0 12 Z" className="be-mark" />
        <line x1={0} x2={0} y1={10} y2={22} className="be-mark-line" />
      </g>
    </svg>
  );
}

function derivation(m: Metric, st: State, e: Estimate): { line: string; napkin?: string; fleet: string } {
  const a = st.a;
  if (m === "qps")
    return {
      line: `${count(a.users)} × (${a.views} + ${a.uploads}) = ${count(e.requestsPerDay)} requests a day ÷ 86,400 s = ${perSec(e.avgQps)} average × ${a.peak} peak`,
      napkin: `In your head: ${count(e.requestsPerDay)} ÷ 10⁵ = ${perSec(e.napkinAvg)} average. ${Math.round((1 - e.napkinAvg / e.avgQps) * 100)}% low, same power of ten.`,
      fleet: `${e.servers} app server${e.servers === 1 ? "" : "s"} at ${QPS_PER_SERVER.toLocaleString("en-US")} req/s each`,
    };
  if (m === "storage")
    return {
      line: `${count(a.users * a.uploads)} photos a day × ${bytes(a.size)} = ${bytes(e.bytesPerDay)} a day × 365 × ${a.years} yr × ${a.replicas} copies`,
      fleet: `${e.drives.toLocaleString("en-US")} drives of 20 TB`,
    };
  return {
    line: `${perSec(e.readAvg * a.peak)} feed loads × ${PHOTOS_PER_VIEW} photos × ${bytes(a.size)} × 8 bits (average ${bits(e.egressAvg)})`,
    fleet: `${e.links.toLocaleString("en-US")} links of ${LINK_BITS / 1e9} Gbit/s`,
  };
}

function MetricCard({ m, st, e, prev, reduced, dispatch }: { m: Metric; st: State; e: Estimate; prev: Estimate | null; reduced: boolean; dispatch: (a: Parameters<typeof step>[1]) => void }) {
  const g = st.guesses[m];
  const spec = GUESS[m];
  const value = metricValue(e, m);
  const planV = m === "storage" ? (st.forgetReplicas ? planned(st).storage : null) : st.forgetPeak ? metricValue(planned(st), m) : null;
  if (!g)
    return (
      <div className="be-metric">
        <span className="label">{spec.label}</span>
        <p className="be-q">Guess the power of ten first.</p>
        <div className="pg-choice" role="radiogroup" aria-label={`Guess: ${spec.label}`}>
          {spec.options.map((o) => (
            <button key={o.exp} role="radio" aria-checked={false} onClick={() => dispatch({ type: "guess", metric: m, exp: o.exp })}>{o.label}</button>
          ))}
        </div>
      </div>
    );
  const d = derivation(m, st, e);
  const off = g.exp - g.actual;
  const guessLabel = spec.options.find((o) => o.exp === g.exp)?.label ?? pow(g.exp);
  return (
    <div className="be-metric shown">
      <span className="label">{spec.label}</span>
      <p className="be-value" aria-live="polite">{show(m, value)}</p>
      <Ruler m={m} value={value} prev={prev ? metricValue(prev, m) : null} plan={planV} guess={g.exp} reduced={reduced} />
      <p className={"be-verdict" + (off === 0 ? " right" : " wrong")}>
        You guessed {guessLabel}: {off === 0 ? "right power of ten." : `off by ${Math.abs(off)} power${Math.abs(off) === 1 ? "" : "s"} of ten (${off > 0 ? "too high" : "too low"}).`}
      </p>
      <p className="be-line">{d.line}</p>
      {d.napkin && <p className="be-line soft">{d.napkin}</p>}
      <p className="be-fleet">→ {d.fleet}</p>
    </div>
  );
}

function Squares({ have, need, label }: { have: number; need: number; label: string }) {
  const unit = Math.max(1, Math.ceil(need / 60));
  const n = Math.ceil(need / unit), h = Math.floor(have / unit);
  return (
    <div className="be-sq-wrap">
      <div className="be-sq" role="img" aria-label={`${have} ${label} planned, ${need} needed`}>
        {Array.from({ length: n }, (_, i) => <i key={i} className={i < h ? "have" : "miss"} />)}
      </div>
      <p className="be-k">{unit > 1 ? `1 square = ${unit} ${label} · ` : ""}filled: planned · dashed: missing</p>
    </div>
  );
}

function BreakIt({ st }: { st: State }) {
  const sf = shortfall(st);
  return (
    <>
      {sf.servers && (
        <div className="be-short">
          <p><b>App servers:</b> the config orders {sf.servers.have}, the peak needs {sf.servers.need}.{" "}
            {sf.servers.refused > 0 ? `About ${Math.round(sf.servers.refused * 100)}% of requests in the busiest second find no capacity.` : "Rounding up hides the gap at this size."}</p>
          <Squares have={sf.servers.have} need={sf.servers.need} label="servers" />
          {sf.links && sf.links.have < sf.links.need && <p><b>Network:</b> {sf.links.have} links ordered, {sf.links.need} needed at peak.</p>}
        </div>
      )}
      {sf.drives && (
        <div className="be-short">
          <p><b>Drives:</b> the config orders {sf.drives.have.toLocaleString("en-US")}, three copies need {sf.drives.need.toLocaleString("en-US")}. They fill after {+sf.drives.fullAfterYears.toFixed(1)} of {st.a.years} years.</p>
          <div className="be-years" role="img" aria-label={`Drives full after ${sf.drives.fullAfterYears.toFixed(1)} of ${st.a.years} years`}>
            <i style={{ width: `${(sf.drives.fullAfterYears / st.a.years) * 100}%` }} />
            <span>full</span>
          </div>
        </div>
      )}
    </>
  );
}

export default function BackOfEnvelopePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const e = estimate(st.a);
  const prev = st.last ? estimate(st.last.prev) : null;
  const done = allGuessed(st);
  const sum = summary(st);
  const lastMoves = st.last && prev ? orders(prev, e) : null;

  return (
    <PgFrame title="Size a photo feed" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={reduced ? "be still" : "be"}>
        <div className="pg-card">
          <span className="label">Assumptions · write them down so someone can argue</span>
          <ul className="pg-places">
            {KEYS.map((k: Key) => (
              <li key={k}>
                <span className="pg-place">{SPEC[k].name}</span>
                <PgChoice<string> label={SPEC[k].name} value={String(st.a[k])}
                  onChange={(v) => dispatch({ type: "set", key: k, value: Number(v) })}
                  options={SPEC[k].values.map((v) => ({ value: String(v), label: SPEC[k].text(v), note: SPEC[k].why }))} />
                <span className="be-k be-why">{SPEC[k].why}</span>
              </li>
            ))}
          </ul>
          {lastMoves && st.last && (
            <p className="be-delta" aria-live="polite">
              <b>{SPEC[st.last.key].name} {SPEC[st.last.key].text(st.last.from)} → {SPEC[st.last.key].text(st.last.to)}:</b>{" "}
              {METRICS.map((m) => `${m === "qps" ? "peak QPS" : m} ${ratio(lastMoves[m])}`).join(" · ")}
            </p>
          )}
        </div>

        <div className="pg-card">
          <span className="label">Predict, then see · order of magnitude, not digits</span>
          <div className="be-metrics">
            {METRICS.map((m) => <MetricCard key={m} m={m} st={st} e={e} prev={prev} reduced={reduced} dispatch={dispatch} />)}
          </div>
        </div>

        <div className="pg-card">
          <span className="label">Break it · what the config orders if a factor is left out</span>
          <div className="pg-actions">
            <button className={"pg-btn be-toggle" + (st.forgetPeak ? " on" : "")} aria-pressed={st.forgetPeak} onClick={() => dispatch({ type: "forgetPeak" })}>
              Plan from the average (no peak factor)
            </button>
            <button className={"pg-btn be-toggle" + (st.forgetReplicas ? " on" : "")} aria-pressed={st.forgetReplicas} onClick={() => dispatch({ type: "forgetReplicas" })}>
              Forget the replicas
            </button>
          </div>
          {st.forgetPeak || st.forgetReplicas
            ? <BreakIt st={st} />
            : <p className="pg-empty">Both factors are in the plan. Switch one off to see what a config without it would order.</p>}
        </div>

        {done ? (
          <div className="pg-result" aria-live="polite">
            <span className="label">Your feed, in numbers · {rightGuesses(st)} of 3 guesses in the right power of ten</span>
            <p>{sum.numbers}</p>
            <p className="pg-takeaway">{sum.takeaway}</p>
          </div>
        ) : (
          <p className="pg-empty">Guess all three powers of ten to see your sizing in one sentence.</p>
        )}

        <div className="pg-card">
          <span className="label">Challenges</span>
          <ol className="be-ch">
            {CHALLENGES.map((c) => {
              const ok = challengeDone(st, c.id);
              return <li key={c.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{c.text}</li>;
            })}
          </ol>
        </div>

        <PgSources links={[
          { title: "Colin Scott's interactive latency numbers", href: "https://colin-scott.github.io/personal_website/research/interactive_latency.html" },
          { title: "Simon Eskildsen's napkin-math", href: "https://github.com/sirupsen/napkin-math" },
          { title: "OpenStax on Fermi calculations", href: "https://openstax.org/books/university-physics-volume-1/pages/1-5-estimates-and-fermi-calculations" },
        ]} />
      </div>
    </PgFrame>
  );
}

const CSS = `
.be { display: grid; gap: 12px; }
.be-k { font-family: var(--f-code); font-size: .62rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.be .pg-places li { grid-template-columns: 11em auto minmax(0, 1fr); }
.be-why { justify-self: start; }
.be-delta { margin: 0; font-family: var(--f-code); font-size: .74rem; border-left: 3px solid var(--accent); padding-left: 8px; overflow-wrap: anywhere; }
.be-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px; }
.be-metric { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.be-metric.shown { border-top: 3px solid var(--accent); }
.be-q { margin: 0; font-size: .92rem; color: var(--ink-2); }
.be-value { margin: 0; font-family: var(--f-code); font-size: 1.3rem; font-weight: 600; }
.be-ruler { width: 100%; height: auto; display: block; overflow: visible; }
.be-axis { stroke: var(--ink-2); stroke-width: 1; }
.be-tick { fill: var(--ink-2); font-family: var(--f-code); font-size: 9px; }
.be-band { fill: var(--hl); }
.be-prev { stroke: var(--ink-2); stroke-width: 2; stroke-dasharray: 2 2; }
.be-plan { stroke: var(--pain); stroke-width: 2; stroke-dasharray: 4 2; }
.be-mark { fill: var(--accent); }
.be-mark-line { stroke: var(--accent); stroke-width: 2; }
.be-verdict { margin: 0; font-size: .88rem; }
.be-verdict.right { color: var(--good); }
.be-verdict.wrong { color: var(--pain); }
.be-line { margin: 0; font-family: var(--f-code); font-size: .7rem; overflow-wrap: anywhere; }
.be-line.soft { color: var(--ink-2); }
.be-fleet { margin: 0; font-family: var(--f-code); font-size: .74rem; font-weight: 600; }
.be-toggle.on { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
.be-short { border-left: 3px solid var(--pain); padding-left: 10px; display: grid; gap: 6px; }
.be-short p { margin: 0; font-size: .95rem; }
.be-sq-wrap { display: grid; gap: 4px; }
.be-sq { display: flex; flex-wrap: wrap; gap: 3px; }
.be-sq i { width: 12px; height: 12px; display: block; }
.be-sq i.have { background: var(--accent); }
.be-sq i.miss { border: 1px dashed var(--pain); background: var(--pain-bg); }
.be-years { position: relative; height: 16px; border: 1px solid var(--line); background: var(--surface); }
.be-years i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--pain); transition: width .35s var(--ease); }
.be-years span { position: absolute; right: 4px; top: 0; font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; line-height: 16px; color: var(--ink-2); }
.be-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.be-ch li.done { color: var(--good); }
.be.still .be-years i { transition: none; }
@media (prefers-reduced-motion: reduce) { .be-years i, .be-ruler g { transition: none !important; } }
@media (max-width: 700px) {
  .be .pg-places li { grid-template-columns: 1fr; }
  .be-why { display: none; }
}
`;
