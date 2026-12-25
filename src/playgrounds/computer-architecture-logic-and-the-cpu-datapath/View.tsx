"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BOXES, BUSY, CLOCK, CUT_TICK, CUT_TOTAL, DELAY, INSTRS, LATCH, PARTS, PROGRAM, SLOWEST, STAGES, VIEW, WIRES,
  explain, init, instr, labels, late, need, revealed, step, wrong, type BoxId, type Op, type Part, type Prediction, type Switches,
} from "./model";

const PART: Record<Part, string> = { fetch: "fetch", read: "read", alu: "ALU", memory: "memory", save: "save" };
const NAME: Record<Op, string> = { add: "Add", load: "Load", store: "Store", branch: "Branch" };
const SWITCHED: Partial<Record<BoxId, keyof Switches>> = { input: "input", memory: "memory", save: "save", next: "next" };

function Datapath({ op, switches, reduced }: { op: Op; switches: Switches; reduced: boolean }) {
  const i = instr(op), text = labels(i, switches);
  const wires = [...WIRES].sort((a, b) => Number(a.on(switches)) - Number(b.on(switches)));
  return (
    <svg className="dp-svg" viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} role="img"
      aria-label={`Datapath for ${i.text}. ` + Object.values(text).map(([t, v]) => `${t}: ${v}`).join(". ")}>
      <defs>
        {(["on", "off"] as const).map((k) => (
          <marker key={k} id={`dp-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto">
            <path d="M0 0 L8 4 L0 8 z" className={`dp-tip ${k}`} />
          </marker>
        ))}
      </defs>
      {wires.map((w) => {
        const on = w.on(switches), pts = w.points.map((p) => p.join(",")).join(" ");
        return (
          <g key={`${w.from}>${w.to}`}>
            <polyline points={pts} className="dp-gap" />
            <polyline points={pts} className={`dp-wire ${on ? "on" : ""} ${on && !reduced ? "flow" : ""}`} markerEnd={`url(#dp-${on ? "on" : "off"})`} />
          </g>
        );
      })}
      {(Object.keys(BOXES) as BoxId[]).map((id) => {
        const b = BOXES[id], [title, sub] = text[id], k = SWITCHED[id];
        const idle = sub === "nothing" || sub === "not used";
        return (
          <g key={id}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} className={`dp-box ${k ? "switch" : ""} ${idle ? "idle" : ""}`} />
            <text x={b.x + b.w / 2} y={b.y + b.h / 2 - 3} className="dp-title">{title}</text>
            <text x={b.x + b.w / 2} y={b.y + b.h / 2 + 10} className="dp-sub">{sub}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function DatapathPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const i = instr(s.op), bad = wrong(i, s.switches), slow = late(s.clock);
  const total = PROGRAM * s.clock, idle = total - BUSY, seen = revealed(s);

  return (
    <PgFrame title="One set of boxes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="dp-main">
        <div className="pg-card">
          <span className="label">The machine, for one tick</span>
          <Datapath op={s.op} switches={s.switches} reduced={reduced} />
        </div>

        <div className="pg-card">
          <span className="label">1. Set the switches for each instruction</span>
          <PgChoice<Op> label="Instruction" value={s.op} onChange={(op) => dispatch({ type: "instr", op })}
            options={INSTRS.map((x) => ({ value: x.op, label: `${NAME[x.op]}${s.done.includes(x.op) ? " ✓" : ""}` }))} />
          <p className="dp-means"><code>{i.text}</code> <span>{i.means}</span></p>
          <dl className="dp-switches">
            <div><dt>2nd input</dt><dd><PgChoice<Switches["input"]> label="Second input of the ALU" value={s.switches.input} onChange={(value) => dispatch({ type: "switch", name: "input", value })}
              options={[{ value: "register", label: "register" }, { value: "constant", label: "constant" }]} /></dd></div>
            <div><dt>Data memory</dt><dd><PgChoice<Switches["memory"]> label="Data memory" value={s.switches.memory} onChange={(value) => dispatch({ type: "switch", name: "memory", value })}
              options={[{ value: "read", label: "only look" }, { value: "write", label: "write" }]} /></dd></div>
            <div><dt>Save</dt><dd><PgChoice<Switches["save"]> label="What goes into the register" value={s.switches.save} onChange={(value) => dispatch({ type: "switch", name: "save", value })}
              options={[{ value: "alu", label: "ALU" }, { value: "memory", label: "memory" }, { value: "nothing", label: "nothing" }]} /></dd></div>
            <div><dt>Next PC</dt><dd><PgChoice<Switches["next"]> label="Next PC" value={s.switches.next} onChange={(value) => dispatch({ type: "switch", name: "next", value })}
              options={[{ value: "plus4", label: "+4" }, { value: "target", label: "jump if 0" }]} /></dd></div>
          </dl>
          <p className={`dp-say ${bad.length ? "bad" : "good"}`} aria-live="polite">{explain(i, s.switches)}{bad.length > 1 ? ` ${bad.length} switches are still wrong.` : ""}</p>
          <p className="dp-note">{s.done.length < INSTRS.length ? `${s.done.length} of ${INSTRS.length} instructions run on these boxes. The switches stay as you leave them.` : "All four run on the same boxes. In a real CPU, the instruction's own bits set the switches."}</p>
        </div>
      </div>

      <PgPredict<Prediction>
        question={`Everything has to arrive before the clock ticks. In this program of ${PROGRAM}, six are adds, which need ${need("add")} ns. Two are loads, which need ${need("load")} ns. What is the shortest tick with which the program still works?`}
        options={[{ value: "typical", label: `${need("add")} ns, most are adds` }, { value: "average", label: `${BUSY / PROGRAM} ns, the average` }, { value: "slowest", label: `${SLOWEST} ns, the slowest` }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={seen}
        answer="slowest"
        explain="There is one tick for everybody. If it comes before the load's value has arrived, the register saves whatever is on its wire. An add gains nothing from being quick, it waits for the tick."
      />

      <div className="pg-card">
        <label className="label" htmlFor="dp-clock">2. Find the shortest tick that works: {s.clock} ns</label>
        <input id="dp-clock" className="dp-range" type="range" min={CLOCK.min} max={CLOCK.max} step={CLOCK.step} value={s.clock}
          aria-valuetext={`${s.clock} nanoseconds, ${slow.length ? `too short for ${slow.join(" and ")}` : "long enough for all"}`}
          onChange={(e) => dispatch({ type: "clock", value: Number(e.target.value) })} />
        <div className="dp-bars">
          {INSTRS.map((x) => (
            <div key={x.op} className={slow.includes(x.op) ? "late" : ""}>
              <span>{NAME[x.op]} ×{x.count}</span>
              <div className="dp-track" role="img" aria-label={`${NAME[x.op]}: ${PARTS[x.op].map((p) => `${PART[p]} ${DELAY[p]}`).join(", ")}. ${need(x.op)} ns in all${slow.includes(x.op) ? ", cut off by the tick" : ""}`}>
                {PARTS[x.op].map((p) => <i key={p} style={{ width: `${(DELAY[p] / CLOCK.max) * 100}%` }}>{p === "save" ? "" : PART[p]}</i>)}
                <b style={{ left: `${(s.clock / CLOCK.max) * 100}%` }} />
              </div>
              <small>{need(x.op)} ns</small>
            </div>
          ))}
        </div>
        <p className={`dp-say ${slow.length ? "bad" : "good"}`} aria-live="polite">
          {slow.length ? `Too short. The tick comes before the ${slow.join(" and the ")} ${slow.length > 1 ? "are" : "is"} finished, and the program goes on with wrong values.`
            : s.clock > SLOWEST ? `Works, with time to spare. Even the slowest instruction is done ${s.clock - SLOWEST} ns before the tick.`
            : "Works, and nothing shorter does. The load just makes it."}
        </p>
        <dl className="pg-stats">
          <div className={slow.length ? "bad" : ""}><dt>Program</dt><dd>{slow.length ? "wrong" : `${total} ns`}</dd></div>
          <div><dt>Boxes at work</dt><dd>{BUSY} ns</dd></div>
          <div><dt>Waiting for the tick</dt><dd>{slow.length ? "-" : `${idle} ns`}</dd></div>
          <div><dt>Ticks a second</dt><dd>{(1000 / s.clock).toFixed(1)} million</dd></div>
        </dl>
        {seen && <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "cut" })}>{s.cut ? "Undo the cut" : "Cut the path after every box"}</PgButton></div>}
        {s.cut && (
          <p className="dp-cut" aria-live="polite">
            Now a tick only has to cover the slowest box, {CUT_TICK - LATCH} ns, plus {LATCH} ns to save what is on the wires. That is {CUT_TICK} ns.
            A load takes {STAGES} ticks, {STAGES * CUT_TICK} ns, which is longer than before. But the next instruction can start one tick later, so the ten could be done in {CUT_TOTAL} ns if none had to wait for another.
          </p>
        )}
      </div>

      {(seen || s.done.length === INSTRS.length) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your machine</span>
          <p>
            You ran {s.done.length} of {INSTRS.length} instructions on eight boxes by changing four switches.
            {slow.length ? ` At ${s.clock} ns a tick, the ${slow.join(" and the ")} ${slow.length > 1 ? "fail" : "fails"}.` : ` At ${s.clock} ns a tick, the program takes ${total} ns, and in ${idle} of them the boxes are done and wait.`}
            {s.cut && ` Cut into ${STAGES} parts, it could take ${CUT_TOTAL} ns.`}
          </p>
          <p className="pg-takeaway">An instruction is a setting of the switches. The clock belongs to all of them, so the slowest path through the boxes sets it. To tick faster, make that path shorter or cut it.</p>
        </div>
      )}
      <p className="dp-note">The delays are invented, in a realistic proportion. The numbers in the boxes: x1 holds the address 100, and address 108 holds 42. The ALU subtracts for a branch and adds for the others, which the instruction also decides.</p>

      <PgSources links={[
        { title: "the RISC-V graphical datapath simulator", href: "https://pages.cs.wisc.edu/~trichard/riscv/" },
        { title: "Ripes, a visual RISC-V simulator", href: "https://github.com/mortbopet/Ripes" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dp-main { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.dp-svg { width: 100%; max-width: 440px; height: auto; display: block; margin: 0 auto; }
.dp-gap { fill: none; stroke: var(--bg); stroke-width: 7; }
.dp-wire { fill: none; stroke: var(--line); stroke-width: 1.5; }
.dp-wire.on { stroke: var(--accent); stroke-width: 2.2; }
.dp-wire.flow { stroke-dasharray: 7 3; animation: dp-flow .9s linear infinite; }
@keyframes dp-flow { to { stroke-dashoffset: -10; } }
.dp-tip.on { fill: var(--accent); } .dp-tip.off { fill: var(--line); }
.dp-box { fill: var(--surface); stroke: var(--ink-2); stroke-width: 1.2; }
.dp-box.switch { stroke: var(--accent); stroke-dasharray: 4 3; }
.dp-box.idle { fill: var(--bg); }
.dp-title { font-family: var(--f-code); font-size: 10.5px; font-weight: 600; text-anchor: middle; fill: var(--ink); }
.dp-sub { font-family: var(--f-code); font-size: 9px; text-anchor: middle; fill: var(--ink-2); }
.dp-means { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
.dp-means code { font-size: .85rem; } .dp-means span { color: var(--ink-2); }
.dp-switches { margin: 0; display: grid; gap: 6px; }
.dp-switches div { display: grid; grid-template-columns: 6.6em minmax(0, 1fr); gap: 8px; align-items: center; }
.dp-switches dt { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.dp-switches dd { margin: 0; }
.dp-say { margin: 0; padding-left: 9px; border-left: 3px solid var(--good); min-height: 3.6em; }
.dp-say.bad { border-left-color: var(--pain); }
.dp-note { margin: 0; font-size: .86rem; color: var(--ink-2); }
.dp-range { width: 100%; accent-color: var(--accent); margin: 0; }
.dp-bars { display: grid; gap: 5px; }
.dp-bars > div { display: grid; grid-template-columns: 5.6em minmax(0, 1fr) 3.8em; gap: 6px; align-items: center; font-family: var(--f-code); font-size: .68rem; }
.dp-bars small { font-size: .68rem; text-align: right; }
.dp-track { position: relative; display: flex; height: 24px; background: var(--surface); border: 1px solid var(--line); }
.dp-track i { font-style: normal; background: var(--good-bg); border-right: 1px solid var(--bg); display: grid; place-items: center; font-size: .56rem; overflow: hidden; min-width: 0; }
.dp-bars .late .dp-track i { background: var(--pain-bg); }
.dp-bars .late small { color: var(--pain); font-weight: 700; }
.dp-track b { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: var(--ink); }
.dp-cut { margin: 0; border: 1px dashed var(--accent); padding: 8px 10px; }
@media (max-width: 760px) { .dp-main { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .dp-wire.flow { animation: none; stroke-dasharray: none; } }
`;
