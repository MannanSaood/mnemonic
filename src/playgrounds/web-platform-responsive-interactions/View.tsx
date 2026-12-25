"use client";
import { useEffect, useRef, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COST, COUNT, GAP, GOOD, LIMIT, ORDERS, SLICE, WORD, init, same, step, total, worst, type Device, type Key, type Rows, type Setup, type Way } from "./model";

const PART: Record<keyof Key, string> = { wait: "waiting", work: "your code", draw: "drawing" };
const KEYS = Object.keys(PART) as (keyof Key)[];
const WAY: Record<Way, string> = { all: "search, then show", first: "letter first" };
const ROWS: Record<Rows, string> = { all: "all matches", fifty: `first ${LIMIT}` };
const DEVICE: Record<Device, string> = { phone: "slow phone", own: "this computer" };
const ms = (n: number) => `${Math.round(n)} ms`;
const name = (s: Setup) => `${WAY[s.way]}, ${ROWS[s.rows]}, ${DEVICE[s.device]}`;
const burn = (time: number) => { const end = performance.now() + time; while (performance.now() < end); };

export default function InteractionPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [typing, setTyping] = useState(false), [status, setStatus] = useState("");
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  const newest = useRef(0), round = useRef(0), timers = useRef<number[]>([]);
  const stop = () => { newest.current++; round.current++; timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => stop, []);

  /** Draws the rows for real. The phone needs longer, and that is added when the browser draws. */
  function show(found: string[], setup: Setup) {
    const rows = document.createDocumentFragment();
    for (const text of found) { const row = document.createElement("div"); row.textContent = text; rows.append(row); }
    list.current?.replaceChildren(rows);
    requestAnimationFrame(() => burn(found.length * COST[setup.device].row));
    setStatus(`${found.length} orders listed`);
  }

  function handle(text: string, at: number, setup: Setup, after?: () => void) {
    const begin = performance.now(), mine = ++newest.current, turn = round.current, word = text.trim().toLowerCase();
    const found: string[] = [], per = COST[setup.device].search / COUNT;
    let next = 0;
    /** Looks at orders for some time. True when it is finished. */
    const look = (time: number) => {
      const start = performance.now(), first = next;
      while (next < COUNT) {
        if (ORDERS[next].toLowerCase().includes(word)) found.push(ORDERS[next]);
        next++;
        if (setup.rows === "fifty" && found.length === LIMIT) next = COUNT;
        else if (next % 20 === 0) {
          const behind = (next - first) * per - (performance.now() - start);
          if (behind > 0) burn(behind);
          if (performance.now() - start >= time) return next === COUNT;
        }
      }
      return true;
    };
    if (setup.way === "all") { look(Infinity); show(found, setup); }
    else {
      const go = () => {
        if (mine !== newest.current) return;
        if (look(SLICE)) show(found, setup); else timers.current.push(window.setTimeout(go));
      };
      requestAnimationFrame(() => timers.current.push(window.setTimeout(go)));
    }
    const end = performance.now();
    requestAnimationFrame(() => {
      const { port1, port2 } = new MessageChannel(); // comes right after the browser has drawn
      port1.onmessage = () => {
        port1.close();
        if (turn === round.current) dispatch({ type: "key", setup, key: { wait: Math.max(0, begin - at), work: end - begin, draw: performance.now() - end } });
        after?.();
      };
      port2.postMessage(0);
    });
  }

  function type() {
    stop();
    dispatch({ type: "start" });
    setTyping(true);
    if (input.current) input.current.value = "";
    const setup = s.setup, start = performance.now() + 200;
    [...WORD].forEach((_, i) => {
      const at = start + i * GAP, text = WORD.slice(0, i + 1);
      timers.current.push(window.setTimeout(() => {
        if (input.current) input.current.value = text;
        handle(text, at, setup, i === WORD.length - 1 ? () => setTyping(false) : undefined);
      }, at - performance.now()));
    });
  }

  const change = (c: Partial<Setup>) => { stop(); setTyping(false); dispatch({ type: "setup", change: c }); };
  const now = s.runs.find((r) => same(r.setup, s.setup));
  const bad = now && worst(now.keys), long = bad && KEYS.reduce((a, b) => (bad[b] > bad[a] ? b : a));
  const max = Math.max(GOOD, ...s.runs.map((r) => total(worst(r.keys)))) * 1.02;
  const sorted = [...s.runs].sort((a, b) => total(worst(a.keys)) - total(worst(b.keys)));
  const fast = sorted[0], slow = sorted[sorted.length - 1];

  return (
    <PgFrame title="Your own key presses" onReset={() => { stop(); setTyping(false); setStatus(""); if (input.current) input.current.value = ""; list.current?.replaceChildren(); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<keyof Key>
        question={`A slow phone needs ${COST.phone.search} ms to search ${COUNT} orders. Somebody types five letters, one every ${GAP} ms. The last letter appears far too late. What takes most of that time?`}
        options={[{ value: "work", label: "Its own search" }, { value: "wait", label: "Waiting for the earlier ones" }, { value: "draw", label: "Drawing the list" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.runs.length > 0 && !typing} answer="wait"
        explain="Each search takes longer than the pause between two letters. The delay is handed on from letter to letter, and the last one gets all of it."
      />
      <div className="pg-card">
        <div className="wri-set">
          <span>Handler</span><PgChoice<Way> label="Handler" value={s.setup.way} options={(["all", "first"] as Way[]).map((v) => ({ value: v, label: WAY[v] }))} onChange={(way) => change({ way })} />
          <span>Rows</span><PgChoice<Rows> label="Rows" value={s.setup.rows} options={(["all", "fifty"] as Rows[]).map((v) => ({ value: v, label: ROWS[v] }))} onChange={(rows) => change({ rows })} />
          <span>Speed</span><PgChoice<Device> label="Speed" value={s.setup.device} options={(["phone", "own"] as Device[]).map((v) => ({ value: v, label: DEVICE[v] }))} onChange={(device) => change({ device })} />
        </div>
        <label className="wri-box"><span>Search the orders</span><input ref={input} type="text" autoComplete="off" spellCheck={false} placeholder="type quickly, for example table" onInput={(e) => handle(e.currentTarget.value, e.timeStamp, s.setup)} /></label>
        <div className="pg-actions"><PgButton primary onClick={type}>Type &quot;{WORD}&quot; for me</PgButton></div>
        <div ref={list} className="wri-list" tabIndex={0} role="region" aria-label="Orders found" />
        <p className="pg-note" aria-live="polite">{status || "No search yet."}</p>
      </div>

      {s.runs.length > 0 && (
        <div className="pg-card">
          <span className="label">The slowest key of each setting</span>
          <p className="wri-key">{KEYS.map((k) => <span key={k}><i className={`wri-${k}`} />{PART[k]}</span>)}</p>
          <ul className="wri-runs">
            {s.runs.map((r) => {
              const w = worst(r.keys);
              return (
                <li key={name(r.setup)} className={r === now ? "wri-now" : ""}><span>{name(r.setup)}</span><b className={total(w) <= GOOD ? "wri-good" : ""}>{ms(total(w))}</b>
                  <div className="wri-bar" role="img" aria-label={KEYS.map((k) => `${PART[k]} ${ms(w[k])}`).join(", ")}>
                    {KEYS.map((k) => <i key={k} className={`wri-${k}`} style={{ width: `${(w[k] / max) * 100}%` }} />)}
                    <em style={{ left: `${(GOOD / max) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="pg-explain">{bad && long ? `With this setting, ${now!.keys.length} keys were measured. In the slowest one, ${PART[long]} took most: ${ms(bad[long])} of ${ms(total(bad))}.` : "This setting is not measured yet."} The line marks {GOOD} ms.</p>
        </div>
      )}
      {slow && fast !== slow && !typing && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Measured in your browser</span>
          <p>The slowest key took {ms(total(worst(slow.keys)))} with &quot;{name(slow.setup)}&quot;, and {ms(total(worst(fast.keys)))} with &quot;{name(fast.setup)}&quot;.</p>
          <p className="pg-takeaway">{fast.setup.way === "first" ? "The search is as slow as before. The letter no longer waits for it, and searches for old text are given up."
            : fast.setup.rows === "fifty" ? "Fewer rows help while there are many matches. A rare word still looks at all orders. Try the letter first." : "A faster computer hides the problem. Your readers do not all have one."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "web.dev, Interaction to Next Paint", href: "https://web.dev/articles/inp" },
        { title: "web.dev, Optimize Interaction to Next Paint", href: "https://web.dev/articles/optimize-inp" },
        { title: "MDN, Scheduler: yield()", href: "https://developer.mozilla.org/en-US/docs/Web/API/Scheduler/yield" },
      ]} />
      <p className="pg-note">The keys, the list and the times are real. The search is slowed down on purpose, and the phone setting makes it four times slower still. Browsers do not draw hidden tabs, so keep this one in front.</p>
    </PgFrame>
  );
}

const CSS = `
.wri-set { display: grid; grid-template-columns: 4.6em minmax(0, 1fr); gap: 6px 10px; align-items: center; font-size: .92rem; }
.wri-set .pg-choice { justify-self: start; }
.wri-box { display: grid; gap: 3px; font-size: .92rem; }
.wri-box input { width: 100%; font: inherit; font-size: 1rem; min-height: 40px; padding: 6px 10px; border: 1px solid var(--ink-2); background: var(--surface); color: var(--ink); }
.wri-list { height: 132px; overflow: auto; border: 1px solid var(--line); background: var(--surface); padding: 4px 10px; font-family: var(--f-code); font-size: .8rem; line-height: 1.6; }
.wri-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .84rem; }
.wri-key i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; }
.wri-wait { background: var(--pain); } .wri-work { background: var(--accent); } .wri-draw { background: var(--ink-2); }
.wri-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; font-size: .9rem; }
.wri-runs li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 10px; margin: 0; }
.wri-runs li.wri-now span { font-weight: 600; }
.wri-runs b { font-family: var(--f-code); font-size: .8rem; color: var(--pain); } .wri-runs b.wri-good { color: var(--good); }
.wri-bar { grid-column: 1 / -1; position: relative; display: flex; height: 16px; background: var(--surface-2); }
.wri-bar i { height: 100%; }
.wri-bar em { position: absolute; top: -3px; bottom: -3px; width: 2px; background: var(--ink); }
`;
