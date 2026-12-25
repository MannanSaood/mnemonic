"use client";
import { memo, useLayoutEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FIX, GOALS, PREDICT_ANSWER, added, code, init, revealed, step, verdict, type Action, type Fix, type Predict, type Setup, type Size } from "./model";

interface Order { id: number; total: number }
interface TableProps { orders: Order[]; options: { currency: string }; badges?: { late: boolean } }
const ROW_MS = 0.2;
/** Counted while the rows commit, read straight after. */
let ran = 0;

function Row({ order, options, badges }: { order: Order } & Omit<TableProps, "orders">) {
  const end = performance.now() + ROW_MS;
  while (performance.now() < end) { /* a row that does real work, on purpose */ }
  useLayoutEffect(() => { ran++; });
  return <li>Order {order.id}<span>{order.total.toFixed(2)} {options.currency}{badges?.late && order.id % 7 === 0 ? ", late" : ""}</span></li>;
}
function Table({ orders, options, badges }: TableProps) {
  return <ul className="rmc-table">{orders.map((o) => <Row key={o.id} order={o} options={options} badges={badges} />)}</ul>;
}
const MemoTable = memo(Table);
const OPTIONS = { currency: "EUR" };

type Measure = (what: "letter" | "sort", update: () => void) => void;
const Note = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <label className="rmc-note">Note for the next shift<input value={value} placeholder="type here" onChange={(e) => onChange(e.target.value)} /></label>
);
function NoteBox({ measure }: { measure: Measure }) {
  const [note, setNote] = useState("");
  return <Note value={note} onChange={(v) => measure("letter", () => setNote(v))} />;
}
/** The caching that a compiler would write, written by hand here. */
function CompiledTable({ orders, extra }: { orders: Order[]; extra: boolean }) {
  return useMemo(() => <Table orders={orders} options={{ currency: "EUR" }} badges={extra ? { late: true } : undefined} />, [orders, extra]);
}

const OrdersPage = memo(function OrdersPage({ setup: { fix, extra, size }, send }: { setup: Setup; send: (a: Action) => void }) {
  const [note, setNote] = useState("");
  const [largest, setLargest] = useState(false);
  const orders = useMemo(() => {
    const all = Array.from({ length: size }, (_, i) => ({ id: 4000 + i, total: ((i * 37) % 90) + 9.9 }));
    return largest ? all.sort((a, b) => b.total - a.total) : all;
  }, [size, largest]);

  const measure: Measure = (what, update) => {
    ran = 0;
    const start = performance.now();
    flushSync(update);
    send({ type: "ran", what, rows: ran, ms: performance.now() - start });
  };
  const badges = extra ? { late: true } : undefined;
  return (
    <div className="rmc-page">
      {fix === "move" ? <NoteBox measure={measure} /> : <Note value={note} onChange={(v) => measure("letter", () => setNote(v))} />}
      <button className="pg-btn" onClick={() => measure("sort", () => setLargest((l) => !l))}>{largest ? "Sort by number" : "Sort by total"}</button>
      {fix === "memo" ? <MemoTable orders={orders} options={{ currency: "EUR" }} badges={badges} />
        : fix === "stable" ? <MemoTable orders={orders} options={OPTIONS} badges={badges} />
          : fix === "compiled" ? <CompiledTable orders={orders} extra={extra} />
            : <Table orders={orders} options={{ currency: "EUR" }} badges={badges} />}
    </div>
  );
});

const ms = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)));

export default function MemoPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [send] = useState(() => dispatch);
  const [game, setGame] = useState(0);
  const { fix, extra, size } = s.setup;
  const set = (value: Partial<Setup>) => dispatch({ type: "setup", value });

  return (
    <PgFrame title="A note above a slow table" onReset={() => { dispatch({ type: "reset" }); setGame((g) => g + 1); }}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A real React page with a note and a table. Each row works for {ROW_MS} ms on purpose. The times are measured in your browser{process.env.NODE_ENV === "production" ? "" : ", in a development build, so they are higher than for your users"}.</p>
        <p className="pg-rule"><b>Type in the note. Then make it fast, and find out which fix lasts.</b></p>
      </div>

      <PgPredict<Predict>
        question="You wrap the table in memo. The page passes options={{ currency: &quot;EUR&quot; }}. You type a letter into the note. How many rows render?"
        options={[{ value: "none", label: "None" }, { value: "half", label: "Only the visible ones" }, { value: "all", label: "All of them" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>The braces create a new object in each render. memo asks whether it is the same object, and it is not.</>}
      />

      <div className="rmc-set">
        <div><span className="label">Fix</span><PgChoice<Fix> label="Fix" value={fix} onChange={(value) => set({ fix: value })} options={(Object.keys(FIX) as Fix[]).map((f) => ({ value: f, label: FIX[f] }))} /></div>
        <div><span className="label">Rows on the page</span><PgChoice<string> label="Rows" value={String(size)} onChange={(v) => set({ size: Number(v) as Size })} options={[{ value: "200", label: "all 200" }, { value: "40", label: "one page of 40" }]} /></div>
        <label className="rmc-extra"><input type="checkbox" checked={extra} onChange={(e) => set({ extra: e.target.checked })} /> A colleague adds the prop <code>badges={"{{ late: true }}"}</code></label>
      </div>

      <div className="pg-sides">
        <div className="pg-side"><span className="label">The page</span><OrdersPage key={`${game}/${fix}/${extra}/${size}`} setup={s.setup} send={send} /></div>
        <div className="pg-side"><span className="label">Its code</span><pre className="rmc-code"><code>{code(s.setup).join("\n")}</code></pre>
          <p className="rmc-say" aria-live="polite">{s.last ? verdict(s.last) : "Type a letter to see what renders."}</p></div>
      </div>

      <dl className="pg-stats">
        <div className={s.last?.what === "letter" && s.last.rows > 0 ? "bad" : ""}><dt>Rows rendered</dt><dd>{s.last ? `${s.last.rows} of ${size}` : "none yet"}</dd></div>
        <div><dt>Time for it</dt><dd>{s.last ? `${ms(s.last.ms)} ms` : "0 ms"}</dd></div>
        <div><dt>Lines added</dt><dd>{added(s.setup)}</dd></div>
        <div><dt>New prop breaks it</dt><dd>{fix === "stable" ? "yes" : fix === "none" || fix === "memo" ? "never worked" : "no"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{!s.worst || !s.best ? "No letter typed yet." : `Your slowest letter took ${ms(s.worst.ms)} ms with "${FIX[s.worst.setup.fix]}" and rendered ${s.worst.rows} rows. Your fastest took ${ms(s.best.ms)} ms with "${FIX[s.best.setup.fix]}" and rendered ${s.best.rows}.`}</p>
        <p className="pg-takeaway">{s.last?.what === "sort" ? "Remembering helps when nothing changed. When something did, only less work helps."
          : fix === "memo" ? "memo is a question about identity. Whoever passes the props has to answer it with the same objects."
            : fix === "stable" ? "It works while every prop stays the same object. All who touch this line later have to know that."
              : fix === "move" ? "The note is the only thing that the note concerns. Put its state there, and there is nothing to remember."
                : fix === "compiled" ? "The compiler remembers values and elements for you. It cannot know that the state could live lower down."
                  : "Before you fix anything: which update is slow, and what renders during it?"}</p>
      </div>

      <div className="rmc-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "memo", href: "https://react.dev/reference/react/memo" },
        { title: "React Compiler", href: "https://react.dev/learn/react-compiler/introduction" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rmc-set { display: grid; gap: 10px; }
.rmc-set > div { display: grid; gap: 4px; justify-items: start; }
.rmc-extra { font-size: .92rem; }
.rmc-extra input { accent-color: var(--accent); margin-right: 5px; }
.rmc-extra code { font-size: .78rem; overflow-wrap: anywhere; }
.rmc-page { display: grid; gap: 8px; justify-items: start; }
.rmc-note { display: grid; gap: 3px; width: 100%; font-size: .88rem; color: var(--ink-2); }
.rmc-note input { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font: inherit; font-size: .95rem; }
.rmc-table { list-style: none; margin: 0; padding: 0; width: 100%; height: 190px; overflow: auto; border: 1px solid var(--line); }
.rmc-table li { display: flex; justify-content: space-between; gap: 8px; padding: 2px 8px; font-size: .85rem; border-bottom: 1px solid var(--line); }
.rmc-code { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; font-size: .74rem; overflow-x: auto; min-height: 15em; }
.rmc-say { margin: 0; font-size: .95rem; min-height: 4.2em; }
.rmc-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rmc-todo li.done { color: var(--good); }
`;
