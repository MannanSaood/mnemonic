"use client";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { FLAGS, FLAG_NOTE, FORK, MAIN, MAX_TASKS, THREAD, group, inD, init, leader, listed, sharers, step, type Guess } from "./model";

const WORD = { S: "S (sleeping)", D: "D (disk sleep)", Z: "Z (zombie)" };

export default function TasksPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const main = leader(st);
  const mine = group(st, MAIN);
  const d = mine.filter((t) => t.state === "D").length;
  const same = (f: typeof FORK) => f.length === st.flags.length;
  const threads = mine.length - 1;
  const others = listed(st).filter((p) => p !== MAIN).length;

  return (
    <PgFrame title="Build an export service out of tasks" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Process 4127 has four worker threads. All four hang on dead storage. What state does /proc/4127/status show?"
        options={[{ value: "D", label: "D, stuck" }, { value: "S", label: "S, sleeping" }, { value: "both", label: "One line per thread" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.hidden > 0}
        answer="S"
        explain="The file describes one task, the main thread. It is waiting for its workers, which is an ordinary sleep. The workers have status files of their own under /proc/4127/task."
      />

      <div className="pg-req">
        <span className="label">Create a task from 4127</span>
        <div className="pg-actions">
          <button className="pg-btn" aria-pressed={same(THREAD)} onClick={() => dispatch({ type: "flags", flags: THREAD })}>Like a thread</button>
          <button className="pg-btn" aria-pressed={same(FORK)} onClick={() => dispatch({ type: "flags", flags: FORK })}>Like fork()</button>
        </div>
        <div className="lts-flags">
          {FLAGS.map((f) => (
            <button key={f} className="pg-btn" aria-pressed={st.flags.includes(f)} onClick={() => dispatch({ type: "toggle", flag: f })}>
              <code>{st.flags.includes(f) ? "✓ " : ""}CLONE_{f}</code><small>{FLAG_NOTE[f]}</small>
            </button>
          ))}
        </div>
        <div className="pg-actions">
          <PgButton primary disabled={!main || main.state === "Z" || st.tasks.length >= MAX_TASKS} onClick={() => dispatch({ type: "clone" })}>clone()</PgButton>
          <PgButton onClick={() => dispatch({ type: "storage" })}>{st.storageDown ? "Storage answers again" : "Storage stops answering"}</PgButton>
          <PgButton disabled={!mine.length} onClick={() => dispatch({ type: "kill" })}>kill -9 4127</PgButton>
        </div>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">What /proc says</span>
          <div className="lts-term">
            <code>$ ls /proc | grep 41</code>
            <code>{listed(st).join("  ") || "(nothing)"}</code>
            <code>$ grep State /proc/4127/status</code>
            <code className={d && main?.state === "S" ? "lie" : ""}>{main ? `State: ${WORD[main.state]}` : "No such file or directory"}</code>
            <code>$ grep State /proc/4127/task/*/status</code>
            {mine.map((t) => <code key={t.tid} className={t.state === "D" ? "bad" : ""}>…/{t.tid}/status: {WORD[t.state]}</code>)}
            {!mine.length && <code>No such file or directory</code>}
          </div>
          <p className="pg-note">{inD(st)} task{inD(st) === 1 ? "" : "s"} in D push the load average towards {inD(st)}. CPU in use: 0%.</p>
        </div>

        <div className="pg-card">
          <span className="label">Tasks in the kernel</span>
          <ul className="lts-tasks">
            {st.tasks.map((t) => (
              <li key={t.tid} className={t.state}>
                <header><b>task {t.tid}</b><span>TGID {t.tgid}</span><span className="lts-st">{t.state}{t.killPending ? " · SIGKILL pending" : ""}</span></header>
                <div className="lts-ptr">
                  <span className={sharers(st, "mm", t.mm) > 1 ? "shared" : ""}>mm {t.mm} · count {st.mms[t.mm]}</span>
                  <span className={sharers(st, "files", t.files) > 1 ? "shared" : ""}>files {t.files} · {st.files[t.files]} open</span>
                </div>
                <div className="pg-actions">
                  <PgButton disabled={t.state !== "S"} onClick={() => dispatch({ type: "count", tid: t.tid })}>count++</PgButton>
                  <PgButton disabled={t.state !== "S"} onClick={() => dispatch({ type: "open", tid: t.tid })}>open()</PgButton>
                </div>
              </li>
            ))}
          </ul>
          <p className="pg-note">Same number means the same object. Highlighted means shared.</p>
        </div>
      </div>

      <PgLog entries={st.events} reduced={reduced} empty="Press clone() a few times. Then make the storage stop answering." />

      {(st.hidden > 0 || (threads > 0 && others > 0)) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your tasks showed</span>
          <p className="pg-takeaway">
            {st.hidden > 0 && `At worst, ${st.hidden} of your workers were stuck in D while /proc/4127/status said S. `}
            {st.tasks.length > 0 && `You have ${st.tasks.length} task${st.tasks.length > 1 ? "s" : ""} under ${listed(st).length} process ID${listed(st).length > 1 ? "s" : ""}, all made by the same call. `}
            A thread is a task that shares its memory and process ID with others. State belongs to the task, so check every task.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Brendan Gregg: Linux load averages", href: "https://www.brendangregg.com/blog/2017-08-08/linux-load-averages.html" },
        { title: "Tanel Poder: high system load with low CPU utilization", href: "https://blog.tanelpoder.com/posts/high-system-load-low-cpu-utilization-on-linux" },
        { title: "man7: clone(2)", href: "https://man7.org/linux/man-pages/man2/clone.2.html" },
      ]} />

      <style>{`
        .lts-flags { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 6px; }
        .lts-flags button { display: grid; text-align: left; }
        .lts-flags code { background: none; padding: 0; font-size: .7rem; }
        .lts-flags small { color: var(--ink-2); font-size: .78rem; }
        .pg .lts-flags button[aria-pressed="true"], .pg-req .pg-btn[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
        .lts-term { display: grid; gap: 2px; border: 1px solid var(--line); background: var(--surface); padding: 8px; }
        .lts-term code { background: none; padding: 0; font-size: .7rem; overflow-wrap: anywhere; }
        .lts-term .bad { color: var(--pain); font-weight: 700; }
        .lts-term .lie { background: var(--pain-bg); }
        .lts-tasks { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 6px; }
        .lts-tasks li { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); padding: 6px 8px; display: grid; gap: 5px; }
        .lts-tasks li.D { border-left-color: var(--pain); background: var(--pain-bg); }
        .lts-tasks li.Z { opacity: .6; border-left-color: var(--line); }
        .lts-tasks header { display: flex; flex-wrap: wrap; gap: 2px 8px; font-family: var(--f-code); font-size: .7rem; }
        .lts-st { font-weight: 700; }
        .lts-ptr { display: flex; flex-wrap: wrap; gap: 4px; }
        .lts-ptr span { font-family: var(--f-code); font-size: .64rem; border: 1px solid var(--line); padding: 1px 5px; }
        .lts-ptr span.shared { border-color: var(--accent); background: var(--hl); }
        .lts-tasks .pg-btn { padding: 2px 8px; font-size: .78rem; }
      `}</style>
    </PgFrame>
  );
}
