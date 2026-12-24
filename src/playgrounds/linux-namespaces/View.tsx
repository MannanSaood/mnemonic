"use client";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { FLAG, KINDS, MAX_CHILDREN, children, init, pidOf, proc, sees, step, type Goal, type Guess, type Kind } from "./model";

const NAME: Record<Kind, string> = { pid: "PIDs", mnt: "Mounts", net: "Network" };
const GOALS: { id: Goal; text: string }[] = [
  { id: "pidonly", text: "Start a child that is PID 1 and still uses the host's network." },
  { id: "borrow", text: "Give the runner billing's network, and keep the host's files and tools." },
  { id: "enomem", text: "Make fork() fail with \"Cannot allocate memory\"." },
];

export default function NamespacesPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const full = children(st).length >= MAX_CHILDREN;
  const billing = proc(st, "billing");
  const shown = st.procs.filter((p) => p.key !== "init");
  const runner = proc(st, "runner")!;
  const first = children(st).find((c) => pidOf(c) === 1);

  return (
    <PgFrame title="One process, three questions" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="The runner is PID 900. It calls unshare(CLONE_NEWPID | CLONE_NEWNET). Then it asks for its PID and its network interfaces. Which answers are new?"
        options={[{ value: "both", label: "Both" }, { value: "net", label: "Only the network" }, { value: "pid", label: "Only the PID" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="net"
        explain="The network changes for the caller at once. A PID is fixed when a process is created, so the new PID namespace waits for the next child. Press fork() to see it."
      />

      <div className="pg-card">
        <span className="label">The runner makes a call</span>
        <div className="pg-actions" role="group" aria-label="Namespaces to act on">
          {KINDS.map((k) => (
            <button key={k} className="pg-btn" aria-pressed={st.flags[k]} onClick={() => dispatch({ type: "flag", kind: k })}>{st.flags[k] ? "✓ " : ""}{NAME[k]} <code className="lns-flag">{FLAG[k]}</code></button>
          ))}
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "unshare" })}>unshare: change me</PgButton>
          <PgButton disabled={full} onClick={() => dispatch({ type: "clone" })}>clone: new child</PgButton>
          <PgButton disabled={!billing} onClick={() => dispatch({ type: "setns" })}>setns: join billing&apos;s</PgButton>
        </div>
        <div className="pg-actions">
          <PgButton disabled={full} onClick={() => dispatch({ type: "fork" })}>fork()</PgButton>
          <PgButton disabled={st.ns[runner.ns.mnt].mounts.includes("/scratch")} onClick={() => dispatch({ type: "mount" })}>mount /scratch</PgButton>
        </div>
      </div>

      <div className="lns-procs">
        {shown.map((p) => {
          const same = (k: Kind) => p.ns[k] === `host-${k}`;
          return (
            <div key={p.key} className={"pg-card" + (p.key === "runner" ? " lns-me" : "")}>
              <div className="lns-head">
                <span className="label">{p.name}</span>
                {p.key !== "runner" && <PgButton title={`Send SIGKILL to ${p.name}`} onClick={() => dispatch({ type: "kill", key: p.key })}>kill</PgButton>}
              </div>
              <dl>
                <div className={same("pid") ? "" : "own"}>
                  <dt>What is my PID?</dt>
                  <dd><b>{pidOf(p)}</b>{same("pid") ? "" : ` (host says ${p.pids["host-pid"]})`}</dd>
                </div>
                <div className={same("pid") ? "" : "own"}>
                  <dt>Which processes are there?</dt>
                  <dd>{sees(st, p).map((q) => `${q.pid} ${q.name}`).join(", ")}</dd>
                </div>
                <div className={same("mnt") ? "" : "own"}>
                  <dt>What is mounted?</dt>
                  <dd>{st.ns[p.ns.mnt].mounts.join(", ")}</dd>
                </div>
                <div className={same("net") ? "" : "own"}>
                  <dt>What is my network?</dt>
                  <dd>{st.ns[p.ns.net].links.join(", ")}</dd>
                </div>
              </dl>
              {p.forChildren !== p.ns.pid && <p className="pg-note">Children go to PID namespace <code>{p.forChildren}</code>{st.ns[p.forChildren].dead ? ", which has lost its PID 1" : ""}.</p>}
            </div>
          );
        })}
      </div>
      <p className="pg-note">A coloured line means the answer comes from a namespace other than the host&apos;s.</p>

      <PgLog entries={st.events} reduced={reduced} empty="Make a prediction, then press unshare." />

      <div className="pg-card">
        <span className="label">Try to</span>
        <ul className="lns-goals">
          {GOALS.map((g) => <li key={g.id} className={st.goals.includes(g.id) ? "done" : ""}>{st.goals.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}
        </ul>
      </div>

      {st.created > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your calls did</span>
          <p className="pg-takeaway">
            You created {st.created} namespace{st.created > 1 ? "s" : ""}, and the runner is still PID {pidOf(runner)}. {first ? `${first.name} is PID 1 to itself and PID ${first.pids["host-pid"]} on the host. ` : ""}Each namespace changes one answer. The PID answer is set at birth, so ask for it in the call that creates the child.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Michael Kerrisk: Linux namespaces talk", href: "https://www.man7.org/conf/meetup/Linux-namespaces--jambit-Kerrisk-2019-05-20.pdf" },
        { title: "LWN: More on PID namespaces", href: "https://lwn.net/Articles/532748/" },
        { title: "man7: pid_namespaces(7)", href: "https://man7.org/linux/man-pages/man7/pid_namespaces.7.html" },
      ]} />

      <style>{`
        .pg-btn[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
        .lns-flag { background: none; padding: 0; font-size: .66rem; color: var(--ink-2); }
        .lns-procs { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
        .lns-me { border-color: var(--ink); }
        .lns-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 28px; }
        .lns-head .pg-btn { padding: 2px 8px; font-size: .76rem; }
        .lns-procs dl { margin: 0; display: grid; gap: 4px; }
        .lns-procs dl div { border-left: 3px solid var(--line); padding: 2px 0 2px 8px; }
        .lns-procs dl div.own { border-left-color: var(--accent); background: var(--hl); }
        .lns-procs dt { font-size: .76rem; color: var(--ink-2); }
        .lns-procs dd { margin: 0; font-family: var(--f-code); font-size: .76rem; overflow-wrap: anywhere; }
        .lns-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
        .lns-goals .done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
