"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FEE, IDEAL, INPUT, init, simulate, solved, step, text, type Prediction, type Trial } from "./model";

const LETTER = { IF: "F", ID: "D", EX: "E", MEM: "M", WB: "W", wait: "" } as const;
const how = (t: Trial) => (t.forwarding ? "with forwarding" : "without forwarding");

export default function FillTheWaitPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const chart = simulate(st.order, st.forwarding);
  const first = chart.rows.find((r) => r.reason);

  return (
    <PgFrame title="Fill the wait" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question={`These nine instructions take 16 cycles. ${IDEAL} would be perfect, so 3 are spent waiting. You may move instructions, but not remove any. What is the fewest cycles that still stores the right values?`}
        options={[{ value: "16", label: "16, they all need each other" }, { value: "14", label: "14" }, { value: "13", label: `${IDEAL}, no waiting` }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={solved(st)}
        answer="13"
        explain="The three amounts do not depend on each other. While one load is still fetching its value, the pipeline can work on another amount. The wait has not become shorter, it has been filled."
      />

      <div className="pg-req">
        <span className="label">The pipeline</span>
        <div className="pah-row">
          <span className="pg-place">Forwarding</span>
          <PgChoice<"on" | "off"> label="Forwarding" value={st.forwarding ? "on" : "off"} onChange={(v) => dispatch({ type: "forwarding", value: v === "on" })}
            options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} />
          <PgButton onClick={() => dispatch({ type: "asWritten" })}>Order as written</PgButton>
        </div>
        <p className="muted">
          Goal: no waiting. Move an instruction with the arrows. {first
            ? `Now "${text(first.instr)}" waits for ${first.reason}.`
            : "Nothing waits in this order."}
        </p>
      </div>

      <div className="pg-card">
        <span className="label">One row per instruction, one column per cycle</span>
        <div className="pah-chart" role="group" aria-label="Pipeline chart. Use the arrow buttons to reorder the instructions.">
          {chart.rows.map((r, i) => (
            <div key={r.instr.id} className="pah-line">
              <div className="pah-ins">
                <button className="pah-mv" disabled={i === 0} aria-label={`Move ${text(r.instr)} up`} onClick={() => dispatch({ type: "move", index: i, by: -1 })}>↑</button>
                <button className="pah-mv" disabled={i === chart.rows.length - 1} aria-label={`Move ${text(r.instr)} down`} onClick={() => dispatch({ type: "move", index: i, by: 1 })}>↓</button>
                <code className={`pah-i${r.instr.item}`}>{text(r.instr)}</code>
              </div>
              <div className="pah-cells" style={{ gridTemplateColumns: `repeat(${chart.cycles}, minmax(0, 1fr))` }} role="img"
                aria-label={r.waits ? `Waits ${r.waits} ${r.waits === 1 ? "cycle" : "cycles"} for ${r.reason}` : "Does not wait for a value"}>
                {r.cells.map((c, k) => <span key={k} className={c === "wait" ? "wait" : c ? `on pah-i${r.instr.item}` : ""}>{c ? LETTER[c] : ""}</span>)}
              </div>
            </div>
          ))}
        </div>
        <p className="muted">F fetch, D decode and read registers, E execute, M memory, W write back. Orange cells are waits.</p>
      </div>

      <dl className="pg-stats">
        <div><dt>Cycles</dt><dd>{chart.cycles}</dd></div>
        <div className={chart.bubbles ? "bad" : ""}><dt>Bubbles</dt><dd>{chart.bubbles}</dd></div>
        <div><dt>Perfect</dt><dd>{IDEAL}</dd></div>
        <div className={chart.correct ? "" : "bad"}><dt>Stored</dt><dd>{chart.out.join(", ")}</dd></div>
      </dl>
      <p className="muted" aria-live="polite">
        {chart.correct
          ? `Correct: each amount has its ${FEE} cents.`
          : `Wrong result: it should be ${INPUT.map((v) => v + FEE).join(", ")}. An instruction now runs before the one that makes its value. This order does not count.`}
      </p>

      {st.worst.cycles > st.best.cycles && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your orders show</span>
          <p>
            Your slowest correct program took {st.worst.cycles} cycles {how(st.worst)}. Your fastest took {st.best.cycles} {how(st.best)}.
            Both ran the same nine instructions and stored the same three values.
          </p>
          <p className="pg-takeaway">
            {solved(st)
              ? "An instruction waits only if its input is not ready. Put independent work in between and the wait costs nothing."
              : `You are ${st.best.cycles - IDEAL} above perfect. Look for an instruction that does not need the value everyone is waiting for.`}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "the WebRISC-V pipeline simulator", href: "https://webriscv.dii.unisi.it/" },
        { title: "Ripes, a visual RISC-V simulator", href: "https://github.com/mortbopet/Ripes" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.pah-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.pah-chart { display: grid; gap: 3px; }
.pah-line { display: grid; grid-template-columns: 15.5em minmax(0, 1fr); gap: 6px; align-items: center; }
.pah-ins { display: flex; align-items: center; gap: 3px; min-width: 0; }
.pah-ins code { font-size: .7rem; white-space: nowrap; padding: 1px 5px; border-left: 3px solid var(--line); background: none; }
.pah-mv { border: 1px solid var(--line); background: var(--surface); width: 26px; height: 24px; padding: 0; line-height: 1; }
.pah-mv:disabled { opacity: .35; }
.pah-cells { display: grid; gap: 1px; }
.pah-cells span { height: 20px; display: grid; place-items: center; background: var(--surface); font-family: var(--f-code); font-size: .6rem; min-width: 0; overflow: hidden; }
.pah-cells .on { background: var(--hl); }
.pah-cells .on.pah-i1 { background: var(--good-bg); }
.pah-cells .on.pah-i2 { background: var(--surface-2); }
.pah-cells .wait { background: var(--pain); }
.pah-ins code.pah-i0 { border-left-color: var(--accent); }
.pah-ins code.pah-i1 { border-left-color: var(--good); }
.pah-ins code.pah-i2 { border-left-color: var(--ink-2); }
@media (max-width: 640px) { .pah-line { grid-template-columns: 1fr; gap: 2px; padding-bottom: 4px; } }
`;
