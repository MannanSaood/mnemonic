"use client";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, PLACES, PREDICT_ANSWER, WIDGETS, init, revealed, standing, step, type Place, type Predict, type Where } from "./model";

interface BoundaryProps { children: ReactNode; onCaught: () => void; fallback: (retry: () => void) => ReactNode }
class Boundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onCaught(); }
  render() { return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children; }
}

const MARK = "Playground error: ";
function Chart({ points }: { points?: number[] }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Without data this line throws while rendering, as it would in a real chart.
  const max = Math.max(...points!.map((p) => p));
  return (
    <section><h4>Spending chart</h4>
      <div className="reb-bars" role="img" aria-label="Spending in the last six months">{points!.map((p, i) => <i key={i} style={{ height: `${(p / max) * 100}%` }} />)}</div>
      <div className="reb-row">
        <button className="pg-btn" onClick={() => { throw new Error(`${MARK}click`); }}>Export (fails in the click)</button>
        <button className="pg-btn" onClick={() => { timer.current = setTimeout(() => { throw new Error(`${MARK}timer`); }, 300); }}>Refresh (fails in a timer)</button>
      </div>
    </section>
  );
}
function Transfer({ onType, onSend }: { onType: (v: string) => void; onSend: () => void }) {
  const [amount, setAmount] = useState("");
  return (
    <section><h4>Transfer</h4>
      <label>Amount<input inputMode="numeric" value={amount} placeholder="for example 250" onChange={(e) => { setAmount(e.target.value); onType(e.target.value); }} /></label>
      <button className="pg-btn" disabled={!amount} onClick={onSend}>Send money</button>
    </section>
  );
}

export default function ErrorBoundariesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  // Errors outside of rendering reach the window and nobody else.
  useEffect(() => {
    const listen = (e: ErrorEvent) => {
      const where = e.error instanceof Error && e.error.message.startsWith(MARK) ? e.error.message.slice(MARK.length) as Where : null;
      if (where) { e.preventDefault(); dispatch({ type: "outside", where }); }
    };
    window.addEventListener("error", listen);
    return () => window.removeEventListener("error", listen);
  }, [dispatch]);

  const caught = () => dispatch({ type: "caught" });
  const sorry = (what: string) => (retry: () => void) => (
    <section className="reb-sorry"><h4>{what} cannot be shown</h4><p>We have been told about it.</p>
      <button className="pg-btn" onClick={() => { dispatch({ type: "retry" }); retry(); }}>Try again</button></section>
  );
  const wrap = (name: string, w: ReactNode) => (s.place === "widgets" ? <Boundary onCaught={caught} fallback={sorry(name)}>{w}</Boundary> : w);
  const page = (
    <div className="reb-grid">
      {wrap(WIDGETS[0], <section><h4>Balance</h4><p className="reb-big">1,840.00</p></section>)}
      {wrap(WIDGETS[1], <Transfer onType={(value) => dispatch({ type: "typed", value })} onSend={() => dispatch({ type: "send" })} />)}
      {wrap(WIDGETS[2], <Chart points={s.data ? [310, 280, 420, 390, 350, 460] : undefined} />)}
    </div>
  );
  const up = standing(s.broken);

  return (
    <PgFrame title="Break one widget" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>The start page of a bank account with three widgets. The boundaries and the errors are real. Only one thing is staged: when there is no boundary, the damage stops at the frame of the example, so that this lesson does not disappear.</p>
        <p className="pg-rule"><b>Type an amount. Then take away the data of the chart.</b></p>
      </div>

      <PgPredict<Predict>
        question="There is no boundary, and the chart throws an error while rendering. What is left on the screen?"
        options={[{ value: "chart", label: "Everything but the chart" }, { value: "page", label: "Nothing" }, { value: "nothing", label: "Everything, with an error in the console" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>React does not leave a half-finished screen. Without a boundary it removes everything that it has drawn.</>}
      />

      <div className="reb-set">
        <div><span className="label">Boundaries</span><PgChoice<Place> label="Boundaries" value={s.place} onChange={(value) => dispatch({ type: "place", value })} options={(Object.keys(PLACES) as Place[]).map((p) => ({ value: p, label: PLACES[p] }))} /></div>
        <div><span className="label">Data for the chart</span><PgChoice<string> label="Data for the chart" value={s.data ? "yes" : "no"} onChange={(v) => dispatch({ type: "data", value: v === "yes" })} options={[{ value: "yes", label: "Complete" }, { value: "no", label: "Missing" }]} /></div>
        <PgButton onClick={() => dispatch({ type: "reload" })}>Reload the page</PgButton>
      </div>

      <div className={"reb-screen" + (s.broken === "page" ? " gone" : "")}>
        <Boundary key={s.visit} onCaught={caught} fallback={s.place === "app" ? sorry("This page") : () => <p className="reb-empty">An empty page. React has removed everything.</p>}>{page}</Boundary>
      </div>

      <dl className="pg-stats">
        <div className={up.length < 2 ? "bad" : ""}><dt>Widgets that work</dt><dd>{up.length} of 3</dd></div>
        <div className={s.lost ? "bad" : ""}><dt>Typed amount</dt><dd>{s.typed || (s.lost ? `${s.lost} lost` : "none")}</dd></div>
        <div><dt>Transfers sent</dt><dd>{s.sent}</dd></div>
        <div className={s.outside.length ? "bad" : ""}><dt>Errors no boundary saw</dt><dd>{s.outside.length}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p aria-live="polite">{s.broken ? `With ${PLACES[s.place].toLowerCase()}, one broken chart left ${up.length} of 3 widgets.${s.lost ? ` The amount ${s.lost} is gone.` : ""}` : s.crashes ? `The chart has crashed ${s.crashes} ${s.crashes === 1 ? "time" : "times"} so far. All widgets are on the screen now.` : "Nothing has crashed yet."}
          {s.outside.length > 0 && ` The last error in a ${s.outside.at(-1) === "click" ? "click handler" : "timer"} reached only the window. The user saw nothing.`}</p>
        <p className="pg-takeaway">{s.broken === "page" ? (s.place === "app" ? "The message is friendlier than an empty page. The transfer is just as impossible." : "A chart that nobody needs right now has taken away the one thing that people came for.")
          : s.broken === "chart" ? (s.data ? "The data is back. The boundary does not know this until somebody tries again." : "The fault stays where it happened. Try again fails for as long as the data is missing.")
            : s.outside.length ? "Boundaries watch rendering. Errors in handlers and timers need a try and catch, and a state that shows them." : "Where would you put a boundary, and what should people still be able to do?"}</p>
      </div>

      <div className="reb-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Component, catching rendering errors", href: "https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary" },
        { title: "createRoot, error handling", href: "https://react.dev/reference/react-dom/client/createRoot#error-logging-in-production" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.reb-set { display: flex; flex-wrap: wrap; gap: 10px 24px; align-items: end; }
.reb-set > div { display: grid; gap: 4px; justify-items: start; }
.reb-screen { border: 1px solid var(--line); background: var(--bg); padding: 12px; min-height: 17em; }
.reb-screen.gone { border-color: var(--pain); }
.reb-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 10px; }
.reb-screen section { border: 1px solid var(--line); background: var(--surface); padding: 10px 12px; display: grid; gap: 8px; align-content: start; justify-items: start; min-width: 0; }
.reb-screen h4, .reb-screen p { margin: 0; }
.reb-screen p { font-size: .95rem; }
.reb-screen p.reb-big { font-family: var(--f-code); font-size: 1.4rem; }
.reb-screen label { display: grid; gap: 3px; width: 100%; font-size: .88rem; color: var(--ink-2); }
.reb-screen input { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--bg); color: var(--ink); padding: 6px 8px; font: inherit; font-size: .95rem; }
.reb-screen section.reb-sorry { border: 1px dashed var(--pain); }
.reb-empty { color: var(--ink-2); font-style: italic; }
.reb-bars { display: flex; align-items: end; gap: 5px; height: 70px; width: 100%; }
.reb-bars i { flex: 1; background: var(--accent); }
.reb-row { display: flex; flex-wrap: wrap; gap: 6px; }
.reb-row .pg-btn { font-size: .82rem; }
.reb-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.reb-todo li.done { color: var(--good); }
`;
