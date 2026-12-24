"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  FLEETS, LIMIT, LINKS, SERVICES, TRUE, bytes, done, hopsOf, init, missed, shouldPage, step, storage, summary, waiting, wrongOnes,
  type Fleet, type Prediction,
} from "./model";

const at = (id: string) => SERVICES.find((s) => s.id === id)!;
/** Shorten a line so that the arrow tip stays outside the target's box. */
function tip(from: { x: number; y: number }, to: { x: number; y: number }) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const k = Math.min(dx ? 9.5 / Math.abs(dx) : 1, dy ? 8.5 / Math.abs(dy) : 1);
  return { x: to.x - dx * k, y: to.y - dy * k };
}

export default function WhomToPagePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const wait = waiting(st), over = done(st), bad = wrongOnes(st), store = storage(st.fleet), fleet = FLEETS[st.fleet];
  return (
    <PgFrame title="Whom to page" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="The ledger is down. Following callers, you found payments at 1 hop, and through it checkout at 2 hops. Invoices, at 1 hop, is still waiting. Each service keeps the first hop count it gets. Where should you continue, so that every count is the smallest possible?"
        options={[{ value: "old", label: "Invoices, found earlier" }, { value: "new", label: "Checkout, found just now" }, { value: "either", label: "Either, the counts come out the same" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="old"
        explain="Going deeper first can reach a service by a long way while its short way is still waiting, and the first count sticks. Finishing all services at 1 hop before any at 2 rules that out."
      />

      <div className="pg-card">
        <span className="label">Who calls whom · press a waiting service to continue from it</span>
        <div className="abf-map" role="group" aria-label="Call graph. Arrows lead from a service to the services that call it.">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><marker id="abf-tip" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto" markerUnits="strokeWidth"><path d="M0 0L6 3L0 6z" /></marker></defs>
            {LINKS.map(({ from, to }) => {
              const a = at(from), b = tip(a, at(to));
              const used = st.found.some((f) => f.id === to && f.via === from);
              return <line key={from + to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={used ? "used" : ""} vectorEffect="non-scaling-stroke" markerEnd="url(#abf-tip)" />;
            })}
          </svg>
          {SERVICES.map((s) => {
            const h = hopsOf(st, s.id), waits = wait.some((w) => w.id === s.id), wrong = over && bad.some((b) => b.id === s.id);
            const kind = h === undefined ? "" : waits ? " wait" : wrong ? " wrong" : " done";
            return (
              <button key={s.id} className={"abf-node" + kind} style={{ left: `${s.x}%`, top: `${s.y}%` }} disabled={!waits} onClick={() => dispatch({ type: "expand", id: s.id })}
                aria-label={`${s.id}: ${h === undefined ? "not found yet" : `${h} hops${waits ? ", waiting" : ", expanded"}${wrong ? `, really ${TRUE[s.id]}` : ""}`}`}>
                <span>{s.id}</span>
                <b>{h === undefined ? "·" : wrong ? `${h}, not ${TRUE[s.id]}` : h}</b>
              </button>
            );
          })}
        </div>
        <span className="label">Waiting, oldest first</span>
        <div className="abf-queue">
          {wait.length === 0 ? <span>empty, the search is finished</span> : wait.map((w) => <code key={w.id}>{w.id} · {w.hops}</code>)}
        </div>
        <p className="abf-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "next", rule: "oldest" })} disabled={over}>Take the oldest</PgButton>
          <PgButton onClick={() => dispatch({ type: "next", rule: "newest" })} disabled={over}>Take the newest</PgButton>
          <PgButton onClick={() => dispatch({ type: "finish", rule: "oldest" })} disabled={over}>Oldest to the end</PgButton>
          <PgButton onClick={() => dispatch({ type: "finish", rule: "newest" })} disabled={over}>Newest to the end</PgButton>
          <PgButton primary={over} onClick={() => dispatch({ type: "restart" })} disabled={!st.expanded.length}>Search again</PgButton>
        </div>
        <dl className="pg-stats">
          <div><dt>Found</dt><dd>{st.found.length} of {SERVICES.length}</dd></div>
          <div><dt>Expanded</dt><dd>{st.expanded.length}</dd></div>
          <div className={over && bad.length ? "bad" : ""}><dt>Wrong counts</dt><dd>{over ? bad.length : "at the end"}</dd></div>
          <div className={over && missed(st).length ? "bad" : ""}><dt>Paged within {LIMIT}</dt><dd>{over ? `${shouldPage() - missed(st).length} of ${shouldPage()}` : "at the end"}</dd></div>
        </dl>
      </div>

      {over && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your search</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">What storing the graph costs</span>
        <PgChoice<Fleet> label="Graph size" value={st.fleet} options={(Object.keys(FLEETS) as Fleet[]).map((f) => ({ value: f, label: FLEETS[f].label }))} onChange={(f) => dispatch({ type: "fleet", fleet: f })} />
        <p>{fleet.about}</p>
        {([["List of callers per service", store.list], ["Matrix, a cell for every pair", store.matrix]] as const).map(([name, b]) => (
          <div className="abf-bar" key={name}><span>{name}</span><b>{bytes(b)}</b><i><em style={{ width: `${Math.max(1, (100 * b) / Math.max(store.list, store.matrix))}%` }} /></i></div>
        ))}
        <p className="pg-rule">{st.fleet === "mesh"
          ? "Almost every pair is linked, so the matrix wastes nothing and needs less per link."
          : `The matrix has ${store.cells.toLocaleString("en")} cells, and ${(100 * store.used).toFixed(store.used < 0.01 ? 2 : 0)}% of them hold a link. The list stores only the links that exist.`} Counted at 4 bytes per list entry and 1 byte per cell.</p>
      </div>

      <PgSources links={[
        { title: "Red Blob Games on breadth-first search", href: "https://www.redblobgames.com/pathfinding/a-star/introduction.html" },
        { title: "VisuAlgo's graph traversal", href: "https://visualgo.net/en/dfsbfs" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.abf-map { position: relative; height: 330px; }
.abf-map svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.abf-map line { stroke: var(--ink-2); stroke-width: 1px; opacity: .55; } .abf-map line.used { stroke: var(--accent); stroke-width: 2px; opacity: 1; }
.abf-map marker path { fill: var(--ink-2); }
.abf-node { position: absolute; transform: translate(-50%, -50%); width: 19%; min-width: 0; padding: 5px 1px; display: grid; justify-items: center; gap: 1px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .68rem; line-height: 1.25; }
.abf-node b { font-size: .74rem; }
.abf-node:disabled { opacity: 1; cursor: default; }
.abf-node.wait { border: 2px solid var(--accent); background: var(--hl); color: var(--ink); padding: 4px 0; }
.abf-node.done { background: var(--good-bg); color: var(--good); border-color: var(--good); }
.abf-node.wrong { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); }
.abf-queue { display: flex; flex-wrap: wrap; gap: 4px; min-height: 26px; font-size: .88rem; color: var(--ink-2); }
.abf-note { margin: 0; min-height: 4.2em; }
.abf-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; font-size: .92rem; }
.abf-bar i { grid-column: 1 / -1; height: 8px; background: var(--surface-2); display: block; } .abf-bar em { display: block; height: 100%; background: var(--accent); }
@media (max-width: 480px) { .abf-node { font-size: .56rem; } .abf-node b { font-size: .62rem; } }
`;
