"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LINES, init, leaks, step, type Goal, type Guess, type Line, type RootKind, type Verdict } from "./model";

const CODE: Record<Line, string> = {
  cgroup: "join cgroup plugin (memory.max 256M)",
  mnt: "unshare(CLONE_NEWNS)",
  pid: "unshare(CLONE_NEWPID), fork()",
  net: "unshare(CLONE_NEWNET)",
  private: "mount / as private",
  root: "pivot_root(rootfs), unmount the old root",
  proc: "mount proc on /proc",
  fds: "close every descriptor from 3 up",
  user: "become user 1000, no new privileges",
};
const VERDICT: Record<Verdict, string> = { blocked: "blocked", leak: "gets through", broken: "does not work", shared: "always shared" };
const GOALS: { id: Goal; text: string }[] = [
  { id: "tight", text: "Get a run where nothing gets through." },
  { id: "einval", text: "Make pivot_root fail with EINVAL." },
  { id: "early", text: "Give up root too early." },
  { id: "climb", text: "Use chroot, and let the plugin climb out." },
];

export default function ContainersFromScratchPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const out = st.outcome, open = out ? leaks(out) : [];
  const missing = LINES.filter((l) => !st.lines.includes(l));

  return (
    <PgFrame title="A container, line by line" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="The launcher below gives a plugin its own root, processes and network, and takes root away. It does not close the config file it had open. Can the plugin read that host file?"
        options={[{ value: "no", label: "No, its root hides the file" }, { value: "yes", label: "Yes" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="yes"
        explain="A new root changes where paths lead. An open descriptor needs no path, and exec passes it on. Add the line that closes descriptors, and that hole is gone while the others stay as they are."
      />

      <div className="pg-sides">
        <div className="pg-card">
          <span className="label">The launcher, run as root</span>
          <ol className="lcs-lines">
            {st.lines.map((l, i) => {
              const bad = out?.stop?.line === l;
              const chroot = l === "root" && st.rootKind === "chroot";
              return (
                <li key={l} className={bad ? "bad" : ""}>
                  <code>{chroot ? "chroot(rootfs)" : CODE[l]}</code>
                  <span>
                    <button className="pg-btn" disabled={i === 0} onClick={() => dispatch({ type: "up", line: l })} aria-label={`Move up: ${CODE[l]}`}>↑</button>
                    <button className="pg-btn" onClick={() => dispatch({ type: "toggle", line: l })} aria-label={`Leave out: ${CODE[l]}`}>✕</button>
                  </span>
                </li>
              );
            })}
            <li className="exec"><code>exec(&quot;/plugin&quot;)</code></li>
          </ol>
          {missing.length > 0 && (
            <div className="lcs-missing">
              <span className="label">Left out</span>
              {missing.map((l) => <button key={l} className="pg-btn" onClick={() => dispatch({ type: "toggle", line: l })}>+ {CODE[l]}</button>)}
            </div>
          )}
          <PgChoice<RootKind> label="How the root is changed" value={st.rootKind} options={[{ value: "pivot", label: "pivot_root" }, { value: "chroot", label: "chroot" }]} onChange={(value) => dispatch({ type: "root", value })} />
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the plugin</PgButton></div>
        </div>

        <div className="pg-card" aria-live="polite">
          <span className="label">What the plugin tries</span>
          {!out && <p className="pg-empty">Run the plugin to see what gets through.</p>}
          {out?.stop && (
            <div className="pg-entry fail">
              <p><b>{out.stop.error}.</b> {out.stop.text}</p>
              <p>The launcher stops, so the plugin never runs.</p>
            </div>
          )}
          {out && !out.stop && (
            <ul className="lcs-probes">
              {out.probes.map((p) => (
                <li key={p.id} className={p.verdict}>
                  <div><code>{p.tries}</code><b>{VERDICT[p.verdict]}</b></div>
                  <p>{p.text}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Try to</span>
        <ul className="lcs-goals">
          {GOALS.map((g) => <li key={g.id} className={st.goals.includes(g.id) ? "done" : ""}>{st.goals.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}
          <li className={st.found.length === LINES.length ? "done" : ""}>{st.found.length === LINES.length ? "✓ " : "○ "}Leave out each line on its own. Seen: {st.found.length} of {LINES.length}.</li>
        </ul>
      </div>

      {out && (
        <div className="pg-result">
          <span className="label">Your launcher</span>
          <p className="pg-takeaway">
            {out.stop
              ? `Your launcher stopped at one of its ${st.lines.length} lines. That is the good outcome of a mistake, as long as the launcher checks every call before it starts the plugin.`
              : open.length
                ? `With ${st.lines.length} of ${LINES.length} lines, ${open.length} of the plugin's attempts got through: ${open.map((p) => p.tries).join(", ")}. Each line closes its own hole, and no other line makes up for it.`
                : `All ${st.lines.length} lines, and nothing got through. The plugin is still an ordinary process on the host's kernel, so a bug in that kernel is a way out that no line closes.`}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "iximiuz Labs: container filesystem from scratch", href: "https://labs.iximiuz.com/tutorials/container-filesystem-from-scratch" },
        { title: "Michael Kerrisk: Containers in 100 lines of shell", href: "https://man7.org/conf/ndcsecurity2025/Containers_in_100_lines_of_shell--NDC-Security-2025-Kerrisk.pdf" },
      ]} />

      <style>{`
        .lcs-lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
        .lcs-lines li { display: flex; justify-content: space-between; align-items: center; gap: 8px; border: 1px solid var(--line); background: var(--surface); padding: 4px 6px 4px 8px; min-height: 34px; }
        .lcs-lines li.bad { border-color: var(--pain); background: var(--pain-bg); }
        .lcs-lines li.exec { border-style: dashed; }
        .lcs-lines code { background: none; padding: 0; font-size: .72rem; overflow-wrap: anywhere; }
        .lcs-lines li > span { display: flex; gap: 4px; flex: none; }
        .lcs-lines .pg-btn { padding: 1px 8px; font-size: .78rem; }
        .lcs-missing { display: grid; gap: 4px; justify-items: start; }
        .lcs-missing .pg-btn { font-family: var(--f-code); font-size: .72rem; border-style: dashed; text-align: left; }
        .lcs-probes { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .lcs-probes li { border-left: 3px solid var(--good); padding: 2px 0 2px 8px; }
        .lcs-probes li.leak { border-left-color: var(--pain); background: var(--pain-bg); }
        .lcs-probes li.broken, .lcs-probes li.shared { border-left-color: var(--ink-2); }
        .lcs-probes div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px; }
        .lcs-probes code { background: none; padding: 0; font-size: .74rem; }
        .lcs-probes b { font-family: var(--f-code); font-size: .66rem; text-transform: uppercase; color: var(--good); }
        .lcs-probes .leak b { color: var(--pain); }
        .lcs-probes .broken b, .lcs-probes .shared b { color: var(--ink-2); }
        .lcs-probes p { margin: 0; font-size: .88rem; line-height: 1.35; }
        .lcs-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
        .lcs-goals .done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
