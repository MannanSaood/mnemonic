"use client";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, MAX_LINES, OP, PREDICT_ANSWER, explain, init, revealed, step, work, type Action, type Op, type Predict, type Reads } from "./model";

const WAIT_MS = 4000;

/** The real component. Its state is React's, and the handler runs the lines the reader chose. */
const Cart = memo(function Cart({ ops, guess, reads, send }: { ops: Op[]; guess: number; reads: Reads; send: (a: Action) => void }) {
  const [qty, setQty] = useState(1);
  const [left, setLeft] = useState(0);
  const latest = useRef(qty);
  const renders = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useLayoutEffect(() => { latest.current = qty; renders.current++; });
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  function run() {
    renders.current = 0;
    for (const op of ops) {
      if (op === "plain") setQty(qty + 1);
      else if (op === "fn") setQty((q) => q + 1);
      else setQty(5);
    }
    // One task later the render has happened, and the ref holds what is on the screen.
    timers.current.push(setTimeout(() => send({ type: "pressed", press: { photo: qty, ops, guess, got: latest.current, renders: renders.current } }), 0));
  }

  function order() {
    setLeft(WAIT_MS / 1000);
    for (let s = 1; s <= WAIT_MS / 1000; s++) timers.current.push(setTimeout(() => setLeft((n) => n - 1), s * 1000));
    timers.current.push(setTimeout(() => {
      // qty is the number of the render in which "Place order" was clicked.
      send({ type: "message", message: { ordered: qty, shown: reads === "photo" ? qty : latest.current, reads, later: latest.current } });
    }, WAIT_MS));
  }

  return (
    <div className="rsnap-cart">
      <p className="rsnap-qty" aria-live="polite"><b>{qty}</b> in the cart</p>
      <div className="pg-actions">
        <button className="pg-btn primary" onClick={run}>Add to cart</button>
        <button className="pg-btn" onClick={() => setQty(1)}>Back to 1</button>
        <button className="pg-btn" onClick={order} disabled={left > 0}>{left > 0 ? `Sending, ${left} s` : "Place order"}</button>
      </div>
    </div>
  );
});

export default function SnapshotPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [game, setGame] = useState(0);
  const steps = s.last ? work(s.last.photo, s.last.ops) : [];

  return (
    <PgFrame title="Fill the queue" onReset={() => { dispatch({ type: "reset" }); setGame((g) => g + 1); }}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>The button below is a real React component with <code>const [qty, setQty] = useState(1)</code>. You write its handler.</p>
        <p className="pg-rule"><b>Choose the lines, guess the number, then press the button.</b></p>
      </div>

      <PgPredict<Predict>
        question="qty is 1, and the handler runs setQty(qty + 1) three times. What does the cart show after one press?"
        options={[{ value: "two", label: "2" }, { value: "three", label: "3" }, { value: "four", label: "4" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>Each line reads qty from the same render. There it is 1, so each line asks for 2.</>}
      />

      <div className="rsnap-main">
        <div className="pg-card">
          <span className="label">Your handler</span>
          <div className="rsnap-code">
            <code>function onClick() {"{"}</code>
            {s.ops.map((op, i) => (
              <button key={i} title="Remove this line" aria-label={`Remove line ${i + 1}, ${OP[op]}`} onClick={() => dispatch({ type: "remove", index: i })}><code>{"  "}{OP[op]};</code><i aria-hidden="true">×</i></button>
            ))}
            <code>{"}"}</code>
          </div>
          <span className="label">Add a line</span>
          <div className="pg-actions">
            {(Object.keys(OP) as Op[]).map((op) => <button key={op} className="pg-btn" disabled={s.ops.length >= MAX_LINES} onClick={() => dispatch({ type: "add", op })}><code>{OP[op]}</code></button>)}
          </div>
          <label className="rsnap-guess">Your guess for the next number
            <input type="number" min={0} max={99} value={s.guess} onChange={(e) => dispatch({ type: "guess", value: Number(e.target.value) })} />
          </label>
        </div>

        <div className="rsnap-right">
          <Cart key={game} ops={s.ops} guess={s.guess} reads={s.reads} send={dispatch} />
          <div className="pg-card">
            <span className="label">The queue of the last press</span>
            {s.last ? (
              <>
                <p className="rsnap-photo">Photograph: qty = {s.last.photo}</p>
                <ol className="rsnap-queue">
                  {steps.map((q, i) => (
                    <li key={i} className={q.request.kind}>
                      <span>{q.request.kind === "replace" ? `replace with ${q.request.value}` : "take it and add 1"}</span><b>{q.before} → {q.after}</b>
                    </li>
                  ))}
                </ol>
                <p className="rsnap-say" aria-live="polite">{explain(s.last)}</p>
              </>
            ) : <p className="pg-empty">Press the button to see what React works through.</p>}
          </div>
        </div>
      </div>

      <div className="rsnap-late">
        <div>
          <span className="label">Place order waits {WAIT_MS / 1000} seconds, then shows a message. It reads</span>
          <PgChoice<Reads> label="What the message reads" value={s.reads} onChange={(value) => dispatch({ type: "reads", value })}
            options={[{ value: "photo", label: "qty" }, { value: "latest", label: "a ref with the latest number" }]} />
        </div>
        <p aria-live="polite">{s.message
          ? `Message: you ordered ${s.message.shown}. The cart now shows ${s.message.later}. ${s.message.shown !== s.message.ordered ? `You had clicked with ${s.message.ordered} in the cart, so this message is wrong.` : s.message.later !== s.message.shown ? "The timer kept the number from the moment of your click." : "Change the cart during the wait to see a difference."}`
          : "Press Place order, then add more items while it waits."}</p>
      </div>

      <dl className="pg-stats">
        <div><dt>Presses</dt><dd>{s.presses}</dd></div>
        <div><dt>Right guesses</dt><dd>{s.hits}</dd></div>
        <div><dt>Set calls, last press</dt><dd>{s.last?.ops.length ?? 0}</dd></div>
        <div><dt>Renders, last press</dt><dd>{s.last?.renders ?? 0}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{s.last ? `Your last press made ${s.last.ops.length} set calls and ${s.last.renders} ${s.last.renders === 1 ? "render" : "renders"}. The cart went from ${s.last.photo} to ${s.last.got}, and you guessed ${s.last.guess}.` : "Nothing pressed yet."}</p>
        <p className="pg-takeaway">A value says what the result is. A function says what to do with the latest result. When the next number depends on the last one, send the function.</p>
      </div>

      <div className="rsnap-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "State as a Snapshot", href: "https://react.dev/learn/state-as-a-snapshot" },
        { title: "Queueing a Series of State Updates", href: "https://react.dev/learn/queueing-a-series-of-state-updates" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rsnap-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.rsnap-code { display: grid; border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; gap: 2px; }
.rsnap-code code { font-size: .8rem; background: none; border: 0; padding: 0; white-space: pre-wrap; }
.rsnap-code button { display: flex; justify-content: space-between; border: 1px solid transparent; background: none; color: var(--ink); text-align: left; padding: 2px 4px; }
.rsnap-code button:hover { border-color: var(--line); background: var(--hl); }
.rsnap-code i { font-style: normal; color: var(--ink-2); }
.rsnap-main .pg-btn code { font-size: .76rem; background: none; border: 0; padding: 0; color: inherit; }
.rsnap-guess { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: .93rem; }
.rsnap-guess input { width: 70px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 8px; font: inherit; }
.rsnap-right { display: grid; gap: 10px; align-content: start; min-width: 0; }
.rsnap-cart { border: 1px solid var(--accent); background: var(--surface); padding: 12px; display: grid; gap: 8px; }
.rsnap-qty { margin: 0; }
.rsnap-qty b { font-family: var(--f-code); font-size: 2rem; line-height: 1; color: var(--accent); margin-right: 6px; }
.rsnap-photo { margin: 0; justify-self: start; border: 1px solid var(--line); border-bottom-width: 8px; background: var(--surface); padding: 4px 10px; font-family: var(--f-code); font-size: .8rem; }
.rsnap-queue { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.rsnap-queue li { display: flex; justify-content: space-between; gap: 8px; border-left: 3px solid var(--good); background: var(--surface); padding: 3px 8px; font-size: .88rem; }
.rsnap-queue li.replace { border-left-color: var(--pain); }
.rsnap-queue b { font-family: var(--f-code); font-size: .8rem; white-space: nowrap; }
.rsnap-say { margin: 0; font-size: .93rem; }
.rsnap-late { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; }
.rsnap-late > div { display: grid; gap: 4px; justify-items: start; }
.rsnap-late p { margin: 0; font-size: .95rem; }
.rsnap-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rsnap-todo li.done { color: var(--good); }
@media (max-width: 640px) { .rsnap-main { grid-template-columns: minmax(0, 1fr); } }
`;
