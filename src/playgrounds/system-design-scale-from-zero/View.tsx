"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  STAGES, TIER_NAME, bottleneck, boxes, canGrow, capacities, init, load, met, step, summary,
  type Grow, type Move, type Tier,
} from "./model";

const n = (x: number) => Math.floor(x + 1e-6).toLocaleString("en-US");
const plural = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : one.endsWith("x") ? "es" : "s"}`;

const BUTTONS: { what: Grow; label: string }[] = [
  { what: "web", label: "Double web servers" },
  { what: "cache", label: "Add a cache node" },
  { what: "replica", label: "Add a read replica" },
  { what: "shard", label: "Double the shards" },
];
const DID: Record<Grow, string> = {
  web: "Doubled the web servers", cache: "Added a cache node", replica: "Added a read replica", shard: "Doubled the shards",
};

function why(m: Move) {
  if (m.wasted) return `Nothing changed. The ${TIER_NAME[m.before.tier]} set the limit before, and this box did not take work off that tier.`;
  if (m.before.tier !== m.after.tier) return `It took work off the ${TIER_NAME[m.before.tier]}. The limit moved to the ${TIER_NAME[m.after.tier]}.`;
  return `It helped the right tier, and the ${TIER_NAME[m.after.tier]} ${m.after.tier === "web" ? "are" : "is"} still the limit.`;
}

export default function ScaleFromZeroPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const now = bottleneck(s.arch), caps = capacities(s.arch), want = load(s), ok = met(s);
  const last = s.moves[0], sum = summary(s);
  const a = s.arch;
  const count: Record<Tier, string> = {
    web: `${a.web} behind a balancer`,
    cache: `${plural(a.cache, "node")}`,
    primary: a.shards > 1 ? `${a.shards} shards` : "1 machine",
    replica: `${a.replicas} per primary`,
  };
  const done = ok && s.stage === STAGES.length - 1;

  return (
    <PgFrame title="A ticket site, growing" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The site serves 1,000 requests/s and demand is 2,000. You double the web servers from 2 to 4. How much is served now?"
        options={[{ value: "2000", label: "2,000" }, { value: "1500", label: "About 1,500" }, { value: "1000", label: "Still 1,000" }]}
        value={s.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={s.moves.length > 0}
        answer="1000"
        explain="The two web servers could already carry 1,200. The database stops at 1,000, so extra web servers wait on the same full database."
      />

      <div className="pg-card">
        <span className="label">Stage {s.stage + 1} of {STAGES.length} · {STAGES[s.stage].name} · demand {n(want)} requests/s</span>
        <ul className="sfz-tiers">
          {(Object.keys(caps) as Tier[]).map((t) => {
            const cap = caps[t]!, limit = t === now.tier || (t === "replica" && now.tier === "primary");
            const use = Math.min(1, Math.min(want, now.capacity) / cap);
            return (
              <li key={t} className={limit ? "limit" : ""}>
                <span className="sfz-name"><b>{TIER_NAME[t]}</b><small>{count[t]}</small></span>
                <span className="sfz-bar" aria-hidden="true"><i style={{ width: `${use * 100}%` }} /></span>
                <span className="sfz-cap">{Math.round(use * 100)}% busy<small>can carry {n(cap)}</small></span>
                <span className="sfz-tag">{limit ? (ok ? "runs out first" : "the limit") : ""}</span>
              </li>
            );
          })}
        </ul>
        <dl className="pg-stats">
          <div><dt>Demand</dt><dd>{n(want)}/s</dd></div>
          <div className={ok ? "" : "bad"}><dt>Served</dt><dd>{n(Math.min(want, now.capacity))}/s</dd></div>
          <div className={ok ? "" : "bad"}><dt>Turned away</dt><dd>{n(Math.max(0, want - now.capacity))}/s</dd></div>
          <div><dt>Machines</dt><dd>{boxes(a)}</dd></div>
        </dl>
        <div className="pg-actions">
          {BUTTONS.map((b) => (
            <PgButton key={b.what} onClick={() => dispatch({ type: "grow", what: b.what })} disabled={!canGrow(a, b.what)}>{b.label}</PgButton>
          ))}
          <PgButton onClick={() => dispatch({ type: "undo" })} disabled={!s.past.length}>Undo</PgButton>
          {s.stage < STAGES.length - 1 && <PgButton primary onClick={() => dispatch({ type: "next" })} disabled={!ok}>Next stage: {n(STAGES[s.stage + 1].load)}/s</PgButton>}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">What each step changed</span>
        <div aria-live="polite">
          {last ? <p className="sfz-why"><b>{DID[last.what]}: {n(last.before.capacity)} → {n(last.after.capacity)}/s.</b> {why(last)}</p>
            : <p className="sfz-why">Pick a box to add. Try to meet each demand without adding one that changes nothing.</p>}
        </div>
        {s.moves.length > 1 && (
          <ol className="sfz-moves" reversed>
            {s.moves.slice(1, 7).map((m) => (
              <li key={m.id} value={m.id} className={m.wasted ? "wasted" : ""}>{DID[m.what]}: {n(m.before.capacity)} → {n(m.after.capacity)}/s{m.wasted ? ", no change" : ""}</li>
            ))}
          </ol>
        )}
      </div>

      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">{done ? "All three demands met" : "Your run so far"}</span>
          <p>
            You added {plural(sum.added, "box")} and {sum.wasted === 0 ? "every step raised what the site serves" : `${sum.wasted} of them served nobody extra when added`}.
            {" "}The limit went: {sum.path.map((t) => TIER_NAME[t]).join(" → ")}.
          </p>
          <p className="pg-takeaway">The site serves what its fullest tier can carry. Find that tier, grow it, then look again, because the limit has moved.</p>
        </div>
      )}
      <p className="sfz-note">
        Assumed: 600 requests/s per web server, 5,000 read-sized units/s per database machine, 90% cache hits, 1 purchase in 10 requests. Measure your own.
      </p>

      <PgSources links={[
        { title: "the System Design Primer's scaling walkthrough", href: "https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md" },
        { title: "a browser simulator of a distributed system", href: "https://dev.to/code_sherpa/how-i-simulated-a-distributed-system-in-the-browser-40m4" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sfz-tiers { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.sfz-tiers li { display: grid; grid-template-columns: 11em minmax(0, 1fr) 8.5em 7.5em; gap: 10px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 6px 9px; }
.sfz-tiers li.limit { border-color: var(--pain); }
.sfz-name, .sfz-cap { display: grid; font-size: .88rem; }
.sfz-name small, .sfz-cap small { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.sfz-cap { font-variant-numeric: tabular-nums; }
.sfz-bar { height: 10px; background: var(--surface-2); min-width: 0; }
.sfz-bar i { display: block; height: 100%; background: var(--accent); transition: width .35s var(--ease); }
.limit .sfz-bar i { background: var(--pain); }
.sfz-tag { font-family: var(--f-code); font-size: .66rem; text-transform: uppercase; letter-spacing: .05em; color: var(--pain); }
.sfz-why { margin: 0; }
.sfz-moves { margin: 0; padding-left: 1.8em; font-size: .88rem; color: var(--ink-2); }
.sfz-moves .wasted { color: var(--pain); }
.sfz-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (max-width: 640px) { .sfz-tiers li { grid-template-columns: minmax(0, 1fr) auto; } .sfz-bar { grid-column: 1 / -1; grid-row: 2; } .sfz-tag { grid-column: 1 / -1; } .sfz-tag:empty { display: none; } }
@media (prefers-reduced-motion: reduce) { .sfz-bar i { transition: none; } }
`;
