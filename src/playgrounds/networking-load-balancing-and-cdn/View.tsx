"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { REQUESTS, describe, init, step, type Box, type Part } from "./model";

const PARTS: { part: Part; label: string }[] = [
  { part: "query", label: "Query string" }, { part: "country", label: "Country" }, { part: "cookie", label: "Cookie" },
];

export default function EdgePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const { config: c, run } = st;
  const l4 = c.box === "l4";
  const n = REQUESTS.length;
  const safe = st.past.filter((p) => p.wrong === 0).sort((a, b) => b.edge - a.edge)[0];

  return (
    <PgFrame title="What may the edge keep?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Six visitors of a shop send twelve requests through the edge. To be safe, the edge keeps each answer under the path, the query and the visitor's cookie. How many of the twelve can it answer without asking the servers?"
        options={[{ value: "ten", label: "About ten" }, { value: "six", label: "About six" }, { value: "none", label: "None" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="none"
        explain="A cookie is different for each visitor, so every key was new and no copy was used twice. Now find a key that shares more, and watch what goes wrong when it shares too much."
      />

      <div className="pg-card">
        <div className="lbc-sets">
          <div><span className="label">The box at the edge</span>
            <PgChoice<Box> label="The box at the edge" value={c.box} options={[{ value: "l7", label: "Reads HTTP (L7)" }, { value: "l4", label: "Forwards TCP (L4)" }]} onChange={(value) => dispatch({ type: "box", value })} /></div>
          <div><span className="label">Cache key</span>
            <div className="lbc-key" role="group" aria-label="Parts of the cache key">
              <span className="lbc-fixed">path</span>
              {PARTS.map((p) => (
                <button key={p.part} className="lbc-part" aria-pressed={c.parts[p.part]} disabled={l4} onClick={() => dispatch({ type: "part", part: p.part })}>
                  {c.parts[p.part] ? "+ " : ""}{p.label}
                </button>
              ))}
            </div></div>
          <div><span className="label">Answers marked private</span>
            <div className="lbc-key"><button className="lbc-part" aria-pressed={!c.obeyPrivate} disabled={l4} onClick={() => dispatch({ type: "private" })}>{c.obeyPrivate ? "Not kept" : "Kept anyway"}</button></div></div>
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "send" })}>Send the 12 requests</PgButton></div>
        <p className="pg-note">{l4 ? "This box sees addresses and ports. The rest is encrypted, so it can only pass it on." : "This box has the certificate. It decrypts each request and can read all of it."}</p>
      </div>

      <div className="pg-card">
        <ol className={"lbc-rows" + (run && !reduced ? " fresh" : "")} key={run?.id ?? "idle"}>
          {REQUESTS.map((req, i) => {
            const r = run?.rows[i];
            return (
              <li key={i} className={r ? (r.wrong ? "wrong" : r.from) : ""} style={{ animationDelay: `${i * 50}ms` }}>
                <b>{req.visitor} · {req.country}</b>
                <code>{l4 && r ? "•••• encrypted" : `${req.path}${req.query ? `?${req.query}` : ""}`}</code>
                <span>{!r ? "not sent" : r.wrong ? `edge, wrong: ${r.got}` : r.from === "edge" ? `edge: ${r.got}` : `servers: ${r.got}`}</span>
              </li>
            );
          })}
        </ol>
      </div>

      {run && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your key did</span>
          <p>
            The edge answered {run.edge} of {n} requests, and the servers {n - run.edge}. {run.wrong ? `${run.wrong} visitors got an answer that was made for somebody else.` : "Nobody got a wrong answer."}
          </p>
          <ul className="lbc-past">
            {st.past.map((p) => (
              <li key={p.id}><code>{describe(p.config)}</code><span className="lbc-bar" aria-hidden="true"><i style={{ width: `${((p.edge - p.wrong) / n) * 100}%` }} /><u style={{ width: `${(p.wrong / n) * 100}%` }} /></span><span>{p.edge} at the edge{p.wrong ? `, ${p.wrong} wrong` : ""}</span></li>
            ))}
          </ul>
          <p className="pg-takeaway">
            {l4
              ? "This box spreads connections and never sees a request, so it cannot answer one. Keeping answers needs a box that ends TLS and reads HTTP."
              : run.wrong
                ? "The key left out something that changes the answer. Two different pages had the same name, and the first visitor's page won."
                : run.edge >= 6
                  ? "The best safe key here: visitors of one country share, and private answers are never shared. It still keeps the script once per country. With the country in the URL of the price page only, the edge would answer seven."
                  : `Correct, and ${run.edge === 0 ? "useless" : "wasteful"}. The key contains something that does not change the page${safe && safe.edge > run.edge ? `. Your best safe key so far answered ${safe.edge}` : ""}.`}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Sam Rose, Load Balancing", href: "https://samwho.dev/load-balancing/" },
        { title: "Engineers Universe, CDN simulator", href: "https://engineersuniverse.com/labs/ai-computing/cloud-computing/content-delivery-network" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.lbc-sets { display: grid; gap: 10px; }
.lbc-sets > div { display: grid; gap: 5px; justify-items: start; min-width: 0; }
.lbc-key { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.lbc-fixed { font-family: var(--f-code); font-size: .8rem; }
.lbc-part { border: 1px dashed var(--line); background: var(--surface); color: var(--ink-2); padding: 3px 9px; font-size: .84rem; }
.lbc-part[aria-pressed="true"] { border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); }
.lbc-part:disabled { opacity: .45; cursor: default; }
.lbc-rows { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 4px; }
.lbc-rows li { border: 1px solid var(--line); border-left-width: 4px; background: var(--surface); padding: 4px 8px; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 1px 10px; font-size: .82rem; min-width: 0; }
.lbc-rows li code { background: none; padding: 0; font-size: .7rem; overflow-wrap: anywhere; text-align: right; }
.lbc-rows li span { grid-column: 1 / -1; font-size: .8rem; color: var(--ink-2); }
.lbc-rows li.edge { border-left-color: var(--good); }
.lbc-rows li.edge span { color: var(--good); }
.lbc-rows li.wrong { border-color: var(--pain); background: var(--pain-bg); }
.lbc-rows li.wrong span { color: var(--pain); font-weight: 600; }
.lbc-rows li.servers { border-left-color: var(--accent); }
.lbc-rows.fresh li { animation: lbc-in .25s ease-out both; }
@keyframes lbc-in { from { opacity: 0; } to { opacity: 1; } }
.lbc-past { list-style: none; margin: 0; padding: 0; width: 100%; display: grid; gap: 5px; }
.lbc-past li { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr); gap: 8px; align-items: center; font-size: .8rem; }
.lbc-past code { background: none; padding: 0; font-size: .7rem; overflow-wrap: anywhere; }
.lbc-bar { display: flex; height: 8px; background: var(--surface-2); }
.lbc-bar i { background: var(--good); }
.lbc-bar u { background: var(--pain); }
@media (prefers-reduced-motion: reduce) { .lbc-rows.fresh li { animation: none; } }
`;
