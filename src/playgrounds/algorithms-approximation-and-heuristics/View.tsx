"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CAP, CASES, RUNS, SERVICES, claim, init, nodesOf, step, summary, total, type CaseId, type Method, type Prediction } from "./model";

const NAME: Record<Method, string> = { arrival: "In the given order", largest: "Largest first" };

export default function HowFarPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const list = CASES[st.which].list, c = claim(st), rows = st.where ? nodesOf(list, st.where) : [], held = st.held === null ? null : list[st.held];
  return (
    <PgFrame title="How far from the best?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A quick method has put your services on some number of nodes. Nobody can try every placement. What can tell you how far you are from the best one?"
        options={[{ value: "method", label: "A second, cleverer method" }, { value: "total", label: "Total memory divided by the node size" }, { value: "all", label: "Nothing, short of trying them all" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="total"
        explain="The memory has to go somewhere, so no placement can use fewer nodes than that. The best answer lies between this number and yours. A second method only gives you another number above the best."
      />

      <div className="pg-card">
        <PgChoice<CaseId> label="Cluster" value={st.which} options={(Object.keys(CASES) as CaseId[]).map((k) => ({ value: k, label: CASES[k].label }))} onChange={(which) => dispatch({ type: "load", which })} />
        <span className="label">{list.length} services, {total(list)} GB, nodes of {CAP} GB</span>
        {!st.where && <div className="pah-row">{list.map((s) => <span key={s.id} className="pah-svc" style={{ flexGrow: s.gb }}>{s.name}<b>{s.gb}</b></span>)}</div>}
        <div className="pg-actions">
          {(["arrival", "largest"] as const).map((m) => <PgButton key={m} primary={!st.where} onClick={() => dispatch({ type: "place", method: m })}>{NAME[m]}</PgButton>)}
        </div>

        {st.where && (
          <div className="pah-nodes" role="group" aria-label="Nodes">
            {rows.map((row, n) => {
              const used = total(row);
              return (
                <div className="pah-node" key={n}>
                  <button className="pah-to" disabled={!held} onClick={() => dispatch({ type: "move", node: n })} aria-label={`Node ${n + 1}, ${CAP - used} GB free${held ? `. Move ${held.name} here.` : ""}`}>{held ? "here" : `n${n + 1}`}</button>
                  <div className="pah-bar">
                    {row.map((s) => <button key={s.id} className={"pah-svc" + (st.held === s.id ? " held" : "")} style={{ width: `${(100 * s.gb) / CAP}%` }} aria-pressed={st.held === s.id} onClick={() => dispatch({ type: "hold", id: s.id })} aria-label={`${s.name}, ${s.gb} GB, on node ${n + 1}. Move it.`}><span>{s.name}</span><b>{s.gb}</b></button>)}
                  </div>
                  <span className="pah-free">{CAP - used} free</span>
                </div>
              );
            })}
            {held && <div className="pah-node"><button className="pah-to" onClick={() => dispatch({ type: "move", node: rows.length })} aria-label={`Move ${held.name} to a new node`}>new</button></div>}
          </div>
        )}
        <p className="pah-note" aria-live="polite">{st.note}</p>
      </div>

      {c && (
        <div className="pg-card">
          <span className="label">What you can claim</span>
          <div className="pah-scale" aria-hidden="true">{Array.from({ length: Math.max(c.nodes, st.first) }, (_, i) => <i key={i} className={i < c.low ? "need" : i < c.nodes ? "over" : ""} />)}</div>
          <p className="pah-line"><b>{c.low}</b> needed in any case, <b>{c.nodes}</b> in use</p>
          <p className={"pah-claim" + (c.nodes === c.low ? "" : " open")} aria-live="polite">{c.text}</p>
          <label className="pah-check"><input type="checkbox" checked={st.sharp} onChange={() => dispatch({ type: "sharp" })} /> Also count services above a third of a node, since at most two fit on one</label>
        </div>
      )}

      <div className="pg-card">
        <span className="label">{RUNS.toLocaleString("en-US")} random clusters of {SERVICES} services</span>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "random" })}>Place them all</PgButton></div>
        {st.trial && (["arrival", "largest"] as const).map((m) => (
          <div className="pah-trial" key={m}>
            <span>{NAME[m]}</span><b>{st.trial!.hit[m]} meet the bound</b>
            <i><em style={{ width: `${(100 * st.trial!.hit[m]) / RUNS}%` }} /></i>
            <span className="pg-note">At worst {st.trial!.worst[m]} above it.</span>
          </div>
        ))}
      </div>

      {st.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you found</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "the bin packing comparison lab by Arindam Khan", href: "https://www.csa.iisc.ac.in/~arindamkhan/courses/TopicsCombOpt26/bin_packing_comparison_lab.html" },
        { title: "Interactive Bin Packing by Vincent Cicirello", href: "https://github.com/cicirello/InteractiveBinPacking" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.pah-row { display: flex; flex-wrap: wrap; gap: 3px; }
.pah-svc { display: flex; justify-content: center; gap: 4px; align-items: center; min-width: 0; height: 34px; padding: 0 2px; border: 1px solid var(--accent); background: var(--hl); color: var(--ink); font-family: var(--f-code); font-size: .68rem; box-sizing: border-box; overflow: hidden; white-space: nowrap; }
button.pah-svc { cursor: pointer; flex: none; }
.pah-svc.held { background: var(--accent); color: var(--accent-ink); }
.pah-nodes { display: grid; gap: 5px; }
.pah-node { display: grid; grid-template-columns: 44px minmax(0, 1fr) 50px; gap: 6px; align-items: center; }
.pah-to { width: 44px; height: 34px; padding: 0; border: 1px solid var(--accent); background: var(--surface); color: var(--accent); font-family: var(--f-code); font-size: .72rem; cursor: pointer; } .pah-to:disabled { border-color: transparent; background: none; color: var(--ink-2); cursor: default; }
.pah-bar { display: flex; width: 100%; height: 36px; background: var(--surface-2); outline: 1px solid var(--line); align-items: center; }
.pah-free { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); text-align: right; }
.pah-note, .pah-line, .pah-claim { margin: 0; } .pah-note { min-height: 2.8em; }
.pah-scale { display: flex; gap: 4px; } .pah-scale i { height: 16px; width: 30px; border: 1px dashed var(--line); box-sizing: border-box; } .pah-scale .need { background: var(--good); border: 0; } .pah-scale .over { background: var(--pain-bg); border: 1px solid var(--pain); }
.pah-claim { border-left: 3px solid var(--good); padding-left: 10px; } .pah-claim.open { border-color: var(--pain); }
.pah-check { display: flex; gap: 8px; align-items: baseline; font-size: .95rem; }
.pah-trial { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 10px; font-size: .92rem; } .pah-trial i { grid-column: 1 / -1; height: 8px; background: var(--surface-2); } .pah-trial em { display: block; height: 100%; background: var(--good); }
@media (max-width: 480px) { .pah-svc { font-size: .6rem; } .pah-bar .pah-svc { flex-direction: column; gap: 0; line-height: 1.2; } }
`;
