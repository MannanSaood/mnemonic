"use client";
import { memo, useEffect, useRef, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, GUARD, LAPTOP, MOBILE, PREDICT_ANSWER, delayFor, find, init, revealed, saved, settled, step, waiting, work, wrong, type Action, type Delays, type Guard, type Predict } from "./model";

let lastId = 0;
/** The simulated server: a timer. It stops working when the signal says so. */
function findCustomers(query: string, delay: number, signal?: AbortSignal) {
  return new Promise<string[]>((resolve, reject) => {
    const timer = setTimeout(() => resolve(find(query)), delay);
    signal?.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); });
  });
}

interface FoundProps { query: string; guard: Guard; delays: Delays; send: (a: Action) => void }
/** The component under test: a real effect that loads the customers for the text it was given. */
const Found = memo(function Found({ query, guard, delays, send }: FoundProps) {
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => {
    if (query === "") return;
    const id = ++lastId, delay = delayFor(query, delays), start = performance.now();
    let old = false;
    const request = new AbortController();
    send({ type: "asked", id, query, delay });
    findCustomers(query, delay, guard === "cancel" ? request.signal : undefined).then((customers) => {
      if (!old) setFound(customers);
      send({ type: "replied", id, used: !old });
    }, () => send({ type: "cancelled", id, after: performance.now() - start }));
    return () => {
      if (guard === "none") return;
      old = true;
      if (guard === "cancel") request.abort();
    };
  }, [query, guard, delays, send]);
  return <ul className="rfr-found">{found.length === 0 ? <li>No list yet</li> : found.map((c) => <li key={c}>{c}</li>)}</ul>;
});

const WORD = { waiting: "waiting", shown: "wrote the list", ignored: "ignored", cancelled: "cancelled" };

export default function FetchRacesPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [send] = useState(() => dispatch);
  const [game, setGame] = useState(0);
  const [typing, setTyping] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const stop = () => { timers.current.forEach(clearTimeout); timers.current = []; setTyping(false); setGame((g) => g + 1); };
  const change = (a: Action) => { stop(); dispatch(a); };
  function typeAnn() {
    change({ type: "clear" });
    setTyping(true);
    timers.current = ["a", "an", "ann"].map((value, i) => setTimeout(() => { dispatch({ type: "query", value }); if (i === 2) setTyping(false); }, 60 + i * 300));
  }
  const preset = s.delays.join() === LAPTOP.join() ? "laptop" : s.delays.join() === MOBILE.join() ? "mobile" : "own";
  const longest = Math.max(...s.asked.map((a) => a.delay), 1);
  const bad = settled(s) && wrong(s);

  return (
    <PgFrame title="Who answers last" onReset={() => change({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A search box asks for customers after each letter, with a real <code>useEffect</code>. The server is a small simulation in this page. Short texts match more customers, so it needs longer for them.</p>
        <p className="pg-rule"><b>Type &quot;ann&quot; and wait for the last reply. Does the list fit the box?</b></p>
      </div>

      <PgPredict<Predict>
        question={`The replies need ${MOBILE.join(", ")} ms. Somebody types a, an, ann. Which list stays on the screen?`}
        options={[{ value: "ann", label: "The one for \"ann\"" }, { value: "a", label: "The one for \"a\"" }, { value: "none", label: "None" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>With the slow connection, the question asked first is answered last. Each reply writes the list, so the oldest text wins.</>}
      />

      <div className="rfr-set">
        <div><span className="label">Guard</span><PgChoice<Guard> label="Guard" value={s.guard} onChange={(value) => change({ type: "guard", value })}
          options={(Object.keys(GUARD) as Guard[]).map((g) => ({ value: g, label: GUARD[g] }))} /></div>
        <div><span className="label">Connection</span><PgChoice<string> label="Connection" value={preset} onChange={(v) => change({ type: "delays", value: v === "laptop" ? LAPTOP : MOBILE })}
          options={[{ value: "mobile", label: "Phone on a train" }, { value: "laptop", label: "Your laptop" }]} /></div>
      </div>
      <div className="rfr-delays">
        {(["a", "an", "ann"] as const).map((q, i) => (
          <label key={q}><span>Reply to &quot;{q}&quot; <b>{s.delays[i]} ms</b></span>
            <input type="range" min={100} max={2500} step={100} value={s.delays[i]}
              onChange={(e) => change({ type: "delays", value: s.delays.map((d, j) => (j === i ? Number(e.target.value) : d)) as Delays })} /></label>
        ))}
      </div>

      <div className="pg-sides">
        <div className={"pg-side rfr-screen" + (bad ? " bad" : "")}>
          <span className="label">The screen</span>
          <label className="rfr-box">Find a customer
            <input value={s.query} placeholder="type a, n, n" disabled={typing} onChange={(e) => dispatch({ type: "query", value: e.target.value })} /></label>
          <div className="pg-actions"><PgButton primary onClick={typeAnn}>Type &quot;ann&quot; for me</PgButton><PgButton onClick={() => change({ type: "clear" })}>Clear</PgButton></div>
          <Found key={game} query={s.query} guard={s.guard} delays={s.delays} send={send} />
          <p className="rfr-say" aria-live="polite">{s.asked.length === 0 ? "Nothing asked yet." : waiting(s) ? "A reply is still on its way." : bad ? `The box says "${s.query}", the list belongs to "${s.shownFor}".` : "The list fits the box."}</p>
        </div>
        <div className="pg-side">
          <span className="label">Requests, in the order they were sent</span>
          <ol className="rfr-asked">
            {s.asked.map((a) => (
              <li key={a.id} className={a.state}>
                <span><code>{a.query}</code> {WORD[a.state]}</span>
                <i style={{ width: `${(a.delay / longest) * 100}%` }}><b className={reduced ? "still" : ""} style={a.state === "waiting" ? { animationDuration: `${a.delay}ms` } : { animation: "none", width: `${(a.worked / a.delay) * 100}%` }} /></i>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Requests</dt><dd>{s.asked.length}</dd></div>
        <div className={bad ? "bad" : ""}><dt>List belongs to</dt><dd>{s.shownFor ?? "nothing"}</dd></div>
        <div><dt>Server worked</dt><dd>{work(s)} ms</dd></div>
        <div><dt>Work saved</dt><dd>{saved(s)} ms</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{!settled(s) ? "Type something and wait until all replies are there." : `You sent ${s.asked.length} ${s.asked.length === 1 ? "request" : "requests"}. The list for "${s.shownFor ?? ""}" stayed, and the box says "${s.query}". The server worked ${work(s)} ms${saved(s) ? `, and cancelling saved ${saved(s)} ms` : ""}.`}</p>
        <p className="pg-takeaway">{bad ? "Nothing failed. Each reply was correct for its own question, and the last one to arrive won."
          : s.guard === "cancel" && saved(s) ? "The list is right and the server could stop early. This works only if the server notices that nobody is waiting."
            : s.guard === "ignore" && settled(s) ? "The old replies still came. They were no longer allowed to write. The server did all the work for nothing."
              : preset === "laptop" ? "With equal delays the order is kept, and the bug hides. That is what you see on your own machine."
                : "The order of the replies is not the order of the questions."}</p>
      </div>

      <div className="rfr-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Fetching data with Effects", href: "https://react.dev/reference/react/useEffect#fetching-data-with-effects" },
        { title: "AbortController on MDN", href: "https://developer.mozilla.org/en-US/docs/Web/API/AbortController" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rfr-set { display: flex; flex-wrap: wrap; gap: 10px 24px; }
.rfr-set > div { display: grid; gap: 4px; justify-items: start; }
.rfr-delays { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 14px; }
.rfr-delays label { display: grid; gap: 2px; font-size: .86rem; min-width: 0; }
.rfr-delays input { width: 100%; min-width: 0; accent-color: var(--accent); }
.rfr-screen.bad { border-color: var(--pain); }
.rfr-box { display: grid; gap: 3px; font-size: .88rem; color: var(--ink-2); }
.rfr-box input { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font: inherit; font-size: .95rem; }
.rfr-found, .rfr-asked, .rfr-todo ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; align-content: start; }
.rfr-found { min-height: 7.4em; }
.rfr-found li { border-bottom: 1px solid var(--line); padding: 2px 0; font-size: .92rem; }
.rfr-screen.bad .rfr-found li { color: var(--pain); }
.rfr-say { margin: 0; font-size: .92rem; min-height: 2.6em; }
.rfr-screen.bad .rfr-say { color: var(--pain); }
.rfr-asked { gap: 8px; min-height: 9em; }
.rfr-asked li { display: grid; gap: 3px; font-size: .86rem; }
.rfr-asked i { display: block; height: 8px; border: 1px solid var(--line); background: var(--surface); }
.rfr-asked b { display: block; height: 100%; width: 0; background: var(--ink-2); animation: rfr-fill linear forwards; }
.rfr-asked b.still { animation: none; }
.rfr-asked .shown b { background: var(--accent); }
.rfr-asked .cancelled b { background: var(--good); }
.rfr-asked .ignored { color: var(--ink-2); }
@keyframes rfr-fill { to { width: 100%; } }
.rfr-todo ul { margin-top: 4px; gap: 3px; font-size: .95rem; }
.rfr-todo li.done { color: var(--good); }
@media (max-width: 560px) { .rfr-delays { grid-template-columns: minmax(0, 1fr); } }
`;
