"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LEVELS, TLB_ENTRIES, address, init, pageBytes, split, step, type Layout, type Page } from "./model";

const NAMES: Record<string, string> = {
  "beside-4k-16": "Beside the buffers, 4 KB pages", "beside-4k-8": "Beside the buffers, 8 sessions",
  "together-4k-16": "Headers together, 4 KB pages", "together-4k-8": "Headers together, 8 sessions",
  "beside-2m-16": "Beside the buffers, 2 MB page", "beside-2m-8": "Beside the buffers, 2 MB page, 8 sessions",
  "together-2m-16": "Headers together, 2 MB page", "together-2m-8": "Headers together, 2 MB page, 8 sessions",
};

export default function CountTheWalksPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const l = st.last;
  const shown = l ?? { session: 0, ...split(address(st.layout, 0), st.page), addr: address(st.layout, 0), levelsRead: [] as number[] };
  const base = Math.floor(address(st.layout, 0) / pageBytes(st.page));
  const inTlb = (i: number) => st.tlb.includes(Math.floor(address(st.layout, i) / pageBytes(st.page)));
  const bad = st.results["beside-4k-16"];
  const good = ["together-4k-16", "beside-2m-16", "together-2m-16"].find((k) => st.results[k]);
  const done = Object.keys(st.results);

  return (
    <PgFrame title="Count the walks" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A sweep reads one small header from each of 16 sessions. After the first sweep all 16 headers are in the CPU's cache. How many reads of the second sweep still have to stop and look up a page-table entry?"
        options={[{ value: "0", label: "0, it is all cached" }, { value: "8", label: "8" }, { value: "16", label: "16, every one" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={!!bad}
        answer="16"
        explain={`The cache holds the data, and the TLB holds the translations. These headers are on 16 pages and this TLB remembers ${TLB_ENTRIES}, so each page has been forgotten by the time the sweep returns to it.`}
      />

      <div className="pg-req">
        <span className="label">The session table</span>
        <div className="cvm-row">
          <span className="pg-place">Headers</span>
          <PgChoice<Layout> label="Where the headers sit" value={st.layout} onChange={(v) => dispatch({ type: "layout", value: v })}
            options={[{ value: "beside", label: "Beside their buffer" }, { value: "together", label: "Together" }]} />
        </div>
        <div className="cvm-row">
          <span className="pg-place">Page size</span>
          <PgChoice<Page> label="Page size" value={st.page} onChange={(v) => dispatch({ type: "page", value: v })}
            options={[{ value: "4k", label: "4 KB" }, { value: "2m", label: "2 MB" }]} />
          <span className="pg-place">Sessions</span>
          <PgChoice<"8" | "16"> label="Sessions" value={String(st.sessions) as "8" | "16"} onChange={(v) => dispatch({ type: "sessions", value: v === "8" ? 8 : 16 })}
            options={[{ value: "8", label: "8" }, { value: "16", label: "16" }]} />
        </div>
        <div className="cvm-row">
          <PgButton primary onClick={() => dispatch({ type: "sweep" })}>{st.sweeps === 0 ? "First sweep" : `Sweep again (${st.sweeps} done)`}</PgButton>
          <span className="muted">or press one session to read its header</span>
        </div>
      </div>

      <div className="cvm-sess" role="group" aria-label="Sessions">
        {Array.from({ length: st.sessions }, (_, i) => (
          <button key={i} className={(st.cached.includes(i) ? "cached" : "") + (inTlb(i) ? " tlb" : "") + (l?.session === i ? " now" : "")}
            aria-label={`Read session ${i}. Header ${st.cached.includes(i) ? "in the cache" : "not in the cache"}, translation ${inTlb(i) ? "in the TLB" : "not in the TLB"}.`}
            onClick={() => dispatch({ type: "touch", session: i })}>
            <b>{i}</b><span>{st.cached.includes(i) ? "data" : "·"}</span><span>{inTlb(i) ? "TLB" : "·"}</span>
          </button>
        ))}
      </div>

      <div className="pg-card">
        <span className="label">The address of session {shown.session}</span>
        <code className="cvm-addr">0x{shown.addr.toString(16)}</code>
        <div className="cvm-split">
          {shown.index.map((x, i) => (
            <div key={i} className={shown.levelsRead.includes(i) ? "read" : ""}>
              <span>{LEVELS[i]}</span><b>{x}</b><small>{shown.levelsRead.includes(i) ? "read" : l ? "skipped" : "9 bits"}</small>
            </div>
          ))}
          <div className="off"><span>Offset</span><b>{shown.offset}</b><small>unchanged</small></div>
        </div>
        <p className="muted" aria-live="polite">
          {!l ? "Each number picks one of 512 entries in a table, and the entry leads to the next table. The offset is the place inside the page."
            : l.tlbHit ? `The TLB knows this page, so no table is read. The header comes from ${l.cached ? "the cache" : "memory"}.`
              : `The TLB does not know this page. The CPU reads ${l.levelsRead.length} ${l.levelsRead.length === 1 ? "table entry, because it still knew the upper levels" : "table entries, one per level"}. Only then can it use the header, which comes from ${l.cached ? "the cache" : "memory"}.`}
        </p>
        <div className="cvm-tlb" role="img" aria-label={`TLB: ${st.tlb.length} of ${TLB_ENTRIES} entries used`}>
          <span className="pg-place">TLB</span>
          {Array.from({ length: TLB_ENTRIES }, (_, i) => <i key={i} className={i < st.tlb.length ? "on" : ""}>{i < st.tlb.length ? `p${st.tlb[i] - base}` : ""}</i>)}
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Header reads</dt><dd>{st.tally.reads}</dd></div>
        <div><dt>From memory</dt><dd>{st.tally.fromMemory}</dd></div>
        <div className={st.sweeps > 1 && st.tally.walks > 0 ? "bad" : ""}><dt>Page walks</dt><dd>{st.tally.walks}</dd></div>
        <div><dt>Table reads</dt><dd>{st.tally.tableReads}</dd></div>
      </dl>

      {done.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your later sweeps, with all headers cached</span>
          <ul className="cvm-runs">
            {done.map((k) => <li key={k}><span>{NAMES[k]}</span><code>{st.results[k].walks} walks for {st.results[k].reads} reads</code></li>)}
          </ul>
          <p className="pg-takeaway">
            {bad && good
              ? `The same ${bad.reads} cached headers cost ${bad.walks} walks or ${st.results[good].walks}. Count the pages a loop touches as well as its bytes. Pack what you read together, or make each page bigger.`
              : bad ? "Every byte was in the cache and every read still needed a walk. Now get to 0 walks without removing sessions. There are two ways."
                : "Now sweep twice with 16 sessions beside their buffers and 4 KB pages."}
          </p>
        </div>
      )}
      <p className="muted">Changing a setting starts with an empty cache and TLB.</p>

      <PgSources links={[
        { title: "Unseel's TLB page", href: "https://unseel.com/cs/tlb-cache" },
        { title: "the kernel's notes on huge pages", href: "https://docs.kernel.org/admin-guide/mm/transhuge.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.cvm-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.cvm-sess { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; }
.cvm-sess button { border: 1px solid var(--line); background: var(--surface); padding: 4px 0; display: grid; justify-items: center; font-family: var(--f-code); font-size: .62rem; line-height: 1.35; min-width: 0; color: var(--ink-2); }
.cvm-sess b { font-size: .8rem; color: var(--ink); }
.cvm-sess .cached { background: var(--good-bg); }
.cvm-sess .tlb { border-color: var(--accent); box-shadow: inset 0 -3px 0 var(--accent); }
.cvm-sess .now { outline: 2px solid var(--ink); outline-offset: -2px; }
.cvm-addr { font-size: .85rem; justify-self: start; }
.cvm-split { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 3px; }
.cvm-split div { border: 1px solid var(--line); background: var(--surface); padding: 4px 2px; display: grid; justify-items: center; min-width: 0; }
.cvm-split span, .cvm-split small { font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); }
.cvm-split b { font-family: var(--f-code); font-size: .85rem; }
.cvm-split .read { background: var(--pain-bg); border-color: var(--pain); }
.cvm-split .off { border-style: dashed; }
.cvm-tlb { display: grid; grid-template-columns: 2.5em repeat(8, minmax(0, 1fr)); gap: 3px; align-items: center; }
.cvm-tlb i { height: 22px; border: 1px dashed var(--line); display: grid; place-items: center; font-style: normal; font-family: var(--f-code); font-size: .62rem; min-width: 0; overflow: hidden; }
.cvm-tlb .on { background: var(--hl); border-style: solid; }
.cvm-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; width: 100%; }
.cvm-runs li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; font-size: .92rem; }
`;
