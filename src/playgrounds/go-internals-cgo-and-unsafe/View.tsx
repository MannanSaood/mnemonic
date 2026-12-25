"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, BATCHES, CHECKS, CROSS, PACK, RECORDS, breakEven, cWins, cost, fmt, init, isRun, revealed, step, verdict, type Batch, type Check, type Guess, type Setting, type State } from "./model";

const CSS = `
.gcu-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.gcu-row > div { display: grid; gap: 4px; justify-items: start; }
.gcu-box { border: 1px solid var(--line); background: var(--surface); padding: 10px; display: grid; gap: 8px; min-width: 0; }
.gcu-bar { display: grid; grid-template-columns: 2.6em minmax(0, 1fr) 5em; gap: 8px; align-items: center; font-size: .85rem; }
.gcu-bar > span:last-child { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
.gcu-fill { display: flex; height: 20px; }
.gcu-fill i { display: block; height: 100%; transition: width .3s; }
@media (prefers-reduced-motion: reduce) { .gcu-fill i { transition: none; } }
.gcu-trip { display: flex; height: 26px; border: 1px solid var(--line); overflow: hidden; }
.gcu-trip i { display: block; height: 100%; border-right: 1px solid var(--surface); flex: none; }
.gcu-cross { background: var(--pain); opacity: .55; }
.gcu-work { background: var(--accent); }
.gcu-pack { background: var(--ink-2); }
.gcu-go { background: var(--good); }
.gcu-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.gcu-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; }
.gcu-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.gcu-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.gcu-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.gcu-tab th, .gcu-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; }
.gcu-tab th:first-child, .gcu-tab td:first-child { text-align: left; }
.gcu-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "c", label: "The C version" }, { value: "same", label: "About the same" }, { value: "go", label: "The Go version" },
];

/** The first stretch of the run: how long the thread is on its way, and how long it works. */
function Trip({ s }: { s: Setting }) {
  const { c } = CHECKS[s.check], shown = s.check === "sum" ? 450 : 4500;
  const parts: { k: string; ns: number }[] = [];
  for (let t = 0; t < shown;) {
    for (const p of [{ k: "pack", ns: s.batch === 1 ? 0 : s.batch * PACK }, { k: "cross", ns: CROSS }, { k: "work", ns: s.batch * c }]) {
      if (p.ns && t < shown) { parts.push({ k: p.k, ns: Math.min(p.ns, shown - t) }); t += p.ns; }
    }
  }
  return (
    <div>
      <span className="label">The first {fmt(shown)} of the C version</span>
      <div className="gcu-trip" role="img" aria-label={`Crossings of ${CROSS} ns between pieces of work of ${fmt(s.batch * c)}`}>
        {parts.map((p, i) => <i key={i} className={`gcu-${p.k}`} style={{ width: `${(p.ns / shown) * 100}%` }} />)}
      </div>
    </div>
  );
}

function Bars({ s }: { s: Setting }) {
  const k = cost(s), max = Math.max(k.total, k.go), w = (n: number) => ({ width: `${(n / max) * 100}%` });
  return (
    <div className="gcu-box">
      <span className="label">Time for {RECORDS.toLocaleString("en-US")} records</span>
      <div className="gcu-bar"><span>Go</span><span className="gcu-fill"><i className="gcu-go" style={w(k.go)} /></span><span>{fmt(k.go)}</span></div>
      <div className="gcu-bar"><span>C</span>
        <span className="gcu-fill"><i className="gcu-cross" style={w(k.cross)} /><i className="gcu-pack" style={w(k.pack)} /><i className="gcu-work" style={w(k.work)} /></span>
        <span>{fmt(k.total)}</span></div>
      <Trip s={s} />
      <div className="gcu-key">
        <span><i className="gcu-cross" />crossing</span><span><i className="gcu-work" />work in C</span>
        {k.pack > 0 && <span><i className="gcu-pack" />filling the block</span>}
      </div>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const one = cost({ check: "sum", batch: 1 });
  const win = st.tried.filter((t) => t.check === "sum" && cWins(t)).sort((a, b) => a.batch - b.batch)[0];
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        One record per call made {one.calls.toLocaleString("en-US")} crossings and took {fmt(one.total)}, against {fmt(one.go)} in Go.
        {win && <> With {win.batch} per call it was {fmt(cost(win).total)}, and the C code had not changed.</>}
      </p>
      <p className="pg-takeaway">The crossing into C has a fixed price. Make fewer trips and carry more on each, or stay in Go.</p>
      {!win ? <p className="muted">Next: find the smallest batch with which C wins.</p>
        : win.batch > breakEven("sum") ? <p className="muted">There is a smaller batch that already wins. Can you find it?</p>
        : !st.tried.some((t) => t.check === "heavy") && <p className="muted">Next: the signature check, with one record per call.</p>}
    </div>
  );
}

export default function CgoCrossing() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), v = verdict(st);
  return (
    <PgFrame title="Is the trip to C worth it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A Go program computes a check number for a million records. There is a Go version, and a C version that needs a third of the time per record.{" "}
        <b>Run it with one record per call. Then change what each call carries.</b>
      </p>
      <PgPredict<Guess>
        question="C needs 5 ns for a record, Go needs 15. The C function is called once per record. Which version is done first?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain={`Each call also pays ${CROSS} ns to get to C and back. That makes 45 ns for a record, three times what Go needs.`}
      />
      <div className="gcu-row">
        <div><span className="label">Check</span>
          <PgChoice<Check> label="Check" value={st.check} onChange={(check) => dispatch({ type: "check", check })}
            options={(Object.keys(CHECKS) as Check[]).map((c) => ({ value: c, label: `${CHECKS[c].name}, ${fmt(CHECKS[c].c)} in C` }))} /></div>
        <div><span className="label">Records per call</span>
          <PgChoice<string> label="Records per call" value={String(st.batch)} onChange={(b) => dispatch({ type: "batch", batch: Number(b) as Batch })}
            options={BATCHES.map((b) => ({ value: String(b), label: String(b) }))} /></div>
      </div>
      <div className="pg-actions"><PgButton primary disabled={done} onClick={() => dispatch({ type: "run" })}>Run a million records</PgButton></div>
      {done && <Bars s={st} />}
      {done && <p className={"gcu-say" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.tried.length > 1 && (
        <table className="gcu-tab">
          <thead><tr><th scope="col">Your runs</th><th scope="col">Crossings</th><th scope="col">C</th><th scope="col">Go</th></tr></thead>
          <tbody>{st.tried.map((t) => { const k = cost(t); return (
            <tr key={`${t.check}${t.batch}`}><td>{CHECKS[t.check].name}, {t.batch} per call</td><td>{k.calls.toLocaleString("en-US")}</td><td>{fmt(k.total)}</td><td>{fmt(k.go)}</td></tr>
          ); })}</tbody>
        </table>
      )}
      <Result st={st} />
      <p className="pg-note">A model with round figures: {CROSS} ns for a crossing and {PACK} ns to add a record to a block. The real price depends on the machine and the Go version, so measure yours with a benchmark.</p>
      <PgSources links={[
        { title: "a benchmark of cgo calls", href: "https://shane.ai/posts/cgo-performance-in-go1.21/" },
        { title: "Adventures in Cgo Performance", href: "https://about.sourcegraph.com/blog/go/gophercon-2018-adventures-in-cgo-performance" },
      ]} />
    </PgFrame>
  );
}
