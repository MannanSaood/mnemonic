"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, FIRST, LAST, SECRECY, YEARS, challengeDone, exposed, fate, forgeable, init, latestExchange, step, type Plan } from "./model";

const span = (ys: number[]) => (ys.length === 0 ? "" : ys.length === 1 ? String(ys[0]) : `${ys[0]} to ${ys.at(-1)}`);

/** Every bar is the time during which the traffic of one year must stay secret. */
function Timeline({ p }: { p: Plan }) {
  const W = 600, L = 44, T = 22, row = 11, H = T + YEARS.length * row + 46, end = FIRST + 32;
  const x = (y: number) => L + ((y - FIRST) / (end - FIRST)) * (W - L - 8);
  const machine = x(p.machine), base = T + YEARS.length * row;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="pqc-chart" role="img" aria-label={`Traffic by year. ${exposed(p).length} years of traffic can be read when the machine exists in ${p.machine}.`}>
      <rect x={machine} y={T - 6} width={W - 8 - machine} height={base - T + 34} className="pqc-after" />
      {YEARS.map((y, i) => {
        const f = fate(y, p), to = Math.min(x(y + p.secrecy), W - 8), open = Math.max(x(y), machine);
        return <g key={y}>
          <rect x={x(y)} y={T + i * row} width={Math.max(2, to - x(y))} height={row - 3} className={f === "safe" ? "pqc-safe" : "pqc-old"} />
          {f === "exposed" && <rect x={open} y={T + i * row} width={Math.max(2, to - open)} height={row - 3} className="pqc-open" />}
          {i % 5 === 0 && <text x={L - 5} y={T + i * row + 8} textAnchor="end">{y}</text>}
        </g>;
      })}
      {YEARS.map((y) => <rect key={y} x={x(y)} y={base + 14} width={x(y + 1) - x(y) - 1} height={9} className={y >= p.signature ? "pqc-safe" : y >= p.machine ? "pqc-open" : "pqc-old"} />)}
      <text x={L - 5} y={base + 22} textAnchor="end">sign</text>
      <line x1={machine} x2={machine} y1={T - 8} y2={base + 28} className="pqc-line" />
      <text x={machine + 4} y={13}>machine, {p.machine}</text>
      <text x={L} y={H - 6}>{FIRST}</text><text x={W - 8} y={H - 6} textAnchor="end">{end}</text>
    </svg>
  );
}

export default function PostQuantumPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const p = s.plan, open = exposed(p), forged = forgeable(p), latest = latestExchange(p);
  const slider = (key: "exchange" | "signature" | "machine", label: string) => (
    <label key={key}><span className="label">{label}: {p[key]}</span>
      <input type="range" min={FIRST} max={LAST} value={p[key]} onChange={(e) => dispatch({ type: "set", patch: { [key]: Number(e.target.value) } })} /></label>
  );
  return (
    <PgFrame title="When does the recording open?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Patient files must stay secret for 30 years. You change the key exchange in 2035. Suppose a quantum computer that breaks the old exchange exists in 2037. Which files can somebody read who recorded your traffic?"
        options={[{ value: "none", label: "None, you were in time" }, { value: "two", label: "Those from the last two years" }, { value: "all", label: "All from before 2035" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.started} answer="all"
        explain="All from before 2035. The recording waits on a disk. The change protects only what is sent after it, and in 2037 a file from 2027 still has 20 years of secrecy to go." />
      {!s.started ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Let the years pass</PgButton></div> : <>
        <div className="pg-card">
          <span className="label">The data must stay secret for</span>
          <PgChoice<string> label="Years of secrecy" value={String(p.secrecy)} onChange={(v) => dispatch({ type: "set", patch: { secrecy: Number(v) } })} options={SECRECY.map((n) => ({ value: String(n), label: n === 1 ? "1 year" : `${n} years` }))} />
          <div className="pqc-ctl">
            {slider("exchange", "New key exchange from")}
            {slider("signature", "New signatures from")}
            {slider("machine", "Suppose the machine exists in")}
          </div>
        </div>
        <div className="pg-card">
          <span className="label">One bar per year of traffic: how long it must stay secret</span>
          <Timeline p={p} />
          <span className="pqc-legend"><span><i className="pqc-safe" />new algorithm</span><span><i className="pqc-old" />old algorithm</span><span><i className="pqc-open" />can be read or forged</span></span>
          <dl className="pg-stats">
            <div className={open.length ? "bad" : ""}><dt>Years exposed</dt><dd>{open.length}</dd></div>
            <div className={forged.length ? "bad" : ""}><dt>Years to forge</dt><dd>{forged.length}</dd></div>
            <div><dt>Change exchange by</dt><dd>{latest ?? "too late"}</dd></div>
            <div><dt>Signatures by</dt><dd>{p.machine}</dd></div>
          </dl>
        </div>
        <div className="pg-card"><span className="label">Challenges</span>
          <ol className="pqc-ch">{CHALLENGES.map((c) => { const ok = challengeDone(s, c.id); return <li key={c.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{c.text}</li>; })}</ol></div>
        <div className="pg-result" aria-live="polite">
          <span className="label">What your plan exposes</span>
          <p>{open.length ? `Traffic from ${span(open)} can be read once the machine exists.` : "No recorded traffic is worth opening when the machine exists."} {forged.length ? `From ${p.machine} to ${p.signature}, somebody could also pose as the archive.` : "Nobody can forge a signature that you still accept."}</p>
          <p className="pg-takeaway">{latest === FIRST && open.length
            ? `With ${p.secrecy} years of secrecy, every year before ${p.exchange} adds a year of open files. The best date is today.`
            : `The exchange has to change ${p.secrecy === 1 ? "about a year" : `about ${p.secrecy} years`} before the machine, because recordings wait. A signature is used at once, so it only has to change before the machine.`}</p>
        </div>
      </>}
      <PgSources links={[{ title: "Cloudflare's state of the post-quantum Internet", href: "https://blog.cloudflare.com/pq-2025/" }, { title: "NIST's page on post-quantum cryptography", href: "https://csrc.nist.gov/projects/post-quantum-cryptography" }]} />
    </PgFrame>
  );
}

const CSS = `
.pqc-ctl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 10px 16px; } .pqc-ctl label { display: grid; gap: 4px; } .pqc-ctl input { width: 100%; accent-color: var(--accent); }
.pqc-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.pqc-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.pqc-after { fill: var(--pain-bg); opacity: .5; } .pqc-line { stroke: var(--pain); stroke-width: 2; stroke-dasharray: 5 3; }
.pqc-safe { fill: var(--good); background: var(--good); } .pqc-old { fill: var(--line); background: var(--line); } .pqc-open { fill: var(--pain); background: var(--pain); }
.pqc-legend { display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: .82rem; color: var(--ink-2); } .pqc-legend i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; }
.pqc-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .pqc-ch li.done { color: var(--good); }
@media (max-width: 560px) { .pqc-chart text { font-size: 16px; } }
`;
