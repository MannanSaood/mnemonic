"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  LOADS, POLICY, count, ended, init, refsOf, scoreKey, step, waiting,
  type Frames, type Guess, type Load, type Policy,
} from "./model";

const CSS = `
.ospr-grid { display: grid; gap: 3px; }
.ospr-row { display: grid; grid-template-columns: 2.6em repeat(12, minmax(0, 1fr)); gap: 2px; align-items: center; }
.ospr-row > span { font-family: var(--f-code); font-size: .74rem; text-align: center; min-height: 26px; line-height: 26px; box-sizing: border-box; }
.ospr-row > .ospr-h { font-size: .58rem; text-align: left; text-transform: uppercase; color: var(--ink-2); }
.ospr-ref { font-weight: 700; }
.ospr-ref.on { outline: 2px solid var(--ink); outline-offset: -2px; }
.ospr-cell { border: 1px solid var(--line); background: var(--surface); }
.ospr-cell.new { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.ospr-cell.hit { border: 2px solid var(--good); line-height: 22px !important; }
.ospr-f { color: var(--pain); }
.ospr-controls { display: flex; flex-wrap: wrap; gap: 8px 14px; }
.ospr-controls > div { display: grid; gap: 4px; }
.ospr-pick { border: 1px dashed var(--pain); padding: 8px 10px; display: grid; gap: 6px; }
.ospr-pick p { margin: 0; }
.ospr-table { width: 100%; border-collapse: collapse; font-size: .9rem; }
.ospr-table th, .ospr-table td { padding: 4px 6px; border-bottom: 1px solid var(--line); text-align: right; font-variant-numeric: tabular-nums; }
.ospr-table th:first-child, .ospr-table td:first-child { text-align: left; }
.ospr-table .worse { color: var(--pain); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "fewer", label: "Fewer than 9" }, { value: "same", label: "Still 9" }, { value: "more", label: "More than 9" },
];
const ORDER: Policy[] = ["fifo", "lru", "clock", "opt", "you"];

export default function ReplacementPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const refs = refsOf(s), n = Number(s.frames), row = s.rows[s.rows.length - 1];
  const score = (p: Policy, f: Frames, l: Load = s.load) => s.scores[scoreKey(l, p, f)];
  const f3 = score("fifo", "3", "nightly"), f4 = score("fifo", "4", "nightly");
  const wait = waiting(s), done = ended(s);
  const you = score("you", s.frames), opt = score("opt", s.frames);
  return (
    <PgFrame title="Who leaves when memory is full" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A program uses pages in the order shown. Memory holds only {s.frames} of them. A page that is not in memory is a fault, and every fault is a slow read. <b>Run FIFO with 3 frames, give it a fourth, and then try to beat it yourself.</b>
      </p>

      <PgPredict<Guess>
        question="On the nightly reports, FIFO has 9 faults with 3 frames. You add a fourth frame. How many faults now?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={f4 !== undefined} answer="more"
        explain="10 faults, with more memory. FIFO removes pages by age alone, so the extra frame changes the order of the evictions, and here pages leave right before they are needed."
      />

      <div className="ospr-controls">
        <div><span className="label">Workload</span>
          <PgChoice<Load> label="Workload" value={s.load} onChange={(load) => dispatch({ type: "set", load })} options={(Object.keys(LOADS) as Load[]).map((l) => ({ value: l, label: LOADS[l].label }))} /></div>
        <div><span className="label">Policy</span>
          <PgChoice<Policy> label="Policy" value={s.policy} onChange={(policy) => dispatch({ type: "set", policy })} options={ORDER.map((p) => ({ value: p, label: POLICY[p].label }))} /></div>
        <div><span className="label">Frames</span>
          <PgChoice<Frames> label="Frames" value={s.frames} onChange={(frames) => dispatch({ type: "set", frames })} options={[{ value: "3", label: "3" }, { value: "4", label: "4" }]} /></div>
      </div>
      <p className="pg-note">{POLICY[s.policy].rule}</p>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={wait}>{s.policy === "you" ? "Run to the next choice" : "Run it"}</PgButton>
        <PgButton onClick={() => dispatch({ type: "next" })} disabled={wait || done}>One access</PgButton>
      </div>

      <div className="pg-card">
        <span className="label">{s.rows.length} of {refs.length} accesses, {count(s)} faults</span>
        <div className="ospr-grid" role="img" aria-label={`Pages used: ${refs.join(", ")}. In memory now: ${s.sim.slots.map((x) => x.page).join(", ") || "nothing"}. Faults so far: ${count(s)}.`}>
          <div className="ospr-row"><span className="ospr-h">Uses</span>{refs.map((p, t) => <span key={t} className={"ospr-ref" + (t === s.rows.length ? " on" : "")}>{p}</span>)}</div>
          {Array.from({ length: n }, (_, f) => (
            <div key={f} className="ospr-row"><span className="ospr-h">Fr {f + 1}</span>{refs.map((_, t) => {
              const r = s.rows[t];
              return <span key={t} className={"ospr-cell" + (r && r.frame === f ? (r.fault ? " new" : " hit") : "")}>{r?.slots[f] ?? ""}</span>;
            })}</div>
          ))}
          <div className="ospr-row"><span className="ospr-h">Fault</span>{refs.map((_, t) => <span key={t} className="ospr-f">{s.rows[t]?.fault ? "x" : ""}</span>)}</div>
        </div>
        {wait ? (
          <div className="ospr-pick">
            <p>Page <b>{refs[s.rows.length]}</b> is needed and memory is full. Next uses: {refs.slice(s.rows.length + 1).join(" ") || "none"}. Which page leaves?</p>
            <div className="pg-actions">{s.sim.slots.map((x, i) => <PgButton key={i} onClick={() => dispatch({ type: "evict", frame: i })}>Evict page {x.page}</PgButton>)}</div>
          </div>
        ) : (
          <p className="pg-note" aria-live="polite">
            {!row ? "Memory is empty, so the first use of each page is always a fault."
              : row.fault ? `Page ${row.page} was not in memory. It went into frame ${row.frame + 1}${row.evicted === null ? "" : `, and page ${row.evicted} left`}.`
              : `Page ${row.page} was in frame ${row.frame + 1}. No fault.`}
          </p>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Faults on {LOADS[s.load].label.toLowerCase()}</span>
        <table className="ospr-table">
          <thead><tr><th>Policy</th><th>3 frames</th><th>4 frames</th></tr></thead>
          <tbody>{ORDER.map((p) => {
            const a = score(p, "3"), b = score(p, "4");
            return <tr key={p}><td>{POLICY[p].label}</td><td>{a ?? "-"}</td><td className={a !== undefined && b !== undefined && b > a ? "worse" : ""}>{b ?? "-"}</td></tr>;
          })}</tbody>
        </table>
        {f4 !== undefined && <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "fill" })}>Run the other policies</PgButton></div>}
      </div>

      {f4 !== undefined && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            {f3 !== undefined ? <>FIFO took <b>{f3}</b> faults with 3 frames and <b>{f4}</b> with 4.</> : <>FIFO took <b>{f4}</b> faults with 4 frames. Run it with 3 to compare.</>}
            {you !== undefined && <> On {LOADS[s.load].label.toLowerCase()} with {s.frames} frames you took <b>{you}</b>{opt !== undefined ? <>, and the best possible is <b>{opt}</b></> : null}.</>}
          </p>
          <p className="pg-takeaway">
            More memory helps only if the policy keeps the right pages. LRU and Optimal never get worse with more frames. FIFO can, and so can Clock when it falls back to FIFO order.
            {you === undefined && " Now pick You, and try to beat them."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "OSTEP homework, paging-policy.py", href: "https://github.com/remzi-arpacidusseau/ostep-homework" },
        { title: "OS Visualizations, page replacement", href: "https://cs.newpaltz.edu/p/f21-13/v7/2-replace/index.php" },
      ]} />
    </PgFrame>
  );
}
