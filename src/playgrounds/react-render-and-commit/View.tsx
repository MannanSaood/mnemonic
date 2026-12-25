"use client";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, PREDICT_ANSWER, SIZES, idle, init, lost, makeOrders, matching, revealed, step, textOf, verdict, type Action, type Mode, type Order, type Predict, type Size } from "./model";

/** Written by the components below while they commit, read straight after. It is not shown by them. */
const tally = { ran: 0, rows: 0 };
const useCounted = (row: boolean) => useLayoutEffect(() => { tally.ran++; if (row) tally.rows++; });

function OrderRow({ order }: { order: Order }) {
  useCounted(true);
  return <li><label><input type="checkbox" />{textOf(order)}</label></li>;
}
function Summary({ count }: { count: number }) {
  useCounted(false);
  return <p className="rrc-sum">{count} orders found</p>;
}

/** The measured list. memo keeps it still while the counters around it change. */
const RefundSearch = memo(function RefundSearch({ size, mode, reduced, send }: { size: Size; mode: Mode; reduced: boolean; send: (a: Action) => void }) {
  useCounted(false);
  const [query, setQuery] = useState("");
  const [round, setRound] = useState(0);
  const area = useRef<HTMLDivElement>(null);
  const watch = useRef<MutationObserver | null>(null);
  const orders = makeOrders(size);
  const found = matching(orders, query);

  useEffect(() => {
    const observer = new MutationObserver(() => {});
    observer.observe(area.current!, { subtree: true, childList: true, characterData: true });
    watch.current = observer;
    return () => observer.disconnect();
  }, []);

  function measure(what: string, next: string, update: () => void) {
    const ticked = () => [...area.current!.querySelectorAll("li")].filter((li) => li.querySelector("input")!.checked).map((li) => li.textContent);
    const before = ticked();
    const stay = new Set(matching(orders, next).map(textOf));
    watch.current?.takeRecords();
    tally.ran = tally.rows = 0;
    const start = performance.now();
    flushSync(update);
    const ms = performance.now() - start;
    const fresh: Element[] = [];
    let touched = 0;
    for (const r of watch.current?.takeRecords() ?? []) {
      if (r.type === "characterData") touched++;
      for (const [nodes, isNew] of [[r.addedNodes, true], [r.removedNodes, false]] as const) for (const n of nodes) {
        if (!(n instanceof Element)) continue;
        const rows = n.matches("li") ? [n] : [...n.querySelectorAll("li")];
        touched += rows.length;
        if (isNew) fresh.push(...rows);
      }
    }
    if (!reduced) for (const el of fresh.slice(0, 60)) el.animate([{ backgroundColor: "var(--pain-bg)" }, { backgroundColor: "transparent" }], { duration: 900 });
    send({ type: "measured", run: { what, mode, size, ran: tally.ran, rowsRan: tally.rows, touched, ms, ticksBefore: before.length, ticksAfter: ticked().length, ticksExpected: before.filter((t) => stay.has(t!)).length } });
  }

  return (
    <div className="rrc-app">
      <div className="rrc-bar">
        <input type="search" aria-label="Find an order" placeholder="Find an order, for example ord or 412" value={query}
          onChange={(e) => { const next = e.target.value; measure(next ? `query "${next}"` : "empty query", next, () => setQuery(next)); }} />
        <button className="pg-btn" onClick={() => measure("nothing new", query, () => setRound((r) => r + 1))}>Render again</button>
      </div>
      <div ref={area}>
        <Summary count={found.length} />
        {/* A new key for each render makes React throw the list away, like innerHTML does. */}
        <ul className="rrc-list" key={mode === "rewrite" ? `${query}/${round}` : "list"}>
          {found.map((o) => <OrderRow key={o.id} order={o} />)}
        </ul>
      </div>
    </div>
  );
});

export default function RenderAndCommitPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [game, setGame] = useState(0);
  const last = s.runs.at(-1);
  const max = Math.max(1, ...s.runs.map((r) => Math.max(r.ran, r.touched)));

  return (
    <PgFrame title="Functions and page" onReset={() => { dispatch({ type: "reset" }); setGame((g) => g + 1); }}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A real React search over open orders. We count each component function that runs, and each row or text that changes in the results.</p>
        <p className="pg-rule"><b>Tick a row or two, type into the box, and compare the two counters.</b></p>
      </div>

      <PgPredict<Predict>
        question="You type o, r, d. All eight orders still match. How many rows does React change on the page for each letter?"
        options={[{ value: "none", label: "None" }, { value: "eight", label: "All eight" }, { value: "first", label: "Eight, but only once" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>All eight row functions ran. Their answers were equal to the last ones, so there was nothing to do on the page.</>}
      />

      <div className="rrc-opts">
        <div><span className="label">How the list is updated</span>
          <PgChoice<Mode> label="How the list is updated" value={s.mode} onChange={(value) => dispatch({ type: "mode", value })}
            options={[{ value: "react", label: "Compare and change" }, { value: "rewrite", label: "Write the list again" }]} /></div>
        <div><span className="label">Orders</span>
          <PgChoice label="Orders" value={String(s.size)} onChange={(v) => dispatch({ type: "size", value: Number(v) as Size })}
            options={SIZES.map((n) => ({ value: String(n), label: String(n) }))} /></div>
      </div>

      <div className="rrc-main">
        <RefundSearch key={`${s.size}/${game}`} size={s.size} mode={s.mode} reduced={reduced} send={dispatch} />
        <div className="rrc-counts" aria-live="polite">
          <div className="rrc-big"><span className="label">Functions that ran</span><b>{last?.ran ?? 0}</b></div>
          <div className={"rrc-big" + (last && last.touched ? " hot" : "")}><span className="label">Changes in the results</span><b>{last?.touched ?? 0}</b></div>
          <p className="rrc-say">{last ? verdict(last) : "Type a letter to start."}</p>
          <ol className="rrc-runs">
            {s.runs.map((r, i) => (
              <li key={i}>
                <span>{r.what}</span>
                <i className="ran" style={{ width: `${(r.ran / max) * 100}%` }} />
                <i className="hit" style={{ width: `${(r.touched / max) * 100}%` }} />
                <em>{r.ran} ran, {r.touched} changed, {r.ms.toFixed(1)} ms</em>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Functions run</dt><dd>{s.ran}</dd></div>
        <div><dt>Page changes</dt><dd>{s.touched}</dd></div>
        <div><dt>Last update</dt><dd>{last ? `${last.ms.toFixed(1)} ms` : "none"}</dd></div>
        <div className={last && lost(last) > 0 ? "bad" : ""}><dt>Ticks lost</dt><dd>{last ? Math.max(0, lost(last)) : 0}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{s.runs.length === 0 ? "Nothing measured yet." : `Your input made ${s.ran} functions run and changed the results in ${s.touched} places.${last && idle(last) ? ` The last update ran ${last.ran} functions in ${last.ms.toFixed(1)} ms on this device and changed nothing.` : ""}`}</p>
        <p className="pg-takeaway">{last && lost(last) > 0
          ? "The rows look the same and are new. Whatever the user did in the old ones is gone. That is what comparing saves you from."
          : "A render is a cost that you can measure in milliseconds. Whether the page changed is a separate question."}</p>
      </div>

      <div className="rrc-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Render and Commit, in the React documentation", href: "https://react.dev/learn/render-and-commit" },
        { title: "the notes on React's architecture by Andrew Clark", href: "https://github.com/acdlite/react-fiber-architecture" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rrc-opts { display: flex; flex-wrap: wrap; gap: 10px 24px; }
.rrc-opts > div { display: grid; gap: 4px; justify-items: start; }
.rrc-main { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 12px; }
.rrc-app { border: 1px solid var(--line); background: var(--bg); padding: 10px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.rrc-bar { display: flex; flex-wrap: wrap; gap: 8px; }
.rrc-bar input { flex: 1 1 170px; min-width: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 9px; font: inherit; font-size: .92rem; }
.rrc-sum { margin: 0 0 6px; font-size: .88rem; color: var(--ink-2); }
.rrc-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; max-height: 290px; overflow: auto; align-content: start; }
.rrc-list li { border: 1px solid var(--line); padding: 4px 8px; font-size: .88rem; }
.rrc-list label { display: flex; gap: 8px; align-items: baseline; }
.rrc-list input { accent-color: var(--accent); }
.rrc-counts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-content: start; min-width: 0; }
.rrc-big { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 2px; align-content: space-between; }
.rrc-big b { font-family: var(--f-code); font-size: 1.9rem; line-height: 1.1; color: var(--accent); font-variant-numeric: tabular-nums; }
.rrc-big.hot b { color: var(--pain); }
.rrc-say, .rrc-runs { grid-column: 1 / -1; margin: 0; }
.rrc-say { font-size: .95rem; min-height: 2.9em; }
.rrc-runs { list-style: none; padding: 0; display: grid; gap: 6px; }
.rrc-runs li { display: grid; gap: 2px; font-size: .84rem; min-width: 0; }
.rrc-runs i { height: 5px; min-width: 1px; background: var(--accent); }
.rrc-runs i.hit { background: var(--pain); }
.rrc-runs em { font-style: normal; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.rrc-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rrc-todo li.done { color: var(--good); }
@media (max-width: 640px) { .rrc-main { grid-template-columns: minmax(0, 1fr); } }
`;
