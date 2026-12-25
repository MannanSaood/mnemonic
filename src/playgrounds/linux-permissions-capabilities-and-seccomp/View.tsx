"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AS_ROOT, CAP, CAPS, JOBS, JOB_IDS, TRIES, TRY_IDS, attempt, decide, init, jobsDone, step, works, type Filter, type Guess, type User, type Verdict } from "./model";

export default function CapabilitiesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const open = works(st), done = jobsDone(st), before = works(AS_ROOT).length;
  const allJobs = done.length === JOB_IDS.length;

  const row = (key: string, label: string, call: string, v: Verdict, wanted: boolean) => (
    <li key={key} className={v.ok === wanted ? "good" : "bad"}>
      <span className="lpc-mark" aria-hidden="true">{v.ok ? "→" : "×"}</span>
      <span>{label} <code>{call}</code><small>{v.ok ? "works" : `stopped by the ${v.gate === "no_new_privs" ? "no_new_privs flag" : v.gate}`} · {v.why}</small></span>
    </li>
  );

  return (
    <PgFrame title="What an intruder gets" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="A webhook service runs as an ordinary user and holds one capability, for port 443. A bad PDF lets an intruder run code inside it. Which of these still works?"
        options={[{ value: "module", label: "Load a kernel module" }, { value: "shadow", label: "Read /etc/shadow" }, { value: "bug", label: "Attack a bug in an unused system call" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.released}
        answer="bug"
        explain="The first two need a right that the service gave up. Most system calls need no right at all, so a kernel bug behind one of them is within reach. Try the filter."
      />
      {!st.released && <div className="pg-actions"><PgButton primary disabled={!st.prediction} onClick={() => dispatch({ type: "release" })}>Let the intruder in</PgButton></div>}

      {st.released && <>
        <div className="lpc-set">
          <div><span className="label">Runs as</span>
            <PgChoice<User> label="Runs as" value={st.user} onChange={(value) => dispatch({ type: "user", value })} options={[{ value: "root", label: "root" }, { value: "app", label: "user 1000" }]} />
          </div>
          <div><span className="label">Capabilities it holds</span>
            <div className="lpc-caps">{CAPS.map((c) => (
              <button key={c} type="button" className="lpc-cap" aria-pressed={st.caps.includes(c)} onClick={() => dispatch({ type: "cap", cap: c })}><code>{CAP[c].name}</code><small>{CAP[c].does}</small></button>
            ))}</div>
          </div>
          <div><span className="label">no_new_privs</span>
            <PgChoice<"off" | "on"> label="no_new_privs" value={st.nnp ? "on" : "off"} onChange={(v) => { if ((v === "on") !== st.nnp) dispatch({ type: "nnp" }); }} options={[{ value: "off", label: "off" }, { value: "on", label: "on" }]} />
          </div>
          <div><span className="label">System call filter</span>
            <PgChoice<Filter> label="System call filter" value={st.filter} onChange={(value) => dispatch({ type: "filter", value })} options={[{ value: "none", label: "none" }, { value: "deny", label: "deny four known ones" }, { value: "allow", label: "allow only what it uses" }]} />
          </div>
        </div>

        <div className="pg-sides" aria-live="polite">
          <section className="pg-side"><header><h4>The service</h4><span className="label">{done.length} of {JOB_IDS.length} jobs work</span></header>
            <ul className="lpc-list">{JOB_IDS.map((id) => row(id, JOBS[id].label, JOBS[id].call, decide(st, JOBS[id]), true))}</ul>
          </section>
          <section className="pg-side"><header><h4>The intruder</h4><span className="label">{open.length} of {TRY_IDS.length} attempts work</span></header>
            <ul className="lpc-list">{TRY_IDS.map((id) => row(id, TRIES[id].label, TRIES[id].call, attempt(st, id), false))}</ul>
          </section>
        </div>

        <div className="pg-result" aria-live="polite">
          <span className="label">What your settings bought</span>
          <p className="pg-takeaway">
            {!allJobs
              ? `Only ${done.length} of the ${JOB_IDS.length} jobs work, so this service is broken. Look at what stopped the job, and give back that one right.`
              : open.length === 1
                ? `As root, ${before} of ${TRY_IDS.length} attempts worked. With your settings only one does, and every job still runs. The one left is the service's own data, which it must be able to read. No setting here can protect that.`
                : `As root with no filter, ${before} of ${TRY_IDS.length} attempts work. With your settings it is ${open.length}. ${open.includes("bug") ? "The attack on an unused system call needs no right, so only an allow list stops it." : open.includes("helper") ? "One flag is missing to keep sudo from handing root back." : "Take away what the three jobs do not need."}`}
          </p>
        </div>
      </>}

      <PgSources links={[
        { title: "Cloudflare: Sandboxing in Linux with zero lines of code", href: "https://blog.cloudflare.com/sandboxing-in-linux-with-zero-lines-of-code/" },
        { title: "Wizard Zines: seccomp-bpf", href: "https://wizardzines.com/comics/seccomp-bpf/" },
      ]} />

      <style>{`
        .lpc-set { display: grid; gap: 10px; }
        .lpc-set > div { display: grid; gap: 4px; min-width: 0; }
        .lpc-caps { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 6px; }
        .lpc-cap { font: inherit; text-align: left; display: grid; gap: 1px; padding: 6px 8px; border: 1px dashed var(--line); background: var(--bg); color: var(--ink-2); cursor: pointer; border-radius: 0; min-width: 0; }
        .lpc-cap code { background: none; padding: 0; font-size: .72rem; overflow-wrap: anywhere; }
        .lpc-cap small { font-size: .78rem; }
        .lpc-cap[aria-pressed="true"] { border: 1px solid var(--accent); color: var(--ink); background: var(--surface); }
        .lpc-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .lpc-list li { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 6px; font-size: .88rem; border-left: 3px solid var(--line); padding-left: 6px; margin: 0; }
        .lpc-list li.good { border-left-color: var(--accent); }
        .lpc-list li.bad { border-left-color: var(--pain); }
        .lpc-list code { font-size: .74rem; }
        .lpc-list small { display: block; font-size: .78rem; color: var(--ink-2); overflow-wrap: anywhere; }
        .lpc-mark { font-family: var(--f-code); }
      `}</style>
    </PgFrame>
  );
}
