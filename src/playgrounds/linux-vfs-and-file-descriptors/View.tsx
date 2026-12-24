"use client";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { DISK, df, du, init, opens, refs, step, type Guess, type Proc } from "./model";

export default function VfsPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const used = df(st), seen = du(st);
  const procs: Proc[] = st.childAlive ? ["service", "child"] : ["service"];

  return (
    <PgFrame title="One log file, three tables" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="The service has app.log open, and the file holds 8 GB. You run rm app.log. How much space do you get back?"
        options={[{ value: "all", label: "8 GB at once" }, { value: "none", label: "Nothing yet" }, { value: "later", label: "8 GB within a minute" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.held !== null}
        answer="none"
        explain="rm removes a name from a directory. The data belongs to the inode, and the service's open description still points at it. The space comes back when the last pointer goes."
      />

      <div className="pg-actions">
        <PgButton primary disabled={st.name === null} onClick={() => dispatch({ type: "rm" })}>rm app.log</PgButton>
        <PgButton disabled={Object.keys(st.fds.service).length >= 4} onClick={() => dispatch({ type: "open" })}>open(&quot;app.log&quot;)</PgButton>
        <button className="pg-btn" aria-pressed={st.append} onClick={() => dispatch({ type: "append" })}>{st.append ? "✓ " : ""}open with O_APPEND</button>
        {st.childAlive ? <PgButton onClick={() => dispatch({ type: "exit" })}>child exits</PgButton> : <PgButton onClick={() => dispatch({ type: "fork" })}>fork()</PgButton>}
      </div>

      <div className="lvf-tables">
        <div className="pg-card">
          <span className="label">1 · Descriptors, per process</span>
          {procs.map((p) => (
            <div key={p} className="lvf-proc">
              <b>{p}</b>
              {Object.keys(st.fds[p]).length === 0 && <p className="muted">nothing open</p>}
              {Object.entries(st.fds[p]).map(([fd, d]) => (
                <div key={fd} className="lvf-row" role="group" aria-label={`${p} descriptor ${fd}, points at description ${d}`}>
                  <code>fd {fd} → #{d}</code>
                  <span className="pg-actions">
                    <PgButton onClick={() => dispatch({ type: "write", proc: p, fd: +fd })}>write 2 GB</PgButton>
                    <PgButton disabled={Object.keys(st.fds[p]).length >= 4} onClick={() => dispatch({ type: "dup", proc: p, fd: +fd })}>dup</PgButton>
                    <PgButton onClick={() => dispatch({ type: "close", proc: p, fd: +fd })}>close</PgButton>
                    <PgButton title={`: > /proc/PID/fd/${fd}`} onClick={() => dispatch({ type: "truncate", proc: p, fd: +fd })}>empty it</PgButton>
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className="pg-card">
          <span className="label">2 · Open file descriptions</span>
          {Object.values(st.descs).map((d) => (
            <div key={d.id} className="lvf-obj">
              <code><b>#{d.id}</b> → inode {d.inode}</code>
              <code>offset {d.offset} GB{d.append ? " · O_APPEND" : ""}</code>
              <small className={refs(st, d.id) > 1 ? "shared" : ""}>{refs(st, d.id)} descriptor{refs(st, d.id) > 1 ? "s" : ""}</small>
            </div>
          ))}
          {!Object.keys(st.descs).length && <p className="muted">none</p>}
        </div>

        <div className="pg-card">
          <span className="label">3 · Inodes, on disk</span>
          {Object.values(st.inodes).map((n) => (
            <div key={n.id} className={"lvf-obj" + (st.name !== n.id ? " orphan" : "")}>
              <code><b>inode {n.id}</b> {st.name === n.id ? "“app.log”" : "(deleted)"}</code>
              <span className="lvf-cells" role="img" aria-label={`${n.cells.length} GB long, ${n.cells.filter((c) => c !== null).length} GB on disk`}>
                {n.cells.map((c, i) => <i key={i} className={c === null ? "hole" : `w${c % 3}`}>{c ?? ""}</i>)}
              </span>
              <small>{st.name === n.id ? 1 : 0} name, {opens(st, n.id)} open description{opens(st, n.id) === 1 ? "" : "s"}</small>
            </div>
          ))}
          {!Object.keys(st.inodes).length && <p className="muted">none</p>}
          <p className="pg-note">Each cell is 1 GB and shows which description wrote it.</p>
        </div>
      </div>

      <div className="pg-card">
        <div className="lvf-disk" role="img" aria-label={`Disk ${used} of ${DISK} GB used, ${seen} GB reachable by name`}>
          <i style={{ width: `${(100 * seen) / DISK}%` }} /><i className="ghost" style={{ width: `${(100 * (used - seen)) / DISK}%` }} />
        </div>
        <p className="lvf-du">df: {used} of {DISK} GB used · du: {seen} GB in files with a name{used > seen ? ` · ${used - seen} GB in deleted files` : ""}</p>
        <PgLog entries={st.events} reduced={reduced} empty="Make a prediction, then press rm app.log." />
      </div>

      {(st.held !== null || st.overwritten > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your file showed</span>
          <p className="pg-takeaway">
            {st.held !== null && (st.freed
              ? `Your rm freed 0 GB while ${st.held} GB stayed on disk. ${st.closes > 0 ? `It took ${st.closes} close${st.closes > 1 ? "s" : ""} to end that. ` : "Emptying the open file gave the space back. "}`
              : `Your rm freed 0 GB. ${st.held} GB had no name and were still open, which is the gap between df and du. `)}
            {st.overwritten > 0 && `A second open() started at offset 0 and replaced ${st.overwritten} GB of the log. `}
            A descriptor leads to an open description, and that leads to the inode. The path is only used to open it.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Michael Kerrisk: File I/O course slides", href: "https://www.man7.org/training/download/lusp_fileio_slides.pdf" },
        { title: "man7: open(2), open file descriptions", href: "https://man7.org/linux/man-pages/man2/open.2.html" },
      ]} />

      <style>{`
        .pg-btn[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
        .lvf-tables { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
        @media (max-width: 900px) { .lvf-tables { grid-template-columns: minmax(0, 1fr); } }
        .lvf-proc { display: grid; gap: 5px; }
        .lvf-proc > b { font-family: var(--f-code); font-size: .75rem; }
        .lvf-row { border: 1px solid var(--line); background: var(--surface); padding: 5px 7px; display: grid; gap: 4px; }
        .lvf-row .pg-actions { gap: 4px; }
        .lvf-row .pg-btn { padding: 2px 7px; font-size: .76rem; }
        .lvf-row code, .lvf-obj code { background: none; padding: 0; font-size: .72rem; }
        .lvf-obj { border: 1px solid var(--line); border-left: 3px solid var(--accent); background: var(--surface); padding: 5px 7px; display: grid; gap: 3px; }
        .lvf-obj.orphan { border-color: var(--pain); background: var(--pain-bg); }
        .lvf-obj small { font-size: .78rem; color: var(--ink-2); }
        .lvf-obj small.shared { color: var(--accent); font-weight: 700; }
        .lvf-cells { display: flex; flex-wrap: wrap; gap: 1px; min-height: 16px; }
        .lvf-cells i { width: 15px; height: 16px; font: 600 .6rem/16px var(--f-code); text-align: center; border: 1px solid var(--ink-2); background: var(--surface-2); color: var(--ink); box-sizing: border-box; line-height: 14px; }
        .lvf-cells i.w2 { background: var(--hl); }
        .lvf-cells i.w0 { background: var(--good-bg); }
        .lvf-cells i.hole { border-style: dashed; background: transparent; }
        .lvf-disk { display: flex; height: 14px; border: 1px solid var(--line); background: var(--surface); }
        .lvf-disk i { background: var(--accent); transition: width .3s var(--ease); }
        .lvf-disk i.ghost { background: var(--pain); }
        .lvf-du { margin: 0; font-family: var(--f-code); font-size: .72rem; }
        @media (prefers-reduced-motion: reduce) { .lvf-disk i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
