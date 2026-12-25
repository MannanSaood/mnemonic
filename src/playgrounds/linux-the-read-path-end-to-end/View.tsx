"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KEEP, LAYERS, RECORDS, init, step, time, type Device, type Layer, type Part, type State } from "./model";

const num = (n: number) => n.toLocaleString("en-US");
const NAME: Record<Layer, string> = { buffer: "the program's buffer", cache: "the page cache", device: "the device" };
/** Bar height for a read, on a log scale from 0.01 µs to 10 ms. */
const tall = (us: number) => Math.min(100, Math.max(6, ((Math.log10(us) + 2) / 6) * 100));

export default function ReadPathPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { setup: x } = st, done = st.at === RECORDS, last = st.recent[st.recent.length - 1];
  const first = st.runs[0], run = st.runs[st.runs.length - 1];
  const rows: { id: Layer; title: string; sub: string; part?: Part; on: boolean }[] = [
    { id: "buffer", title: "Buffer in the program", sub: "8 KiB, no system call", part: "buffer", on: x.buffer },
    { id: "cache", title: "Page cache", sub: "in the kernel, 4 KiB pages", part: "cache", on: x.cache },
    { id: "device", title: "Device", sub: x.device === "nvme" ? "local NVMe, 80 µs and up" : "network volume, 1 ms and up", on: true },
  ];

  return (
    <PgFrame title="Who answers this read?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<NonNullable<State["guess"]>>
        question="A program reads 8,192 small records from a 1 MiB file, one read per record. Nobody has touched the file since boot. How often is the disk asked?"
        options={[{ value: "each", label: "8,192 times" }, { value: "page", label: "256, once per page" }, { value: "few", label: "About 10 times" }]}
        value={st.guess}
        onChange={(value) => dispatch({ type: "guess", value })}
        revealed={!!first}
        answer="few"
        explain="The buffer answers most reads. The page cache answers most of what is left. Readahead turns the few misses into batches, so the disk sees 11 requests. Each layer keeps work away from the next one."
      />
      <p className="pg-rule"><b>Read the file, and see which layer answers.</b> Then switch a layer off and read it again.</p>

      <ol className="lrp-stack">
        {rows.map((r) => {
          const hot = last?.layer === r.id;
          return (
            <li key={r.id} className={(r.on ? "" : "gone") + (hot ? " hot" : "")}>
              <div className="lrp-name"><b>{r.title}</b><small>{r.on ? r.sub : r.id === "cache" ? "skipped, as with O_DIRECT" : "off, every read is a system call"}</small></div>
              <dl><div><dt>Asked</dt><dd>{r.on ? num(st.asked[r.id]) : "–"}</dd></div><div><dt>Answered</dt><dd>{r.on ? num(st.answered[r.id]) : "–"}</dd></div></dl>
              <div className="lrp-ctl">
                {r.part && <button className="pg-btn" aria-pressed={r.on} aria-label={`${r.title}: ${r.on ? "on" : "off"}`} onClick={() => dispatch({ type: "toggle", part: r.part! })}>{r.on ? "On" : "Off"}</button>}
                {r.id === "cache" && <button className="pg-btn" disabled={!x.cache} aria-pressed={x.ahead && x.cache} aria-label={`Readahead: ${x.ahead && x.cache ? "on" : "off"}`} onClick={() => dispatch({ type: "toggle", part: "ahead" })}>Readahead {x.ahead && x.cache ? "on" : "off"}</button>}
                {r.id === "device" && <PgChoice<Device> label="Device" value={x.device} onChange={(value) => dispatch({ type: "device", value })} options={[{ value: "nvme", label: "NVMe" }, { value: "network", label: "Network" }]} />}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="pg-actions">
        <PgButton disabled={done} onClick={() => dispatch({ type: "read" })}>Read one record</PgButton>
        <PgButton primary onClick={() => dispatch({ type: "all" })}>{done ? "Read the file again" : "Read them all"}</PgButton>
        <PgButton disabled={st.cached === 0} onClick={() => dispatch({ type: "drop" })}>Empty the page cache</PgButton>
      </div>

      <div className="pg-card">
        <span className="label">Time of each read, last {KEEP} · log scale</span>
        <div className="lrp-strip" aria-hidden="true">
          {Array.from({ length: KEEP }, (_, i) => { const r = st.recent[i]; return <i key={i} className={r?.layer ?? ""} style={{ height: r ? `${tall(r.us)}%` : "2px" }} />; })}
        </div>
        <p className="lrp-last" aria-live="polite">
          {!last ? (st.cached ? "The file is still in the page cache from before." : "Nothing read yet. The file is only on the device.")
            : done ? <><b>{num(RECORDS)} reads took {time(st.us)}.</b> The device answered {num(st.answered.device)} of them, and that is {st.answered.device ? "where nearly all of the time went" : "why it was quick"}.</>
            : <>Record {num(st.at)}: answered by <b>{NAME[last.layer]}</b> in <b>{time(last.us)}</b>.</>}
        </p>
      </div>

      {st.runs.length > 0 && (
        <div className="lrp-wrap">
          <table className="lrp-table">
            <caption>Your runs</caption>
            <thead><tr><th scope="col">Layers</th><th scope="col">System calls</th><th scope="col">Device asked</th><th scope="col">Total</th></tr></thead>
            <tbody>{st.runs.map((r, i) => (
              <tr key={i}><th scope="row">{r.config}{r.warm ? ", second run" : ""}</th><td>{num(r.asked.cache || r.asked.device)}</td><td>{num(r.asked.device)}</td><td>{time(r.us)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {run && (
        <div className="pg-result" aria-live="polite">
          <p className="pg-takeaway">
            Your program asked {num(RECORDS)} times. The device heard {num(run.asked.device)} of it, and the run took {time(run.us)}.{" "}
            {st.runs.length > 1 && run.us !== first.us
              ? <>Your first run took {time(first.us)}. The call in the program was the same each time. What changed is who answered it.</>
              : <>Now switch one layer off, or read the file again, and compare.</>}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Linux Storage Stack Diagram", href: "https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram" },
        { title: "Brendan Gregg, Linux performance", href: "https://www.brendangregg.com/linuxperf.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.lrp-stack { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.lrp-stack li { border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; grid-template-columns: minmax(0, 1.4fr) auto auto; gap: 6px 14px; align-items: center; }
.lrp-stack li.hot { border-left-color: var(--accent); }
.lrp-stack li.gone { border-style: dashed; }
.lrp-stack li.gone b { text-decoration: line-through; color: var(--ink-2); }
.lrp-name { display: grid; min-width: 0; }
.lrp-name small { font-size: .78rem; color: var(--ink-2); }
.lrp-stack dl { display: flex; gap: 14px; margin: 0; }
.lrp-stack dt { font-family: var(--f-code); font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.lrp-stack dd { margin: 0; font-family: var(--f-code); font-weight: 600; font-size: .85rem; min-width: 3.4em; font-variant-numeric: tabular-nums; }
.lrp-ctl { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
.lrp-strip { display: flex; align-items: flex-end; gap: 2px; height: 72px; border-bottom: 1px solid var(--line); }
.lrp-strip i { flex: 1 1 0; background: var(--line); }
.lrp-strip i.buffer { background: var(--good); }
.lrp-strip i.cache { background: var(--accent); }
.lrp-strip i.device { background: var(--pain); }
.lrp-last { margin: 0; font-size: .95rem; min-height: 2.8em; }
.lrp-wrap { overflow-x: auto; }
.lrp-table { width: 100%; border-collapse: collapse; font-size: .8rem; margin: 0; }
.lrp-table caption { text-align: left; font-size: .82rem; color: var(--ink-2); padding-bottom: 4px; }
.lrp-table th, .lrp-table td { text-align: right; padding: 4px 6px; border-bottom: 1px solid var(--line); font-variant-numeric: tabular-nums; }
.lrp-table th:first-child { text-align: left; font-weight: 400; }
@media (max-width: 760px) { .lrp-stack li { grid-template-columns: minmax(0, 1fr) auto; } .lrp-ctl { grid-column: 1 / -1; justify-content: flex-start; } }
`;
