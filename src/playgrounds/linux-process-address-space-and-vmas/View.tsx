"use client";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { CRASHES, LIMIT_KB, MAX_BUFFERS, RAM_KB, ROLE, find, fmt, has, hex, init, rss, rssAnon, sizeKB, step, vsz, type Guess } from "./model";

export default function AddressSpacePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const mapped = has(st, "archive");
  const crash = CRASHES.find((c) => c.id === st.crash) ?? null;
  const picking = crash !== null && st.answer === null;
  const v = vsz(st), r = rss(st), anon = rssAnon(st);
  const buf = st.regions.find((x) => x.id === "buffers");
  const pct = (kb: number) => `${Math.min(100, (100 * kb) / RAM_KB)}%`;

  return (
    <PgFrame title="Read /proc/PID/maps" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="The machine has 8 GB of RAM. The service maps a 40 GB price file. What happens to its memory use?"
        options={[{ value: "refused", label: "The call fails" }, { value: "full", label: "RAM fills up" }, { value: "none", label: "Almost nothing" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={mapped}
        answer="none"
        explain="The kernel wrote down one more region. Pages arrive when the program touches them, one at a time."
      />

      <div className="pg-actions">
        <PgButton primary disabled={mapped} onClick={() => dispatch({ type: "map" })}>Map the 40 GB file</PgButton>
        <PgButton disabled={!mapped} onClick={() => dispatch({ type: "lookup" })}>1,000 lookups</PgButton>
        <PgButton disabled={st.buffers >= MAX_BUFFERS} onClick={() => dispatch({ type: "reserve" })}>malloc(1 GB)</PgButton>
        <PgButton disabled={!buf || buf.touched >= sizeKB(buf)} onClick={() => dispatch({ type: "fill" })}>Write to 1 GB of it</PgButton>
      </div>

      <dl className="lpa-meters">
        <div><dt>VSZ, size of all rows</dt><dd>{fmt(v)}</dd><span className="lpa-bar" aria-hidden="true"><i className="v" style={{ width: pct(v) }} /></span></div>
        <div><dt>RSS, pages in RAM</dt><dd>{fmt(r)}</dd><span className="lpa-bar" aria-hidden="true"><i style={{ width: pct(r) }} /></span></div>
      </dl>
      <p className="pg-note">Both bars end at the machine&apos;s 8 GB. A guard that restarts the service above 4 GB would {v > LIMIT_KB ? <b className="lpa-bad">restart it now</b> : <b>stay quiet</b>} if it reads VSZ, and {anon > LIMIT_KB ? <b className="lpa-bad">restart it now</b> : <b>stay quiet</b>} if it reads the service&apos;s own memory, RssAnon ({fmt(anon)}).</p>

      <div className="pg-card">
        <span className="label">Explain a crash address</span>
        <div className="pg-actions">
          {CRASHES.map((c) => (
            <button key={c.id} className="pg-btn" aria-pressed={st.crash === c.id} onClick={() => dispatch({ type: "crash", id: c.id })}>{st.solved.includes(c.id) ? "✓ " : ""}{c.label}</button>
          ))}
        </div>
        {crash
          ? <p className="lpa-q" aria-live="polite">SIGSEGV on a <b>{crash.access}</b> at <code>{hex(crash.addr)}</code>. {picking ? "Which row of the list holds that address?" : ""}</p>
          : <p className="muted">Pick a crash, then find its address in the list.</p>}
        {crash && st.answer && (
          <p className={"lpa-verdict" + (st.answer.right ? " right" : "")} aria-live="polite">
            <b>{st.answer.right ? "Yes. " : crash.row ? "It is in the highlighted row. " : "No row holds it. "}</b>{crash.why} The kernel reports <code>{crash.code}</code>.
          </p>
        )}
      </div>

      <div className="pg-card">
        <span className="label">/proc/812/maps, low addresses first</span>
        <div className="lpa-rows">
          {st.regions.map((x) => {
            const hit = crash && st.answer && find(st, crash.addr)?.id === x.id;
            const body = (
              <>
                <code className="a">{hex(x.start)}-{hex(x.end)}</code>
                <code className="p">{x.perms}</code>
                <span className="n">{x.path || "(no file)"}{st.answer ? <small> · {ROLE[x.id]}</small> : null}</span>
                <span className="s">{fmt(sizeKB(x))} · {fmt(x.touched)} in RAM</span>
              </>
            );
            return picking
              ? <button key={x.id} className="lpa-row" onClick={() => dispatch({ type: "pick", row: x.id })}>{body}</button>
              : <div key={x.id} className={"lpa-row" + (hit ? " hit" : "")}>{body}</div>;
          })}
          {picking && <button className="lpa-row none" onClick={() => dispatch({ type: "pick", row: null })}>No row holds this address</button>}
        </div>
      </div>

      <PgLog entries={st.events} reduced={reduced} empty="Make a prediction, then map the file." />

      {(mapped || st.solved.length > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your process showed</span>
          <p className="pg-takeaway">
            Your process has {fmt(v)} of addresses and {fmt(r)} in RAM{st.lookups > 0 ? `, after ${st.lookups.toLocaleString("en")} lookups in a 40 GB file` : ""}. VSZ adds up promises, and only touched pages cost memory.
            {st.solved.length > 0 && ` You explained ${st.solved.length} of ${CRASHES.length} crashes with two questions: does a row hold the address, and does the row allow the access?`}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "procmap, an address space visualizer", href: "https://github.com/kaiwan/procmap" },
        { title: "man7: proc_pid_maps(5)", href: "https://man7.org/linux/man-pages/man5/proc_pid_maps.5.html" },
      ]} />

      <style>{`
        .pg-btn[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
        .lpa-meters { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin: 0; }
        .lpa-meters div { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 4px; }
        .lpa-meters dt { font-size: .82rem; color: var(--ink-2); }
        .lpa-meters dd { margin: 0; font: 600 1.15rem var(--f-code); }
        .lpa-bar { height: 10px; border: 1px solid var(--line); background: var(--surface); display: block; }
        .lpa-bar i { display: block; height: 100%; background: var(--accent); transition: width .3s var(--ease); }
        .lpa-bar i.v { background: repeating-linear-gradient(45deg, var(--accent) 0 2px, transparent 2px 6px); }
        .lpa-bad { color: var(--pain); }
        .lpa-q, .lpa-verdict { margin: 0; }
        .lpa-verdict { border-left: 3px solid var(--pain); padding-left: 9px; }
        .lpa-verdict.right { border-left-color: var(--good); }
        .lpa-rows { display: grid; gap: 3px; }
        .lpa-row { display: grid; grid-template-columns: 13.5em 3.2em minmax(0, 1fr) auto; gap: 2px 10px; align-items: baseline; text-align: left; width: 100%; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 5px 8px; font-size: .8rem; }
        .lpa-row code { background: none; padding: 0; font-size: .74rem; }
        .lpa-row .a { white-space: nowrap; }
        .lpa-row .n { overflow-wrap: anywhere; }
        .lpa-row .s { color: var(--ink-2); }
        button.lpa-row { cursor: pointer; border-color: var(--accent); }
        button.lpa-row:hover { background: var(--hl); }
        .lpa-row.none { display: block; border-style: dashed; }
        .lpa-row.hit { border-color: var(--pain); background: var(--pain-bg); }
        @media (max-width: 760px) { .lpa-row { grid-template-columns: minmax(0, 1fr) auto; } }
        @media (prefers-reduced-motion: reduce) { .lpa-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
