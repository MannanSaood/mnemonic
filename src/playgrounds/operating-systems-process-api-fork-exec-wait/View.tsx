"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SHELL, callsOf, canCall, init, nameOf, step, verdict, type Call, type Guess, type Proc, type Task } from "./model";

const CSS = `
.ospa-line { margin: 0; font-family: var(--f-code); font-size: .86rem; overflow-wrap: anywhere; }
.ospa-procs { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
.ospa-p { border: 1px solid var(--line); background: var(--bg); padding: 10px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.ospa-p.child { border-style: dashed; border-color: var(--accent); }
.ospa-p.prog { border-style: solid; }
.ospa-p.gone { opacity: .6; }
.ospa-p header { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.ospa-p header b { font-size: .98rem; }
.ospa-p header code { font-size: .68rem; }
.ospa-fds { margin: 0; display: grid; gap: 2px; font-family: var(--f-code); font-size: .7rem; }
.ospa-fds div { display: grid; grid-template-columns: 1.6em minmax(0, 1fr); gap: 6px; border-top: 1px solid var(--line); padding-top: 2px; }
.ospa-fds dt { color: var(--ink-2); }
.ospa-fds dd { margin: 0; overflow-wrap: anywhere; }
.ospa-fds div.moved dd { color: var(--accent); font-weight: 600; }
.ospa-out { margin: 0; min-height: 3.2em; font-family: var(--f-code); font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.ospa-v { border-left: 3px solid var(--good); padding-left: 10px; display: grid; gap: 4px; }
.ospa-v.bad { border-left-color: var(--pain); }
.ospa-v p { margin: 0; }
`;

const LABEL: Record<Call, string> = {
  fork: "fork()", pipe: "pipe()", outFile: "1 to errors.txt", outPipe: "1 to pipe", inPipe: "0 from pipe",
  closeEnds: "close 3 and 4", execGrep: "exec grep", execWc: "exec wc", wait: "wait()",
};
const LINE: Record<Task, string> = { file: "$ grep ERROR app.log > errors.txt", pipe: "$ grep ERROR app.log | wc -l" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "shell", label: "The shell, before it starts grep" },
  { value: "child", label: "The new process, before it becomes grep" },
  { value: "grep", label: "grep, when it sees the >" },
];

export default function ProcessApiPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const v = verdict(s);
  const card = (p: Proc) => {
    const calls = callsOf(s, p);
    const kid = p.pid !== SHELL;
    return (
      <div key={p.pid} className={"ospa-p" + (kid ? " child" : "") + (p.prog !== "sh" ? " prog" : "") + (p.state === "exited" ? " gone" : "")}>
        <header><b>{nameOf(p)}</b><code>pid {p.pid} · {p.state === "exited" ? "exited" : `runs ${p.prog}`}</code></header>
        {p.state !== "exited" && (
          <dl className="ospa-fds">
            {Object.entries(p.fds).map(([fd, to]) => <div key={fd} className={to !== "terminal" && Number(fd) < 3 ? "moved" : ""}><dt>{fd}</dt><dd>{to}</dd></div>)}
          </dl>
        )}
        {p.note && <p className="pg-note">{p.note}{p.state === "exited" && !p.reaped && kid ? ". Its exit status waits for the shell." : "."}</p>}
        {calls.length > 0 && (
          <div className="pg-actions">
            {calls.map((c) => <PgButton key={c} disabled={!canCall(s, p, c)} onClick={() => dispatch({ type: "call", pid: p.pid, call: c })}>{LABEL[c]}</PgButton>)}
          </div>
        )}
      </div>
    );
  };
  return (
    <PgFrame title="You are the shell" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Someone typed the line below. grep only knows how to print to descriptor 1. <b>Make the calls that send its output to the right place, and get your prompt back.</b> Each process has its own buttons.
      </p>

      <PgPredict<Guess>
        question="In grep ERROR app.log > errors.txt, who opens errors.txt?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.ran} answer="child"
        explain="After fork, the child still runs the shell's code. It points its own descriptor 1 at the file and then becomes grep. The shell never passes the > on."
      />

      <PgChoice<Task> label="Command line" value={s.task} onChange={(task) => dispatch({ type: "task", task })} options={[{ value: "file", label: "1. To a file" }, { value: "pipe", label: "2. A pipe" }]} />
      <p className="ospa-line"><b>{LINE[s.task]}</b></p>

      <div className="ospa-procs">{s.procs.map(card)}</div>
      <p className="pg-note" aria-live="polite">{s.why || "One process so far. Its descriptors 0 (input) and 1 (output) lead to the terminal."}</p>

      <div className="pg-sides">
        <div className="pg-card"><span className="label">Terminal</span><pre className="ospa-out">{s.terminal.join("\n") || "(nothing yet)"}</pre></div>
        {s.task === "file"
          ? <div className="pg-card"><span className="label">errors.txt</span><pre className="ospa-out">{s.errors === null ? "(does not exist)" : s.errors.join("\n") || "(empty)"}</pre></div>
          : <div className="pg-card"><span className="label">Pipe</span><pre className="ospa-out">{s.pipe === null ? "(does not exist)" : s.pipe ? `${s.pipe} lines written` : "(empty)"}</pre></div>}
      </div>

      {v && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result, {s.calls} calls</span>
          <div className={"ospa-v" + (v.good ? "" : " bad")}><p><b>{v.title}.</b> {v.why}</p></div>
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "again" })}>Try this line again</PgButton></div>
          {(s.solved.file || s.solved.pipe) && (
            <p className="pg-takeaway">
              You needed {s.solved.file && <><b>{s.solved.file} calls</b> for the file</>}{s.solved.file && s.solved.pipe && " and "}{s.solved.pipe && <><b>{s.solved.pipe} calls</b> for the pipe</>}
              {s.misses > 0 && <>, after {s.misses} {s.misses === 1 ? "run" : "runs"} that ended wrong</>}. All of the wiring happened after a fork and before an exec, and grep needed no change.
            </p>
          )}
        </div>
      )}

      <PgSources links={[
        { title: "OSTEP, Process API", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/cpu-api.pdf" },
        { title: "OSTEP homework, fork.py", href: "https://github.com/remzi-arpacidusseau/ostep-homework/tree/master/cpu-api" },
      ]} />
    </PgFrame>
  );
}
