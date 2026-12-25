"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COINS, KINDS, average, init, multiply, pairs, risk, smallestHost, step, total, ways, type Kind } from "./model";

const inOne = (p: number) => (p > 0.095 ? `${(100 * p).toFixed(0)}%` : p < 1e-12 ? "practically zero" : `1 in ${Number((1 / p).toPrecision(2)).toLocaleString("en-US")}`);
const terms = (list: number[]) => list.map((p, k) => (p ? `${p}·x${k === 1 ? "" : `^${k}`}` : "")).filter(Boolean).join(" + ");

export default function AddUpPartsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const one = KINDS[st.kind], two = multiply(one, one), list = total(st.kind, st.containers), bad = risk(list, st.host);
  const width = Math.max(list.length, st.host + 2), top = Math.max(...list), w = 340 / width;
  const place = Math.min(st.place, two.length - 1), used = pairs(one, one, place);
  return (
    <PgFrame title="Multiply the lists" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A container needs 1 GB most of the time, sometimes 2 and at times 6. That is 1.7 GB on average. You put 24 on one host. How much memory does the host need so that it runs out in at most 1 of 1,000 moments?"
        options={[{ value: "average", label: "About 41 GB, the average" }, { value: "little", label: "About 70 GB" }, { value: "hundred", label: "About 100 GB" }, { value: "worst", label: "144 GB, if all need 6 at once" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="little"
        explain="68 GB are enough. A few containers are large at any moment, and hardly ever many at the same time. This holds only if they become large independently of each other."
      />

      <div className="pg-card">
        <span className="label">Two containers</span>
        <PgChoice label="Kind of container" value={st.kind} options={[{ value: "mixed", label: "1, 2 or 6 GB" }, { value: "small", label: "1, 2 or 3 GB" }]} onChange={(v) => dispatch({ type: "kind", value: v as Kind })} />
        <p>One container is the list <code className="mgf-poly">{terms(one)}</code>. The exponent is the size, the number in front is its chance.</p>
        <label className="mgf-range"><span>Both together need {place} GB</span><input type="range" min={0} max={two.length - 1} value={place} onChange={(e) => dispatch({ type: "place", value: Number(e.target.value) })} /></label>
        <div className="mgf-pairs" aria-live="polite">
          {used.length === 0 ? <span>No two sizes add up to {place}.</span> : used.map((p) => <span key={p.i}>{p.i} + {p.j}: {p.x} · {p.y} = {(p.x * p.y).toFixed(2)}</span>)}
          <b>place {place}: {(two[place] ?? 0).toFixed(2)}</b>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">All containers on the host</span>
        <label className="mgf-range"><span>Containers: {st.containers}</span><input type="range" min={1} max={40} value={st.containers} onChange={(e) => dispatch({ type: "containers", value: Number(e.target.value) })} /></label>
        <label className="mgf-range"><span>Memory of the host: {st.host} GB</span><input type="range" min={2} max={144} value={st.host} onChange={(e) => dispatch({ type: "host", value: Number(e.target.value) })} /></label>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "containers", value: 24 })}>24 containers</PgButton></div>
        <svg className="mgf-bars" viewBox="0 0 360 128" role="img" aria-label={`Chance of each total. Above ${st.host} GB: ${inOne(bad)}`}>
          {list.map((p, k) => <rect key={k} x={10 + k * w} width={Math.max(0.8, w - 0.6)} y={106 - (92 * p) / top} height={(92 * p) / top} className={k > st.host ? "over" : ""} />)}
          <line x1={10 + (st.host + 1) * w} x2={10 + (st.host + 1) * w} y1="6" y2="106" />
          <text x="10" y="120">0 GB</text><text x="350" y="120" textAnchor="end">{width - 1} GB</text>
        </svg>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">The host</span>
        <p>They need {average(list).toFixed(1)} GB on average and {list.length - 1} GB at most. The chance that {st.host} GB are too little is <b>{bad === 0 ? "zero" : inOne(bad)}</b>.</p>
        <p className="pg-takeaway">{st.revealed ? `For at most 1 in 1,000, ${smallestHost(list, 0.001)} GB are enough. ` : "Set 24 containers and look for the memory you need. "}Going through all cases would take 3^{st.containers} = {(3 ** st.containers).toLocaleString("en-US", { maximumFractionDigits: 0 })} rounds. The lists hold {list.length} numbers.</p>
      </div>

      <div className="pg-card">
        <span className="label">The same multiplication counts</span>
        <p>Put a 1 at every amount that one kind of coin can pay. The product then counts the ways to pay with all kinds.</p>
        <div className="pg-actions">{COINS.map((c) => <PgButton key={c} primary={st.coins.includes(c)} onClick={() => dispatch({ type: "coin", value: c })}>{c}</PgButton>)}</div>
        <label className="mgf-range"><span>Amount: {st.amount}</span><input type="range" min={1} max={200} value={st.amount} onChange={(e) => dispatch({ type: "amount", value: Number(e.target.value) })} /></label>
        <p aria-live="polite">{st.coins.length === 0 ? "Choose at least one coin." : `There are ${ways(st.coins, st.amount).toLocaleString("en-US")} ways to pay ${st.amount} with ${st.coins.join(", ")}.`}</p>
      </div>

      <PgSources links={[
        { title: "3Blue1Brown, But what is a convolution?", href: "https://www.youtube.com/watch?v=KuXjwB4LzSA" },
        { title: "MIT 6.042J, Mathematics for Computer Science", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mgf-poly { overflow-wrap: anywhere; white-space: normal; }
.mgf-range { display: grid; gap: 2px; margin: 8px 0; font-size: .86rem; }
.mgf-range input { width: 100%; accent-color: var(--accent); }
.mgf-pairs { display: flex; flex-wrap: wrap; gap: 6px; font-family: var(--f-code); font-size: .8rem; }
.mgf-pairs span, .mgf-pairs b { border: 1px solid var(--line); padding: 4px 8px; }
.mgf-pairs b { border-color: var(--accent); }
.mgf-bars { display: block; width: 100%; height: auto; margin-top: 8px; }
.mgf-bars rect { fill: var(--accent); } .mgf-bars .over { fill: var(--pain); }
.mgf-bars line { stroke: var(--ink); stroke-dasharray: 5 4; } .mgf-bars text { fill: var(--ink); font-size: 9.5px; font-family: var(--f-code); }
`;
