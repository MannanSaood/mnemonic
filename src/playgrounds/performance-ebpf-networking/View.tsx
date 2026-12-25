"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CORES, PLACES, PLACE_IDS, cost, explain, init, revealed, run, stations, step, type Count, type Flood, type Guess } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "helps", label: "It recovers, the flood is blocked" },
  { value: "same", label: "Nothing changes" },
  { value: "worse", label: "It gets worse than with 10 rules" },
];
const pct = (x: number) => `${x < 0.1 && x < 1 ? (x * 100).toFixed(0) : Math.round(x * 100)}%`;

export default function WhereToDropPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, r = run(s);
  const set = (value: Partial<typeof s>) => dispatch({ type: "set", value });
  const width = (cores: number) => `${Math.min(100, (cores / Math.max(CORES, r.demand)) * 100)}%`;
  return (
    <PgFrame title="Where to drop" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">A checkout host with <b>{CORES} cores</b> gets 200,000 packets a second from customers, and a flood on top. You decide where the flood is dropped.</p>

      <PgPredict<Guess>
        question="The flood comes from 5,000 networks. You add a firewall rule for each. What happens to the checkout?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="worse"
        explain="A packet is compared with one rule after another. Good packets fit none, so they go through all 5,000."
      />

      <div className="pg-card">
        <span className="label">1 · The attack</span>
        <div className="pg-actions">
          <PgChoice label="Blocked networks" value={String(s.count)} onChange={(x) => set({ count: Number(x) as Count })}
            options={[{ value: "10", label: "10 networks" }, { value: "5000", label: "5,000 networks" }]} />
          <PgChoice label="Size of the flood" value={String(s.flood)} onChange={(x) => set({ flood: Number(x) as Flood })}
            options={[{ value: "0", label: "No flood" }, { value: "2", label: "2 M packets/s" }, { value: "8", label: "8 M packets/s" }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">2 · Drop it here</span>
        <ul className="pen-places">
          {PLACE_IDS.map((p) => (
            <li key={p}>
              <button aria-pressed={s.place === p} onClick={() => set({ place: p })}><b>{PLACES[p].name}</b><small>{PLACES[p].note}</small></button>
            </li>
          ))}
        </ul>
        <div className="pen-way">
          <span>A bad packet</span>
          <p>{stations(s, true).map((x, i) => <code key={i}>{x.name}</code>)}<b>{cost(s, true).toFixed(1)} µs</b></p>
          <span>A good packet</span>
          <p>{stations(s, false).map((x, i) => <code key={i}>{x.name}</code>)}<b>{cost(s, false).toFixed(1)} µs</b></p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">3 · CPU demand</span>
        <div className="pen-bar" role="img" aria-label={`Demand ${r.demand.toFixed(1)} of ${CORES} cores, ${r.flood.toFixed(1)} of them for the flood`}>
          <i className="pen-flood" style={{ width: width(r.flood) }} />
          <i className="pen-good" style={{ width: width(r.good) }} />
          <i className="pen-limit" style={{ left: width(CORES) }} />
        </div>
        <p className="pen-key"><span className="pen-k1" /> flood <span className="pen-k2" /> customers · the line marks {CORES} cores</p>
        <dl className="pg-stats">
          <div><dt>Flood</dt><dd>{r.flood.toFixed(1)} cores</dd></div>
          <div><dt>Customers</dt><dd>{r.good.toFixed(1)} cores</dd></div>
          <div className={r.demand > CORES ? "bad" : ""}><dt>Needed in total</dt><dd>{r.demand.toFixed(1)} of {CORES}</dd></div>
          <div className={r.served < 1 ? "bad" : ""}><dt>Customers answered</dt><dd>{pct(r.served)}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your choice</span>
        <p>{PLACES[s.place].name}: a bad packet costs {cost(s, true).toFixed(1)} µs, and {pct(r.served)} of the customers get an answer. {explain(s)}</p>
        <p className="pg-takeaway">Two things count: how far a bad packet gets, and whether the check grows with the list. XDP with a map is good at both.</p>
      </div>

      <PgSources links={[
        { title: "The eXpress Data Path (Høiland-Jørgensen et al., 2018)", href: "https://dl.acm.org/doi/10.1145/3281411.3281443" },
        { title: "Cilium, BPF and XDP reference guide", href: "https://docs.cilium.io/en/stable/reference-guides/bpf/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pen-places { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px; }
.pen-places button { width: 100%; height: 100%; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 9px; display: grid; gap: 2px; align-content: start; }
.pen-places button small { color: var(--ink-2); font-size: .76rem; }
.pen-places button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 0 3px 0 var(--accent); }
.pen-way { display: grid; grid-template-columns: 7em minmax(0, 1fr); gap: 4px 8px; font-size: .86rem; align-items: baseline; }
.pen-way p { margin: 0; display: flex; flex-wrap: wrap; gap: 4px; align-items: baseline; }
.pen-way code { font-size: .74rem; border: 1px solid var(--line); }
.pen-bar { position: relative; height: 26px; border: 1px solid var(--line); background: var(--surface); display: flex; }
.pen-bar i { display: block; transition: width .25s; }
.pen-flood, .pen-k1 { background: var(--pain); }
.pen-good, .pen-k2 { background: var(--good); }
.pen-bar .pen-limit { position: absolute; top: -5px; bottom: -5px; width: 2px; background: var(--ink); }
.pen-key { margin: 0; font-size: .8rem; color: var(--ink-2); }
.pen-key span { display: inline-block; width: 10px; height: 10px; }
@media (max-width: 480px) { .pen-way { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .pen-bar i { transition: none; } }
`;
