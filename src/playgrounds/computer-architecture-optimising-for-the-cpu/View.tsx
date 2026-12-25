"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SIZES, START, compare, found, init, measure, step, type Prediction, type Program, type Tell } from "./model";

const TELLS: { value: Tell; label: string }[] = [
  { value: "nothing", label: "Nothing: total += size" },
  { value: "local", label: "Use a local variable" },
  { value: "promise", label: "Promise: they never overlap" },
];
const HOW: Record<Tell, string> = {
  nothing: "The compiler has to assume the worst, so it goes through memory at every step.",
  local: "Your source now says: add up in a local, store once. The compiler needs no proof, because this is what you asked for.",
  promise: "The compiler trusts you and uses the register. It does not check.",
};

function Trace({ p, name, used }: { p: Program; name: string; used: boolean }) {
  return (
    <div className={"cafo-trace" + (used ? " used" : "")}>
      <span className="label">{name}</span>
      <ol>{p.trace.map((t, i) => <li key={i}><span>+ {t.read}</span><b>{t.total}</b></li>)}</ol>
      <p><b>total = {p.result}</b><br />{p.cycles} cycles</p>
    </div>
  );
}

export default function MayTheCompilerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = st.runs.find((r) => r.at === st.at && r.tell === st.tell);
  const now = measure(st.at, st.tell);
  const f = found(st);
  const c = compare(st);

  return (
    <PgFrame title="May the compiler do it?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A loop runs total += size six times. total is a value in memory. May the compiler keep it in a register and store it once at the end?"
        options={[{ value: "always", label: "Yes, the sum is the same" }, { value: "depends", label: "Only if no size is total itself" }, { value: "never", label: "Never" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={f.differ}
        answer="depends"
        explain="If the loop reads the cell that it also writes, storing at every step changes what it reads later. The two programs give different answers, so the compiler needs proof before it may swap them."
      />

      <div className="pg-card">
        <span className="label">Memory: click where total lives</span>
        <div className="cafo-mem" role="radiogroup" aria-label="Where total lives">
          {SIZES.map((s, i) => (
            <button key={i} role="radio" aria-checked={st.at === i} aria-label={`Size ${i + 1}, value ${s}`} onClick={() => dispatch({ type: "place", at: i })}>
              <b>{s}</b><span>{st.at === i ? "total" : `size ${i + 1}`}</span>
            </button>
          ))}
          <button role="radio" aria-checked={st.at === null} className="cafo-own" aria-label={`A place of its own, value ${START}`} onClick={() => dispatch({ type: "place", at: null })}>
            <b>{START}</b><span>{st.at === null ? "total" : "own place"}</span>
          </button>
        </div>
        <p className="muted">{st.at === null ? "total has a place of its own. The loop reads the six sizes and writes elsewhere." : `total is the same cell as size ${st.at + 1}. The loop reads a cell that it also writes.`}</p>
      </div>

      <div className="pg-req">
        <span className="label">What does your code tell the compiler?</span>
        <PgChoice<Tell> label="What the code says" value={st.tell} onChange={(v) => dispatch({ type: "tell", value: v })} options={TELLS} />
        <p>{HOW[st.tell]}</p>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run both programs</PgButton></div>
      </div>

      {run ? (
        <div className="pg-card" aria-live="polite">
          <span className="label">Same memory, two programs</span>
          <div className="cafo-two">
            <Trace p={run.memory} name="Store at every step" used={run.used === "memory"} />
            <Trace p={run.register} name="Keep in a register" used={run.used === "register"} />
          </div>
          <p>{run.memory.result === run.register.result
            ? "Both give the same total here."
            : `They disagree: ${run.memory.result} and ${run.register.result}. At step ${(run.at ?? 0) + 1} the loop read the running total itself.`}
            {" "}The outlined one is what your code compiles to.</p>
          {!run.ok && <p className="cafo-bad">Your source means {run.meant}, and the program returned {run.result}. The promise was false, and nothing warned you.</p>}
        </div>
      ) : <p className="pg-empty">Run both programs to compare their totals.</p>}

      <dl className="pg-stats">
        <div><dt>Compiled to</dt><dd>{now.used === "memory" ? "memory" : "register"}</dd></div>
        <div><dt>Cycles</dt><dd>{run ? run.cycles : "not run"}</dd></div>
        <div className={run && !run.ok ? "bad" : ""}><dt>Result</dt><dd>{run ? `${run.result}${run.ok ? "" : " (wrong)"}` : "not run"}</dd></div>
      </dl>

      <div className="pg-req">
        <span className="label">Try to</span>
        <ul className="cafo-list">
          {([
            [f.differ, "Make the two programs disagree."],
            [f.harmless, "Find the one cell where overlap does no harm."],
            [f.fast, "Get the fast program without a promise."],
            [f.broken, "Make a promise that is false, and look at the total."],
          ] as const).map(([ok, text]) => <li key={text} className={ok ? "got" : ""}><span aria-hidden="true">{ok ? "■" : "□"}</span> {text}</li>)}
        </ul>
      </div>

      {c && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs show</span>
          <p>
            Storing at every step took {c.slow.cycles} cycles and the register took {c.fast.cycles}.
            {c.clash ? ` With total in cell ${(c.clash.at ?? 0) + 1} the totals were ${c.clash.memory.result} and ${c.clash.register.result}, so the compiler could not make that swap for you.` : " Now put total into one of the size cells to see why the compiler did not do it for you."}
          </p>
          <p className="pg-takeaway">A compiler keeps the slow version when one possible input would make the fast one wrong. If you know that input never comes, say so in the code. A local variable is the safest way.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Compiler Explorer", href: "https://godbolt.org/" },
        { title: "Algorithmica on contract programming", href: "https://en.algorithmica.org/hpc/compilation/contracts/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.cafo-mem { display: grid; grid-template-columns: repeat(auto-fit, minmax(64px, 1fr)); gap: 6px; }
.cafo-mem button { display: grid; gap: 2px; justify-items: center; padding: 7px 2px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); cursor: pointer; }
.cafo-mem button span { font-size: .62rem; text-transform: uppercase; color: var(--ink-2); }
.cafo-mem button[aria-checked="true"] { border-color: var(--accent); outline: 2px solid var(--accent); }
.cafo-mem .cafo-own { border-style: dashed; }
.cafo-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.cafo-trace { border: 1px solid var(--line); padding: 8px; min-width: 0; font-family: var(--f-code); font-size: .78rem; }
.cafo-trace.used { border-color: var(--accent); outline: 1px solid var(--accent); }
.cafo-trace ol { list-style: none; margin: 4px 0; padding: 0 !important; }
.cafo-trace li { display: flex; justify-content: space-between; margin: 0; }
.cafo-bad { color: var(--pain); }
.cafo-list { list-style: none; padding-left: 0 !important; }
.cafo-list li.got { color: var(--good); }
`;
