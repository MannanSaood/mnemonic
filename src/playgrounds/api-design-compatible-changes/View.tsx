"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ROWS, init, result, step, type Client, type Dir } from "./model";

const SIDE: Record<Dir, string> = { in: "in a request", out: "in a reply" };

export default function CompatiblePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), n = r.list.length;
  return (
    <PgFrame title="Six changes, two directions" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The order status gets one more allowed value. Where does that stop an app from last year?"
        options={[{ value: "in", label: "In a request" }, { value: "out", label: "In a reply" }, { value: "both", label: "In both" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.released}
        answer="out"
        explain="In a request, the server has to understand the value, and you update the server. In a reply, the old app has to understand it."
      />
      <div className="pg-card">
        <span className="label">Last year&apos;s app</span>
        <PgChoice<Client> label="Kind of client" value={s.client} options={[{ value: "strict", label: "strict: refuses what it does not know" }, { value: "tolerant", label: "tolerant: ignores what it does not know" }]} onChange={(value) => dispatch({ type: "client", value })} />
      </div>
      <div className="acc-rows">
        {ROWS.map((row) => (
          <div key={row.id} className="acc-row">
            <p className="acc-name"><b>{row.name}</b><code>{row.example}</code></p>
            {(["in", "out"] as const).map((dir) => {
              const o = r.list.find((x) => x.row === row.id && x.dir === dir);
              const seen = s.released && o;
              return (
                <div key={dir} className={"acc-cell" + (seen ? (o.mark === o.truth ? " ok" : " bad") : "")}>
                  <span className="label">{SIDE[dir]}</span>
                  <PgChoice<string> label={`${row.name}, ${SIDE[dir]}`} value={o?.mark ?? ""} options={[{ value: "safe", label: "safe" }, { value: "breaks", label: "breaks" }]} onChange={(call) => dispatch({ type: "mark", row: row.id, dir, call: call === "safe" ? "safe" : "breaks" })} />
                  {seen && <p aria-live="polite"><b>{o.truth === "safe" ? "Safe. " : "Breaks. "}</b>{o.says}</p>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {!s.released && <div className="pg-actions"><PgButton primary disabled={n === 0} onClick={() => dispatch({ type: "release" })}>{n ? `Release what you called safe (${n} of 12 sorted)` : "Sort at least one change"}</PgButton></div>}
      {s.released && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your release</span>
          <p>You sorted {n} of 12 and got {r.right} right. {r.released} {r.released === 1 ? "change" : "changes"} went out, and {r.stopped} of them stopped the old app.{r.held > 0 ? ` You held back ${r.held} that would have hurt nobody.` : ""}</p>
          <p className="pg-takeaway">{s.client === "strict"
            ? `For this client, ${r.flips} of 6 rows are safe on one side and breaking on the other. Accept more, never less. Send what you always sent.`
            : `A tolerant client forgives new fields and new values. ${r.flips} of 6 rows still break on one side, because something it needs is gone or is refused.`}</p>
        </div>
      )}
      <PgSources links={[{ title: "AIP-180, backwards compatibility", href: "https://google.aip.dev/180" }]} />
      <p className="pg-note">A small simulation. Real clients are mixtures, and most teams do not know which kind their customers wrote.</p>
    </PgFrame>
  );
}

const CSS = `
.acc-rows { display: grid; gap: 8px; }
.acc-row { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr); gap: 8px; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; }
.acc-name { margin: 0; display: grid; gap: 3px; align-content: start; justify-items: start; font-size: .95rem; }
.acc-name code { font-size: .72rem; overflow-wrap: anywhere; }
.acc-cell { display: grid; gap: 4px; align-content: start; justify-items: start; border-left: 3px solid var(--line); padding-left: 8px; min-width: 0; }
.acc-cell p { margin: 0; font-size: .84rem; line-height: 1.35; }
.acc-cell.ok { border-left-color: var(--good); }
.acc-cell.bad { border-left-color: var(--pain); }
@media (max-width: 620px) { .acc-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .acc-name { grid-column: 1 / -1; } }
`;
