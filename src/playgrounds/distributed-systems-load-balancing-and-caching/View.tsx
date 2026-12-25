"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { useMemo } from "react";
import {
  CHALLENGES, DB_LIMIT, HOT, POLICIES, POLICY_LABEL, PREDICT_ANSWER, PRODUCTS, RATE, SERVERS, SERVER_LIMIT, SIZES, SLICE,
  challengeDone, healthy, init, report, step, type Policy,
} from "./model";

const n = (x: number) => Math.round(x).toLocaleString("en-US");

export default function HotKeyPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = report(st.cluster, st.slices), scale = RATE / SLICE;
  const peak = Math.max(...st.slices.map((s) => s.db)) * scale, slots = SERVERS * st.size;
  const loads = Array.from({ length: SERVERS }, (_, i) => (st.slices.reduce((t, s) => t + s.load[i], 0) / st.slices.length) * scale);
  const before = useMemo(() => { const s = init(); return report(s.cluster, s.slices).db; }, []);
  const top = Math.max(DB_LIMIT * 1.2, peak);
  return (
    <PgFrame title="Eight caches in front of a database" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>{n(RATE)} requests a second for {n(PRODUCTS)} products, a few of them very popular. {SERVERS} servers each keep the last {st.size} products in memory. The database can answer {n(DB_LIMIT)} a second and one server {n(SERVER_LIMIT)}. Every number comes from a simulation of each request.</p>
      </div>

      <PgPredict
        question="The balancer gives requests to the servers in turn, and the database is overloaded. Now send all requests for one product to one server. Same caches, same traffic. What happens to the load on the database?"
        options={[{ value: "same", label: "It stays about the same" }, { value: "less", label: "It falls to about a third" }, { value: "more", label: "It grows" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>It falls to about a third. In turn, all eight caches hold copies of the same popular products. By product, each is stored once, and there is room for many more. Now look at the busiest server.</>}
      />

      <div className="dslc-ctl">
        <div><span className="label">Where a request goes</span><PgChoice<Policy> label="Where a request goes" value={st.policy} options={POLICIES.map((p) => ({ value: p, label: POLICY_LABEL[p] }))} onChange={(policy) => dispatch({ type: "policy", policy })} /></div>
        <div><span className="label">Products in each cache</span><PgChoice label="Products in each cache" value={String(st.size)} options={SIZES.map((s) => ({ value: String(s), label: String(s) }))} onChange={(v) => dispatch({ type: "size", size: Number(v) })} /></div>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "empty", which: "one" })}>Restart one server</PgButton><PgButton onClick={() => dispatch({ type: "empty", which: "all" })}>Restart all {SERVERS} at once</PgButton></div>
      </div>

      <div className="dslc-main">
        <div className="dslc-box">
          <span className="label">Requests a second on each server</span>
          <ul className="dslc-srv">{loads.map((l, i) => (
            <li key={i} className={l > SERVER_LIMIT ? "bad" : ""}><span>{i + 1}</span><div><i style={{ width: `${Math.min(100, (l / (SERVER_LIMIT * 1.2)) * 100)}%` }} /></div><b>{n(l)}</b></li>
          ))}</ul>
          <p>Limit {n(SERVER_LIMIT)}. The caches have {n(slots)} places and hold {n(r.distinct)} different products.</p>
        </div>
        <div className="dslc-box">
          <span className="label">Requests that reach the database, {st.event === "settled" ? "2 seconds with full caches" : "2 seconds after the restart"}</span>
          <div className="dslc-chart" role="img" aria-label={`Peak ${n(peak)} a second, limit ${n(DB_LIMIT)}`}>
            <em style={{ bottom: `${(DB_LIMIT / top) * 100}%` }} />
            {st.slices.map((s, i) => <i key={i} className={s.failed ? "bad" : ""} style={{ height: `${((s.db * scale) / top) * 100}%` }} />)}
          </div>
          <p aria-live="polite">Peak {n(peak)} a second. The line is the limit of {n(DB_LIMIT)}. {r.failed > 0 ? `${n(r.failed * 2)} customers got an error in these 2 seconds.` : "Everybody got an answer."}</p>
        </div>
      </div>
      <dl className="pg-stats dslc-stats">
        <div><dt>Answered by a cache</dt><dd>{(r.hitRate * 100).toFixed(0)}%</dd></div>
        <div className={r.db > DB_LIMIT ? "bad" : ""}><dt>Database</dt><dd>{n(r.db)}/s</dd></div>
        <div className={r.busiest > SERVER_LIMIT ? "bad" : ""}><dt>Busiest server</dt><dd>{n(r.busiest)}/s</dd></div>
        <div className={healthy(r) ? "" : "bad"}><dt>All limits kept</dt><dd>{healthy(r) ? "yes" : "no"}</dd></div>
      </dl>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="dslc-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.seen.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your setup</span>
          <p>{POLICY_LABEL[st.policy]}, with {st.size} products in each cache, the database gets {n(r.db)} requests a second. You started with {n(before)}. {st.event === "all" ? `After the restart it was asked ${n(peak)} times a second for a moment.` : ""}</p>
          <p className="pg-takeaway">Send a product to the server that already has it, and the few very popular ones to all (here the top {HOT}). Then ask what happens when the caches are empty. The database has to survive that moment, or you must not let it come: restart one server at a time.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Sam Rose's Load Balancing", href: "https://samwho.dev/load-balancing/" },
        { title: "Marc Brooker on caches and stability", href: "https://brooker.co.za/blog/2021/08/27/caches.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dslc-ctl { display: grid; gap: 10px; }
.dslc-ctl > div:not(.pg-actions) { display: grid; gap: 4px; justify-items: start; }
.dslc-main { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); }
.dslc-box { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.dslc-box p { margin: 0; font-size: .9rem; }
.dslc-srv { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.dslc-srv li { display: grid; grid-template-columns: 1.2em minmax(0, 1fr) 3.6em; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .78rem; }
.dslc-srv div { background: var(--surface-2); height: 13px; border-right: 0; }
.dslc-srv i { display: block; height: 100%; background: var(--accent); transition: width .3s; }
.dslc-srv li.bad i { background: var(--pain); }
.dslc-srv b { text-align: right; }
.dslc-srv li.bad b { color: var(--pain); }
.dslc-chart { position: relative; display: flex; align-items: flex-end; gap: 2px; height: 120px; border-bottom: 1px solid var(--line); }
.dslc-chart i { flex: 1; min-height: 1px; background: var(--accent); }
.dslc-chart i.bad { background: var(--pain); }
.dslc-chart em { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--ink-2); }
.dslc-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.dslc-ch li.done { color: var(--good); }
@media (max-width: 480px) { .dslc-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (prefers-reduced-motion: reduce) { .dslc-srv i { transition: none; } }
`;
