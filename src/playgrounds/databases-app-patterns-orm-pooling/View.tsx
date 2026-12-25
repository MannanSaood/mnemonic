"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CORES, ORDERS, PATIENCE, POOLS, PREDICT_ANSWER, RATES, RATES_PER_S, SECONDS, START,
  challengeDone, cpu, hold, init, queries, simulate, step, type Config, type Loading, type Outside,
} from "./model";

const ms = (n: number) => `${n < 10 ? n.toFixed(1).replace(".0", "") : Math.round(n)} ms`;
const num = (n: number) => (n < 10 ? n.toFixed(1).replace(".0", "") : Math.round(n).toLocaleString("en-US"));

function Hold({ c }: { c: Config }) {
  const h = hold(c), full = Math.max(h.total, 80);
  const parts = [["net", h.network, "network"], ["work", h.work, "database"], ["wait", h.waiting, "rates service"]] as const;
  return (
    <div className="dapp-hold">
      <span className="label">One request holds a connection for {ms(h.total)}</span>
      <div className="dapp-bar" role="img" aria-label={parts.filter((p) => p[1]).map((p) => `${p[2]} ${ms(p[1])}`).join(", ")}>
        {parts.map(([k, v]) => v > 0 && <i key={k} className={k} style={{ width: `${(v / full) * 100}%` }} />)}
      </div>
      <ul>{parts.map(([k, v, name]) => v > 0 && <li key={k}><i className={k} />{name} {ms(v)}</li>)}
        {c.outside === "after" && <li>rates service {ms(RATES)}, after the connection went back</li>}</ul>
      <p>{queries(c)} queries, {ms(cpu(c))} of database CPU.</p>
    </div>
  );
}

export default function PoolPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.cfg, r = simulate(c), first = simulate(START), set = (patch: Partial<Config>) => dispatch({ type: "set", patch });
  const total = r.served + r.failed;
  return (
    <PgFrame title="Run out of connections" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A page lists {ORDERS} orders with their lines. The database has {CORES} CPU cores. A request that waits longer than {PATIENCE} seconds for a connection fails. Right now many do.</p>
      </div>

      <PgPredict
        question="The page runs one query per order. A pool of 20 handles 100 requests a second. The traffic doubles to 200, and you raise the pool to 40. What happens?"
        options={[{ value: "ok", label: "It fits again" }, { value: "fail", label: "Requests still fail" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>They still fail. 200 requests need 5.1 seconds of CPU every second, and {CORES} cores have 4. More connections only let more queries wait inside the database. Fetch the lines together instead.</>}
      />

      <div className="dapp-ctl">
        <div><span className="label">Lines of the orders</span><PgChoice<Loading> label="Loading" value={c.loading} options={[{ value: "each", label: "One query per order" }, { value: "together", label: "One query for all" }]} onChange={(loading) => set({ loading })} /></div>
        <div><span className="label">Exchange rates from another service</span><PgChoice<Outside> label="Exchange rates" value={c.outside} options={[{ value: "none", label: "Not needed" }, { value: "inside", label: "While holding" }, { value: "after", label: "After giving back" }]} onChange={(outside) => set({ outside })} /></div>
        <div><span className="label">Pool size</span><PgChoice label="Pool size" value={String(c.pool)} options={POOLS.map((p) => ({ value: String(p), label: String(p) }))} onChange={(v) => set({ pool: Number(v) })} /></div>
        <div><span className="label">Requests a second</span><PgChoice label="Requests a second" value={String(c.rate)} options={RATES_PER_S.map((p) => ({ value: String(p), label: String(p) }))} onChange={(v) => set({ rate: Number(v) })} /></div>
      </div>

      <div className="dapp-main">
        <Hold c={c} />
        <div className={"dapp-res " + (r.failed ? "bad" : "ok")} aria-live="polite">
          <span className="label">{SECONDS} seconds of traffic</span>
          <p className="dapp-sum">{c.rate} a second × {ms(hold(c).total)} = <b>{num(r.needed)} connections</b> in use. The pool has {c.pool}.</p>
          <div className="dapp-chart" role="img" aria-label={`Wait for a connection after ${SECONDS} seconds: ${num(r.waits[SECONDS - 1])} seconds`}>
            {r.waits.map((w, i) => <i key={i} style={{ height: `${Math.max(3, (w / PATIENCE) * 100)}%` }} />)}
          </div>
          <p className="dapp-cap">Wait for a connection, second by second. The top is {PATIENCE} s, where requests give up.</p>
          <p className="dapp-verdict">{r.failed === 0 ? "Every request is served." : `${num(r.failed)} of ${num(total)} requests fail. ${r.limit === "cpu" ? "The database has no CPU left, so the size of the pool does not matter." : "All connections are taken."}`}</p>
        </div>
      </div>
      <dl className="pg-stats">
        <div className={r.limit === "pool" ? "bad" : ""}><dt>Pool allows</dt><dd>{num(r.byPool)}/s</dd></div>
        <div className={r.limit === "cpu" ? "bad" : ""}><dt>CPU allows</dt><dd>{num(r.byCpu)}/s</dd></div>
        <div><dt>You ask for</dt><dd>{c.rate}/s</dd></div>
        <div className={r.failed ? "bad" : ""}><dt>Failed</dt><dd>{num(r.failed)}</dd></div>
      </dl>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="dapp-ch">{CHALLENGES.map((x) => <li key={x.id} className={challengeDone(st, x.id) ? "done" : ""}>{challengeDone(st, x.id) ? "✓ " : ""}{x.text}</li>)}</ol>
      </div>

      {st.runs > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your setup</span>
          <p>Each request now holds a connection for {ms(hold(c).total)}, where you started with {ms(hold(START).total)}. {c.pool} connections and {CORES} cores can serve {num(r.capacity)} requests a second. At the start it was {num(first.capacity)}.</p>
          <p className="pg-takeaway">Connections in use = requests a second × hold time. Shorten the hold first: fewer round trips, and no waiting for other services. Then choose a pool that fits what is left.</p>
        </div>
      )}
      <PgSources links={[
        { title: "the HikariCP notes on pool sizing", href: "https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing" },
        { title: "the PostgreSQL wiki on the number of connections", href: "https://wiki.postgresql.org/wiki/Number_Of_Database_Connections" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dapp-ctl { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
.dapp-ctl > div { display: grid; gap: 4px; justify-items: start; align-content: start; min-width: 0; }
.dapp-main { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); }
.dapp-hold, .dapp-res { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.dapp-res.bad { border-left: 3px solid var(--pain); }
.dapp-res.ok { border-left: 3px solid var(--good); }
.dapp-main p { margin: 0; font-size: .93rem; }
.dapp-bar { display: flex; height: 26px; background: var(--surface-2); border: 1px solid var(--line); }
.dapp-bar i { display: block; transition: width .3s; }
.dapp-hold i.net { background: var(--accent); }
.dapp-hold i.work { background: var(--good); }
.dapp-hold i.wait { background: var(--pain); }
.dapp-hold ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .86rem; }
.dapp-hold li i { display: inline-block; width: 10px; height: 10px; margin-right: 6px; }
.dapp-chart { display: flex; align-items: flex-end; gap: 2px; height: 70px; border-bottom: 1px solid var(--line); border-top: 1px dashed var(--pain); }
.dapp-chart i { flex: 1; background: var(--accent); transition: height .3s; }
.dapp-res.bad .dapp-chart i { background: var(--pain); }
.dapp-main .dapp-cap { font-size: .8rem; color: var(--ink-2); }
.dapp-verdict { font-weight: 600; }
.dapp-res.bad .dapp-verdict { color: var(--pain); }
.dapp-res.ok .dapp-verdict { color: var(--good); }
.dapp-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.dapp-ch li.done { color: var(--good); }
@media (max-width: 480px) { .pg-body:has(.dapp-ctl) .pg-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (prefers-reduced-motion: reduce) { .dapp-bar i, .dapp-chart i { transition: none; } }
`;
