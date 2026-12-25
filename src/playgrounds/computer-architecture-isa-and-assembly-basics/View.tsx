"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, FIRST, LINES, MEANS, NAMES, TOTAL, accesses, fmt, hex, init, program, runOf, step, type Isa, type Place, type Prediction } from "./model";

const ISAS: { value: Isa; label: string }[] = [{ value: "x86", label: "x86-64" }, { value: "arm", label: "ARM64" }];
const PLACES: { value: Place; label: string }[] = [{ value: "memory", label: "Total in memory" }, { value: "register", label: "Total in a register" }];
const BIG = 40_000_000;

export default function IsaPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.cpu;
  const lines = program(st.isa, st.place);
  const names = NAMES[st.isa];
  const cells = [
    { addr: TOTAL, what: "acct.total", v: c.total },
    ...LINES.flatMap((l, i) => [
      { addr: FIRST + 16 * i, what: `line ${i + 1} price`, v: l.price },
      { addr: FIRST + 16 * i + 8, what: `line ${i + 1} qty`, v: l.qty },
    ]),
  ];
  const mem = st.runs.find((r) => r.place === "memory" && runOf(st, r.isa, "register"));
  const reg = mem && runOf(st, mem.isa, "register");
  const last = st.runs[st.runs.length - 1];
  return (
    <PgFrame title="Run a loop, count the memory" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="With the total in memory, three lines take 19 instructions and touch memory 12 times. Keeping the total in a register takes 21 instructions on x86-64. How often does that version touch memory?"
        options={[{ value: "more", label: "More: 14 times" }, { value: "same", label: "The same: 12 times" }, { value: "fewer", label: "Fewer: 8 times" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="fewer"
        explain={<>The two extra instructions are one load before the loop and one store after it. They replace a load and a store in every round, and those were hidden in a single add [rax+16], rsi.</>}
      />
      <div className="pg-req">
        <span className="label">The same loop: acct.total += price × qty</span>
        <PgChoice<Place> label="Where the total lives" value={st.place} onChange={(v) => dispatch({ type: "place", value: v })} options={PLACES} />
        <PgChoice<Isa> label="Instruction set" value={st.isa} onChange={(v) => dispatch({ type: "isa", value: v })} options={ISAS} />
        <div className="pg-actions">
          <PgButton primary disabled={c.end} onClick={() => dispatch({ type: "step" })}>Step</PgButton>
          <PgButton disabled={c.end} onClick={() => dispatch({ type: "run" })}>Run to the end</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })}>Restart</PgButton>
        </div>
      </div>

      <div className="isa-cols">
        <div className="pg-card">
          <span className="label">Instructions · marked line runs next</span>
          <div className="isa-code">
            {lines.map((l, i) => (
              <div key={i} className={"isa-line" + (!c.end && i === c.pc ? " pc" : "") + (i === c.last ? " last" : "")} aria-current={!c.end && i === c.pc ? "step" : undefined}>
                <span className="isa-lab">{l.label ? "loop:" : ""}</span>
                <code>{l.asm.split(/(\[.*\])/).map((t, j) => (t.startsWith("[") ? <b key={j}>{t}</b> : t))}</code>
                <span className="isa-means">{l.means}</span>
              </div>
            ))}
          </div>
          <p className="isa-note" aria-live="polite">{c.note}</p>
        </div>
        <div className="pg-card">
          <span className="label">Registers</span>
          <dl className="isa-regs">
            {(["acct", "line", "end", "tmp", "tmp2", "total"] as const).filter((r) => names[r]).map((r) => (
              <div key={r} className={c.regs[r] === undefined ? "empty" : ""}><dt>{names[r]}</dt><dd>{c.regs[r] === undefined ? "–" : r === "tmp" || r === "tmp2" || r === "total" ? c.regs[r] : hex(c.regs[r]!)}<small>{r === "tmp" && st.isa === "arm" ? "price" : MEANS[r]}</small></dd></div>
            ))}
          </dl>
          <span className="label">Memory</span>
          <div className="isa-mem">
            {cells.map((m) => {
              const hit = c.touched?.addr === m.addr;
              return <div key={m.addr} className={hit ? "hit" : ""}><code>{hex(m.addr)}</code><span>{m.what}</span><b>{m.v}</b><small>{hit ? c.touched!.how : ""}</small></div>;
            })}
          </div>
        </div>
      </div>
      <dl className="pg-stats">
        <div><dt>Instructions</dt><dd>{c.executed}</dd></div>
        <div><dt>Loads</dt><dd>{c.loads}</dd></div>
        <div><dt>Stores</dt><dd>{c.stores}</dd></div>
        <div><dt>Memory touched</dt><dd>{c.loads + c.stores}</dd></div>
      </dl>

      <div className="pg-req">
        <span className="label">Finished runs</span>
        <div className="isa-scroll">
          <table className="isa-table">
            <thead><tr><th scope="col">Version</th><th scope="col">Instructions</th><th scope="col">Loads + stores</th><th scope="col">Total</th></tr></thead>
            <tbody>{ISAS.flatMap((i) => PLACES.map((p) => {
              const r = runOf(st, i.value, p.value);
              return <tr key={i.value + p.value}><th scope="row">{i.label}, {p.value}</th><td>{r?.executed ?? "·"}</td><td>{r ? `${r.loads} + ${r.stores}` : "·"}</td><td>{r?.total ?? "·"}</td></tr>;
            }))}</tbody>
          </table>
        </div>
        <ul className="isa-list">{CHALLENGES.map((x) => <li key={x.id} className={st.done[x.id] ? "got" : ""}><span aria-hidden="true">{st.done[x.id] ? "■" : "□"}</span> {x.text}</li>)}</ul>
      </div>

      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs showed</span>
          <p>
            {mem && reg
              ? `On ${mem.isa === "x86" ? "x86-64" : "ARM64"}, the total in memory took ${mem.executed} instructions and ${mem.loads + mem.stores} memory accesses. In a register it took ${reg.executed} and ${reg.loads + reg.stores}. For ${fmt(BIG)} lines that is ${fmt(accesses("memory", BIG))} accesses against ${fmt(accesses("register", BIG))}.`
              : `Your last run took ${last.executed} instructions and touched memory ${last.loads + last.stores} times. Finish the other version to compare.`}
          </p>
          <p className="pg-takeaway">A CPU calculates in registers. Everything else has to be loaded first and stored afterwards. When you read assembly, look for the brackets inside the loop, because each one is a trip to memory.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Davis, an x86 debugger in the browser", href: "https://github.com/Kobzol/davis" },
        { title: "Compiler Explorer", href: "https://godbolt.org/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.isa-cols { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 12px; }
.isa-code { border: 1px solid var(--line); background: var(--surface); padding: 4px 0; }
.isa-line { display: grid; grid-template-columns: 3em minmax(0, 12.5em) minmax(0, 1fr); gap: 6px; align-items: baseline; padding: 2px 6px 2px 4px; border-left: 3px solid transparent; font-family: var(--f-code); font-size: .74rem; }
.isa-line code { white-space: pre; font-size: inherit; padding: 0; border: 0; background: none; }
.isa-line code b { color: var(--pain); font-weight: 600; }
.isa-lab { color: var(--accent); }
.isa-means { color: var(--ink-2); font-size: .66rem; }
.isa-line.last { background: var(--surface-2); }
.isa-line.pc { border-left-color: var(--accent); background: var(--hl); }
.isa-note { margin: 0; min-height: 5.8em; font-size: .92rem; }
.isa-regs { margin: 0; display: grid; gap: 3px; }
.isa-regs div { display: grid; grid-template-columns: 3em minmax(0, 1fr); gap: 8px; font-family: var(--f-code); font-size: .8rem; }
.isa-regs div.empty { opacity: .55; }
.isa-regs dt { color: var(--accent); }
.isa-regs dd { margin: 0; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; }
.isa-regs small { font-size: .64rem; color: var(--ink-2); }
.isa-mem { display: grid; border: 1px solid var(--line); background: var(--surface); }
.isa-mem div { display: grid; grid-template-columns: 3.6em minmax(0, 1fr) auto; gap: 2px 8px; padding: 2px 6px; font-family: var(--f-code); font-size: .74rem; border-left: 3px solid transparent; }
.isa-mem div.hit { border-left-color: var(--pain); background: var(--pain-bg); }
.isa-mem code { padding: 0; border: 0; background: none; font-size: inherit; }
.isa-mem small { grid-column: 2 / -1; font-size: .62rem; color: var(--pain); }
.isa-mem small:empty { display: none; }
.isa-scroll { overflow-x: auto; }
.isa-table { width: 100%; border-collapse: collapse; font-size: .8rem; }
.isa-table th, .isa-table td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--line); font-weight: 400; }
.isa-table td { font-family: var(--f-code); }
.isa-list { list-style: none; padding-left: 0 !important; }
.isa-list li.got { color: var(--good); }
@media (max-width: 640px) { .isa-cols { grid-template-columns: minmax(0, 1fr); } }
`;
