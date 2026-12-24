"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CHUNKS, FACTORS, MAX_N, PRICES, TARGETS, avg, bank, big, fixed, init, latest, scaled, step, summary,
  type Run,
} from "./model";

const n0 = (x: number) => x.toLocaleString("en");
const short = (n: number) => (n >= 1e6 ? `${n / 1e6}M` : n >= 1e3 ? `${n / 1e3}k` : String(n));

/** One bar per copy: where in the run it happened, and how many items it moved. */
function Copies({ r, n, max, tone, name }: { r: Run; n: number; max: number; tone: string; name: string }) {
  const W = 320, H = 120, B = 14;
  const x = (at: number) => (n ? (at / n) * (W - 2) + 1 : 0);
  const h = (c: number) => (max ? (c / max) * (H - B - 6) : 0);
  // Hundreds of bars merge into a filled shape, so draw them as one path.
  const d = r.grows.map((g) => `M${x(g.at).toFixed(1)},${H - B}V${(H - B - h(g.copied)).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`amo-chart ${tone}`} role="img"
      aria-label={`${name}: ${n0(r.grows.length)} copies during ${n0(n)} appends, the largest moving ${n0(r.worst)} items.`}>
      <line x1={0} x2={W} y1={H - B} y2={H - B} className="amo-axis" />
      <path d={d} strokeWidth={r.grows.length > 60 ? 1 : 3} />
      <text x={2} y={H - 3}>append 1</text>
      <text x={W - 2} y={H - 3} textAnchor="end">{n0(n)}</text>
    </svg>
  );
}

function Side({ name, rule, r, n, max, price, tone }: { name: string; rule: string; r: Run; n: number; max: number; price: number; tone: string }) {
  const b = bank(r, n, price);
  const settled = r.average < 6;
  return (
    <div className="pg-side">
      <header><h4>{name}</h4><span className={"pg-status" + (settled ? " done" : "")}>{n ? `${avg(r.average)} copies per append` : "empty"}</span></header>
      <p className="muted">{rule}</p>
      <Copies r={r} n={n} max={max} tone={tone} name={name} />
      <dl className="pg-stats">
        <div className={settled ? "" : "bad"}><dt>Items copied</dt><dd>{big(r.copied)}</dd></div>
        <div><dt>Times full</dt><dd>{n0(r.grows.length)}</dd></div>
        <div><dt>Worst append</dt><dd>{n0(r.worst)}</dd></div>
        <div><dt>Spare slots</dt><dd>{n0(r.spare)}</dd></div>
      </dl>
      <p className="amo-bank">
        Paying {price} per append: <b className={b.lowest < 0 ? "red" : "ok"}>{b.lowest < 0 ? `overdrawn at append ${n0(b.brokeAt!)}` : "never overdrawn"}</b>, balance {b.balance < 0 ? `−${big(-b.balance)}` : big(b.balance)}
      </p>
    </div>
  );
}

export default function AmortizedPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const f = fixed(st), m = scaled(st);
  const max = Math.max(f.worst, m.worst);
  return (
    <PgFrame title="The append bill" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A metrics buffer takes 1,000,000 appends. Each time it is full it gets 1,000 more slots, and every item moves to the new block. How many items does it copy per append, on average?"
        options={[{ value: "1", label: "About 1" }, { value: "50", label: "About 50" }, { value: "500", label: "About 500" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="500"
        explain={<>It fills up 1,000 times, and each copy is 1,000 items longer than the last, 500 million in all. The doubling buffer fills up 17 times and copies about one item per append. Its largest copy is over half a million items, but it has a half-million cheap appends to spread that over.</>}
      />

      <div className="pg-req">
        <span className="label">Append to both buffers · {n0(st.n)} so far</span>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "append" })} disabled={st.n >= MAX_N}>Append 1</PgButton>
          <PgButton onClick={() => dispatch({ type: "full" })} disabled={st.n >= MAX_N}>Until the {st.factor}× buffer grows</PgButton>
          {TARGETS.map((t) => <PgButton key={t} primary={t === MAX_N} onClick={() => dispatch({ type: "goto", n: t })}>To {short(t)}</PgButton>)}
        </div>
        <p className="pg-rule" aria-live="polite">{latest(st)}</p>
      </div>

      <div className="pg-sides">
        <Side name="Fixed step" rule={`Full? Add ${n0(st.chunk)} slots.`} r={f} n={st.n} max={max} price={st.price} tone="fix" />
        <Side name={`Grow by ${st.factor}×`} rule={`Full? Multiply the capacity by ${st.factor}.`} r={m} n={st.n} max={max} price={st.price} tone="mul" />
      </div>
      <p className="pg-note">Each bar is one copy: its place in the run, and its height the items moved. Both charts share one scale. The inked area is the total bill.</p>

      <div className="pg-req amo-controls">
        <span className="label">Change the rules</span>
        <div><span className="pg-place">Fixed step</span>
          <PgChoice label="Fixed step" value={String(st.chunk)} options={CHUNKS.map((c) => ({ value: String(c), label: `+${n0(c)}` }))} onChange={(v) => dispatch({ type: "chunk", chunk: Number(v) })} /></div>
        <div><span className="pg-place">Growth factor</span>
          <PgChoice label="Growth factor" value={String(st.factor)} options={FACTORS.map((c) => ({ value: String(c), label: `×${c}` }))} onChange={(v) => dispatch({ type: "factor", factor: Number(v) })} /></div>
        <div><span className="pg-place">Flat price per append</span>
          <PgChoice label="Flat price per append" value={String(st.price)} options={PRICES.map((c) => ({ value: String(c), label: String(c) }))} onChange={(v) => dispatch({ type: "price", price: Number(v) })} /></div>
        <div><span className="pg-place">Starting capacity</span>
          <PgChoice label="Starting capacity" value={st.reserve ? "all" : "8"} options={[{ value: "8", label: "8 slots" }, { value: "all", label: "reserve 1,000,000" }]} onChange={(v) => dispatch({ type: "reserve", on: v === "all" })} /></div>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="amo-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      {st.n >= 1_000 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your bill</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Don Blaheta, A Visual Proof of Amortised-linear Resizable Arrays (PDF)", href: "https://www.cs.longwood.edu/~dblaheta/research/dpb-iticse09-amort.pdf" },
        { title: "CMU 15-451 notes on amortized analysis (PDF)", href: "https://www.cs.cmu.edu/~15451-s25/notes/lecture07.pdf" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.amo-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.amo-chart path { fill: none; }
.amo-chart.fix path { stroke: var(--pain); } .amo-chart.mul path { stroke: var(--accent); }
.amo-chart text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.amo-axis { stroke: var(--line); }
.amo-bank { margin: 0; font-size: .88rem; color: var(--ink-2); }
.amo-bank b.red { color: var(--pain); } .amo-bank b.ok { color: var(--good); }
.amo-controls > div { display: grid; gap: 3px; justify-items: start; }
.amo-list { list-style: none; padding-left: 0 !important; }
.amo-list li.got { color: var(--good); }
@media (max-width: 760px) { .pg-side .pg-stats { grid-template-columns: 1fr 1fr; } }
`;
