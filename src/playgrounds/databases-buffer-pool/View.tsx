"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { APP, SIDES, TABLE, appInMemory, init, scanInMemory, step, summary, type Guess, type Side, type Traffic } from "./model";

const TITLE: Record<Side, string> = { index: "Through the index", seq: "Sequential scan" };
const SQL: Record<Side, string> = { index: "WHERE id > $1 ORDER BY id LIMIT 10000", seq: "COPY (SELECT ... FROM events) TO STDOUT" };

export default function BufferPool() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s), done = s.scanned >= TABLE;

  return (
    <PgFrame title="Run an export through the buffer pool" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question={`All ${APP} pages that customer queries need are in memory. An export now reads another table of ${TABLE} pages, batch by batch through its index. How many customer pages are left in memory at the end?`}
        options={[
          { value: "all", label: `All ${APP}, it is another table` },
          { value: "few", label: "Fewer than half" },
          { value: "none", label: "None" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="few"
        explain="All tables share one pool. Every page the export reads needs a buffer, and a page that customers did not use for a while loses its place. The busiest pages keep theirs." />

      <div className="pg-req">
        <span className="label">The export · {s.scanned} of {TABLE} pages read</span>
        <div className="pg-actions">
          <PgButton primary disabled={done} onClick={() => dispatch({ type: "read", pages: 20 })}>Read 20 pages</PgButton>
          <PgButton disabled={done} onClick={() => dispatch({ type: "read", pages: TABLE })}>Run to the end</PgButton>
          <PgButton disabled={s.scanned === 0} onClick={() => dispatch({ type: "again" })}>Start again</PgButton>
        </div>
        {s.revealed && (
          <div className="dbp-knobs">
            <span className="pg-place">Customers</span>
            <PgChoice<Traffic> label="Customer traffic" value={s.traffic} onChange={(traffic) => dispatch({ type: "traffic", traffic })}
              options={[{ value: "quiet", label: "Quiet, at night" }, { value: "busy", label: "8 times busier" }]} />
            <span className="pg-place">Memory</span>
            <PgChoice label="Buffers in the pool" value={String(s.buffers) as "32" | "64"} onChange={(v) => dispatch({ type: "buffers", buffers: v === "32" ? 32 : 64 })}
              options={[{ value: "32", label: "32 buffers" }, { value: "64", label: "64 buffers" }]} />
          </div>
        )}
      </div>

      <div className="pg-sides">
        {SIDES.map((side) => {
          const p = s.pools[side], app = appInMemory(p);
          return (
            <section key={side} className="pg-side" aria-label={TITLE[side]}>
              <header><h4>{TITLE[side]}</h4><span className={"pg-status" + (app === APP ? " done" : "")}>{app} of {APP} kept</span></header>
              <code className="dbp-sql">{SQL[side]}</code>
              <div className="dbp-pool" role="img" aria-label={`${app} customer pages, ${scanInMemory(p)} export pages, ${p.frames.length} buffers`}>
                {p.frames.map((f, i) => (
                  <i key={i} className={(f ? (f.app ? "app" : "scan") : "") + (i === p.hand ? " hand" : "")}>{f ? f.use : ""}</i>
                ))}
              </div>
              <p className="dbp-count"><b>{p.misses}</b> of {p.uses} customer reads had to wait for the disk</p>
            </section>
          );
        })}
      </div>
      <p className="dbp-key"><i className="app" /> customer page <i className="scan" /> export page <i className="hand" /> clock hand. The number is the use count. The hand lowers each count it passes and takes the first page at 0.</p>

      <div aria-live="polite">
        {line && (
          <div className="pg-result">
            <span className="label">What your export did to customers</span>
            <p>{line}</p>
            <p className="pg-takeaway">Tell the database that you want the whole table. Then it knows each page is needed once, and keeps the scan in a small corner of memory.</p>
          </div>
        )}
      </div>

      <PgSources links={[
        { title: "boringSQL's shared buffers visualizer", href: "https://boringsql.com/visualizers/shared-buffers/" },
        { title: "PostgreSQL's buffer manager notes", href: "https://github.com/postgres/postgres/blob/master/src/backend/storage/buffer/README" },
      ]} />

      <style>{`
        .dbp-knobs { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; }
        .dbp-sql { font-size: .7rem; overflow-wrap: anywhere; }
        .dbp-pool { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 3px; }
        .dbp-pool i, .dbp-key i { font-style: normal; border: 1px solid var(--line); background: var(--surface); transition: background .2s; }
        .dbp-pool i { height: 24px; display: grid; place-items: center; font-family: var(--f-code); font-size: .68rem; color: var(--ink); }
        .dbp-pool .app, .dbp-key .app { background: var(--good-bg); border-color: var(--good); }
        .dbp-pool .scan, .dbp-key .scan { background: var(--pain-bg); border-color: var(--pain); border-style: dashed; }
        .dbp-pool .hand, .dbp-key .hand { outline: 2px solid var(--accent); outline-offset: 0; }
        .dbp-count { margin: 0; font-size: .95rem; }
        .dbp-count b { font-family: var(--f-code); }
        .dbp-key { margin: 0; font-size: .86rem; color: var(--ink-2); }
        .dbp-key i { display: inline-block; width: 12px; height: 12px; margin-left: 6px; vertical-align: -1px; }
        @media (prefers-reduced-motion: reduce) { .dbp-pool i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
