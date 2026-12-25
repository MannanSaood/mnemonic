"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, DATA_BYTES, PLACE, PLACES, PREDICT_ANSWER, STYLES, STYLE_LABEL,
  answer, challengeDone, init, installedApp, simulate, step, type Place, type Shape, type Style,
} from "./model";

const time = (ms: number) => (ms < 0.1 ? `${(ms * 1000).toFixed(0)} µs` : `${Math.round(ms)} ms`);

export default function RemoteBoundaryPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = simulate(st.place, st.style), scale = simulate(st.place, "series").total;
  const app = installedApp(st.shape, st.split), fields = answer(st.shape, st.split);
  return (
    <PgFrame title="An order screen, near and far" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An order screen needs eight pieces of data, {(DATA_BYTES / 1000).toFixed(1)} kB together. On the server, eight small calls collect them. Now the same screen goes into a phone app.</p>
      </div>

      <PgPredict
        question="On the phone, one call brings the same data as the eight small ones. How do the two compare?"
        options={[{ value: "same", label: "Same data, same time" }, { value: "two", label: "About twice as fast" }, { value: "eight", label: "Almost 8 times as fast" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>123 ms and no longer 960. For answers this small, the time goes into the way there and back. Eight calls pay for it eight times.</>}
      />

      <div className="sawb-ctl">
        <div><span className="label">Where the caller is</span><PgChoice<Place> label="Where the caller is" value={st.place} options={PLACES.map((p) => ({ value: p, label: PLACE[p].label }))} onChange={(place) => dispatch({ type: "place", place })} /></div>
        <div><span className="label">How it asks</span><PgChoice<Style> label="How it asks" value={st.style} options={STYLES.map((s) => ({ value: s, label: STYLE_LABEL[s] }))} onChange={(style) => dispatch({ type: "style", style })} /></div>
      </div>

      <div className="sawb-time" aria-live="polite">
        <p><b>{time(run.total)}</b> until the screen is complete. {run.complete === 1 ? "Calls in a process do not get lost." : `The screen makes ${run.trips} ${run.trips === 1 ? "call" : "calls"}, and on ${(1000 * (1 - run.complete)).toFixed(run.complete > 0.99 ? 1 : 0)} of 1,000 screens a part is missing because a call failed.`}</p>
        <ul>
          {run.bars.map((b) => (
            <li key={b.name}><span>{b.name}</span><div><i style={{ marginLeft: `${(b.start / scale) * 100}%`, width: `${((b.end - b.start) / scale) * 100}%` }} /></div></li>
          ))}
        </ul>
      </div>

      <div className="sawb-bar"><span className="label">What the answer looks like</span>
        <PgChoice<Shape> label="What the answer looks like" value={st.shape} options={[{ value: "rows", label: "The table row" }, { value: "own", label: "A shape of its own" }]} onChange={(shape) => dispatch({ type: "shape", shape })} />
        <PgButton onClick={() => dispatch({ type: "split" })}>{st.split ? "Put the address column back" : "Split the address column in two"}</PgButton>
      </div>
      <div className="sawb-pair">
        <div className="pg-card">
          <span className="label">What the server sends</span>
          <ul className="sawb-fields">{fields.map((f) => <li key={f.name} className={f.note ?? ""}><code>{f.name}: {f.value}</code>{f.note === "leak" && <span>not meant for customers</span>}</li>)}</ul>
        </div>
        <div className={"sawb-app " + (app.address ? "ok" : "bad")} aria-live="polite">
          <span className="label">The app installed last month</span>
          <p>Deliver to: <b>{app.address ?? "undefined"}</b></p>
          <p className="sawb-why">{app.address ? (st.split ? "The server puts the two columns together for it." : "It finds the field it reads.") : "It reads address, and the row no longer has it. You cannot update the phones."}</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="sawb-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.best !== null && st.worst !== null && st.worst > st.best && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your screen</span>
          <p>On the phone your slowest version took {time(st.worst)} and your fastest {time(st.best)}, with the same data.{st.parallelTried ? " Sending calls in parallel helped, and three rounds were left, because some calls need an answer first." : ""}</p>
          <p className="pg-takeaway">Inside a process, use many small calls. Across a network, offer one call for each thing the caller wants to do, and give the answer a shape that you can keep.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Martin Fowler on Remote Facade", href: "https://martinfowler.com/eaaCatalog/remoteFacade.html" },
        { title: "Sam Newman on Backends for Frontends", href: "https://samnewman.io/patterns/architectural/bff/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sawb-ctl { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); }
.sawb-ctl > div, .sawb-bar { display: grid; gap: 4px; justify-items: start; align-content: start; min-width: 0; }
.sawb-bar { gap: 6px; }
.sawb-time { border: 1px solid var(--accent); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; min-width: 0; }
.sawb-time p { margin: 0; font-size: .95rem; }
.sawb-time ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.sawb-time li { display: grid; grid-template-columns: 6.6em minmax(0, 1fr); gap: 8px; align-items: center; font-size: .78rem; font-family: var(--f-code); }
.sawb-time li div { background: var(--surface-2); height: 14px; overflow: hidden; }
.sawb-time li i { display: block; height: 100%; min-width: 2px; background: var(--accent); transition: width .3s, margin-left .3s; }
.sawb-pair { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
.sawb-fields { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.sawb-fields li { display: grid; gap: 1px; justify-items: start; }
.sawb-fields code { font-size: .78rem; overflow-wrap: anywhere; }
.sawb-fields li.new code { background: var(--good-bg); color: var(--good); }
.sawb-fields li.leak code { background: var(--pain-bg); color: var(--pain); }
.sawb-fields span { font-size: .78rem; color: var(--pain); }
.sawb-app { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.sawb-app.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.sawb-app p { margin: 0; font-size: .95rem; }
.sawb-app .sawb-why { color: var(--ink-2); font-size: .88rem; }
.sawb-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.sawb-ch li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .sawb-time li i { transition: none; } }
`;
