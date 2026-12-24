"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { CUSTOMERS, LIMIT, WORKERS, callsWithRead, fileSays, init, most, replay, sees, step, type Guess, type Mode, type Pte } from "./model";

const KIND: Record<Pte["kind"], string> = { ro: "file's page", rw: "file's page", copy: "own copy" };

export default function MmapPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const w = replay(st.moves, st.mode);
  const other: Mode = st.mode === "private" ? "shared" : "private";
  const o = replay(st.moves, other);
  const total = w.allowed.reduce((a, b) => a + b, 0);
  const top = CUSTOMERS[w.allowed.indexOf(most(w))];

  return (
    <PgFrame title="One file, two workers" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question={`acme's plan allows ${LIMIT} requests. Two workers map the quota file with MAP_PRIVATE, and each gets 5 requests from acme. How many get through?`}
        options={[{ value: "5", label: "5" }, { value: "10", label: "All 10" }, { value: "0", label: "None" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="10"
        explain="With MAP_PRIVATE, a worker's first write to a page gives it a copy of its own. Both workers count to 5, and the file still says 0. Switch to MAP_SHARED to replay the same requests on one page."
      />

      <div className="pg-card">
        <span className="label">How the workers map the file</span>
        <PgChoice<Mode> label="Kind of mapping" value={st.mode} options={[{ value: "private", label: "MAP_PRIVATE" }, { value: "shared", label: "MAP_SHARED" }]} onChange={(value) => dispatch({ type: "mode", value })} />
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "burst" })}>Send acme&apos;s 10 requests</PgButton>
          <PgButton onClick={() => dispatch({ type: "writeback" })}>Kernel writes to disk</PgButton>
          <PgButton disabled={w.filePages === 1} onClick={() => dispatch({ type: "truncate" })}>Cut the file to 1 page</PgButton>
        </div>
      </div>

      <div className="lmm-grid">
        {w.workers.map((x, i) => (
          <div key={i} className={"pg-card" + (x.dead ? " lmm-dead" : "")}>
            <div className="lmm-head">
              <span className="label">Worker {WORKERS[i]}{x.dead ? " · killed" : ""}</span>
              <PgButton onClick={() => dispatch({ type: "restart", worker: i })}>{x.dead ? "start again" : "restart"}</PgButton>
            </div>
            {CUSTOMERS.map((c, p) => {
              const pte = x.ptes[p], n = sees(w, i, p);
              return (
                <button key={c} className={"lmm-page" + (pte?.kind === "copy" ? " copy" : pte ? " file" : "")} disabled={x.dead} onClick={() => dispatch({ type: "request", worker: i, page: p })} aria-label={`One request from ${c} to worker ${WORKERS[i]}`}>
                  <span>{c}</span><b>{n === null ? "–" : `${n} of ${LIMIT}`}</b><i>{pte ? KIND[pte.kind] : "not touched"}</i>
                </button>
              );
            })}
          </div>
        ))}
        <div className="pg-card">
          <div className="lmm-head"><span className="label">The file, in the page cache</span></div>
          {CUSTOMERS.map((c, p) => (
            <div key={c} className={"lmm-page" + (p >= w.filePages ? " gone" : w.pages[p].cached ? " file" : "")}>
              <span>{c}</span><b>{p >= w.filePages ? "gone" : `${fileSays(w, p)} of ${LIMIT}`}</b>
              <i>{p >= w.filePages ? "past the end" : !w.pages[p].cached ? "on disk only" : w.pages[p].dirty ? `disk still has ${w.pages[p].disk}` : "same on disk"}</i>
            </div>
          ))}
        </div>
      </div>
      <p className="pg-note">Click a customer in a worker to send that worker one request. Teal is the file&apos;s own page, red is a private copy.</p>

      <dl className="pg-stats">
        <div><dt>System calls (mmap)</dt><dd>{w.mmapCalls}</dd></div>
        <div><dt>Minor faults</dt><dd>{w.minor}</dd></div>
        <div><dt>Major faults</dt><dd>{w.major}</dd></div>
        <div className={w.copies ? "bad" : ""}><dt>Pages copied</dt><dd>{w.copies}</dd></div>
      </dl>

      <PgLog entries={w.entries} reduced={reduced} empty="Make a prediction, then send acme's 10 requests." />

      {total > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your traffic did</span>
          <p className="pg-takeaway">
            {top} got {most(w)} requests through on a plan of {LIMIT}{st.seen.includes(other) ? `, and ${most(o)} with MAP_${other.toUpperCase()}` : ""}. {st.mode === "private" ? "Each worker wrote to its own copies, so there was no common count." : "Both workers wrote to the file's own pages, so there was one count."} The requests took {w.minor + w.major} page faults and {w.mmapCalls} mmap calls. With pread and pwrite they would have taken {callsWithRead(w)} system calls.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "man7: mmap(2)", href: "https://man7.org/linux/man-pages/man2/mmap.2.html" },
        { title: "University of Virginia: virtual memory slides", href: "https://www.cs.virginia.edu/~cr4bd/4414/F2019/slides/20191024--slides-1up.pdf" },
      ]} />

      <style>{`
        .lmm-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
        .lmm-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 28px; }
        .lmm-head .pg-btn { padding: 2px 8px; font-size: .76rem; }
        .lmm-page { border: 1px solid var(--line); border-left-width: 4px; background: var(--surface); padding: 6px 8px; display: grid; grid-template-columns: 1fr auto; gap: 0 8px; text-align: left; font-family: var(--f-code); font-size: .76rem; }
        button.lmm-page:not(:disabled):hover { border-color: var(--accent); }
        .lmm-page i { grid-column: 1 / -1; font-style: normal; font-size: .68rem; color: var(--ink-2); }
        .lmm-page.file { border-left-color: var(--accent); background: var(--hl); }
        .lmm-page.copy { border-left-color: var(--pain); background: var(--pain-bg); }
        .lmm-page.gone, .lmm-dead .lmm-page { opacity: .55; }
        .lmm-dead { border-color: var(--pain); }
      `}</style>
    </PgFrame>
  );
}
