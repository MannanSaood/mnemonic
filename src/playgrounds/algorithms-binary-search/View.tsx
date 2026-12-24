"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, N, QUESTIONS, duration, init, label, middle, scanTests, solved, step, summary, truth, valueReport, wrong,
  type Question, type State,
} from "./model";

const short = (st: State, i: number, seen: boolean) =>
  st.q === "event" ? (seen ? label("event", st.round, i).slice(3) : "··") : label(st.q, st.round, i);

function Strip({ st, onTest }: { st: State; onTest: (i: number) => void }) {
  const inf = QUESTIONS[st.q], over = solved(st);
  return (
    <div className={"bse-strip" + (st.q === "pool" ? " bse-swap" : "")} role="group" aria-label={`63 candidates in order. ${st.lo} are known ${inf.no}, ${N - st.hi} are known ${inf.yes}, ${st.hi - st.lo} are open.`}>
      {Array.from({ length: N }, (_, i) => {
        const side = i < st.lo ? "no" : i >= st.hi ? "yes" : "open";
        const seen = st.tests.includes(i);
        const missed = over && side === "no" && truth(st.q, st.round, i);
        const word = side === "open" ? "open" : missed ? `ruled out as ${inf.no}, really ${inf.yes}` : side === "no" ? inf.no : inf.yes;
        return (
          <button key={i} onClick={() => onTest(i)} disabled={over}
            className={`bse-cell ${side}${seen ? " seen" : ""}${over && i === st.lo ? " answer" : ""}${missed ? " missed" : ""}`}
            aria-label={`${inf.item} ${st.q === "event" ? i + 1 : label(st.q, st.round, i)}: ${word}${seen ? ", tested" : ""}`}>
            {short(st, i, seen || over)}
          </button>
        );
      })}
    </div>
  );
}

const OPTIONS = (Object.keys(QUESTIONS) as Question[]).map((q) => ({ value: q, label: QUESTIONS[q].label }));

export default function BoundaryPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const inf = QUESTIONS[st.q], over = solved(st), open = st.hi - st.lo, value = valueReport(st);
  return (
    <PgFrame title="Find where the answer flips" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="63 builds have shipped since the last one known to be fast. One of them made p99 slow, and it has stayed slow since. A load test takes 4 minutes per build. How many tests do you need, at most, to name that build?"
        options={[{ value: "6", label: "6" }, { value: "32", label: "About 32" }, { value: "63", label: "Up to 63" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="6"
        explain={<>There are 64 possible answers: one for each build, plus &quot;none of them&quot;. Each test in the middle halves what is left, and 64 halves to 1 in 6 steps. It works although nobody knew a value to look for. The builds are in order and the answer to &quot;is it slow?&quot; changes once.</>}
      />

      <div className="pg-req">
        <span className="label">The question</span>
        <PgChoice<Question> label="The question" value={st.q} options={OPTIONS} onChange={(q) => dispatch({ type: "question", q })} />
        <p><b>{inf.ask}</b></p>
      </div>

      <div className="pg-card">
        <span className="label">Pick a {inf.item} to test · {open ? `${open} open` : "nothing left open"}</span>
        <Strip st={st} onTest={(i) => dispatch({ type: "test", i })} />
        <p className={"bse-key" + (st.q === "pool" ? " bse-swap" : "")}><i className="k-no" /> {inf.no} <i className="k-open" /> open <i className="k-yes" /> {inf.yes} <i className="k-seen" /> tested</p>
        <p className="bse-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "middle" })} disabled={over}>Test the middle{over ? "" : `: ${st.q === "event" ? `event ${middle(st) + 1}` : label(st.q, st.round, middle(st))}`}</PgButton>
          <PgButton onClick={() => dispatch({ type: "finish" })} disabled={over}>Halve to the end</PgButton>
          {st.q !== "relapse" && <PgButton primary={over} onClick={() => dispatch({ type: "again" })}>New hidden answer</PgButton>}
        </div>
        <dl className="pg-stats">
          <div><dt>Tests so far</dt><dd>{st.tests.length}</dd></div>
          <div><dt>Time spent</dt><dd>{inf.minutes ? duration(st.tests.length * inf.minutes) : "instant"}</dd></div>
          <div><dt>Still open</dt><dd>{open}</dd></div>
          <div className={over && wrong(st) ? "bad" : ""}><dt>{over ? "Scan needs" : "Answer"}</dt><dd>{over ? `${scanTests(st.q, st.round)} tests` : "hidden"}</dd></div>
        </dl>
      </div>

      {over && (
        <div className="pg-result" aria-live="polite">
          <span className="label">{wrong(st) ? "A convincing wrong answer" : "Your search"}</span>
          <p className="pg-takeaway">{summary(st)}</p>
          {value && <p className="pg-rule">{value}</p>}
        </div>
      )}

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="bse-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Brent Yorgey, Better binary search", href: "https://byorgey.wordpress.com/2023/01/01/competitive-programming-in-haskell-better-binary-search/" },
        { title: "the git bisect manual", href: "https://git-scm.com/docs/git-bisect" },
        { title: "David Galles's search visualization", href: "https://www.cs.usfca.edu/~galles/visualization/Search.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.bse-strip { display: grid; grid-template-columns: repeat(21, minmax(0, 1fr)); gap: 3px; }
.bse-cell { border: 1px solid var(--line); padding: 7px 0; font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .56rem; text-align: center; min-width: 0; overflow: hidden; background: var(--surface); color: var(--ink); }
.bse-cell.no { background: var(--good-bg); color: var(--good); }
.bse-cell.yes { background: var(--pain-bg); color: var(--pain); }
.bse-swap .bse-cell.no { background: var(--pain-bg); color: var(--pain); } .bse-swap .bse-cell.yes { background: var(--good-bg); color: var(--good); }
.bse-cell.seen { border: 2px solid currentColor; padding: 6px 0; font-weight: 700; }
.bse-cell.yes.answer { background: var(--pain); color: var(--bg); } .bse-swap .bse-cell.yes.answer { background: var(--good); color: var(--bg); }
.bse-cell.no.missed { background: repeating-linear-gradient(45deg, var(--pain-bg) 0 4px, var(--good-bg) 4px 8px); color: var(--pain); }
.bse-cell:disabled { cursor: default; opacity: 1; }
.bse-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
.bse-key i { display: inline-block; width: 10px; height: 10px; margin: 0 3px 0 8px; border: 1px solid var(--line); }
.bse-key i:first-child { margin-left: 0; }
.bse-key .k-no { background: var(--good-bg); border-color: var(--good); } .bse-key .k-yes { background: var(--pain-bg); border-color: var(--pain); } .bse-key.bse-swap .k-no { background: var(--pain-bg); border-color: var(--pain); } .bse-key.bse-swap .k-yes { background: var(--good-bg); border-color: var(--good); }
.bse-key .k-seen { border: 2px solid var(--ink-2); }
.bse-note { margin: 0; min-height: 2.8em; }
.bse-list { list-style: none; padding-left: 0 !important; }
.bse-list li.got { color: var(--good); }
@media (max-width: 760px) { .bse-strip { grid-template-columns: repeat(9, minmax(0, 1fr)); } .bse-cell { font-size: .62rem; } }
`;
