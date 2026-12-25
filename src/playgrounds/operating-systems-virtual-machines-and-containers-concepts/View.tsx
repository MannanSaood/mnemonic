"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CUSTOMERS, EXIT_US, CALL_US, LAYERS, LAYER_NAMES, MODES, OPS, TIMES, init, isRun, revealed, run, step, verdict, type Guess, type Mode, type Op, type Setting, type State } from "./model";

const CSS = `
.ovm-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.ovm-row > div { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.ovm-stack { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr); gap: 4px; }
.ovm-cell { border: 1px solid var(--line); background: var(--surface); padding: 7px 8px; font-size: .84rem; min-width: 0; overflow-wrap: anywhere; display: flex; flex-wrap: wrap; gap: 2px 8px; justify-content: space-between; align-items: center; }
.ovm-cell.wide { grid-column: 1 / -1; }
.ovm-cell.side { color: var(--ink-2); }
.ovm-cell.on { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); color: var(--ink); }
.ovm-cell.open { background: var(--pain-bg); border-color: var(--pain); box-shadow: inset 3px 0 0 var(--pain); }
.ovm-cell small { font-family: var(--f-code); font-size: .66rem; }
.ovm-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.ovm-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ovm-tab { width: 100%; border-collapse: collapse; font-size: .82rem; table-layout: fixed; }
.ovm-tab th, .ovm-tab td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; overflow-wrap: anywhere; }
.ovm-tab th { font-weight: 400; }
.ovm-tab thead th { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
.ovm-tab td.no { background: var(--pain-bg); }
.ovm-tab small { display: block; color: var(--ink-2); }
`;
const num = (n: number) => n.toLocaleString("en-US");
const GUESSES: { value: Guess; label: string }[] = [
  { value: "0", label: "Never" }, { value: "1000", label: "1,000 times" }, { value: "2000", label: "2,000 times" },
];
const MODE_IDS = Object.keys(MODES) as Mode[], OP_IDS = Object.keys(OPS) as Op[];

function Stack({ s, done }: { s: Setting; done: boolean }) {
  const o = run(s), vm = s.mode !== "box";
  const order = (l: string) => (done && o.path.includes(l as never) ? o.path.indexOf(l as never) + 1 : 0);
  const open = (c: string) => done && o.open.includes(c);
  const mark = (l: string) => (order(l) ? <small>{order(l)}{l === "hyper" ? ` · ${num(o.exits)}x` : ""}</small> : null);
  return (
    <div className="ovm-stack" aria-label="Layers from the program down to the host kernel">
      <div className={"ovm-cell" + (open("A") ? " open" : order("program") ? " on" : "")}>{LAYER_NAMES.program}{mark("program")}</div>
      {CUSTOMERS.slice(1).map((c) => <div key={c} className={"ovm-cell side" + (open(c) ? " open" : "")}>{c}&apos;s program</div>)}
      {vm && <div className={"ovm-cell" + (open("A") ? " open" : order("guest") ? " on" : "")}>{LAYER_NAMES.guest}{mark("guest")}</div>}
      {vm && CUSTOMERS.slice(1).map((c) => <div key={c} className="ovm-cell side">{c}&apos;s kernel</div>)}
      {LAYERS[s.mode].filter((l) => l === "hyper" || l === "host").map((l) => (
        <div key={l} className={"ovm-cell wide" + (done && s.op === "bug" && s.mode === "box" && l === "host" ? " open" : order(l) ? " on" : " side")}>{LAYER_NAMES[l]}, shared by all{mark(l)}</div>
      ))}
    </div>
  );
}

function Tried({ st }: { st: State }) {
  return (
    <table className="ovm-tab">
      <thead><tr><th scope="col">Your runs</th>{MODE_IDS.map((m) => <th key={m} scope="col">{MODES[m]}</th>)}</tr></thead>
      <tbody>{OP_IDS.map((op) => (
        <tr key={op}><th scope="row">{OPS[op]}</th>{MODE_IDS.map((mode) => {
          if (!st.tried.some((t) => t.mode === mode && t.op === op)) return <td key={mode}>?</td>;
          const o = run({ mode, op });
          return op === "bug"
            ? <td key={mode} className={o.open.length > 1 ? "no" : ""}>{o.open.length} of 3 open</td>
            : <td key={mode}>{num(o.us)} µs<small>{num(o.exits)} stops</small></td>;
        })}</tr>
      ))}</tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const has = (mode: Mode, op: Op) => st.tried.some((t) => t.mode === mode && t.op === op);
  const both = has("box", "bug") && has("vm", "bug");
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {num(TIMES)} reads in the VM took {num(run({ mode: "vm", op: "read" }).us)} µs and never left it.
        {has("old", "read") && <> Without hardware help they took {num(run({ mode: "old", op: "read" }).us)} µs.</>}
        {both && <> The same kernel bug opened 3 customers from the container and 1 from the VM.</>}
      </p>
      <p className="pg-takeaway">Ask which kernel answers the program. In a container it is the one that everybody shares. In a VM it is the program&apos;s own, and only shared devices need the host.</p>
      {!both && <p className="muted">Next: use the kernel bug, in the container and in the VM.</p>}
    </div>
  );
}

export default function VmsAndContainers() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), v = verdict(st);
  return (
    <PgFrame title="Who answers, and who falls?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Three customers share one machine, and customer A uploaded a program. <b>Pick what it does and where it runs, and follow the numbers down.</b></p>
      <PgPredict<Guess>
        question="In a VM on current hardware, the program reads a cached file 1,000 times. How often does the hypervisor have to step in?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="The guest has a kernel of its own, and that one answers. The processor switches between the program and the guest's kernel without asking anybody."
      />
      <div className="ovm-row">
        <div><span className="label">It runs in a</span>
          <PgChoice<Mode> label="It runs in a" value={st.mode} onChange={(mode) => dispatch({ type: "mode", mode })} options={MODE_IDS.map((m) => ({ value: m, label: MODES[m] }))} /></div>
        <div><span className="label">The program wants to</span>
          <PgChoice<Op> label="The program wants to" value={st.op} onChange={(op) => dispatch({ type: "op", op })} options={OP_IDS.map((o) => ({ value: o, label: OPS[o] }))} /></div>
      </div>
      <div className="pg-actions"><PgButton primary disabled={done} onClick={() => dispatch({ type: "run" })}>{st.op === "bug" ? "Attack" : `Do it ${num(TIMES)} times`}</PgButton></div>
      <Stack s={st} done={done} />
      {done && <p className={"ovm-say" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.tried.length > 0 && <Tried st={st} />}
      <Result st={st} />
      <p className="pg-note">A model with round figures: {CALL_US} µs for a system call and {EXIT_US} µs for a stop in the hypervisor. Longer page-table walks inside a VM are left out, and so is the time of the disk.</p>
      <PgSources links={[
        { title: "Operating Systems: Three Easy Pieces on virtual machine monitors", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/vmm-intro.pdf" },
        { title: "the Firecracker design document", href: "https://github.com/firecracker-microvm/firecracker/blob/main/docs/design.md" },
      ]} />
    </PgFrame>
  );
}
