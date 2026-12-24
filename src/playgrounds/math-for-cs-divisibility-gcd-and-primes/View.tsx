"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, MAX_N, MAX_PERIOD, MAX_STRIDE, MIN_N, cycle, euclid, gcd, init, meeting, step, walk,
  type Jobs, type State,
} from "./model";

function Ring({ st }: { st: State }) {
  const C = 110, R = 92, { n, stride, passes } = st;
  const at = (i: number) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return [C + R * Math.cos(a), C + R * Math.sin(a)] as const; };
  const stops = walk(n, stride, passes), seen = new Set(stops);
  const line = passes >= cycle(n, stride) ? [...stops, 0] : stops;
  const last = stops[stops.length - 1];
  const r = n > 60 ? 2.4 : 3.6;
  return (
    <svg viewBox="0 0 220 220" className="mgp-ring" role="img" aria-label={`${n} buckets in a ring. ${seen.size} cleaned so far by jumping ${stride} at a time.`}>
      {line.length > 1 && <polyline className="mgp-path" points={line.map((i) => at(i).map((x) => x.toFixed(1)).join(",")).join(" ")} />}
      {Array.from({ length: n }, (_, i) => { const [x, y] = at(i); return <circle key={i} cx={x} cy={y} r={i === last ? r + 1.6 : r} className={seen.has(i) ? "hit" : passes >= cycle(n, stride) ? "missed" : "idle"} />; })}
      <text x={C} y={C - 2} textAnchor="middle" className="mgp-big">{seen.size} / {n}</text>
      <text x={C} y={C + 14} textAnchor="middle" className="mgp-small">buckets cleaned</text>
    </svg>
  );
}

function Timeline({ jobs }: { jobs: Jobs }) {
  const W = 340, L = 16, R = 8, m = meeting(jobs);
  const end = Math.min(240, Math.max(72, (m.first ?? jobs.offset) + m.every));
  const x = (t: number) => L + (t / end) * (W - L - R);
  const times = (from: number, by: number) => { const o: number[] = []; for (let t = from; t <= end; t += by) o.push(t); return o; };
  const A = times(0, jobs.a), B = times(jobs.offset, jobs.b), both = B.filter((t) => t % jobs.a === 0);
  return (
    <svg viewBox={`0 0 ${W} 82`} className="mgp-time" role="img" aria-label={`Job A every ${jobs.a} minutes, job B every ${jobs.b} minutes from minute ${jobs.offset}. ${both.length ? `They start together at minute ${both.join(", ")}.` : "No shared start in this window."}`}>
      {both.map((t) => <rect key={t} x={x(t) - 3.5} y={8} width={7} height={50} className="mgp-both" />)}
      <line x1={L} x2={W - R} y1={22} y2={22} className="mgp-axis" /><line x1={L} x2={W - R} y1={46} y2={46} className="mgp-axis" />
      <text x={2} y={25} className="mgp-lab">A</text><text x={2} y={49} className="mgp-lab">B</text>
      {A.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={14} y2={30} className="mgp-a" />)}
      {B.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={38} y2={54} className="mgp-b" />)}
      {[0, 0.25, 0.5, 0.75, 1].map((k) => <text key={k} x={x(end * k)} y={74} textAnchor={k === 1 ? "end" : "middle"} className="mgp-lab">{Math.round(end * k)}m</text>)}
    </svg>
  );
}

function Range({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="mgp-range">
      <span className="label">{label} · {value}</span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Result({ st }: { st: State }) {
  const g = gcd(st.n, st.stride), stops = st.n / g, m = meeting(st.jobs), { a, b, offset } = st.jobs;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your numbers do</span>
      <p>gcd({st.stride}, {st.n}) = {g}, so the cleaner reaches {stops} of {st.n} buckets{g === 1 ? ": every one" : ` and skips ${st.n - stops} forever, however long it runs`}.</p>
      <p>gcd({a}, {b}) = {m.g}. {m.first === null
        ? `Job B's offset of ${offset} is not a multiple of ${m.g}, so the jobs never start together. The closest they get is ${m.closest} minute${m.closest === 1 ? "" : "s"}.`
        : `${m.g} divides the offset ${offset}, so they start together at minute ${m.first} and every lcm = ${m.every} minutes after that.`}</p>
      <p className="pg-takeaway">Steps of size a and b can only move you by multiples of gcd(a, b). For full coverage make the gcd 1. To keep two jobs apart make the gcd large and put the offset between its multiples.</p>
    </div>
  );
}

export default function GcdPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const g = gcd(st.n, st.stride), end = cycle(st.n, st.stride), finished = st.passes >= end;
  const m = meeting(st.jobs);

  return (
    <PgFrame title="Strides, buckets and job clocks" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A cleaner jumps 48 buckets at a time and wraps around. With 125 buckets it reaches all of them. The store grows to 128. How many of the 128 does it reach now?"
        options={[{ value: "all", label: "All 128" }, { value: "half", label: "64" }, { value: "eight", label: "8" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="eight"
        explain={<>Only 8. Both 48 and 128 are multiples of 16, so every jump and every wrap moves by a multiple of 16. From bucket 0 the cleaner can only land on 0, 16, 32 … 112, and then it repeats.</>}
      />

      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>Cleaner</h4><span className={"pg-status" + (finished && g === 1 ? " done" : "")}>{!finished ? `pass ${st.passes} of ${end}` : g === 1 ? "all cleaned" : `${st.n - end} never cleaned`}</span></header>
          <Ring st={st} />
          <div className="pg-actions">
            <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={finished}>Run until it repeats</PgButton>
            <PgButton onClick={() => dispatch({ type: "pass" })} disabled={finished}>One pass</PgButton>
          </div>
        </div>
        <div className="pg-side">
          <span className="label">Store and stride</span>
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "n", n: 125 })}>125 buckets</PgButton>
            <PgButton onClick={() => dispatch({ type: "n", n: 128 })}>Grow to 128</PgButton>
            <PgButton onClick={() => dispatch({ type: "n", n: 127 })}>127 (prime)</PgButton>
          </div>
          <Range label="Buckets" value={st.n} min={MIN_N} max={MAX_N} onChange={(v) => dispatch({ type: "n", n: v })} />
          <Range label="Stride" value={st.stride} min={1} max={MAX_STRIDE} onChange={(v) => dispatch({ type: "stride", stride: v })} />
          <span className="label">Euclid: divide, keep the remainder, repeat</span>
          <ol className="mgp-euclid">
            {euclid(st.n, st.stride).map((r, i) => <li key={i}><code>{r.a} = {r.q} × {r.b} + {r.r}</code></li>)}
            <li><code>gcd = {g}</code></li>
          </ol>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Two periodic jobs · {m.first === null ? "never start together" : `together at minute ${m.first}, then every ${m.every}`}</span>
        <Timeline jobs={st.jobs} />
        <div className="mgp-three">
          <Range label="Job A, every min" value={st.jobs.a} min={2} max={MAX_PERIOD} onChange={(v) => dispatch({ type: "period", job: "a", value: v })} />
          <Range label="Job B, every min" value={st.jobs.b} min={2} max={MAX_PERIOD} onChange={(v) => dispatch({ type: "period", job: "b", value: v })} />
          <Range label="B starts at min" value={st.jobs.offset} min={0} max={st.jobs.b - 1} onChange={(v) => dispatch({ type: "offset", value: v })} />
        </div>
        <dl className="pg-stats">
          <div><dt>gcd</dt><dd>{m.g}</dd></div>
          <div><dt>lcm</dt><dd>{m.every} min</dd></div>
          <div className={m.first === null ? "" : "bad"}><dt>First clash</dt><dd>{m.first === null ? "never" : `min ${m.first}`}</dd></div>
          <div><dt>Closest starts</dt><dd>{m.closest} min</dd></div>
        </dl>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mgp-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "NRICH's star step activity", href: "https://nrich.maths.org/2669" },
        { title: "the Wolfram star polygons demonstration", href: "https://demonstrations.wolfram.com/StarPolygons/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mgp-ring { width: 100%; max-width: 280px; height: auto; display: block; margin: 0 auto; }
.mgp-path { fill: none; stroke: var(--accent); stroke-width: .8; opacity: .6; }
.mgp-ring .idle { fill: var(--surface); stroke: var(--ink-2); stroke-width: .8; }
.mgp-ring .hit { fill: var(--accent); }
.mgp-ring .missed { fill: var(--pain-bg); stroke: var(--pain); stroke-width: .8; }
.mgp-big { font-family: var(--f-code); font-size: 17px; font-weight: 600; fill: var(--ink); stroke: var(--bg); stroke-width: 4px; paint-order: stroke; }
.mgp-small { font-family: var(--f-code); font-size: 8px; fill: var(--ink-2); stroke: var(--bg); stroke-width: 3px; paint-order: stroke; }
.mgp-time { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.mgp-axis { stroke: var(--line); }
.mgp-a { stroke: var(--ink); stroke-width: 1.6; }
.mgp-b { stroke: var(--accent); stroke-width: 1.6; }
.mgp-both { fill: var(--pain-bg); stroke: var(--pain); stroke-width: .8; }
.mgp-lab { font-family: var(--f-code); font-size: 8px; fill: var(--ink-2); }
.mgp-range { display: grid; gap: 2px; min-width: 0; }
.mgp-range input { width: 100%; accent-color: var(--accent); }
.mgp-three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.mgp-euclid { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.mgp-euclid code { font-size: .78rem; }
.mgp-list { list-style: none; padding-left: 0 !important; }
.mgp-list li.got { color: var(--good); }
@media (max-width: 560px) { .mgp-three { grid-template-columns: 1fr; } }
`;
