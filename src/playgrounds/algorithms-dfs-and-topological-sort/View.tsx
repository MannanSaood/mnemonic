"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  LOOP_KEY, TABLES, done, here, init, keys, markOf, onSight, open, rejected, reversed, step, summary,
  type Load, type Prediction,
} from "./model";

const at = (id: string) => TABLES.find((t) => t.id === id)!;
/** Shorten a line so that the arrow tip stays outside the target's box. */
function tip(from: { x: number; y: number }, to: { x: number; y: number }) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const k = Math.min(dx ? 12 / Math.abs(dx) : 1, dy ? 6 / Math.abs(dy) : 1);
  return { x: to.x - dx * k, y: to.y - dy * k };
}
const MARK = { untouched: "untouched", progress: "in progress", finished: "finished" };

function Order({ title, rows, over }: { title: string; rows: Load[]; over: boolean }) {
  const bad = rejected(rows).length;
  return (
    <div className="pg-card">
      <span className="label">{title}</span>
      <ol className="adt-list">
        {rows.map((r) => (
          <li key={r.table} className={!over ? "" : r.ok ? "ok" : "no"}>{r.table}{over && !r.ok ? <small> no {r.missing.join(", ")}</small> : null}</li>
        ))}
      </ol>
      <p className="pg-rule">{!rows.length ? "Empty until you start." : !over ? "Loaded when the walk is over." : bad ? `${bad} of ${rows.length} tables rejected` : `All ${rows.length} tables load`}</p>
    </div>
  );
}

export default function WhichTableFirstPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const can = open(st), now = here(st), over = done(st), stop = over || !!st.cycle;
  const inCycle = (from: string, to: string) => !!st.cycle?.some((c, i) => c === from && st.cycle![i + 1] === to);
  return (
    <PgFrame title="Which table first" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="You restore a database table by table. A row can only go in when the rows it refers to are there. You walk the foreign keys, always going deeper before you come back. Which list is a safe load order?"
        options={[{ value: "in", label: "Tables in the order you first reach them" }, { value: "out", label: "Tables in the order you leave them" }, { value: "reversed", label: "The order you leave them, reversed" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="reversed"
        explain="You leave a table only after everything below it, so it stands behind all of them in the leaving order. Reversed, it stands in front of them."
      />

      <div className="pg-card">
        <span className="label">Arrows lead to the tables that refer to a table</span>
        <div className="adt-map" role="group" aria-label="Tables and foreign keys">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><marker id="adt-tip" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto" markerUnits="strokeWidth"><path d="M0 0L6 3L0 6z" /></marker></defs>
            {keys(st).map((k) => {
              const back = k.from === LOOP_KEY.from && k.to === LOOP_KEY.to, shift = back ? -7 : 0;
              const a = at(k.from), b = tip(a, at(k.to));
              const onPath = st.path.some((p, i) => p === k.from && st.path[i + 1] === k.to);
              return <line key={k.from + k.to} x1={a.x + shift} y1={a.y} x2={b.x + shift} y2={b.y} className={inCycle(k.from, k.to) ? "loop" : onPath ? "path" : ""} vectorEffect="non-scaling-stroke" markerEnd="url(#adt-tip)" />;
            })}
          </svg>
          {TABLES.map((t) => {
            const mark = markOf(st, t.id), ok = can.includes(t.id), cur = t.id === now && !st.cycle;
            return (
              <button key={t.id} className={`adt-node ${mark}${ok ? " can" : ""}${cur ? " cur" : ""}${st.cycle?.includes(t.id) ? " loop" : ""}`} style={{ left: `${t.x}%`, top: `${t.y}%` }}
                disabled={!ok && !cur} onClick={() => dispatch(cur ? { type: "leave" } : { type: "enter", id: t.id })}
                aria-label={`${t.id}, ${MARK[mark]}${cur ? ", press to leave" : ok ? ", press to go in" : ""}`}>
                <span>{t.id}</span>
                <b>{cur ? "leave" : mark === "progress" ? "in progress" : mark === "finished" ? `left ${st.left.indexOf(t.id) + 1}` : ok ? "go in" : "·"}</b>
              </button>
            );
          })}
        </div>
        <span className="label">Your path</span>
        <div className="adt-path">{st.path.length ? st.path.map((p) => <code key={p}>{p}</code>) : <span>{over ? "back at the start" : "not in any table"}</span>}</div>
        <p className="adt-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "leave" })} disabled={!now || stop}>{now && !stop ? `Leave ${now}` : "Leave"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "next" })} disabled={stop}>One proper move</PgButton>
          <PgButton onClick={() => dispatch({ type: "finish" })} disabled={stop}>Walk to the end</PgButton>
          <PgButton primary={stop} onClick={() => dispatch({ type: "restart" })} disabled={!st.entered.length}>Walk again</PgButton>
        </div>
        <PgChoice label="Foreign keys" value={st.loop ? "loop" : "plain"} options={[{ value: "plain", label: "Keys as they are" }, { value: "loop", label: "Add orders.latest_invoice_id" }]} onChange={(v) => dispatch({ type: "loop", on: v === "loop" })} />
      </div>

      {!st.cycle && (
        <div className="adt-two">
          <Order title="First reached" rows={onSight(st)} over={over} />
          <Order title="Left, reversed" rows={reversed(st)} over={over} />
        </div>
      )}

      {stop && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your walk</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[{ title: "VisuAlgo's graph traversal", href: "https://visualgo.net/en/dfsbfs" }]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.adt-map { position: relative; height: 380px; }
.adt-map svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.adt-map line { stroke: var(--ink-2); stroke-width: 1px; opacity: .55; } .adt-map line.path { stroke: var(--accent); stroke-width: 2px; opacity: 1; } .adt-map line.loop { stroke: var(--pain); stroke-width: 2px; opacity: 1; }
.adt-map marker path { fill: var(--ink-2); }
.adt-node { position: absolute; transform: translate(-50%, -50%); width: 23%; min-width: 0; padding: 5px 1px; display: grid; justify-items: center; gap: 1px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .68rem; line-height: 1.25; }
.adt-node b { font-size: .68rem; }
.adt-node:disabled { opacity: 1; cursor: default; }
.adt-node.can { border: 1px dashed var(--accent); color: var(--ink); }
.adt-node.progress { background: var(--hl); color: var(--ink); border-color: var(--accent); }
.adt-node.cur { border: 2px solid var(--accent); padding: 4px 0; }
.adt-node.finished { background: var(--good-bg); color: var(--good); border-color: var(--good); }
.adt-node.loop { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); }
.adt-path { display: flex; flex-wrap: wrap; gap: 4px; min-height: 26px; font-size: .88rem; color: var(--ink-2); }
.adt-note { margin: 0; min-height: 4.2em; }
.adt-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.adt-list { margin: 0; padding-left: 1.7em; font-family: var(--f-code); font-size: .78rem; line-height: 1.6; min-height: 15em; }
.adt-list li { overflow-wrap: anywhere; } .adt-list li.ok { color: var(--good); } .adt-list li.no { color: var(--pain); } .adt-list small { font-size: .9em; }
@media (max-width: 480px) { .adt-node, .adt-node b { font-size: .56rem; } .adt-two { gap: 6px; } .adt-list { font-size: .68rem; min-height: 19em; } }
`;
