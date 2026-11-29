"use client";
import { usePrefs } from "@/components/Prefs";
import type { Lang } from "@/lib/types";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  PIDS_MAX, inflight, isOrphan, step, tasks, zombies, init,
  type Action, type Proc, type Run, type State,
} from "./model";

const SERVER: Record<Lang, { cmd: string; handler: string }> = {
  go: { cmd: "./server", handler: "signal.NotifyContext(ctx, syscall.SIGTERM) → srv.Shutdown" },
  python: { cmd: "uvicorn app:app", handler: "uvicorn's SIGTERM handler: stop accepting, finish requests" },
  typescript: { cmd: "node server.js", handler: 'process.on("SIGTERM", () => server.close(…))' },
  rust: { cmd: "./server", handler: "signal(SignalKind::terminate()) → with_graceful_shutdown" },
};

type Dispatch = (a: Action) => void;

function stateLabel(st: State, p: Proc): string {
  if (p.state === "Z") return "zombie: exited, waiting for its parent to call wait()";
  if (isOrphan(st, p)) return "orphan: its parent died, so PID 1 adopted it";
  return p.state === "R" ? "running" : "sleeping";
}

function Row({ st, p, d }: { st: State; p: Proc; d: Dispatch }) {
  const orphan = isOrphan(st, p);
  const indent = p.pid === 1 ? 0 : p.role === "helper" && !orphan ? 3 : p.role === "render" ? 2 : 1;
  return (
    <tr className={"sr-row " + p.role + (p.state === "Z" ? " zombie" : "") + (orphan && p.state !== "Z" ? " orphan" : "")}>
      <td>{p.pid}</td>
      <td className={p.ppid === 1 && p.role === "helper" ? "sr-adopted" : ""}>{p.ppid}</td>
      <td title={stateLabel(st, p)} aria-label={stateLabel(st, p)}><b className={"sr-st " + p.state}>{p.state}</b></td>
      <td>
        <span style={{ paddingLeft: `${indent * 10}px` }}>{p.state === "Z" ? `[${p.cmd.split(" ")[0]}] <defunct>` : p.cmd}</span>
        {orphan && p.state !== "Z" && <span className="sr-tag">orphan</span>}
        {p.role === "render" && p.state !== "Z" && (
          <span className="sr-acts">
            <button className="pg-btn" onClick={() => d({ type: "finish", pid: p.pid })}>finish</button>
            <button className="pg-btn" onClick={() => d({ type: "kill", pid: p.pid })} title={`kill -KILL ${p.pid}`}>time out: kill {p.pid}</button>
            <button className="pg-btn" onClick={() => d({ type: "killGroup", pid: p.pid })} title={`kill -KILL -${p.pid}`}>time out: kill group</button>
          </span>
        )}
        {p.role === "helper" && p.state !== "Z" && (
          <span className="sr-acts"><button className="pg-btn" onClick={() => d({ type: "exit", pid: p.pid })}>exit</button></span>
        )}
      </td>
    </tr>
  );
}

function takeaway(st: State): string {
  const runs = st.runs;
  const first = runs[0];
  const good = runs.find((r) => r.dropped === 0);
  const peakZ = Math.max(st.peakZombies, ...runs.map((r) => r.zombies));
  const fmt = (r: Run) => `${r.stopS} s and cut ${r.dropped === 0 ? "no renders" : `${r.dropped} of ${r.inflight} renders`} (exit ${r.exit})`;
  let s = first ? `Your first deploy (${first.config}) took ${fmt(first)}. ` : "";
  if (good && good !== first) s += `With ${good.config} it took ${fmt(good)}. `;
  else if (first && first.dropped > 0) s += "Now find the setup that drains: the signal has to reach a handler. ";
  if (peakZ > 0) s += `With the server as PID 1, ${peakZ} orphaned helpers became zombies${st.failed ? ` and ${st.failed} renders failed with EAGAIN` : ""}, because nobody called wait() for them. `;
  s += "SIGTERM helps only if it reaches a process with a handler, and whoever is PID 1 must reap orphans: exec the server and put tini in front.";
  return s;
}

export default function SignalsPlayground() {
  const { lang } = usePrefs();
  const { state: st, dispatch, reduced } = useModel(step, init);
  const srv = SERVER[lang];
  const z = zombies(st);
  const used = tasks(st);
  const full = st.up && used + 3 > PIDS_MAX;

  return (
    <PgFrame title="docker stop an invoice renderer" onReset={() => dispatch({ type: "reset" })}>
      <div className="pg-req">
        <span className="label">The container</span>
        <p>An invoice service renders PDFs with a headless browser, which starts two helper processes per render. The server already handles SIGTERM by draining. Choose how the container starts it, then deploy: <code>docker stop</code> sends SIGTERM to PID 1 and SIGKILL after the grace period.</p>
        <div className="pgc">
          {st.init && <div className="pgc-line new"><code>ENTRYPOINT [&quot;tini&quot;, &quot;--&quot;]</code></div>}
          <div className="pgc-line"><code>CMD [&quot;./start.sh&quot;]</code></div>
          <div className={"pgc-line " + (st.entry === "shell" ? "bad" : "new")}><code># start.sh: ./migrate &amp;&amp; {st.entry === "exec" ? "exec " : ""}{srv.cmd}</code></div>
          <div className={"pgc-line" + (st.handler ? "" : " bad")}><code>{st.handler ? srv.handler : "(no SIGTERM handler)"}</code></div>
        </div>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <PgPredict<"drain" | "cut" | "wait">
            question="As it starts: start.sh runs the server without exec, and the server has a drain handler. You run docker stop with 3 renders in flight. What happens?"
            options={[
              { value: "drain", label: "It drains: about 6 s, nothing cut" },
              { value: "cut", label: "It stops at once and cuts all 3" },
              { value: "wait", label: "Nothing for 10 s, then SIGKILL cuts all 3" },
            ]}
            value={st.prediction}
            onChange={(v) => dispatch({ type: "predict", value: v })}
            revealed={st.runs.length > 0}
            answer="wait"
            explain="docker stop signals PID 1, which is sh, not the server. The kernel delivers a signal to PID 1 only if PID 1 has a handler for it, and sh has none, so SIGTERM vanishes. After the grace period SIGKILL takes sh, and when PID 1 dies the kernel kills the whole namespace."
          />
        </div>
        <div className="pg-card">
          <span className="label">Deploy settings</span>
          <PgChoice label="Entrypoint" value={st.entry} onChange={(v) => dispatch({ type: "config", entry: v })}
            options={[{ value: "shell", label: "start.sh: server" }, { value: "exec", label: "start.sh: exec server" }]} />
          <PgChoice label="Init" value={st.init ? "tini" : "none"} onChange={(v) => dispatch({ type: "config", init: v === "tini" })}
            options={[{ value: "none", label: "no init" }, { value: "tini", label: "tini (--init)" }]} />
          <PgChoice label="SIGTERM handler" value={st.handler ? "on" : "off"} onChange={(v) => dispatch({ type: "config", handler: v === "on" })}
            options={[{ value: "on", label: "drain handler" }, { value: "off", label: "no handler" }]} />
          <PgChoice label="Grace period" value={String(st.grace) as "10" | "30"} onChange={(v) => dispatch({ type: "config", grace: v === "30" ? 30 : 10 })}
            options={[{ value: "10", label: "docker: 10 s" }, { value: "30", label: "Kubernetes: 30 s" }]} />
          <div className="pg-actions">
            {st.up
              ? <PgButton primary onClick={() => dispatch({ type: "stop", lang })}>docker stop</PgButton>
              : <PgButton primary onClick={() => dispatch({ type: "deploy" })}>Deploy again</PgButton>}
          </div>
          <p className="sr-note">Changing a setting rebuilds the container.</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">{st.up ? "ps -o pid,ppid,stat,cmd inside the container" : "Container stopped"}</span>
        {st.up ? (
          <>
            <div className="sr-scroll">
              <table className="sr-ps">
                <thead><tr><th>PID</th><th>PPID</th><th>S</th><th>CMD</th></tr></thead>
                <tbody>{st.procs.map((p) => <Row key={p.pid} st={st} p={p} d={dispatch} />)}</tbody>
              </table>
            </div>
            <div className="pg-actions">
              <PgButton onClick={() => dispatch({ type: "request" })}>New render</PgButton>
              <PgButton onClick={() => dispatch({ type: "hours", n: 1 })}>+1 h of traffic</PgButton>
              <PgButton onClick={() => dispatch({ type: "hours", n: 6 })}>+6 h</PgButton>
            </div>
            <PgLog entries={st.events} reduced={reduced} empty="Time out a render with kill group, then look at who the helpers' parent is and what state they are in." />
          </>
        ) : (
          <ol className="sr-tl" aria-live="polite">
            {st.timeline.map((t, i) => (
              <li key={i} className={t.bad ? "bad" : ""}><b>{t.t.toFixed(1)} s</b><span>{t.text}</span></li>
            ))}
          </ol>
        )}
        <dl className="pg-stats">
          <div><dt>In flight</dt><dd>{st.up ? inflight(st).length : 0}</dd></div>
          <div className={z ? "bad" : ""}><dt>Zombies</dt><dd>{z}</dd></div>
          <div className={full ? "bad" : ""}><dt>PIDs used</dt><dd>{st.up ? used : 0} / {PIDS_MAX}</dd></div>
          <div><dt>Uptime</dt><dd>{st.uptimeH} h</dd></div>
          <div className={st.failed ? "bad" : ""}><dt>Renders failed (EAGAIN)</dt><dd>{st.failed}</dd></div>
        </dl>
      </div>

      {st.runs.length > 0 && (
        <div className="pg-card">
          <span className="label">Your deploys</span>
          <div className="sr-scroll">
            <table className="sr-ps sr-runs">
              <thead><tr><th>Setup</th><th>Stop</th><th>Cut</th><th>Exit</th><th>Zombies</th></tr></thead>
              <tbody>
                {st.runs.map((r, i) => (
                  <tr key={i} className={r.dropped ? "bad" : "good"}>
                    <td>{r.config}{r.lang !== lang ? ` (${r.lang})` : ""}</td><td>{r.stopS} s</td><td>{r.dropped}/{r.inflight}</td><td>{r.exit}</td><td>{r.zombies}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {st.runs.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your deploys showed</span>
          <p className="pg-takeaway">{takeaway(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Phusion: Docker and the PID 1 zombie reaping problem", href: "https://blog.phusion.nl/docker-and-the-pid-1-zombie-reaping-problem/" },
        { title: "tini", href: "https://github.com/krallin/tini" },
        { title: "man7: pid_namespaces(7)", href: "https://man7.org/linux/man-pages/man7/pid_namespaces.7.html" },
      ]} />

      <style>{`
        .sr-note { margin: 4px 0 0; font-size: .8rem; color: var(--ink-2); }
        .sr-scroll { overflow-x: auto; }
        .sr-ps { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .72rem; }
        .sr-ps th { text-align: left; font-weight: 400; text-transform: uppercase; letter-spacing: .06em; font-size: .6rem; color: var(--ink-2); border-bottom: 1px solid var(--line); padding: 3px 6px 3px 0; }
        .sr-ps td { border-bottom: 1px solid var(--line); padding: 4px 6px 4px 0; vertical-align: top; }
        .sr-row.zombie td { color: var(--pain); }
        .sr-row.orphan td { background: var(--pain-bg); }
        .sr-adopted { color: var(--pain); font-weight: 700; }
        .sr-st { display: inline-block; min-width: 1.4em; text-align: center; border: 1px solid var(--line); }
        .sr-st.R { border-color: var(--accent); color: var(--accent); }
        .sr-st.Z { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .sr-tag { margin-left: 6px; text-transform: uppercase; letter-spacing: .06em; font-size: .58rem; color: var(--pain); }
        .sr-acts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
        .sr-acts .pg-btn { font-size: .65rem; padding: 2px 6px; }
        .sr-tl { list-style: none; margin: 0 0 8px; padding: 0; display: grid; gap: 4px; }
        .sr-tl li { display: grid; grid-template-columns: 4.2em 1fr; gap: 8px; padding: 4px 6px; border-left: 3px solid var(--accent); background: var(--surface); font-size: .85rem; }
        .sr-tl li.bad { border-left-color: var(--pain); }
        .sr-tl b { font-family: var(--f-code); font-size: .72rem; }
        .sr-runs tr.bad td:nth-child(3) { color: var(--pain); font-weight: 700; }
        .sr-runs tr.good td:nth-child(3) { color: var(--accent); font-weight: 700; }
        @media (prefers-reduced-motion: reduce) { .sr-row td { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
