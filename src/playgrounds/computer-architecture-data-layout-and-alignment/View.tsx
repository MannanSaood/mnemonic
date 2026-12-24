"use client";
import { usePrefs } from "@/components/Prefs";
import type { Lang } from "@/lib/types";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, FIELDS, LIMIT, ROW_CHOICES,
  byteMap, fmtGB, fmtRows, hasRegion, init, layout, runText, step, why,
  type Action, type Layout, type Prediction, type State,
} from "./model";

const TOOL: Record<Lang, string> = {
  go: "unsafe.Sizeof", python: "ctypes.sizeof", typescript: "a stride constant you compute", rust: "size_of with repr(C)",
};

function ByteMap({ st, l }: { st: State; l: Layout }) {
  const map = byteMap(l);
  return (
    <div className="dla-map" role="img" aria-label={`${l.size}-byte row: ${l.slots.map((s) => `${s.field.name} at ${s.offset}`).join(", ")}; ${l.padding} bytes of padding`}>
      {map.map((f, b) => {
        const s = f < 0 ? null : l.slots[f];
        return (
          <span key={b} className={`dla-b${s ? ` s${s.field.size}` : " pad"}${s && !s.aligned ? " mis" : ""}${s && s.field.id === st.selected ? " sel" : ""}`}>
            <small>{b}</small>{s ? (b === s.offset ? s.field.name.slice(0, 4) : "·") : "pad"}
          </span>
        );
      })}
    </div>
  );
}

function Fields({ st, l, dispatch }: { st: State; l: Layout; dispatch: (a: Action) => void }) {
  return (
    <ol className="dla-fields">
      {l.slots.map((s, i) => (
        <li key={s.field.id} className={st.selected === s.field.id ? "sel" : ""}>
          <button className="dla-name" aria-pressed={st.selected === s.field.id} onClick={() => dispatch({ type: "select", id: s.field.id })}>
            <b>{s.field.name}</b><span>{s.field.type} · {s.field.size} B · at {s.offset}</span>
          </button>
          <button className="pg-btn" disabled={i === 0} aria-label={`Move ${s.field.name} up`} onClick={() => dispatch({ type: "move", id: s.field.id, by: -1 })}>↑</button>
          <button className="pg-btn" disabled={i === l.slots.length - 1} aria-label={`Move ${s.field.name} down`} onClick={() => dispatch({ type: "move", id: s.field.id, by: 1 })}>↓</button>
        </li>
      ))}
    </ol>
  );
}

export default function DataLayoutPlayground() {
  const { lang } = usePrefs();
  const { state: st, dispatch, reduced } = useModel(step, init);
  const l = layout(st.order, st.packed);
  const sel = l.slots.find((s) => s.field.id === st.selected) ?? l.slots[0];
  const last = st.runs[0];
  const sizes = st.runs.map((r) => r.size);
  const big = Math.max(...sizes), small = Math.min(...sizes);
  const bytes = l.size * st.rows;

  return (
    <PgFrame title="Order the fields, load the rows" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="Each row is 40 bytes. You add one more field at the end, region, which is one byte. How big is a row now?"
        options={[{ value: "41", label: "41 bytes" }, { value: "44", label: "44 bytes" }, { value: "48", label: "48 bytes" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="48"
        explain={<>region itself takes one byte, at offset 40. The next row must start at a multiple of 8, because each row holds 8-byte fields, so the row is padded to 48. One byte of data costs eight.</>}
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Fields, in declared order</span>
          <Fields st={st} l={l} dispatch={dispatch} />
          <div className="pg-actions">
            <PgButton primary={!hasRegion(st)} onClick={() => dispatch({ type: "region" })}>{hasRegion(st) ? "Remove region" : "Add region (1 byte)"}</PgButton>
            <PgButton onClick={() => dispatch({ type: "sort" })}>Largest first</PgButton>
            <PgButton onClick={() => dispatch({ type: "shipped" })}>As shipped</PgButton>
          </div>
        </div>
        <div className="pg-card">
          <span className="label">One row, 8 bytes per line · {l.size} bytes</span>
          <ByteMap st={st} l={l} />
          <p className="dla-why" aria-live="polite">{why(sel, st.packed)}{l.tail > 0 && ` The last ${l.tail} ${l.tail === 1 ? "byte rounds" : "bytes round"} the row up to a multiple of ${l.align}.`}</p>
          <PgChoice<"no" | "yes"> label="Packing" value={st.packed ? "yes" : "no"} onChange={(v) => dispatch({ type: "packed", value: v === "yes" })}
            options={[{ value: "no", label: "Aligned" }, { value: "yes", label: "Packed" }]} />
          <dl className="pg-stats">
            <div><dt>Data</dt><dd>{l.data} B</dd></div>
            <div className={l.padding > 7 ? "bad" : ""}><dt>Padding</dt><dd>{l.padding} B</dd></div>
            <div><dt>Row size</dt><dd>{l.size} B</dd></div>
            <div className={l.misaligned ? "bad" : ""}><dt>Misaligned</dt><dd>{l.misaligned}</dd></div>
          </dl>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Load the index · limit 2.5 GiB ({fmtGB(LIMIT)})</span>
        <PgChoice<string> label="Rows" value={String(st.rows)} onChange={(v) => dispatch({ type: "rows", value: Number(v) })}
          options={ROW_CHOICES.map((r) => ({ value: String(r), label: `${fmtRows(r)} rows` }))} />
        <div className={"dla-bar" + (bytes > LIMIT ? " bad" : "")} aria-hidden="true"><i style={{ width: `${Math.min(100, (bytes / 5e9) * 100)}%` }} /><em style={{ left: `${(LIMIT / 5e9) * 100}%` }} /></div>
        <p>{fmtRows(st.rows)} × {l.size} bytes = <b>{fmtGB(bytes)}</b>, of which {fmtGB(l.padding * st.rows)} is padding.</p>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "load" })}>Load the rows</PgButton></div>
        <PgLog reduced={reduced} empty="Nothing loaded yet." entries={st.runs.map((r) => ({
          id: r.id, ok: !r.killed, text: runText(r), path: [r.packed ? "packed" : "aligned", `${r.size} B`, fmtGB(r.bytes), r.killed ? "killed" : "loaded"],
        }))} />
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="dla-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your order cost</span>
          <p>
            Your last load used {last.size}-byte rows for {last.data} bytes of data: {fmtGB(last.bytes)} for {fmtRows(last.rows)} rows{last.killed ? ", and it was killed" : ""}.
            {big !== small && <> Across your loads, rows ranged from {small} to {big} bytes. At {fmtRows(last.rows)} rows that difference is {fmtGB((big - small) * last.rows)}.</>}
            {st.prediction && <> You predicted {st.prediction} bytes for the extra field.</>}
          </p>
          <p className="pg-takeaway">
            A field starts at a multiple of its size and a row ends at a multiple of its largest field. Small fields between large ones leave holes, and every row pays for them. Declare large fields first, and measure with <code>{TOOL[lang]}</code>.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "How to avoid wasting megabytes of memory a few bytes at a time (Red Hat Developer)", href: "https://developers.redhat.com/blog/2016/06/01/how-to-avoid-wasting-megabytes-of-memory-a-few-bytes-at-a-time" },
        { title: "Size, Alignment, and Memory Layout insights (Visual Studio)", href: "https://devblogs.microsoft.com/visualstudio/size-alignment-and-memory-layout-insights-for-c-classes-structs-and-unions/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.dla-map { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; }
.dla-b { font-family: var(--f-code); font-size: .64rem; line-height: 1.3; min-height: 2.6em; padding: 2px; border: 1px solid var(--line); background: var(--surface); display: grid; align-content: start; overflow: hidden; }
.dla-b small { font-size: .54rem; color: var(--ink-2); }
.dla-b.s8 { background: color-mix(in srgb, var(--accent) 34%, var(--surface)); }
.dla-b.s4 { background: color-mix(in srgb, var(--accent) 22%, var(--surface)); }
.dla-b.s2 { background: color-mix(in srgb, var(--good) 26%, var(--surface)); }
.dla-b.s1 { background: color-mix(in srgb, var(--good) 14%, var(--surface)); }
.dla-b.pad { border-style: dashed; border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.dla-b.mis { border-color: var(--pain); border-bottom-width: 3px; }
.dla-b.sel { outline: 2px solid var(--accent); outline-offset: -2px; }
.dla-why { margin: 0; font-size: .9rem; min-height: 3em; }
.dla-fields { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.dla-fields li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 4px; }
.dla-fields .pg-btn { padding: 2px 9px; }
.dla-name { display: grid; text-align: left; gap: 0; border: 1px solid var(--line); background: var(--surface); padding: 3px 8px; color: var(--ink); font-family: var(--f-code); font-size: .8rem; }
.dla-name span { font-size: .66rem; color: var(--ink-2); }
.dla-fields li.sel .dla-name { border-color: var(--accent); }
.dla-bar { position: relative; height: 14px; border: 1px solid var(--line); background: var(--surface); }
.dla-bar i { position: absolute; inset: 0 auto 0 0; background: var(--good); transition: width .25s var(--ease); }
.dla-bar.bad i { background: var(--pain); }
.dla-bar em { position: absolute; top: -4px; bottom: -4px; width: 2px; background: var(--ink); }
.dla-list { list-style: none; padding-left: 0 !important; }
.dla-list li.got { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .dla-bar i { transition: none; } }
`;
