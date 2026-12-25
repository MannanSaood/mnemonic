"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AVG_WRITES, HIT, MACHINE, MAX_PER_ZONE, PEAK_READS, PEAK_WRITES, RECORD_KB, RESOURCES,
  check, init, machines, smallest, step, type Design, type Moment, type Resource, type State,
} from "./model";

const NAME: Record<Resource, string> = { ops: "Disk operations", space: "Disk space", requests: "Processor", network: "Network" };
const FIX: Record<Resource, string> = {
  ops: "Reads and writes that reach the disks set the size. A cache would answer most of the reads from memory.",
  space: "Stored data sets the size, whatever the traffic. Keeping it for fewer days would shrink it.",
  requests: "Handling the requests themselves sets the size. Only more machines or cheaper requests help now.",
  network: "The network sets the size.",
};
const num = (n: number) => n.toLocaleString("en-US");
const pct = (n: number) => `${n < 0.1 ? "under 10" : Math.round(n * 100)}%`;

function takeaway(st: State): string {
  const { design: d, moment: m, survived } = st;
  const c = check(d, m);
  if (m === "peak") return "This is a good evening. Now lose a zone and look at the same machines again.";
  if (m === "cold" && !d.cache) return "This design has no cache, so nothing changed. Turn the cache on, take machines away until it just survives a lost zone, and come back here.";
  if (m === "cold") return c.ok
    ? "Even with empty caches the machines keep up. The cache makes this design faster, and it does not depend on it."
    : c.worst === "ops" ? `The cache was carrying this design. After a restart every read goes to disk, and the disks are asked for ${pct(c.max)} of what they can do. Fill the caches slowly, or keep enough disks for a cold start.`
      : `${NAME[c.worst]} is too small on every evening, with or without a cache.`;
  if (!c.ok) return `The ${d.zones - 1 === 1 ? "one zone" : `${d.zones - 1} zones`} that remain take over the reads of the lost one, and ${NAME[c.worst].toLowerCase()} run out first. You need ${smallest(d, "zone")} machines per zone for this, or a design that asks less of them.`.replace("space run out", "space runs out").replace("processor run out", "processor runs out");
  const spare = d.perZone - smallest(d, "zone");
  if (spare > 0) return `It holds, with ${spare} more ${spare === 1 ? "machine" : "machines"} per zone than it needs. Take some away.`;
  const limits = new Set(survived.map((s) => s.limit));
  return `${FIX[c.worst]}${limits.size > 1 ? ` You have now seen ${limits.size} different limits. Each time you relieve one, the next decides.` : ""}`;
}

export default function CapacityDesignPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { design: d, moment: m } = st;
  const c = check(d, m);
  const set = (s: Partial<Design>) => dispatch({ type: "design", set: s });
  return (
    <PgFrame title="How many machines, and what if a zone is lost?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Three zones with 7 machines each. On the busiest evening the disks run at 86%. One zone goes dark. How do the other two do?"
        options={[{ value: "same", label: "Still about 86%" }, { value: "tight", label: "Busier, just enough" }, { value: "over", label: "Overloaded" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.tested} answer="over"
        explain="Overloaded, at 121%. Two zones now share the reads that three used to share, so each gets half as many again."
      />

      <div className="pg-card">
        <span className="label">Your design</span>
        <div className="rcd-ctl">
          <span className="pg-place">Zones</span>
          <PgChoice<string> label="Zones" value={String(d.zones)} onChange={(v) => set({ zones: Number(v) as Design["zones"] })} options={["2", "3", "4"].map((v) => ({ value: v, label: v }))} />
          <span className="pg-place">Machines per zone</span>
          <span className="rcd-count">
            <button className="pg-btn" onClick={() => set({ perZone: d.perZone - 1 })} disabled={d.perZone <= 1} aria-label="One machine less per zone">−</button>
            <b aria-live="polite">{d.perZone}</b>
            <button className="pg-btn" onClick={() => set({ perZone: d.perZone + 1 })} disabled={d.perZone >= MAX_PER_ZONE} aria-label="One machine more per zone">+</button>
            <span className="pg-note">{machines(d)} in total</span>
          </span>
          <span className="pg-place">Reads</span>
          <PgChoice<string> label="Reads" value={d.cache ? "yes" : "no"} onChange={(v) => set({ cache: v === "yes" })} options={[{ value: "no", label: "From disk" }, { value: "yes", label: `Cache answers ${HIT * 100}%` }]} />
          <span className="pg-place">Keep data for</span>
          <PgChoice<string> label="Keep data for" value={String(d.days)} onChange={(v) => set({ days: Number(v) as Design["days"] })} options={[{ value: "90", label: "90 days" }, { value: "30", label: "30 days" }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The busiest evening</span>
        <PgChoice<Moment> label="What happens" value={m} onChange={(v) => dispatch({ type: "moment", value: v })} options={[{ value: "peak", label: "All is well" }, { value: "zone", label: "A zone is lost" }, { value: "cold", label: "Caches are empty" }]} />
        <div className="rcd-zones" role="img" aria-label={`${m === "zone" ? d.zones - 1 : d.zones} of ${d.zones} zones running, ${d.perZone} machines in each, busiest resource at ${pct(c.max)}.`}>
          {Array.from({ length: d.zones }, (_, z) => {
            const lost = m === "zone" && z === d.zones - 1;
            return (
              <div key={z} className={"rcd-zone" + (lost ? " lost" : c.ok ? "" : " hot")}>
                <span className="pg-place">Zone {"ABCD"[z]}{lost ? " · dark" : ""}</span>
                <span className="rcd-boxes">{Array.from({ length: d.perZone }, (_, i) => <i key={i} />)}</span>
              </div>
            );
          })}
        </div>
        <span className="pg-place">Load on each machine that is left</span>
        <ul className="rcd-bars">
          {RESOURCES.map((r) => (
            <li key={r} className={c.load[r] > 1 + 1e-9 ? "bad" : r === c.worst ? "worst" : ""}>
              <span>{NAME[r]}</span>
              <span className="rcd-bar"><i style={{ width: `${Math.min(100, (c.load[r] / 2) * 100)}%` }} /><em /></span>
              <b>{pct(c.load[r])}</b>
            </li>
          ))}
        </ul>
        <p className="pg-note">The line in the middle is all a machine can do.</p>
        {!c.ok && m === "zone" && <div className="pg-actions"><PgButton onClick={() => set({ perZone: d.perZone + 1 })}>Add a machine to every zone</PgButton></div>}
      </div>

      {st.survived.length > 0 && (
        <div className="pg-card">
          <span className="label">Designs that survived a lost zone</span>
          <ol className="rcd-tried">
            {st.survived.map((t) => <li key={`${t.zones}-${t.perZone}-${t.cache}-${t.days}`}><b>{t.total} machines</b> <span>{t.zones} zones × {t.perZone}, {t.cache ? "cache" : "no cache"}, {t.days} days. Limit: {NAME[t.limit].toLowerCase()}</span></li>)}
          </ol>
        </div>
      )}

      <div className="pg-result" aria-live="polite">
        <span className="label">Your numbers</span>
        <p>{machines(d)} machines in {d.zones} zones. {m === "peak" ? "On the busiest evening" : m === "zone" ? "With one zone gone" : "With empty caches"}, the tightest resource is {NAME[c.worst].toLowerCase()} at <b>{pct(c.max)}</b>. {c.ok ? "It holds." : "It does not hold."}</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>
      <p className="pg-note">Our assumptions: at the peak {num(PEAK_READS)} reads and {num(PEAK_WRITES)} writes a second, {num(AVG_WRITES)} writes a second on average, {RECORD_KB} KB each. Every zone keeps a full copy. A machine handles {num(MACHINE.requests)} requests and {num(MACHINE.ops)} disk operations a second, holds {MACHINE.spaceTb} TB and has a 10 Gbit/s network. The cache uses memory the machines already have.</p>
      <PgSources links={[
        { title: "the SRE Workbook's chapter on non-abstract design", href: "https://sre.google/workbook/non-abstract-design/" },
        { title: "AWS on static stability", href: "https://aws.amazon.com/builders-library/static-stability-using-availability-zones/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rcd-ctl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.rcd-ctl .pg-choice, .rcd-choice { justify-self: start; }
.rcd-count { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.rcd-count b { min-width: 1.6em; text-align: center; font-variant-numeric: tabular-nums; }
.rcd-count .pg-btn { min-width: 34px; }
.rcd-zones { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
.rcd-zone { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; }
.rcd-boxes { display: flex; flex-wrap: wrap; gap: 3px; }
.rcd-boxes i { width: 14px; height: 14px; background: var(--good); }
.rcd-zone.hot { border-color: var(--pain); } .rcd-zone.hot i { background: var(--pain); }
.rcd-zone.lost { border-style: dashed; } .rcd-zone.lost i { background: transparent; border: 1px dashed var(--ink-2); }
.rcd-bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: .88rem; }
.rcd-bars li { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) 5.4em; gap: 8px; align-items: center; }
.rcd-bars b { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
.rcd-bar { position: relative; height: 12px; background: var(--surface); border: 1px solid var(--line); }
.rcd-bar i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--line); transition: width .25s; }
.rcd-bar em { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 2px; background: var(--ink); }
.rcd-bars .worst .rcd-bar i { background: var(--accent); } .rcd-bars .bad .rcd-bar i { background: var(--pain); }
.rcd-bars .bad b { color: var(--pain); }
.rcd-tried { margin: 0; padding-left: 1.4em; display: grid; gap: 4px; font-size: .88rem; }
.rcd-tried span { color: var(--ink-2); }
@media (max-width: 560px) { .rcd-ctl { grid-template-columns: 1fr; } .rcd-bars li { grid-template-columns: minmax(0, 1fr) auto; } .rcd-bar { grid-column: 1 / -1; grid-row: 2; } }
@media (prefers-reduced-motion: reduce) { .rcd-bar i { transition: none; } }
`;
