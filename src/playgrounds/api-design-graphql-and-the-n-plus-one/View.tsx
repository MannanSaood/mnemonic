"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FIRST, LIMITS, init, queryText, result, step } from "./model";

const num = (n: number) => n.toLocaleString("en-US");

export default function GraphqlPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  const most = Math.max(...r.lines.map((l) => (s.batch ? l.batched : l.naive)));
  return (
    <PgFrame title="Write the query, watch the database" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The screen shows 20 orders with 2 SQL queries. The app adds courier { name } to its query. Nobody touches the server. How many SQL queries does it need now?"
        options={[{ value: "2", label: "2" }, { value: "3", label: "3" }, { value: "22", label: "22" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.seen}
        answer="22"
        explain="The function for the courier runs once for each order, and each run asks the database. It cannot see that 19 others are asking too."
      />
      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">You are the app</span>
          <PgChoice<string> label="Orders on the screen" value={String(s.first)} options={FIRST.map((n) => ({ value: String(n), label: `${n} orders` }))} onChange={(v) => dispatch({ type: "first", value: Number(v) })} />
          <label className="agq-check"><input type="checkbox" checked={s.courier} onChange={() => dispatch({ type: "toggle", field: "courier" })} /> courier of each order</label>
          <label className="agq-check"><input type="checkbox" checked={s.items} onChange={() => dispatch({ type: "toggle", field: "items" })} /> products of each order</label>
          <span className="label">From each order back to its customer, and on to the orders</span>
          <PgChoice<string> label="Extra levels" value={String(s.deep)} options={[{ value: "0", label: "no" }, { value: "1", label: "1 level" }, { value: "2", label: "2 levels" }]} onChange={(v) => dispatch({ type: "deep", value: Number(v) })} />
          <pre className="agq-query">{queryText(s)}</pre>
        </div>
        <div className="pg-card">
          <span className="label">You are the server</span>
          <label className="agq-check"><input type="checkbox" checked={s.batch} onChange={() => dispatch({ type: "toggle", field: "batch" })} /> load ids in batches</label>
          <span className="label">Most that a query may cost</span>
          <PgChoice<string> label="Cost limit" value={String(s.limit)} options={LIMITS.map((n) => ({ value: String(n), label: n ? num(n) : "no limit" }))} onChange={(v) => dispatch({ type: "limit", value: Number(v) })} />
          <div aria-live="polite">
            {r.refused ? (
              <div className="pg-entry fail"><p><b>Refused before it ran.</b> This query may return {num(r.cost)} things, and the limit is {num(s.limit)}.</p></div>
            ) : (
              <>
                <p className="agq-big"><b>{num(r.queries)}</b> SQL {r.queries === 1 ? "query" : "queries"}</p>
                <ul className="agq-lines">
                  {r.lines.map((l) => {
                    const n = s.batch ? l.batched : l.naive;
                    return <li key={l.what}><span>{l.what}</span><i><b className={n > 1 ? "many" : ""} style={{ width: `${Math.max(1.5, (n / most) * 100)}%` }} /></i><code>{num(n)}</code></li>;
                  })}
                </ul>
              </>
            )}
          </div>
          <p className="agq-size">Orders in the answer: <b>{r.refused ? 0 : num(r.orders)}</b>. Cost of the query: <b>{num(r.cost)}</b>.</p>
        </div>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your query</span>
        <p>{r.refused ? `It would have caused ${num(r.naive)} SQL queries one by one, or ${r.batched} in batches, for ${num(r.orders)} orders. It caused none.` : s.batch ? `${r.queries} SQL queries instead of ${num(r.naive)}, for ${num(r.orders)} orders in the answer.` : `${num(r.naive)} SQL queries. In batches it would be ${r.batched}.`}</p>
        <p className="pg-takeaway">{r.refused ? s.deep ? "The limit looks at the question and not at the answer. That is the only moment at which a refusal is cheap." : "This limit also hits a normal screen. Set it above what your own screens need, and below what hurts."
          : s.batch && s.deep ? "Few queries, and still a huge answer. Batching repairs the server's own waste. It does not limit what a client may ask for."
            : s.batch ? "The number of queries now depends on the kinds of things in the query, and not on how many rows there are."
              : s.courier || s.items || s.deep ? "The client wrote a normal query. The server answered it row by row. Turn on batching." : "Two queries. Now add one line on the app's side."}</p>
      </div>
      <PgSources links={[{ title: "DataLoader", href: "https://github.com/graphql/dataloader" }, { title: "GraphQL: security", href: "https://graphql.org/learn/security/" }]} />
      <p className="pg-note">A small simulation. It counts queries and does not run them. Each order has 3 products, and every order, courier, item, product and customer costs 1.</p>
    </PgFrame>
  );
}

const CSS = `
.agq-check { display: inline-flex; align-items: center; gap: 6px; font-size: .92rem; }
.agq-check input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; }
.agq-query { margin: 0; padding: 8px 10px; background: var(--surface); border: 1px solid var(--line); font-size: .72rem; line-height: 1.45; overflow-x: auto; }
.agq-big { margin: 0 0 6px; font-size: 1.05rem; }
.agq-big b { font-family: var(--f-code); font-size: 1.5rem; }
.agq-lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .82rem; }
.agq-lines li { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) 4em; gap: 8px; align-items: center; }
.agq-lines i { height: 8px; background: var(--surface); border: 1px solid var(--line); }
.agq-lines i b { display: block; height: 100%; background: var(--good); }
.agq-lines i b.many { background: var(--pain); }
.agq-lines code { text-align: right; font-size: .74rem; }
.agq-size { margin: 0; font-size: .92rem; }
`;
