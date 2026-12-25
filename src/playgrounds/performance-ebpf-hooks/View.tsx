"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { HOOKS, HOOK_IDS, JOBS, JOB_IDS, init, judge, revealed, solved, step, type Guess, type Job, type Result } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "yes", label: "Yes, it sees the start as it happens" },
  { value: "no", label: "No, it can only report it" },
];
const LABEL: Record<Result, string> = { works: "Works", breaks: "Broken", watch: "Sees it, cannot stop it", blind: "Does not see it" };
/** Where each hook sits on the way from the network card to the program. */
const LAYERS: { at: string; hook: (typeof HOOK_IDS)[number]; note: string }[] = [
  { at: "Service", hook: "uprobe", note: "plain text" },
  { at: "System calls", hook: "tracepoint", note: "process, file, result" },
  { at: "Security layer", hook: "lsm", note: "is asked first" },
  { at: "Inner functions", hook: "kprobe", note: "almost anything" },
  { at: "Network driver", hook: "xdp", note: "raw packets" },
];

export default function HooksPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const chosen = st.choice[st.job], v = chosen ? judge(chosen, st.job, st.updated) : null;
  const n = solved(st), answered = JOB_IDS.filter((j) => st.choice[j]).length;
  return (
    <PgFrame title="The right place" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">You have four jobs and five places to attach a program. <b>Each place knows only some things, and only some places can say no.</b></p>

      <PgPredict<Guess>
        question="A tracepoint calls your program every time a program starts on the host. Can your program stop the start?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="no"
        explain="A tracepoint tells you what is happening and ignores your answer. For a decision you need a hook that is asked first."
      />

      <div className="pg-card">
        <span className="label">1 · The job</span>
        <PgChoice<Job> label="Job" value={st.job} onChange={(x) => dispatch({ type: "job", value: x })}
          options={JOB_IDS.map((j) => ({ value: j, label: `${st.choice[j] ? (judge(st.choice[j]!, j, st.updated).result === "works" ? "✓ " : "✗ ") : ""}${JOBS[j].name}` }))} />
        <p className="peh-ask">{JOBS[st.job].ask}</p>
      </div>

      <div className="pg-card">
        <span className="label">2 · Attach here · {st.updated ? "new kernel" : "old kernel"}</span>
        <ul className="peh-stack">
          {LAYERS.map((l) => {
            const on = chosen === l.hook, r = on ? v!.result : null;
            return (
              <li key={l.hook}>
                <span className="peh-at">{l.at}</span>
                <button className={"peh-hook" + (r ? ` ${r}` : "")} aria-pressed={on} onClick={() => dispatch({ type: "hook", value: l.hook })}>
                  <b>{HOOKS[l.hook].name}</b><small>{l.note}</small>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="peh-why" aria-live="polite">{v ? <><b className={v.result}>{LABEL[v.result]}. </b>{v.why}</> : "Choose a place for this job."}</p>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "update" })}>{st.updated ? "Back to the old kernel" : "Update the kernel"}</PgButton></div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your choices</span>
        <p>
          {answered === 0 ? "Nothing attached yet." : `${n} of 4 jobs are done on the ${st.updated ? "new" : "old"} kernel.`}
          {n === 4 && !st.updated ? " Update the kernel and see if it stays that way." : ""}
          {n === 4 && st.updated ? " None of them depends on the inside of the kernel." : ""}
          {st.updated && JOB_IDS.some((j) => st.choice[j] === "kprobe") ? " The kprobe went with the function that it was attached to." : ""}
        </p>
        <p className="pg-takeaway">Ask three things of a hook. Does it see the data? Can it say no? Will it be there after the update?</p>
      </div>

      <PgSources links={[
        { title: "eBPF Docs, Program types", href: "https://docs.ebpf.io/linux/program-type/" },
        { title: "Brendan Gregg, Linux eBPF tracing tools", href: "https://www.brendangregg.com/ebpf.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.peh-ask, .peh-why { margin: 0; }
.peh-stack { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.peh-stack li { display: grid; grid-template-columns: 9em minmax(0, 1fr); gap: 8px; align-items: center; }
.peh-at { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); }
.peh-hook { width: 100%; text-align: left; border: 1px solid var(--line); border-left-width: 4px; background: var(--surface); color: var(--ink); padding: 6px 10px; display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; }
.peh-hook small { color: var(--ink-2); font-size: .78rem; }
.peh-hook.works { border-color: var(--good); background: var(--good-bg); }
.peh-hook.breaks, .peh-hook.blind, .peh-hook.watch { border-color: var(--pain); background: var(--pain-bg); }
.peh-why b { color: var(--pain); }
.peh-why b.works { color: var(--good); }
@media (max-width: 480px) { .peh-stack li { grid-template-columns: 1fr; gap: 2px; } }
`;
