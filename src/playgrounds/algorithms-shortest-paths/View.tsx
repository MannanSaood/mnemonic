"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BANKS, ENOUGH, bellmanFord, cents, done, init, links, open, step, summary, truth, wrongOnes, type Fee, type Prediction } from "./model";

const at = (id: string) => BANKS.find((b) => b.id === id)!;
/** The ends of a link. The two links between hub and partner run side by side. */
function ends(from: string, to: string) {
  const a = at(from), b = at(to), pair = [from, to].sort().join() === "hub,partner";
  const lift = pair ? (from === "partner" ? 3.2 : -3.2) : 0;
  const dx = b.x - a.x, dy = b.y - a.y;
  const k = Math.min(dx ? 12.5 / Math.abs(dx) : 1, dy ? 7 / Math.abs(dy) : 1);
  return { x1: pair ? a.x + dx * k : a.x, y1: a.y + lift, x2: b.x - dx * k, y2: b.y - dy * k + lift };
}

export default function SettleTheNextOnePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const can = open(st), over = done(st), real = truth(st.fee), bad = wrongOnes(st), bf = bellmanFord(st), last = st.rounds.at(-1);
  const verdict = { idle: "Not started.", running: "Still running. Go on until a round changes nothing.", stable: `Round ${st.rounds.length} changed nothing. These costs are final.`, loop: `Round ${st.rounds.length} still found something cheaper. With ${BANKS.length} banks, ${ENOUGH} rounds are enough unless a loop pays you on every turn.` }[bf];
  return (
    <PgFrame title="Settle the next one" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="From the treasury, the hub costs 4¢ and the partner bank 6¢. You settle the hub, because it is the cheapest, and never look at it again. Can a route through the partner bank still turn out cheaper for the hub?"
        options={[{ value: "never", label: "No, 6¢ is already more than 4¢" }, { value: "negative", label: "Only if a link on that route has a negative fee" }, { value: "often", label: "Yes, it depends on the ordinary fees" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="negative"
        explain="A route through the partner bank starts at 6¢. Fees of zero or more can only raise it, so 4¢ is final. A link that pays money back can bring it below 4¢, after the hub was closed."
      />

      <div className="pg-card">
        <span className="label">Fee per link · press an open bank to settle it</span>
        <PgChoice<Fee> label="Fee from partner to hub" value={st.fee} options={[{ value: "2", label: "Partner → hub 2¢" }, { value: "-1", label: "−1¢" }, { value: "-5", label: "−5¢" }, { value: "-8", label: "−8¢" }]} onChange={(fee) => dispatch({ type: "fee", fee })} />
        <div className="asp-map" role="group" aria-label="Banks and the fees between them">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><marker id="asp-tip" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto" markerUnits="strokeWidth"><path d="M0 0L6 3L0 6z" /></marker></defs>
            {links(st.fee).map((l) => {
              const e = ends(l.from, l.to);
              return <line key={l.from + l.to} {...e} className={l.fee < 0 ? "neg" : st.settled.includes(l.from) ? "used" : ""} vectorEffect="non-scaling-stroke" markerEnd="url(#asp-tip)" />;
            })}
          </svg>
          {links(st.fee).map((l) => {
            const e = ends(l.from, l.to);
            return <span key={l.from + l.to} className={"asp-fee" + (l.fee < 0 ? " neg" : "")} style={{ left: `${(e.x1 + e.x2) / 2}%`, top: `${(e.y1 + e.y2) / 2}%` }}>{l.fee < 0 ? `−${-l.fee}` : l.fee}</span>;
          })}
          {BANKS.map((b) => {
            const c = st.cost[b.id], isOpen = can.includes(b.id), late = st.broken.filter((x) => x.bank === b.id).at(-1);
            const wrong = late || (over && bad.some((x) => x.bank === b.id));
            return (
              <button key={b.id} className={"asp-node" + (wrong ? " wrong" : isOpen ? " open" : c !== undefined ? " done" : "")} style={{ left: `${b.x}%`, top: `${b.y}%` }} disabled={!isOpen} onClick={() => dispatch({ type: "settle", id: b.id })}
                aria-label={`${b.id}: ${c === undefined ? "not reached" : `${cents(c)}, ${isOpen ? "open" : "settled"}`}`}>
                <span>{b.id}</span>
                <b>{c === undefined ? "?" : isOpen ? `${cents(c)} open` : cents(c)}</b>
              </button>
            );
          })}
        </div>
        <p className="asp-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "cheapest" })} disabled={over}>Settle the cheapest</PgButton>
          <PgButton onClick={() => dispatch({ type: "finish" })} disabled={over}>Cheapest to the end</PgButton>
          <PgButton primary={over} onClick={() => dispatch({ type: "restart" })} disabled={!st.settled.length && !st.rounds.length}>Route again</PgButton>
        </div>
      </div>

      {over && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your routing table</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Bellman-Ford on the same network</span>
        <p>It settles nothing. One round tries every link once and keeps each cost that gets lower.</p>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "round" })} disabled={bf === "stable" || bf === "loop"}>Run round {st.rounds.length + (bf === "stable" || bf === "loop" ? 0 : 1)}</PgButton></div>
        <table className="asp-table">
          <thead><tr><th>Bank</th><th>You</th><th>{st.rounds.length ? `Round ${st.rounds.length}` : "Rounds"}</th></tr></thead>
          <tbody>
            {BANKS.map((b) => {
              const mine = st.settled.includes(b.id) ? st.cost[b.id] : undefined, theirs = last?.[b.id];
              const differ = bf === "stable" && mine !== undefined && real && mine !== real[b.id];
              return <tr key={b.id} className={differ ? "bad" : ""}><td>{b.id}</td><td>{mine === undefined ? "·" : cents(mine)}</td><td>{theirs === undefined ? "·" : cents(theirs)}</td></tr>;
            })}
          </tbody>
        </table>
        <p className="pg-rule" aria-live="polite">{verdict}</p>
      </div>

      <PgSources links={[
        { title: "VisuAlgo's shortest paths", href: "https://visualgo.net/en/sssp" },
        { title: "Red Blob Games on Dijkstra's algorithm", href: "https://www.redblobgames.com/pathfinding/a-star/introduction.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.asp-map { position: relative; height: 340px; margin-top: 8px; }
.asp-map svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.asp-map line { stroke: var(--ink-2); stroke-width: 1px; opacity: .55; } .asp-map line.used { stroke: var(--accent); stroke-width: 2px; opacity: 1; } .asp-map line.neg { stroke: var(--pain); stroke-width: 2px; opacity: 1; }
.asp-map marker path { fill: var(--ink-2); }
.asp-fee { position: absolute; transform: translate(-50%, -50%); padding: 0 4px; background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-size: .72rem; line-height: 1.3; pointer-events: none; } .asp-fee.neg { color: var(--pain); font-weight: 700; }
.asp-node { position: absolute; transform: translate(-50%, -50%); width: 24%; min-width: 0; padding: 5px 1px; display: grid; justify-items: center; gap: 1px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .72rem; line-height: 1.25; }
.asp-node b { font-size: .74rem; }
.asp-node:disabled { opacity: 1; cursor: default; }
.asp-node.open { border: 2px solid var(--accent); background: var(--hl); color: var(--ink); padding: 4px 0; }
.asp-node.done { background: var(--good-bg); color: var(--good); border-color: var(--good); }
.asp-node.wrong { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); }
.asp-note { margin: 0; min-height: 4.2em; }
.asp-table { width: 100%; border-collapse: collapse; font-size: .88rem; } .asp-table th, .asp-table td { text-align: left; padding: 3px 6px; border-bottom: 1px solid var(--line); } .asp-table td + td { font-family: var(--f-code); } .asp-table tr.bad td { color: var(--pain); }
@media (max-width: 480px) { .asp-node { font-size: .62rem; } .asp-node b { font-size: .62rem; } }
`;
