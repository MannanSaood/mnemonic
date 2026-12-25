"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CLIENTS, PARTS, broken, init, result, step, type Shape } from "./model";

export default function ResourcesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), b = broken(s);
  return (
    <PgFrame title="A year of internal changes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Your API returns what the tables hold. The database team moves addresses to a table of their own. Who has to change something?"
        options={[{ value: "none", label: "Nobody outside" }, { value: "one", label: "Only the label printer" }, { value: "all", label: "All three clients" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={r.revealed}
        answer="all"
        explain="If the API copies the tables, a table is part of the API. Every client that shows an address reads the old place, and each has its own release date."
      />

      <div className="pg-card">
        <span className="label">Your API · four decisions</span>
        <ul className="amr-rows">
          {PARTS.map((p) => (
            <li key={p.id}>
              <b>{p.name}</b>
              <PgChoice<Shape> label={p.name} value={s.shape[p.id]} options={[{ value: "table", label: "like the table" }, { value: "client", label: "like the client" }]} onChange={(value) => dispatch({ type: "shape", part: p.id, value })} />
              <code>{p[s.shape[p.id]]}</code>
            </li>
          ))}
        </ul>
        <div className="amr-page">
          <span className="label">Calls to draw one order page · {r.calls.length}, about {r.ms} ms</span>
          <ol>{r.calls.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The year · changes behind the API</span>
        <div className="pg-actions" role="group" aria-label="Internal changes">
          {PARTS.map((p) => (
            <button key={p.id} className="pg-btn" aria-pressed={s.ran.includes(p.id)} onClick={() => dispatch({ type: "run", part: p.id })}>{s.ran.includes(p.id) ? "✓ " : ""}{p.change}</button>
          ))}
          <PgButton primary onClick={() => dispatch({ type: "year" })}>Run the whole year</PgButton>
        </div>
        <div className="amr-clients" aria-live="polite">
          {CLIENTS.map((c) => (
            <div key={c.name} className={b.length ? "bad" : s.ran.length ? "ok" : ""}>
              <b>{c.name}</b>
              <span>{b.length ? `${b.length} to fix · ${c.wait}` : s.ran.length ? "noticed nothing" : "running"}</span>
            </div>
          ))}
        </div>
        {b.length > 0 && <ul className="amr-hurts">{b.map((id) => { const p = PARTS.find((x) => x.id === id)!; return <li key={id}><b>{p.change}:</b> {p.hurts}.</li>; })}</ul>}
      </div>

      {s.ran.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What the year cost</span>
          <p>{s.ran.length} internal {s.ran.length === 1 ? "change" : "changes"}, and {r.fixes} {r.fixes === 1 ? "fix" : "fixes"} in other people&apos;s programs. {r.quiet > 0 && `${r.quiet} stayed inside, because a mapping absorbed ${r.quiet === 1 ? "it" : "them"}. `}The order page takes {r.calls.length} {r.calls.length === 1 ? "call" : "calls"}.</p>
          <p className="pg-takeaway">{b.length === 0
            ? "The tables changed and the words did not. A client that knows only orders, items and cancel has nothing to update."
            : "These changes were yours, and the work landed on others. Where the API uses the client's words, the same change needs one edit in one mapping."}</p>
          {b.length > 0 && <PgButton onClick={() => dispatch({ type: "all", value: "client" })}>Run the same year with the client&apos;s words</PgButton>}
        </div>
      )}
      <PgSources links={[{ title: "AIP-121, resource-oriented design", href: "https://google.aip.dev/121" }]} />
      <p className="pg-note">A small simulation. It counts 120 ms for each call and sends them one after another.</p>
    </PgFrame>
  );
}

const CSS = `
.amr-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.amr-rows li { display: grid; grid-template-columns: 9em auto minmax(0, 1fr); gap: 4px 10px; align-items: center; }
.amr-rows code, .amr-page code { font-size: .74rem; overflow-wrap: anywhere; }
.amr-page { border-top: 1px solid var(--line); padding-top: 8px; display: grid; gap: 4px; }
.amr-page ol { margin: 0; padding-left: 1.6em; font-size: .8rem; }
.amr-clients { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.amr-clients div { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 2px; font-size: .88rem; }
.amr-clients div.ok { border-color: var(--good); background: var(--good-bg); }
.amr-clients div.bad { border-color: var(--pain); background: var(--pain-bg); }
.amr-clients span { color: var(--ink-2); font-size: .82rem; }
.amr-hurts { margin: 0; padding-left: 1.2em; font-size: .9rem; display: grid; gap: 4px; }
.amr-rows + .amr-page { margin-top: 4px; }
@media (max-width: 640px) { .amr-rows li { grid-template-columns: minmax(0, 1fr); } .amr-rows .pg-choice { justify-self: start; } .amr-clients { grid-template-columns: 1fr; } }
`;
