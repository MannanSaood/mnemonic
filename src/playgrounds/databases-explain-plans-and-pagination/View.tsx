"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { EVENTS, LAST_PAGE, LIMIT, init, plan, repeated, rowsRead, skipped, step, summary, walk, type Guess, type Method } from "./model";

const TITLE: Record<Method, string> = { offset: "OFFSET", keyset: "Keyset" };
const fmt = (x: number) => x.toLocaleString("en-US");

export default function PlansAndPagination() {
  const { state: s, dispatch } = useModel(step, init);
  const [typed, setTyped] = useState("1000");
  const line = summary(s);

  return (
    <PgFrame title="Page through a million events" onReset={() => { setTyped("1000"); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Page 1 shows the 50 newest events, and an index lets the database read exactly 50 rows for it. How many rows does it read for page 1,000 with LIMIT 50 OFFSET 49950?"
        options={[
          { value: "page", label: "50" },
          { value: "thousand", label: "50,000" },
          { value: "all", label: "All 1,000,000" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="thousand"
        explain="An index knows its order but not its positions. To skip 49,950 rows, the database reads them in order and throws them away." />

      <div className="pg-req">
        <span className="label">Go to a page</span>
        <form className="pg-actions" onSubmit={(e) => { e.preventDefault(); dispatch({ type: "go", page: Number(typed) }); }}>
          <label className="epp-num">Page <input type="number" min={1} max={LAST_PAGE} value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
          <button className="pg-btn primary" type="submit">Go</button>
          {[1, 10, 1000, 20000].map((p) => <PgButton key={p} onClick={() => { setTyped(String(p)); dispatch({ type: "go", page: p }); }}>{fmt(p)}</PgButton>)}
        </form>
        <div className="epp-knob">
          <span className="pg-place">Index on account_id, created_at, id</span>
          <PgChoice label="Index on account, time and id" value={s.index ? "on" : "off"} onChange={(v) => dispatch({ type: "index", on: v === "on" })}
            options={[{ value: "on", label: "Yes" }, { value: "off", label: "No" }]} />
        </div>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "arrive" })} disabled={s.page >= LAST_PAGE}>10 new events arrive, then next page</PgButton></div>
      </div>

      <div className="pg-sides" aria-live="polite">
        {(["offset", "keyset"] as Method[]).map((m) => {
          const read = rowsRead(m, s.page, s.index);
          const twice = repeated(m, s.page, s.arrived);
          const start = (100 * skipped(s.page)) / EVENTS;
          const from = m === "offset" || !s.index ? 0 : start;
          const width = !s.index ? 100 : m === "offset" ? start : 0;
          return (
            <section key={m} className="pg-side" aria-label={`${TITLE[m]}, page ${s.page}`}>
              <header><h4>{TITLE[m]}</h4><span className={"pg-status" + (read === LIMIT ? " done" : "")}>page {fmt(s.page)}</span></header>
              <code className="epp-sql">{m === "offset" ? `LIMIT 50 OFFSET ${skipped(s.page)}` : s.page === 1 ? "LIMIT 50" : "WHERE (created_at, id) < (last row) LIMIT 50"}</code>
              <div className="epp-strip" role="img" aria-label={`${fmt(read)} of 1,000,000 rows read, 50 returned`}>
                <i className="waste" style={{ left: `${from}%`, width: `${width}%` }} />
                <i className="hit" style={{ left: `min(${start}%, calc(100% - 4px))` }} />
              </div>
              <p className="epp-count"><b>{fmt(read)}</b> rows read, 50 returned</p>
              <ol className="epp-plan" aria-label={`${TITLE[m]} plan`}>
                {plan(m, s.page, s.index).map((node, depth) => (
                  <li key={node.id} style={{ marginLeft: `${depth * 12}px` }}>
                    <button aria-expanded={s.open === node.id} onClick={() => dispatch({ type: "open", node: node.id })}>
                      <span>{depth > 0 ? "-> " : ""}{node.title}</span><small>(actual rows={node.rows})</small>
                    </button>
                    {s.open === node.id && <p>{node.detail}</p>}
                  </li>
                ))}
              </ol>
              {s.arrived > 0 && <p className={"epp-dup" + (twice ? " bad" : "")}>{twice ? `The first ${twice} rows were on the page before. The new events pushed them down.` : "No row repeated. It continues after the last row seen."}</p>}
            </section>
          );
        })}
      </div>
      <p className="pg-note">Press a plan line to see what it does. Walking from page 1 to page {fmt(s.page)} reads {fmt(walk("offset", s.page, s.index))} rows with OFFSET and {fmt(walk("keyset", s.page, s.index))} with keyset. A keyset query cannot jump: it needs the last row of the page before.</p>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your pages cost</span>
          <p>{line}</p>
          <p className="pg-takeaway">Do not tell the database how many rows to skip. Tell it where you stopped, and give it an index in that order.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Markus Winand's No Offset", href: "https://use-the-index-luke.com/no-offset" },
        { title: "PostgreSQL's guide to EXPLAIN", href: "https://www.postgresql.org/docs/current/using-explain.html" },
      ]} />

      <style>{`
        .epp-num { display: inline-flex; align-items: center; gap: 6px; font-size: .88rem; }
        .epp-num input { width: 6.5em; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 6px; font-family: var(--f-code); }
        .epp-knob { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
        .epp-sql { font-size: .72rem; overflow-wrap: anywhere; }
        .epp-strip { position: relative; height: 22px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
        .epp-strip i { position: absolute; top: 0; bottom: 0; transition: left .3s var(--ease), width .3s var(--ease); }
        .epp-strip .waste { background: var(--pain); opacity: .45; }
        .epp-strip .hit { width: 4px; background: var(--good); }
        .epp-count { margin: 0; font-size: .95rem; }
        .epp-count b { font-family: var(--f-code); }
        .epp-plan { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 4px; }
        .epp-plan button { width: 100%; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 8px; font-family: var(--f-code); font-size: .74rem; }
        .epp-plan button[aria-expanded="true"] { border-color: var(--accent); }
        .epp-plan small { color: var(--ink-2); }
        .epp-plan p { margin: 4px 0 0; font-size: .88rem; overflow-wrap: anywhere; }
        .epp-dup { margin: 0; border-left: 3px solid var(--good); padding-left: 8px; font-size: .92rem; }
        .epp-dup.bad { border-left-color: var(--pain); }
        @media (prefers-reduced-motion: reduce) { .epp-strip i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
