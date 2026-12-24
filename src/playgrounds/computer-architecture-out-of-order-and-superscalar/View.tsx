"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LATENCY, init, longestChain, simulate, step, type Code, type Op, type Width, type Window } from "./model";

const MARK: Record<Op, string> = { load: "L", mul: "×", add: "+" };
const WIDTHS: Width[] = [2, 4, 8];

export default function BeatTheChainPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = simulate(st.code, st.width, st.window);
  const sel = st.selected;
  const waits = sel === null ? [] : run.prog[sel].deps;
  const wideChain = st.tried["chain-8-64"] ?? st.tried["chain-8-6"];
  const chainWidths = WIDTHS.filter((w) => st.tried[`chain-${w}-64`] || st.tried[`chain-${w}-6`]);
  const grouped = Object.entries(st.tried).filter(([k]) => k.startsWith("grouped")).map(([, c]) => c);
  const best = grouped.length ? Math.min(...grouped) : null;

  return (
    <PgFrame title="Beat the chain" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="This hash of eight bytes has 24 instructions and takes 33 cycles on a CPU that can start 4 instructions per cycle. How long does it take on a CPU that can start 8?"
        options={[{ value: "17", label: "About 17 cycles" }, { value: "25", label: "About 25" }, { value: "33", label: "33, no change" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={wideChain !== undefined}
        answer="33"
        explain="Each byte needs the hash of the bytes before it: a multiply of 3 cycles, then an add of 1. Eight times 4, plus the first byte, is 33. More start slots only stay empty."
      />

      <div className="pg-req">
        <span className="label">The program and the CPU</span>
        <div className="ooo-row">
          <span className="pg-place">Hash</span>
          <PgChoice<Code> label="Program" value={st.code} onChange={(v) => dispatch({ type: "code", value: v })}
            options={[{ value: "chain", label: "One byte at a time" }, { value: "grouped", label: "Four at a time" }]} />
        </div>
        <div className="ooo-row">
          <span className="pg-place">Starts per cycle</span>
          <PgChoice<"2" | "4" | "8"> label="Instructions started per cycle" value={String(st.width) as "2" | "4" | "8"} onChange={(v) => dispatch({ type: "width", value: Number(v) as Width })}
            options={[{ value: "2", label: "2" }, { value: "4", label: "4" }, { value: "8", label: "8" }]} />
          <span className="pg-place">Looks ahead</span>
          <PgChoice<"6" | "64"> label="Instructions in the window" value={String(st.window) as "6" | "64"} onChange={(v) => dispatch({ type: "window", value: Number(v) as Window })}
            options={[{ value: "6", label: "6" }, { value: "64", label: "64" }]} />
        </div>
        <p className="muted">Goal: get below 20 cycles. Both programs have {run.prog.length} instructions and give the same hash.</p>
      </div>

      <div className="pg-card">
        <span className="label">What starts in each cycle · {run.cycles} cycles</span>
        <div className="ooo-chart" role="group" aria-label={`Start slots, ${st.width} per cycle over ${run.cycles} cycles. Press an instruction to see what it waited for.`}
          style={{ gridTemplateColumns: `repeat(33, minmax(0, 1fr))`, gridTemplateRows: `repeat(${st.width}, 20px)` }}>
          {Array.from({ length: st.width * 33 }, (_, i) => {
            const c = i % 33, r = Math.floor(i / 33);
            return <i key={`e${i}`} aria-hidden="true" className={c < run.cycles ? "" : "off"} style={{ gridColumn: c + 1, gridRow: r + 1 }} />;
          })}
          {run.prog.map((p, i) => (
            <button key={i} style={{ gridColumn: run.start[i] + 1, gridRow: run.slot[i] + 1 }}
              className={`${p.op}${run.critical.has(i) ? " crit" : ""}${sel === i ? " sel" : ""}${waits.includes(i) ? " dep" : ""}`}
              aria-pressed={sel === i}
              aria-label={`${p.text}, starts in cycle ${run.start[i] + 1}, takes ${LATENCY[p.op]}${run.critical.has(i) ? ", on the longest chain" : ""}`}
              onClick={() => dispatch({ type: "select", index: i })}>{MARK[p.op]}</button>
          ))}
        </div>
        <p className="muted" aria-live="polite">
          {sel === null
            ? "L load (4 cycles), × multiply (3), + add (1). Filled cells are on the chain that finished last. Press one to see what it waited for."
            : `"${run.prog[sel].text}" starts in cycle ${run.start[sel] + 1}. ${waits.length
              ? `It needs ${waits.map((d) => `"${run.prog[d].text}" (ready after cycle ${run.finish[d]})`).join(" and ")}.`
              : "It needs no earlier result."}`}
        </p>
      </div>

      <dl className="pg-stats">
        <div><dt>Instructions</dt><dd>{run.prog.length}</dd></div>
        <div className={run.cycles >= 20 ? "bad" : ""}><dt>Cycles</dt><dd>{run.cycles}</dd></div>
        <div><dt>Longest chain</dt><dd>{longestChain(st.code)}</dd></div>
        <div><dt>Slots used</dt><dd>{Math.round(run.used * 100)}%</dd></div>
      </dl>

      {(chainWidths.length > 1 || best !== null) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs show</span>
          <p>
            One byte at a time took 33 cycles {chainWidths.length > 1 ? `on every CPU you tried (${chainWidths.join(", ")} starts per cycle)` : "on the CPU you tried"}.
            {best !== null && ` Four at a time took ${best}, with the same number of instructions and the same hash.`}
          </p>
          <p className="pg-takeaway">
            {best !== null
              ? "The CPU already runs whatever is ready. Time is set by the longest chain of steps that need each other, so shorten the chain."
              : "The slots are there and nothing is ready to fill them. Change the program, not the CPU."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "uiCA, the uops.info code analyser", href: "https://uica.uops.info/" },
        { title: "the Virtual Labs Tomasulo simulator", href: "https://aca-iiith.vlabs.ac.in/exp/dynamic-scheduling-tomasulo/simulation/index.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.ooo-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.ooo-chart { display: grid; gap: 1px; }
.ooo-chart i { background: var(--surface-2); }
.ooo-chart i.off { background: transparent; }
.ooo-chart button { border: 1px solid var(--ink-2); background: var(--surface); color: var(--ink); padding: 0; min-width: 0; overflow: hidden; font-family: var(--f-code); font-size: .68rem; line-height: 1; z-index: 1; }
.ooo-chart button.crit { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.ooo-chart button.dep { outline: 2px solid var(--pain); outline-offset: -1px; z-index: 2; }
.ooo-chart button.sel { outline: 2px solid var(--ink); outline-offset: 0; z-index: 3; }
@media (max-width: 640px) { .ooo-chart button { font-size: .56rem; border-width: 0; } }
`;
