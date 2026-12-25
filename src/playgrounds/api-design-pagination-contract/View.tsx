"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SIZE, finished, init, missed, repeats, step, type Reader, type State } from "./model";

function Client({ s, which }: { s: State; which: "offset" | "cursor" }) {
  const r: Reader = s[which], lost = missed(s, which), seen = new Set<number>();
  const last = r.pages.flat().at(-1);
  const call = r.done ? "done" : which === "offset" ? `next: ?page=${r.pages.length + 1}` : last === undefined ? "next: no cursor yet" : s.builtBy === "client" ? `next: ?after=${last}` : "next: ?cursor=eyJwIjo…";
  return (
    <div className="pg-side">
      <header><h4>{which === "offset" ? "Page number" : "Cursor"}</h4><span className={"pg-status" + (repeats(r) + lost.length || r.error ? "" : " done")}>{r.error ? "400" : call}</span></header>
      <div className="adp-pages">
        {r.pages.length === 0 && <p className="pg-empty">Has read nothing.</p>}
        {r.pages.map((p, i) => (
          <div key={i}><span className="label">page {i + 1}</span>
            <span className="pg-chips">{p.map((id) => { const again = seen.has(id); seen.add(id); return <code key={id} className={again ? "adp-again" : ""}>{id}{again ? " again" : ""}</code>; })}</span>
          </div>
        ))}
        {r.error && <p className="adp-bad">The server no longer understands <code>after={last}</code>. The copy stops half way.</p>}
      </div>
      <p className="pg-line adp-num"><span>got twice</span><b className={repeats(r) ? "bad" : ""}>{repeats(r)}</b></p>
      <p className="pg-line adp-num"><span>never saw</span><b className={lost.length ? "bad" : ""}>{lost.length ? lost.join(", ") : 0}</b></p>
    </div>
  );
}

export default function PagingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const o = { r: repeats(s.offset), m: missed(s, "offset").length }, c = { r: repeats(s.cursor), m: missed(s, "cursor").length };
  const any = s.offset.pages.length > 0;
  return (
    <PgFrame title="Read a list that will not stand still" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A client has read page 1, four orders, newest first. Now two new orders arrive. What will it find at the top of page 2?"
        options={[{ value: "next", label: "The next four orders" }, { value: "again", label: "Two orders it already has" }, { value: "new", label: "The two new orders" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={o.r > 0}
        answer="again"
        explain="Page 2 means: skip four from the top. The top has two new orders, so the last two of page 1 slid down onto page 2."
      />
      <div className="pg-card">
        <span className="label">The live list, newest first · press an order to delete it</span>
        <div className="adp-list">
          {s.live.map((id, i) => <button key={id} className={i % SIZE === 0 && i > 0 ? "cut" : ""} onClick={() => dispatch({ type: "remove", id })} aria-label={`Delete order ${id}`}>{id}</button>)}
        </div>
        <div className="pg-actions">
          <PgButton primary disabled={finished(s)} onClick={() => dispatch({ type: "read" })}>Both read a page</PgButton>
          <PgButton onClick={() => dispatch({ type: "arrive" })} disabled={s.live.length >= 20}>A new order arrives</PgButton>
          <PgButton disabled={finished(s)} onClick={() => dispatch({ type: "finish" })}>Read to the end</PgButton>
        </div>
        <p className="pg-note" aria-live="polite">{s.events[0] ?? "Read a page, change the list, read on."}</p>
      </div>
      <div className="pg-sides"><Client s={s} which="offset" /><Client s={s} which="cursor" /></div>
      <div className="pg-card">
        <span className="label">Who builds the cursor?</span>
        <PgChoice<"server" | "client"> label="Who builds the cursor" value={s.builtBy} options={[{ value: "server", label: "The server, sealed" }, { value: "client", label: "The client builds it" }]} onChange={(value) => dispatch({ type: "builtBy", value })} />
        <div className="pg-actions"><PgButton disabled={s.changed} onClick={() => dispatch({ type: "change" })}>{s.changed ? "Paging has changed inside" : "Change how you page"}</PgButton></div>
        <p className="pg-note">{s.changed ? (s.builtBy === "server" ? "New cursors hold something else, and old ones are still understood. Clients never knew what was inside." : "You wanted to page by another column. Clients still send after=…, because they learned it.") : "Some day you will want another index. Try it in the middle of a copy."}</p>
      </div>
      {any && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your copy so far</span>
          <p>By page number: {o.r} {o.r === 1 ? "order" : "orders"} twice, {o.m} missed. By cursor: {c.r} twice, {c.m} missed{s.cursor.error ? ", and then an error" : ""}.</p>
          <p className="pg-takeaway">{s.cursor.error
            ? "The client could read the cursor, so it became part of your contract. Seal it, and you can change it while a copy is running."
            : o.m > 0 ? "The order that was missed gave no error. A page number is a place in a list that moves. A cursor is a place next to a row."
              : o.r > 0 ? "The list moved and the page number did not. The cursor stayed next to the last order it had seen."
                : "While nothing moves, both are right. Add or delete an order between two pages."}</p>
        </div>
      )}
      <PgSources links={[{ title: "AIP-158, pagination", href: "https://google.aip.dev/158" }]} />
      <p className="pg-note">A small simulation with pages of {SIZE}. New orders that arrive during the copy are not counted as missed.</p>
    </PgFrame>
  );
}

const CSS = `
.adp-list { display: flex; flex-wrap: wrap; gap: 4px; }
.adp-list button { border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .76rem; padding: 6px 7px; min-height: 32px; }
.adp-list button.cut { margin-left: 10px; box-shadow: -7px 0 0 -5px var(--accent); }
.adp-list button:hover { border-color: var(--pain); text-decoration: line-through; }
.adp-pages { display: grid; gap: 6px; }
.adp-pages > div { display: grid; gap: 2px; }
.adp-pages code { overflow-wrap: anywhere; }
.adp-pages code.adp-again { background: var(--pain-bg); color: var(--pain); }
.adp-bad { margin: 0; color: var(--pain); font-size: .9rem; }
.adp-num { font-size: .88rem; }
.adp-num b { font-family: var(--f-code); font-size: .8rem; }
.adp-num b.bad { color: var(--pain); }
`;
