"use client";
import { memo, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GAP, GOALS, LINE_MS, MODE, PREDICT_ANSWER, ROWS, WORD, init, revealed, step, thrown, worst, type Action, type Mode, type Predict, type Rows } from "./model";

const KINDS = ["refund sent", "order paid", "refund refused", "label printed", "card declined"];
/** How often the list function was called. Written while rendering, for the counters only. */
let started = 0;

function Line({ n, query }: { n: number; query: string }) {
  const end = performance.now() + LINE_MS;
  while (performance.now() < end) { /* a line that does real work, on purpose */ }
  const text = `${4000 + n} ${KINDS[n % KINDS.length]}`, i = query ? text.indexOf(query) : -1;
  return <li className={query && i < 0 ? "off" : ""}>{i < 0 ? text : <>{text.slice(0, i)}<mark>{query}</mark>{text.slice(i + query.length)}</>}</li>;
}
const Lines = memo(function Lines({ query, rows }: { query: string; rows: number }) {
  started++;
  return <ul className="rud-lines">{Array.from({ length: rows }, (_, n) => <Line key={n} n={n} query={query} />)}</ul>;
});

const Search = memo(function Search({ mode, rows, send }: { mode: Mode; rows: Rows; send: (a: Action) => void }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [waiting, startTransition] = useTransition();
  const run = useRef({ due: [] as { text: string; at: number; late: number | null }[], finished: 0, latest: "" });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  function update(next: string) {
    run.current.latest = next;
    if (mode === "urgent") { setText(next); setQuery(next); }
    if (mode === "deferred") { setText(next); startTransition(() => setQuery(next)); }
    if (mode === "all") startTransition(() => { setText(next); setQuery(next); });
  }
  function clear() {
    timers.current.forEach(clearTimeout);
    flushSync(() => { setText(""); setQuery(""); });
    run.current = { due: [], finished: 0, latest: "" };
    started = 0;
  }
  function typeForMe() {
    clear();
    const start = performance.now() + 80;
    timers.current = [...WORD].map((_, i) => {
      const next = WORD.slice(0, i + 1), at = start + i * GAP;
      run.current.due.push({ text: next, at, late: null });
      return setTimeout(() => update(next), at - performance.now());
    });
  }

  // The text is on the page: all letters up to this one are visible now.
  useLayoutEffect(() => {
    const now = performance.now(), upTo = run.current.due.findLastIndex((d) => d.text === text);
    run.current.due.forEach((d, i) => { if (i <= upTo && d.late === null) d.late = Math.max(0, now - d.at); });
  }, [text]);
  useLayoutEffect(() => {
    const r = run.current;
    if (query === "") return;
    r.finished++;
    if (query !== r.latest || r.due.some((d) => d.late === null)) return;
    const first = r.due[0]?.at ?? 0, last = r.due[r.due.length - 1]?.at ?? 0;
    send({ type: "ran", run: { mode, rows, started, finished: r.finished, tail: performance.now() - last, letters: r.due.map((d) => ({ text: d.text, at: d.at - first, late: d.late! })) } });
  }, [query, mode, rows, send]);

  return (
    <div className="rud-search">
      <label>Search the log<input value={text} placeholder="type refund" onChange={(e) => { run.current.due.push({ text: e.target.value, at: Math.min(e.timeStamp, performance.now()), late: null }); update(e.target.value); }} /></label>
      <div className="pg-actions"><PgButton primary onClick={typeForMe}>Type &quot;{WORD}&quot; for me</PgButton><PgButton onClick={clear}>Clear</PgButton></div>
      <div className={waiting ? "rud-wait" : ""} aria-busy={waiting}><Lines query={query} rows={rows} /></div>
    </div>
  );
});

const ms = (v: number) => `${Math.round(v)} ms`;

export default function UrgentPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [send] = useState(() => dispatch);
  const [game, setGame] = useState(0);
  const r = s.last, span = r ? Math.max(...r.letters.map((l) => l.at + l.late), r.letters[r.letters.length - 1].at + r.tail, 1) : 1;

  return (
    <PgFrame title="A letter and a slow list" onReset={() => { dispatch({ type: "reset" }); setGame((g) => g + 1); }}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A real React search over a log. Each line works for {LINE_MS} ms on purpose. The button types &quot;{WORD}&quot; with {GAP} ms between the letters. You can also type yourself. All times are measured in your browser.</p>
        <p className="pg-rule"><b>Type with the list as an urgent update, then put it into a transition.</b></p>
      </div>

      <PgPredict<Predict>
        question="You mark the update of the list as a transition. What happens to the work for one list?"
        options={[{ value: "faster", label: "It gets faster" }, { value: "same", label: "It takes as long as before" }, { value: "skipped", label: "Unchanged lines are skipped" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>Every line still needs its {LINE_MS} ms. React may now stop between two lines, show your letter, and start the list again with the new text.</>}
      />

      <div className="rud-set">
        <div><span className="label">The update</span><PgChoice<Mode> label="The update" value={s.mode} onChange={(value) => dispatch({ type: "mode", value })} options={(Object.keys(MODE) as Mode[]).map((m) => ({ value: m, label: MODE[m] }))} /></div>
        <div><span className="label">Lines in the log</span><PgChoice<string> label="Lines" value={String(s.rows)} onChange={(v) => dispatch({ type: "rows", value: Number(v) as Rows })} options={ROWS.map((v) => ({ value: String(v), label: String(v) }))} /></div>
      </div>

      <div className="pg-sides">
        <div className="pg-side"><span className="label">The page</span><Search key={`${game}/${s.mode}/${s.rows}`} mode={s.mode} rows={s.rows} send={send} /></div>
        <div className="pg-side"><span className="label">When each letter appeared</span>
          {!r && <p className="rud-say">Type something. The bars show how long each letter had to wait.</p>}
          {r && <ol className="rud-bars">
            {r.letters.slice(-10).map((l, i) => <li key={i}><code>{l.text.slice(-1) || "⌫"}</code><i><b className={l.late >= 100 ? "late" : ""} style={{ left: `${(l.at / span) * 100}%`, width: `max(3px, ${(l.late / span) * 100}%)` }} /></i><span>{ms(l.late)}</span></li>)}
            <li className="rud-list"><code>list</code><i><b style={{ left: `${(r.letters[r.letters.length - 1].at / span) * 100}%`, width: `max(3px, ${(r.tail / span) * 100}%)` }} /></i><span>{ms(r.tail)}</span></li>
          </ol>}
          <p className="rud-say">The last bar: how long after the last letter the list was right.</p>
        </div>
      </div>

      <dl className="pg-stats">
        <div className={r && worst(r) >= 100 ? "bad" : ""}><dt>Slowest letter</dt><dd>{r ? ms(worst(r)) : "none yet"}</dd></div>
        <div><dt>Lists started</dt><dd>{r ? r.started : 0}</dd></div>
        <div><dt>Thrown away</dt><dd>{r ? thrown(r) : 0}</dd></div>
        <div><dt>List right after</dt><dd>{r ? ms(r.tail) : "none yet"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{(Object.keys(MODE) as Mode[]).filter((m) => s.runs[m]).map((m) => `${MODE[m]}: slowest letter ${ms(worst(s.runs[m]!))}, list right after ${ms(s.runs[m]!.tail)}.`).join(" ") || "No run yet."}</p>
        <p className="pg-takeaway">{!r ? "Two updates follow from one key press: the letter, and the list. They do not have to be equally urgent."
          : r.mode === "urgent" ? (worst(r) < 100 ? "The list is small enough. Nobody would notice a difference, so leave it." : "The letter waits for the whole list, and the next letters queue up behind it.")
            : r.mode === "deferred" ? `The letter comes first. ${thrown(r) ? `React gave up ${thrown(r)} ${thrown(r) === 1 ? "list" : "lists"} that nobody needed any more.` : "The list follows when there is time."} One list still takes about ${s.rows * LINE_MS} ms of work.`
              : "The letter is now part of the slow update. It can only appear together with the list. The text of a field must stay urgent."}</p>
      </div>

      <div className="rud-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "useTransition", href: "https://react.dev/reference/react/useTransition" },
        { title: "useDeferredValue", href: "https://react.dev/reference/react/useDeferredValue" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rud-set { display: flex; flex-wrap: wrap; gap: 10px 24px; }
.rud-set > div { display: grid; gap: 4px; justify-items: start; }
.rud-search { display: grid; gap: 8px; }
.rud-search label { display: grid; gap: 3px; font-size: .88rem; color: var(--ink-2); }
.rud-search input { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font: inherit; font-size: .95rem; }
.rud-wait { opacity: .55; }
.rud-lines { list-style: none; margin: 0; padding: 0; height: 200px; overflow: auto; border: 1px solid var(--line); }
.rud-lines li { padding: 1px 8px; font-family: var(--f-code); font-size: .76rem; border-bottom: 1px solid var(--line); }
.rud-lines li.off { color: var(--ink-2); opacity: .6; }
.rud-lines mark { background: var(--good-bg); color: var(--good); }
.rud-bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; min-height: 13em; align-content: start; }
.rud-bars li { display: grid; grid-template-columns: 2.4em minmax(0, 1fr) 4.6em; gap: 8px; align-items: center; font-size: .82rem; }
.rud-bars i { position: relative; display: block; height: 14px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.rud-bars b { position: absolute; top: 0; bottom: 0; background: var(--accent); }
.rud-bars b.late { background: var(--pain); }
.rud-list { border-top: 1px solid var(--line); padding-top: 5px; }
.rud-list b { background: var(--ink-2); }
.rud-bars span { text-align: right; font-family: var(--f-code); font-size: .74rem; }
.rud-say { margin: 0; font-size: .88rem; color: var(--ink-2); }
.rud-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rud-todo li.done { color: var(--good); }
`;
