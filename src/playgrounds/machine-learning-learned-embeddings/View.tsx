"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LAST, MUGS, NORTH, ORDERS, PRODUCTS, SOUTH, STOPS, init, nearest, step, world, type Orders } from "./model";

const W = 340, H = 260;

export default function LearnedEmbeddings() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const w = world(s.orders, s.promo), vecs = w.kept[s.stop], list = nearest(vecs, s.pick);
  const span = Math.max(1, ...w.kept[LAST].flat().map(Math.abs)) * 1.12;
  const spots = vecs.map(([x, y], i) => ({ i, x: W / 2 + (x / span) * (W / 2 - 34), y: H / 2 - (y / span) * (H / 2 - 12), ly: 0 }));
  // keep the names readable: push a name down when another one is already there
  const placed: typeof spots = [];
  for (const p of [...spots].sort((a, b) => a.y - b.y)) {
    p.ly = p.y;
    for (const q of placed) if (Math.abs(q.x - p.x) < 72 && p.ly - q.ly < 11) p.ly = q.ly + 11;
    placed.push(p);
  }
  const over = Math.max(0, ...placed.map((p) => p.ly)) - (H - 6);
  const mugs = (promo: boolean) => PRODUCTS[nearest(world(s.orders, promo).kept[LAST], MUGS)[0].i];
  return (
    <PgFrame title="A map nobody drew" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Toner North and toner South do the same job, so no order ever holds both. The training only sees orders. Where will the two end up?"
        options={[{ value: "far", label: "Far apart" }, { value: "random", label: "Anywhere" }, { value: "near", label: "Side by side" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.revealed} answer="near"
        explain="Both are bought with paper and envelopes. A position is trained to predict the neighbours, and these two have the same ones. So they get nearly the same position." />

      <label className="mlle-slide"><span>Training steps <b>{STOPS[s.stop]}</b></span>
        <input type="range" min={0} max={LAST} value={s.stop} aria-valuetext={`${STOPS[s.stop]} steps`} onChange={(e) => dispatch({ type: "stop", value: +e.target.value })} /></label>

      <div className="pg-grid">
        <svg viewBox={`0 0 ${W} ${H + Math.max(0, over)}`} className={"mlle-map" + (reduced ? "" : " move")} role="img" aria-label={`Map of ${PRODUCTS.length} products. Nearest to ${PRODUCTS[s.pick]}: ${list.slice(0, 3).map((n) => PRODUCTS[n.i]).join(", ")}.`}>
          <line x1={W / 2} x2={W / 2} y1={0} y2={H} className="axis" /><line x1={0} x2={W} y1={H / 2} y2={H / 2} className="axis" />
          <line x1={W / 2} y1={H / 2} x2={spots[s.pick].x} y2={spots[s.pick].y} className="ray" />
          {spots.map((p) => {
            const on = p.i === s.pick, near = list.slice(0, 3).some((n) => n.i === p.i), left = p.x > W * 0.62;
            return <g key={p.i} className={on ? "on" : near ? "near" : ""}><circle cx={p.x} cy={p.y} r={on ? 5 : 3.5} /><text x={p.x + (left ? -7 : 7)} y={p.ly + 3} textAnchor={left ? "end" : "start"}>{PRODUCTS[p.i]}</text></g>;
          })}
        </svg>
        <div className="pg-card">
          <span className="label">Pick a product</span>
          <div className="mlle-pick" role="group" aria-label="Products">{PRODUCTS.map((p, i) => <button key={p} aria-pressed={i === s.pick} onClick={() => dispatch({ type: "pick", value: i })}>{p}</button>)}</div>
          <table className="mlle-near" aria-live="polite">
            <thead><tr><th scope="col">nearest</th><th scope="col">cosine</th><th scope="col">same order</th></tr></thead>
            <tbody>{list.slice(0, 3).map((n) => <tr key={n.i}><th scope="row">{PRODUCTS[n.i]}</th><td>{n.like.toFixed(2)}</td><td>{w.counts[s.pick][n.i]} ×</td></tr>)}</tbody>
          </table>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">What the training sees</span>
        <PgChoice label="Orders" value={String(s.orders)} options={ORDERS.map((o) => ({ value: String(o), label: `${o} orders` }))} onChange={(v) => dispatch({ type: "orders", value: +v as Orders })} />
        <label className="mlle-check"><input type="checkbox" checked={s.promo} onChange={() => dispatch({ type: "promo" })} /> A promotion adds a free mug to every order with toner</label>
      </div>

      {s.stop === LAST && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your map</span>
          <p>After {STOPS[LAST]} steps on {s.orders} orders, {PRODUCTS[s.pick]} lies next to {PRODUCTS[list[0].i]}. They share {w.counts[s.pick][list[0].i]} {w.counts[s.pick][list[0].i] === 1 ? "order" : "orders"}. {s.pick === NORTH || s.pick === SOUTH ? "They are alike because they are used alike." : ""}</p>
          {s.promo && <p>Without the promotion, mugs lie next to {mugs(false)}. With it, next to {mugs(true)}. Mugs did not change. The orders did.</p>}
          <p className="pg-takeaway">Near means “used alike in this data”. The map learns real habits, and just as well a promotion or an unfair habit.</p>
        </div>
      )}
      <PgSources links={[{ title: "the word2vec paper", href: "https://arxiv.org/abs/1301.3781" }, { title: "Crash Course on embeddings", href: "https://developers.google.com/machine-learning/crash-course/embeddings" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlle-slide { display: grid; gap: 2px; font-size: .92rem; }
.mlle-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlle-map { width: 100%; max-width: 480px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlle-map .axis { stroke: var(--grid); }
.mlle-map .ray { stroke: var(--accent); stroke-dasharray: 3 3; }
.mlle-map circle { fill: var(--ink-2); }
.mlle-map text { font-family: var(--f-code); font-size: 9.5px; fill: var(--ink-2); }
.mlle-map .on circle { fill: var(--accent); }
.mlle-map .on text { fill: var(--accent); font-weight: 700; }
.mlle-map .near circle { fill: var(--good); }
.mlle-map .near text { fill: var(--ink); font-weight: 600; }
.mlle-map.move circle { transition: cx .35s, cy .35s; }
.mlle-pick { display: flex; flex-wrap: wrap; gap: 4px; }
.mlle-pick button { border: 1px solid var(--line); background: var(--surface); padding: 2px 7px; font-size: .8rem; }
.mlle-pick button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.mlle-near { width: 100%; border-collapse: collapse; font-size: .88rem; margin: 0; }
.mlle-near th, .mlle-near td { text-align: left; padding: 3px 4px; border-bottom: 1px solid var(--line); font-weight: 400; }
.mlle-near thead th { color: var(--ink-2); font-size: .78rem; }
.mlle-near td { font-family: var(--f-code); }
.mlle-check { display: flex; gap: 8px; align-items: center; font-size: .92rem; }
`;
