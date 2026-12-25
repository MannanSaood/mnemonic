"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CLASSES, HOOKS, JOBS, LAST, STEPS, actsAt, importModule, init, isRun, revealed, simplest, step, type Guess, type Hook, type Job, type Setting, type State } from "./model";

const CSS = `
.pcm-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.pcm-row > div { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.pcm-code { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; font-family: var(--f-code); font-size: .76rem; line-height: 1.5; overflow-x: auto; white-space: pre; }
.pcm-code b { color: var(--accent); font-weight: 600; }
.pcm-steps { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); }
.pcm-steps li { display: grid; grid-template-columns: 1.6em minmax(0, 1fr); gap: 2px 8px; padding: 5px 8px; background: var(--surface); font-size: .9rem; border-bottom: 1px solid var(--line); }
.pcm-steps li:last-child { border-bottom: 0; }
.pcm-steps li > span:first-child { font-family: var(--f-code); font-size: .75rem; color: var(--ink-2); }
.pcm-steps li.late { color: var(--ink-2); }
.pcm-steps li.here { background: var(--good-bg); color: var(--ink); box-shadow: inset 3px 0 0 var(--good); }
.pcm-steps li.here.bad { background: var(--pain-bg); box-shadow: inset 3px 0 0 var(--pain); }
.pcm-tag { grid-column: 2; font-family: var(--f-code); font-size: .68rem; overflow-wrap: anywhere; }
.pcm-tag.end { color: var(--pain); }
.pcm-tab { width: 100%; border-collapse: collapse; font-size: .82rem; table-layout: fixed; }
.pcm-tab th, .pcm-tab td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; overflow-wrap: anywhere; }
.pcm-tab thead th { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); font-weight: 400; }
.pcm-tab tbody th { font-weight: 400; }
.pcm-tab td.ok { background: var(--good-bg); }
.pcm-tab td.no { background: var(--pain-bg); }
.pcm-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.pcm-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "0", label: "Never" }, { value: "1", label: "Once" }, { value: "3", label: "Three times" },
];
const JOB_IDS = Object.keys(JOBS) as Job[], HOOK_IDS = Object.keys(HOOKS) as Hook[];

function Module({ s }: { s: Setting }) {
  const head = s.hook === "meta" ? "class Provider(metaclass=ProviderMeta): ..." : s.hook === "sub" ? "class Provider:\n    def __init_subclass__(cls, ...): ..." : "class Provider: ...";
  return (
    <pre className="pcm-code">
      {s.hook === "deco" ? head : <b>{head}</b>}{"\n\n"}
      {CLASSES.map((c) => (
        <span key={c.name}>
          {s.hook === "deco" && c.decorated && <b>{"@provider\n"}</b>}
          {`class ${c.name}(Provider):\n    def pay(self, cents): ...\n`}
          {s.job === "twice" && c.name === "Transfer" && "    def pay(self, cents): ...\n"}
        </span>
      ))}
    </pre>
  );
}

function Steps({ s }: { s: Setting }) {
  const here = actsAt(s.job, s.hook), last = STEPS.findIndex((x) => x.id === LAST[s.job]), out = importModule(s);
  const ok = STEPS.findIndex((x) => x.id === here) < last;
  return (
    <div>
      <span className="label">What Python does for each class</span>
      <ol className="pcm-steps">
        {STEPS.map((x, i) => (
          <li key={x.id} className={(x.id === here ? "here" + (ok ? "" : " bad") : "") + (i > last ? " late" : "")}>
            <span>{i + 1}</span><span>{x.text}</span>
            {x.id === here && <span className="pcm-tag">your hook runs here, for {out.calls} of {CLASSES.length} classes</span>}
            {x.id === LAST[s.job] && s.job !== "register" && <span className="pcm-tag end">after this it is too late for your job</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Tried({ st }: { st: State }) {
  return (
    <table className="pcm-tab">
      <thead><tr><th scope="col">Job</th>{HOOK_IDS.map((h) => <th key={h} scope="col">{HOOKS[h]}</th>)}</tr></thead>
      <tbody>{JOB_IDS.map((job) => (
        <tr key={job}><th scope="row">{JOBS[job].name}</th>
          {HOOK_IDS.map((hook) => {
            if (!st.tried.some((t) => t.job === job && t.hook === hook)) return <td key={hook}>?</td>;
            const o = importModule({ job, hook });
            return <td key={hook} className={o.ok ? "ok" : "no"}>{o.ok ? "works" : o.done.length ? `${o.done.length} of 3` : "too late"}</td>;
          })}</tr>
      ))}</tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const late = st.tried.filter((t) => !importModule(t).ok).length;
  const solved = JOB_IDS.filter((job) => st.tried.some((t) => t.job === job && t.hook === simplest(job)));
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>You imported the module {st.tried.length} {st.tried.length === 1 ? "time" : "times"} and created no object, and each time your hook ran. {late > 0 && `${late} of those runs did not do the job.`} You have the simplest working hook for {solved.length} of 3 jobs.</p>
      <p className="pg-takeaway">A class is built by code that runs at import. Use __init_subclass__ unless the job has to happen before the class exists. Only then reach for a metaclass.</p>
      {solved.length < 3 && <p className="muted">Next: {JOBS[JOB_IDS.find((j) => !solved.includes(j))!].name}.</p>}
    </div>
  );
}

export default function ClassMetaprogramming() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), out = importModule(st);
  return (
    <PgFrame title="Which hook comes early enough?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">A module defines three payment providers. You want something to happen to each class. <b>Pick a job and a hook, and import the module.</b></p>
      <PgPredict<Guess>
        question="The base class has __init_subclass__. You import the module and create no object. How often does the method run?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="A class statement is code. Python runs it when the module is imported, and calls the parent's hook for each of the three classes it builds."
      />
      <div className="pcm-row">
        <div><span className="label">Job</span>
          <PgChoice<Job> label="Job" value={st.job} onChange={(job) => dispatch({ type: "job", job })} options={JOB_IDS.map((j) => ({ value: j, label: JOBS[j].name }))} /></div>
        <div><span className="label">Hook</span>
          <PgChoice<Hook> label="Hook" value={st.hook} onChange={(hook) => dispatch({ type: "hook", hook })} options={HOOK_IDS.map((h) => ({ value: h, label: HOOKS[h] }))} /></div>
      </div>
      <p className="pg-note">{JOBS[st.job].ask}</p>
      <Module s={st} />
      <div className="pg-actions"><PgButton primary disabled={done} onClick={() => dispatch({ type: "run" })}>Import the module</PgButton></div>
      {done && <Steps s={st} />}
      {done && <p className={"pcm-say" + (out.ok ? "" : " bad")} role="status">{out.text}</p>}
      {st.tried.length > 0 && <Tried st={st} />}
      <Result st={st} />
      <PgSources links={[
        { title: "the Python data model on creating classes", href: "https://docs.python.org/3/reference/datamodel.html#customizing-class-creation" },
        { title: "PEP 487", href: "https://peps.python.org/pep-0487/" },
      ]} />
    </PgFrame>
  );
}
