"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, DETECT, FAULTS, NODES, NOISE, bothFalse, counts, init, step, trust, type SetId, type State } from "./model";

const num = (n: number) => n.toLocaleString("en");
/** 9.0% · 91% · 0.8% · 0.01% */
const pct = (x: number) => { const v = x * 100; return `${v >= 10 ? Number(v.toFixed(0)) : Number(v.toPrecision(2))}%`; };

const SETS: { value: SetId; label: string; is: string }[] = [
  { value: "all", label: "All nodes", is: "in the whole fleet" },
  { value: "one", label: "Probe A flagged it", is: "that probe A flagged" },
  { value: "two", label: "A and B flagged it", is: "that both probes flagged" },
];

/** One square per node still counted. One path per colour keeps 10,000 squares cheap. */
function Grid({ st }: { st: State }) {
  const c = counts(st, st.set), total = c.broken + c.healthy;
  const cols = Math.max(6, Math.ceil(Math.sqrt(total * 2.4))), rows = Math.ceil(total / cols);
  const W = 480, cell = Math.min(W / cols, 26), gap = cell > 6 ? 2 : 0.6;
  const path = (from: number, to: number) => {
    let d = "";
    for (let i = from; i < to; i++) d += `M${((i % cols) * cell).toFixed(2)} ${(Math.floor(i / cols) * cell).toFixed(2)}h${(cell - gap).toFixed(2)}v${(cell - gap).toFixed(2)}h-${(cell - gap).toFixed(2)}z`;
    return d;
  };
  return (
    <svg className="mci-grid" viewBox={`0 0 ${W} ${Math.max(rows * cell, 40).toFixed(1)}`} role="img"
      aria-label={`${num(total)} nodes counted: ${num(c.broken)} broken, ${num(c.healthy)} healthy.`}>
      <path d={path(c.broken, total)} className="h" />
      <path d={path(0, c.broken)} className="b" />
    </svg>
  );
}

export default function ConditionalPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = counts(st, st.set), total = c.broken + c.healthy, now = trust(st, st.set);
  const both = bothFalse(st), naive = st.noise ** 2;
  return (
    <PgFrame title="Is this node really broken?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question={`Tonight 1 node in 1,000 is broken. Probe A flags ${DETECT * 100}% of broken nodes and wrongly flags 1% of healthy ones. It just flagged a node. How likely is it that the node is broken?`}
        options={[{ value: "99", label: "About 99%" }, { value: "50", label: "About 50%" }, { value: "9", label: "About 9%" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="9"
        explain={<>About 10 broken nodes were flagged, and so were 100 healthy ones. 1% of a huge healthy crowd is bigger than 99% of a tiny broken one.</>}
      />

      <div className="pg-card">
        <span className="label">Which nodes do you count in? Each square is one node</span>
        <PgChoice<SetId> label="Nodes counted" value={st.set} options={SETS} onChange={(set) => dispatch({ type: "set", set })} />
        <Grid st={st} />
        <p className="mci-key" aria-live="polite">
          <span><i className="b" /> {num(c.broken)} broken</span><span><i className="h" /> {num(c.healthy)} healthy</span>
          <b>{pct(now)} of the nodes {SETS.find((s) => s.value === st.set)!.is} are broken</b>
        </p>
      </div>

      <div className="pg-sides">
        <div className="pg-side">
          <span className="label">Where does probe B run?</span>
          <PgChoice<string> label="Where probe B runs" value={String(st.shared)} onChange={(v) => dispatch({ type: "shared", value: Number(v) })}
            options={[{ value: "0.8", label: "Same monitoring host" }, { value: "0", label: "Another zone" }]} />
          <label className="mci-range"><span className="label">False alarms with a shared cause · {pct(st.shared)}</span>
            <input type="range" min={0} max={100} step={1} value={Math.round(st.shared * 100)} onChange={(e) => dispatch({ type: "shared", value: Number(e.target.value) / 100 })} /></label>
          <p className="muted">Both probes wrong about a healthy node: <b>{pct(both)}</b>. Multiplying {pct(st.noise)} × {pct(st.noise)} predicts {pct(naive)}{both > naive * 1.05 ? `, which is ${num(Math.round(both / naive))} times too low.` : ", and it is right, because nothing is shared."}</p>
        </div>
        <div className="pg-side">
          <span className="label">Broken nodes tonight</span>
          <PgChoice<string> label="Broken nodes tonight" value={String(st.fault)} onChange={(v) => dispatch({ type: "fault", value: Number(v) })}
            options={FAULTS.map((f) => ({ value: String(f), label: `1 in ${num(Math.round(1 / f))}` }))} />
          <span className="label">Healthy nodes each probe wrongly flags</span>
          <PgChoice<string> label="False alarm rate" value={String(st.noise)} onChange={(v) => dispatch({ type: "noise", value: Number(v) })}
            options={NOISE.map((f) => ({ value: String(f), label: pct(f) }))} />
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What the alarms are worth</span>
        {st.set === "all" ? <p>No alarm yet, so every one of the {num(total)} nodes counts. Narrow the set to the nodes probe A flagged.</p> : <>
          <p>One alarm: {pct(trust(st, "one"))} of flagged nodes are broken.{st.set === "two" ? ` Two alarms: ${pct(trust(st, "two"))}.` : ""}</p>
          <p className="pg-takeaway">
            {st.set === "one" ? <>Acting on this alarm removes {num(c.healthy)} healthy nodes to catch {num(c.broken)} broken ones. {now < 0.5 ? "The probe is as accurate as before. The crowd it was asked about is almost all healthy." : "Faults are common enough, or false alarms rare enough, that the alarm is usually right."} Now ask probe B.</>
              : st.shared === 0 ? <>With nothing shared, the second alarm cut the healthy nodes from {num(counts(st, "one").healthy)} to {num(c.healthy)}. That is the only case where you may multiply the two rates.</>
              : <>With {pct(st.shared)} of false alarms shared, the second alarm left {num(c.healthy)} of {num(counts(st, "one").healthy)} healthy nodes in the set. A second opinion counts for what it can get wrong on its own.</>}
          </p>
        </>}
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((x) => st.done[x.id]).length} of {CHALLENGES.length}</span>
        <ul className="mci-list">
          {CHALLENGES.map((x) => <li key={x.id} className={st.done[x.id] ? "got" : ""}><span aria-hidden="true">{st.done[x.id] ? "■" : "□"}</span> {x.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Understanding Risk", href: "https://vaclab.unc.edu/other/UnderstandingRisk/" },
        { title: "Lehman, Leighton and Meyer, Mathematics for Computer Science", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-spring-2015/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mci-grid { width: 100%; height: auto; max-height: 300px; display: block; }
.mci-grid .h { fill: var(--line); }
.mci-grid .b { fill: var(--pain); }
.mci-key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0; font-size: .88rem; font-variant-numeric: tabular-nums; }
.mci-key i { display: inline-block; width: 10px; height: 10px; }
.mci-key i.b { background: var(--pain); } .mci-key i.h { background: var(--line); }
.mci-range { display: grid; gap: 2px; }
.mci-range input { width: 100%; accent-color: var(--accent); }
.mci-list { list-style: none; padding-left: 0 !important; }
.mci-list li.got { color: var(--good); }
`;
