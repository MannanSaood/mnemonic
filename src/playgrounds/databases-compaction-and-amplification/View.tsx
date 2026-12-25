"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LAST, METERS, NAMES, RULES, init, live, runRule, score, step, summary, type Guess, type Rule, type Score } from "./model";

const COLS: { key: keyof Score; label: string; max: number }[] = [
  { key: "written", label: "Times written", max: 10 }, { key: "files", label: "Files per read", max: 17 }, { key: "room", label: "Room", max: 2 },
];

export default function CompactionAndAmplification() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s), store = s.store, done = store.flushes >= LAST;
  const rows: { rule: Rule; sc: Score | null }[] = [
    ...(s.rule === "hand" ? [{ rule: "hand" as Rule, sc: score(store) }] : []),
    ...RULES.map((r) => ({ rule: r as Rule, sc: score(runRule(r, store.flushes)) })),
  ];
  return (
    <PgFrame title="You are the compactor" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question={`A store merges all its files into one after every flush, so a read opens one file. After ${LAST} flushes, how often was each entry written to a file, on average?`}
        options={[{ value: "same", label: "Once or twice" }, { value: "three", label: "About 3 times" }, { value: "ten", label: "About 9 times" }]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="ten"
        explain="Each flush brings 4 entries, and the merge writes up to 48 again. The old data pays for every new file, and it gets worse as the store grows." />

      <div className="pg-req">
        <span className="label">Who decides when to merge?</span>
        <PgChoice<Rule> label="Who decides when to merge?" value={s.rule} onChange={(rule) => dispatch({ type: "rule", rule })}
          options={(["hand", ...RULES] as Rule[]).map((r) => ({ value: r, label: NAMES[r] }))} />
        <div className="pg-actions">
          <PgButton primary disabled={done} onClick={() => dispatch({ type: "flush", times: 1 })}>Flush 4 entries</PgButton>
          <PgButton disabled={done} onClick={() => dispatch({ type: "flush", times: 4 })}>4 flushes</PgButton>
          <PgButton disabled={done} onClick={() => dispatch({ type: "flush", times: LAST - store.flushes })}>Up to {LAST} flushes</PgButton>
        </div>
      </div>
      <p className="cpa-say" aria-live="polite">{s.said}</p>

      <div className="cpa-disk">
        <span className="label">Files on disk, newest first{s.rule === "hand" && store.runs.length > 1 ? ". Press one to merge it with all newer ones." : ""}</span>
        {store.runs.length === 0 && <p className="pg-empty">none yet</p>}
        {[...store.runs].reverse().map((r, i) => {
          const text = `${r.meters.length} entries`, width = `${30 + (70 * r.meters.length) / METERS}%`;
          return s.rule === "hand" && i > 0
            ? <button key={r.id} className="cpa-file" style={{ width }} aria-label={`File ${r.id}, ${text}. Merge it with the ${i} newer`} onClick={() => dispatch({ type: "merge", id: r.id })}>File {r.id}: {text}</button>
            : <div key={r.id} className="cpa-file" style={{ width }}>File {r.id}: {text}</div>;
        })}
      </div>

      <dl className="pg-stats">
        <div><dt>Flushes</dt><dd>{store.flushes} of {LAST}</dd></div>
        <div><dt>Entries came in</dt><dd>{store.flushes * 4}</dd></div>
        <div><dt>Entries written</dt><dd>{store.written}</dd></div>
        <div><dt>Meters stored</dt><dd>{live(store)}</dd></div>
      </dl>

      <div className="cpa-score" aria-live="polite">
        <div><span className="label">Same data</span>{COLS.map((c) => <span key={c.key} className="label">{c.label}</span>)}</div>
        {rows.map(({ rule, sc }) => (
          <div key={rule} className={rule === s.rule ? "mine" : ""}>
            <span>{NAMES[rule]}</span>
            {COLS.map((c) => (
              <span key={c.key} className="cpa-cell">{sc ? sc[c.key].toFixed(1) : "-"}<i style={{ width: sc ? `${Math.min(100, (100 * sc[c.key]) / c.max)}%` : 0 }} /></span>
            ))}
          </div>
        ))}
      </div>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you paid</span>
          <p>{line}</p>
          <p className="pg-takeaway">Look down the columns. The rule that writes least leaves the most files and takes the most room. Decide which of the three your workload can afford, and choose the rule that charges it.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Compactionary, a dictionary of LSM compactions", href: "https://disc-projects.bu.edu/compactionary/background.html" },
        { title: "an LSM tree and B-tree simulator", href: "https://toolkit-1m9.pages.dev/tools/simulators/storage-engine" },
      ]} />

      <style>{`
        .cpa-say { margin: 0; min-height: 3em; font-weight: 600; }
        .cpa-disk { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 3px; min-height: 9em; align-content: start; justify-items: start; }
        .cpa-file { border: 1px solid var(--line); border-left: 3px solid var(--accent); background: var(--surface); font-family: var(--f-code); font-size: .72rem; padding: 3px 8px; text-align: left; box-sizing: border-box; white-space: nowrap; color: var(--ink); }
        button.cpa-file:hover, button.cpa-file:focus-visible { background: var(--accent); color: var(--accent-ink); }
        .cpa-score { border: 1px solid var(--line); background: var(--bg); }
        .cpa-score > div { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1fr; gap: 8px; padding: 6px 10px; font-size: .86rem; border-top: 1px solid var(--line); }
        .cpa-score > div:first-child { border-top: 0; }
        .cpa-score > .mine { background: var(--surface); font-weight: 600; }
        .cpa-score span { min-width: 0; overflow-wrap: anywhere; }
        .cpa-cell { display: grid; gap: 3px; align-content: start; font-variant-numeric: tabular-nums; }
        .cpa-cell i { display: block; height: 4px; background: var(--accent); }
      `}</style>
    </PgFrame>
  );
}
