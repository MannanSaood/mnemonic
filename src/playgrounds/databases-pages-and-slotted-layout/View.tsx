"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GROW, NEW_ROW, PAGE, PAGE_NO, found, init, layout, readByOffset, readBySlot, step, summary, type Guess } from "./model";

const n = (x: number) => x.toLocaleString("en-US");
const pct = (x: number) => `${(x / PAGE) * 100}%`;

export default function PagesAndSlottedLayout() {
  const { state: s, dispatch } = useModel(step, init);
  const l = layout(s);
  const f = found(s);
  const line = summary(s);
  const picked = s.slots.some((r) => r?.job === s.selected);

  return (
    <PgFrame title={`Page ${PAGE_NO} of the jobs table`} onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="You delete a row, then compact the page so the free space is in one piece. The other rows move. Which index pointers still find their row?"
        options={[
          { value: "both", label: "Byte offsets and slot numbers" },
          { value: "slot", label: "Only slot numbers" },
          { value: "none", label: "Neither, rebuild the index" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={!!s.first} answer="slot"
        explain={s.first ? `${s.first.moved} rows moved. All ${s.first.slotOk} slot pointers still work, and ${s.first.offsetOk} of ${s.first.total} byte offsets do. The page updated its own slots, so nothing outside it had to change.` : ""} />

      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "delete" })} disabled={!picked}>Delete {picked ? `job ${s.selected}` : "row"}</PgButton>
        <PgButton onClick={() => dispatch({ type: "update" })} disabled={!picked}>Update {picked ? `job ${s.selected}` : "row"} (+{GROW} B)</PgButton>
        <PgButton onClick={() => dispatch({ type: "insert" })}>Insert {n(NEW_ROW)} B row</PgButton>
        <PgButton primary onClick={() => dispatch({ type: "compact" })}>Compact page</PgButton>
      </div>
      <p className={"psl-msg" + (s.msg.ok ? "" : " bad")} aria-live="polite">{s.msg.text}</p>

      <div className="pg-sides">
        <section className="pg-side" aria-label="The page">
          <header><h4>The page</h4><span className="muted psl-small">{n(PAGE)} bytes</span></header>
          <div className="psl-slots" role="group" aria-label="Slot array">
            {s.slots.map((r, i) => (
              <button key={i} className={r ? (r.job === s.selected ? "on" : "") : "empty"} disabled={!r}
                onClick={() => r && dispatch({ type: "select", job: r.job })} aria-label={r ? `Slot ${i + 1}: job ${r.job} at offset ${r.off}` : `Slot ${i + 1}: empty`}>
                <b>{i + 1}</b><small>{r ? r.off : "empty"}</small>
              </button>
            ))}
          </div>
          <p className="muted psl-small">Slot array: slot number, then where its row starts. Drawn larger than its {4 * s.slots.length} bytes.</p>
          <div className="psl-page">
            <div className="psl-gap" style={{ top: pct(l.lower), height: pct(l.gap) }}>{l.gap >= 350 && `gap ${n(l.gap)}`}</div>
            {l.holes.map((h) => <div key={h.off} className="psl-hole" style={{ top: pct(h.off), height: pct(h.len) }}>{h.len >= 350 && `hole ${n(h.len)}`}</div>)}
            {s.slots.map((r) => r && (
              <button key={r.job} className={"psl-row" + (r.job === s.selected ? " on" : "")} style={{ top: pct(r.off), height: pct(r.len) }}
                aria-pressed={r.job === s.selected} onClick={() => dispatch({ type: "select", job: r.job })}>
                job {r.job} · {n(r.len)} B
              </button>
            ))}
          </div>
        </section>

        <section className="pg-side" aria-label="The index">
          <header><h4>The index</h4><span className="muted psl-small">{f.total} entries</span></header>
          <table className="psl-ix">
            <thead><tr><th>Job</th><th>By slot</th><th>By byte offset</th></tr></thead>
            <tbody>
              {s.index.map((e) => {
                const o = readByOffset(s, e);
                const ok = readBySlot(s, e) === "ok";
                return (
                  <tr key={e.job} className={e.job === s.selected ? "on" : ""}>
                    <td>{e.job}</td>
                    <td className={ok ? "ok" : "bad"}>({PAGE_NO}, {e.slot + 1})<small>{ok ? "found" : "wrong row"}</small></td>
                    <td className={o.read === "ok" ? "ok" : "bad"}>({PAGE_NO}, {e.off})<small>{o.note}</small></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted psl-small">Both columns were written once, when the row was inserted. Real databases store the first kind.</p>
        </section>
      </div>

      <dl className="pg-stats">
        <div><dt>Free in total</dt><dd>{n(l.free)} B</dd></div>
        <div><dt>In the gap</dt><dd>{n(l.gap)} B</dd></div>
        <div className={l.holeBytes ? "bad" : ""}><dt>In holes</dt><dd>{n(l.holeBytes)} B</dd></div>
        <div className={s.refused ? "bad" : ""}><dt>Writes refused</dt><dd>{s.refused}</dd></div>
      </dl>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your page</span>
          <p>{line}</p>
          <p className="pg-takeaway">A row pointer names a page and a slot, and the slot holds the offset. That one extra step lets the page rearrange its rows without telling anyone.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Inside the 8KB Page", href: "https://boringsql.com/visualizers/8kb-page/" },
        { title: "PostgreSQL's page layout chapter", href: "https://www.postgresql.org/docs/current/storage-page-layout.html" },
      ]} />

      <style>{`
        .psl-msg { margin: 0; border-left: 3px solid var(--good); padding: 4px 10px; background: var(--bg); font-size: .95rem; }
        .psl-msg.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .psl-small { margin: 0; font-size: .78rem; }
        .psl-slots { display: flex; flex-wrap: wrap; gap: 3px; }
        .psl-slots button { display: grid; justify-items: center; min-width: 38px; border: 1px solid var(--accent); background: var(--surface); padding: 1px 4px; font-family: var(--f-code); font-size: .72rem; }
        .psl-slots small { font-size: .6rem; color: var(--ink-2); }
        .psl-slots button.empty { border-style: dashed; border-color: var(--line); }
        .psl-slots button.on { background: var(--accent); color: var(--accent-ink); }
        .psl-slots button.on small { color: inherit; }
        .psl-page { position: relative; height: 420px; border: 1px solid var(--ink-2); background: var(--surface); overflow: hidden; }
        .psl-page > * { position: absolute; left: 0; right: 0; display: grid; place-items: center; font-family: var(--f-code); font-size: .7rem; line-height: 1.1; padding: 0; min-height: 0; }
        .psl-row { border: 1px solid var(--accent); background: var(--bg); transition: top .35s var(--ease), height .35s var(--ease); }
        .psl-row.on { background: var(--accent); color: var(--accent-ink); }
        .psl-gap { color: var(--good); background: var(--good-bg); }
        .psl-hole { color: var(--pain); background: var(--pain-bg); border: 1px dashed var(--pain); }
        .psl-ix { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .72rem; }
        .psl-ix th, .psl-ix td { text-align: left; padding: 3px 5px; border-bottom: 1px solid var(--line); font-weight: 400; }
        .psl-ix th { font-size: .6rem; text-transform: uppercase; color: var(--ink-2); }
        .psl-ix small { display: block; font-size: .62rem; }
        .psl-ix td.ok small { color: var(--good); }
        .psl-ix td.bad { color: var(--pain); }
        .psl-ix tr.on td:first-child { background: var(--accent); color: var(--accent-ink); }
        @media (prefers-reduced-motion: reduce) { .psl-row { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
