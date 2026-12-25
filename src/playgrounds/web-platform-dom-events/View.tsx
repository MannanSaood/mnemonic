"use client";
import { useEffect, useRef } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PATH, init, step, trip, why, type Mode } from "./model";

const NAMES: Record<string, string> = { TABLE: "table", TR: "row", TD: "cell", BUTTON: "button" };

/** Adds listeners to a table of 1,000 rows that is not in the page, and takes the time. */
function measure(): { each: number; one: number } {
  const table = document.createElement("table");
  for (let i = 0; i < 1000; i++) table.insertRow().insertCell().append(document.createElement("button"));
  const off = new AbortController();
  const t0 = performance.now();
  for (const b of table.querySelectorAll("button")) b.addEventListener("click", () => {}, { signal: off.signal });
  const t1 = performance.now();
  table.addEventListener("click", () => {}, { signal: off.signal });
  const t2 = performance.now();
  off.abort();
  return { each: t1 - t0, one: t2 - t1 };
}

export default function EventsPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const stage = useRef<HTMLDivElement>(null), table = useRef<HTMLTableElement>(null);
  const trace = useRef<{ id: number; shipped: boolean; seen: boolean; path: string[] } | null>(null);
  const lateNow = useRef<number[]>([]);
  lateNow.current = s.rows.filter((r) => r.late).map((r) => r.id);

  // the page: hears a click on the way down and, if nothing stops it, on the way up
  useEffect(() => {
    const el = stage.current!, off = new AbortController();
    el.addEventListener("click", (e) => {
      const button = (e.target as Element).closest<HTMLElement>("button[data-id]");
      if (!button) return;
      const path = e.composedPath();
      trace.current = { id: Number(button.dataset.id), shipped: false, seen: false, path: path.slice(0, path.indexOf(el)).map((n) => NAMES[(n as Element).tagName] ?? "").filter(Boolean) };
      const mine = trace.current;
      setTimeout(() => dispatch({ type: "clicked", ...mine }), 0); // after the whole trip
    }, { capture: true, signal: off.signal });
    el.addEventListener("click", () => { if (trace.current) trace.current.seen = true; }, { signal: off.signal });
    return () => off.abort();
  }, [dispatch]);

  // the two ways to listen. This runs when the way changes, and not when a row arrives.
  useEffect(() => {
    const off = new AbortController(), el = table.current!;
    const ship = (id: string) => { if (trace.current?.id === Number(id)) trace.current.shipped = true; };
    if (s.mode === "one") {
      el.addEventListener("click", (e) => {
        const button = (e.target as Element).closest<HTMLElement>("button[data-id]");
        if (button && el.contains(button)) ship(button.dataset.id!);
      }, { signal: off.signal });
    } else {
      for (const button of el.querySelectorAll<HTMLElement>("button[data-id]")) {
        if (lateNow.current.includes(Number(button.dataset.id))) continue; // arrived after the page was loaded
        button.addEventListener("click", () => ship(button.dataset.id!), { signal: off.signal });
      }
    }
    return () => off.abort();
  }, [s.mode]);

  // the colleague's handler on every button
  useEffect(() => {
    if (!s.stop) return;
    const off = new AbortController();
    for (const button of table.current!.querySelectorAll("button[data-id]")) button.addEventListener("click", (e) => e.stopPropagation(), { signal: off.signal });
    return () => off.abort();
  }, [s.stop, s.rows]);

  const last = s.last;
  const up = last ? trip(last.stopped ? "button" : null).up : [];
  const hears = (name: string) => (last?.mode === "one" ? name === "table" : name === "button" && !last?.late);

  return (
    <PgFrame title="Who hears the click" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Each Ship button got its own listener when the page was loaded. Then a new order arrives and its row is added to the table. What happens when you press Ship in the new row?"
        options={[{ value: "yes", label: "It ships" }, { value: "no", label: "Nothing" }, { value: "error", label: "An error in the console" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.late.each !== null} answer="no"
        explain="The listeners belong to the buttons that existed then. The click happens and travels, and no one is listening to it."
      />
      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>The orders</h4><span className="pg-status done">{s.rows.filter((r) => r.shipped).length} shipped</span></header>
          <div ref={stage} className="wde-stage">
            <table ref={table}>
              <tbody>{s.rows.map((r) => (
                <tr key={r.id} className={r.late ? "late" : ""}><td>{r.id}{r.late && <small> new</small>}</td><td>{r.shipped ? "shipped" : "open"}</td>
                  <td><button type="button" data-id={r.id} aria-label={`Ship order ${r.id}`}>Ship</button></td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="pg-actions"><PgButton primary disabled={s.rows.length >= 6} onClick={() => dispatch({ type: "add" })}>Add an order</PgButton></div>
          <PgChoice<Mode> label="Where the listener is" value={s.mode} options={[{ value: "each", label: "one on each button" }, { value: "one", label: "one on the table" }]} onChange={(mode) => dispatch({ type: "mode", mode })} />
          <button className="pg-btn wde-stop" aria-pressed={s.stop} onClick={() => dispatch({ type: "stop" })}>{s.stop ? "Buttons call stopPropagation() · remove" : "Let the buttons call stopPropagation()"}</button>
        </div>
        <div className="pg-side" aria-live="polite">
          <header><h4>The trip</h4>{last && <span className={"pg-status" + (last.shipped ? " done" : "")}>{last.shipped ? `${last.id} shipped` : "nothing happened"}</span>}</header>
          {last ? <>
            <div key={s.clicks} className={"wde-trip" + (reduced ? "" : " play")}>
              <div><span className="label">Down</span><ol>{PATH.map((p, i) => <li key={p} style={{ animationDelay: `${i * 90}ms` }}>{p}</li>)}</ol></div>
              <div><span className="label">Up</span><ol>{[...PATH].reverse().map((p, i) => <li key={p} className={!up.includes(p) ? "never" : hears(p) ? "hears" : p === "page" ? "page" : ""} style={{ animationDelay: `${(i + 5) * 90}ms` }}>{p}{hears(p) && up.includes(p) ? " ships" : p === "page" && up.includes(p) ? " counts" : !up.includes(p) ? " not reached" : ""}</li>)}</ol></div>
            </div>
            <p className="pg-explain">{why(last)}{last.stopped && " The page did not hear it either, so its counter stands still."}</p>
            <p className="pg-note">Your browser reported the path {last.path.join(", ")}, then the page.</p>
          </> : <p className="pg-empty">Press Ship in one of the rows.</p>}
          <dl className="pg-stats wde-stats">
            <div><dt>Your clicks</dt><dd>{s.clicks}</dd></div>
            <div className={s.seen < s.clicks ? "bad" : ""}><dt>Counted by the page</dt><dd>{s.seen}</dd></div>
          </dl>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Is it about speed?</span>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "measured", ...measure() })}>Measure with 1,000 rows</PgButton></div>
        {s.measured && <p className="pg-explain" aria-live="polite">1,000 listeners took your browser {s.measured.each.toFixed(1)} ms, and one took {s.measured.one.toFixed(1)} ms. {s.measured.each < 16 ? "That is less than one picture on the screen. Speed is a small reason. Rows that come and go are the large one." : "On this device the time can be noticed as well."}</p>}
      </div>

      {s.late.each !== null && s.late.one !== null && (
        <div className="pg-result">
          <span className="label">Your new rows</span>
          <p>With a listener on each button, your new row {s.late.each ? "worked" : "did nothing"}. With one listener on the table it {s.late.one ? "worked" : "did nothing"}, and nobody had to touch the row. The page counted {s.seen} of your {s.clicks} clicks.</p>
          <p className="pg-takeaway">Listen where things stay, and ask where the click came from. Be careful with stopPropagation, because you cannot see who is waiting further up.</p>
        </div>
      )}
      <PgSources links={[
        { title: "MDN, Event bubbling", href: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Event_bubbling" },
        { title: "MDN, addEventListener", href: "https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wde-stage { border: 1px solid var(--line); background: var(--surface); padding: 8px; }
.wde-stage table { width: 100%; border-collapse: collapse; font-size: .92rem; }
.wde-stage td { border-top: 1px solid var(--line); padding: 5px 6px; }
.wde-stage tr:first-child td { border-top: 0; }
.wde-stage td:last-child { text-align: right; }
.wde-stage tr.late { background: var(--good-bg); }
.wde-stage small { color: var(--good); }
.wde-stage button { border: 1px solid var(--ink-2); background: var(--bg); padding: 5px 14px; min-height: 34px; }
.wde-stop[aria-pressed="true"] { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
.wde-trip { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.wde-trip ol { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; }
.wde-trip li { border: 1px solid var(--line); background: var(--surface); padding: 3px 8px; font-family: var(--f-code); font-size: .7rem; }
.wde-trip li.hears { border-color: var(--good); background: var(--good-bg); color: var(--good); }
.wde-trip li.page { border-color: var(--accent); background: var(--hl); }
.wde-trip li.never { border-style: dashed; color: var(--ink-2); background: none; }
.wde-trip.play li { animation: pg-hop .3s var(--ease) both; }
.wde-stats { grid-template-columns: 1fr 1fr; }
`;
