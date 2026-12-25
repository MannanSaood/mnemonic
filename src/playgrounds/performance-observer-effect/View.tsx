"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { QUESTIONS, Q_IDS, TOOLS, T_IDS, answers, cost, fits, good, init, money, revealed, seems, solved, step, type Guess, type QId, type TId } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "small", label: "0.4 percent of a CPU" },
  { value: "part", label: "40 percent of a CPU" },
  { value: "four", label: "4 whole CPUs" },
];
const SHORT: Record<QId, string> = { cache: "Slow lookups", disk: "Slow disk requests", cpu: "Busy function" };
const time = (us: number) => (us >= 1000 ? `${(us / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })} ms` : `${us.toLocaleString("en-US")} µs`);

export default function BudgetPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const q = QUESTIONS[st.q], t = st.picks[st.q], c = t ? cost(st.q, t) : 0, n = solved(st);
  return (
    <PgFrame title="Stay within the budget" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Three questions about a service in production. <b>A tool may use one percent of a CPU.</b> Find one for each question that fits and also answers it.</p>

      <PgPredict<Guess>
        question="The service makes 200,000 cache lookups per second. Writing a log line takes 20 µs. What does one line per lookup cost?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="four"
        explain="200,000 times 20 µs is 4 seconds of work in every second."
      />

      <div className="pg-card">
        <span className="label">1 · The question</span>
        <PgChoice<QId> label="The question" value={st.q} onChange={(x) => dispatch({ type: "question", value: x })}
          options={Q_IDS.map((x) => ({ value: x, label: `${SHORT[x]}${st.picks[x] && good(x, st.picks[x]!) ? " ✓" : ""}` }))} />
        <p className="poe-ask"><b>{q.ask}</b> There are {q.perSec.toLocaleString("en-US")} {q.event} per second. One takes {time(q.takesUs)}.</p>
      </div>

      <div className="pg-card">
        <span className="label">2 · The tool</span>
        <div className="poe-tools" role="group" aria-label="The tool">
          {T_IDS.map((x: TId) => (
            <button key={x} type="button" aria-pressed={t === x} onClick={() => dispatch({ type: "pick", value: x })}>
              <b>{TOOLS[x].name}</b><small>{TOOLS[x].does}, {TOOLS[x].us} µs</small>
            </button>
          ))}
        </div>
        <dl className="pg-stats">
          <div className={t && !fits(st.q, t) ? "bad" : ""}><dt>It costs</dt><dd>{t ? money(c) : "–"}</dd></div>
          <div className={t && !answers(st.q, t) ? "bad" : ""}><dt>Answers the question</dt><dd>{t ? (answers(st.q, t) ? "yes" : "no") : "–"}</dd></div>
          <div className={t && seems(st.q, t) > q.takesUs * 1.5 ? "bad" : ""}><dt>Each now takes</dt><dd>{t ? time(seems(st.q, t)) : "–"}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">{n} of 3 questions</span>
        <p>{!t ? "Pick a tool to see what it costs here."
          : good(st.q, t) ? `${TOOLS[t].name} fits: ${money(c)}, and the question is answered.${n === 3 ? " All three questions have a tool now." : ""}`
          : !answers(st.q, t) ? `${TOOLS[t].lacks[st.q]}${fits(st.q, t) ? "" : ` It would also cost ${money(c)}.`}`
          : `It would answer the question, for ${money(c)}. That is ${Math.round(c / 0.01).toLocaleString("en-US")} times the budget.`}</p>
        <p className="pg-takeaway">Multiply before you switch it on. The same tool is free for a rare event and ruinous for a frequent one.</p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, strace overhead", href: "https://www.brendangregg.com/blog/2014-05-11/strace-wow-much-syscall.html" },
        { title: "perf-stat manual", href: "https://man7.org/linux/man-pages/man1/perf-stat.1.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.poe-ask { margin: 0; font-size: .92rem; }
.poe-tools { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 6px; }
.poe-tools button { display: grid; gap: 2px; text-align: left; padding: 6px 9px; border: 1px solid var(--line); background: var(--surface); color: inherit; font: inherit; font-size: .88rem; cursor: pointer; }
.poe-tools button small { color: var(--ink-2); font-size: .76rem; }
.poe-tools button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.poe-tools button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;
