"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BATCH, CORES, LAYOUTS, METRICS, ROUNDS, init, lineCount, place, published, step, type Layout, type Mesi } from "./model";

const NAME: Record<Layout, string> = {
  packed: "Side by side", padded: "A line each", single: "One shared counter", batched: `Add every ${BATCH}`,
};
const WORD: Record<Mesi, string> = { M: "owns it, changed", E: "only copy", S: "shared copy", I: "no copy" };
const SLOTS = 8;

export default function WhoseLinePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const lines = Array.from({ length: lineCount(st.layout) }, (_, i) => i);
  const tag = (line: number, slot: number) => {
    if (st.layout === "single") return slot === 0 ? "1+2" : "";
    const w = [0, 1].find((k) => { const p = place(st.layout, k); return p.line === line && p.slot === slot; });
    return w === undefined ? "" : String(w + 1);
  };
  const tried = LAYOUTS.filter((l) => st.results[l]);
  const { packed, padded } = st.results;

  return (
    <PgFrame title="Whose line is it?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question={`Two workers on two cores take turns and count ${ROUNDS} records each. Each has its own counter, and the counters sit side by side. How many of the ${2 * ROUNDS} counts have to wait for another core or for memory?`}
        options={[{ value: "2", label: "2, the first of each" }, { value: "20", label: "20" }, { value: "40", label: "40, all of them" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={!!packed}
        answer="40"
        explain="A core must own the whole line before it can change one number in it. Taking the line removes it from the other core, which needs it for its own next count."
      />

      <div className="pg-req">
        <span className="label">Where the counters sit</span>
        <PgChoice<Layout> label="Where the counters sit" value={st.layout} onChange={(v) => dispatch({ type: "layout", value: v })}
          options={LAYOUTS.map((l) => ({ value: l, label: NAME[l] }))} />
        <div className="mcl-row">
          <PgButton primary onClick={() => dispatch({ type: "run" })}>Count {ROUNDS} each</PgButton>
          <PgButton onClick={() => dispatch({ type: "count", worker: 0 })}>Worker 1 counts</PgButton>
          <PgButton onClick={() => dispatch({ type: "count", worker: 1 })}>Worker 2 counts</PgButton>
          <PgButton onClick={() => dispatch({ type: "metrics" })}>Metrics page reads</PgButton>
        </div>
      </div>

      <div className="mcl-cores">
        {CORES.map((name, c) => (
          <div key={name} className="mcl-core">
            <span className="label">{name}{st.layout === "batched" && c !== METRICS ? ` · ${st.pending[c]} kept back` : ""}</span>
            {lines.map((line) => {
              const copy = st.machine.caches[c][line];
              return (
                <div key={line} className={`mcl-line s${copy.state}`} role="img"
                  aria-label={`${name}, line ${line + 1}: ${WORD[copy.state]}${copy.state === "I" ? "" : `, values ${copy.data.join(" and ")}`}`}>
                  <span className="mcl-state"><b>{copy.state}</b> {WORD[copy.state]}</span>
                  <span className="mcl-slots">
                    {Array.from({ length: SLOTS }, (_, s) => (
                      <i key={s} className={tag(line, s) ? "used" : ""}>{tag(line, s) && copy.state !== "I" ? copy.data[s] : ""}</i>
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="muted" aria-live="polite">{st.last ?? "Each strip is one 64-byte line with room for eight counters. Nobody has a copy yet."}</p>

      <dl className="pg-stats">
        <div><dt>Counts</dt><dd>{st.counts}</dd></div>
        <div className={st.waits > 4 ? "bad" : ""}><dt>Had to wait</dt><dd>{st.waits}</dd></div>
        <div><dt>Published</dt><dd>{published(st).join(" + ")}</dd></div>
        <div><dt>Lines used</dt><dd>{lines.length}</dd></div>
      </dl>

      {tried.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs show</span>
          <ul className="mcl-runs">
            {tried.map((l) => (
              <li key={l}><span>{NAME[l]}</span><span className="mcl-bar"><i style={{ width: `${(100 * st.results[l]!.waits) / (2 * ROUNDS)}%` }} /></span><code>{st.results[l]!.waits} waits</code></li>
            ))}
          </ul>
          <p className="pg-takeaway">
            {packed && padded
              ? `The same ${packed.counts} counts waited ${packed.waits} times side by side and ${padded.waits} times with a line each. Cores share whole lines, so keep what different cores write in different lines.${st.results.single ? " A counter they really share still waits, whatever line it is in." : " Now try one shared counter. Does a line of its own save it?"}`
              : "Now try another place for the counters and run it again."}
          </p>
        </div>
      )}
      <p className="muted">Taking turns is the worst case. A real core often fits in several counts before it loses the line.</p>

      <PgSources links={[
        { title: "the Virtual Labs coherence simulator", href: "https://aca-iiith.vlabs.ac.in/exp/cache-coherence-msi-mesi/simulation/index.html" },
        { title: "the kernel's guide to false sharing", href: "https://docs.kernel.org/kernel-hacking/false-sharing.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mcl-row { display: flex; flex-wrap: wrap; gap: 6px; }
.mcl-cores { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.mcl-core { border: 1px solid var(--line); background: var(--bg); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.mcl-line { border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); padding: 5px 6px; display: grid; gap: 4px; transition: background-color .2s; }
.mcl-line.sM { border-left-color: var(--accent); background: var(--hl); }
.mcl-line.sE { border-left-color: var(--accent); }
.mcl-line.sS { border-left-color: var(--good); background: var(--good-bg); }
.mcl-line.sI { opacity: .6; border-style: dashed; }
.mcl-state { font-family: var(--f-code); font-size: .68rem; }
.mcl-slots { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 1px; }
.mcl-slots i { height: 22px; display: grid; place-items: center; font-style: normal; font-family: var(--f-code); font-size: .66rem; background: var(--surface-2); min-width: 0; overflow: hidden; }
.mcl-slots i.used { background: var(--bg); outline: 1px solid var(--ink-2); outline-offset: -1px; }
.mcl-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; width: 100%; }
.mcl-runs li { display: grid; grid-template-columns: 11em minmax(0, 1fr) 5.5em; gap: 8px; align-items: center; font-size: .9rem; }
.mcl-bar { height: 10px; background: var(--surface-2); }
.mcl-bar i { display: block; height: 100%; min-width: 2px; background: var(--accent); }
@media (max-width: 640px) { .mcl-cores { grid-template-columns: 1fr; } .mcl-runs li { grid-template-columns: 1fr auto; } .mcl-bar { grid-column: 1 / -1; grid-row: 2; } }
@media (prefers-reduced-motion: reduce) { .mcl-line { transition: none; } }
`;
