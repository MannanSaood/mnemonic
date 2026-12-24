"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CAUSES, CHALLENGES, INCIDENTS, MAX_CHECKS, MINUTES, PLACE_NAME, QUESTIONS,
  average, bestQuestion, byId, challengeDone, halving, init, leftOf, oneByOne, splitOf, step, truthOf,
  type Check, type Place, type State,
} from "./model";

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const AVG_HALF = average((id) => halving(id).checks), AVG_ONE = average(oneByOne);

function describe(c: Check): string {
  if (c.kind === "question") { const q = QUESTIONS.find((x) => x.id === c.id)!; return `${q.ask} ${c.answer ? q.yes : q.no}`; }
  return `${byId(c.id).name}: ${c.answer ? "that is it." : "looks healthy."}`;
}
const lesson = (c: Check) => (c.before === c.after ? "Told you nothing: every cause left gives the same answer." : `Ruled out ${plural(c.before - c.after, "cause")}, ${c.after} left.`);

function takeaway(s: State): string {
  const truth = truthOf(s), n = s.checks.length, singles = s.checks.filter((c) => c.kind === "cause").length;
  const wasted = s.checks.filter((c) => c.before === c.after).length;
  if (s.status === "late") return singles > 2 ? "Checking one cause at a time removes one cause at a time. Ask something that a whole group of them would answer differently." : wasted ? "A check whose answer you already know costs as much as a useful one. Before each check, ask what you would do after a yes and after a no." : "Close. Look for the question that leaves the fewest causes in the worst case.";
  if (n === 1) return "A lucky guess, and it was the right first look this time. It pays off once in a while. The other incidents show what the habit costs on average.";
  if (n <= halving(truth).checks) return `Each check removed a good part of what was left, so ${plural(n, "check")} dealt with ${CAUSES.length} causes. You never had to guess the answer to find it.`;
  return "Found in time. Compare your checks with the split bars: the ones that removed the most were questions where yes and no were both quite possible.";
}

export default function TroubleshootingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const left = leftOf(st), truth = truthOf(st), over = st.status !== "open";
  const asked = new Set(st.checks.map((c) => c.id));
  const best = bestQuestion(left);
  const knowsChange = asked.has("change");

  return (
    <PgFrame title="Twelve causes, five checks" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Since 14:05, 8% of orders fail. There are 12 possible causes and one is true. If you choose every check well, what is the most checks you need?"
        options={[{ value: "4", label: "4" }, { value: "7", label: "7" }, { value: "11", label: "11" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.ended} answer="4"
        explain={`Four. A check that splits the causes in half takes 12 to about 6, then 3, then 1 or 2. Going through them one at a time takes ${AVG_ONE.toFixed(0)} on average.`}
      />
      {!st.started ? (
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Take the page</PgButton></div>
      ) : (
        <>
          <div className="pg-card">
            <div className="tm-head">
              <PgChoice<string> label="Incident" value={String(st.incident)} onChange={(v) => dispatch({ type: "incident", n: Number(v) })}
                options={INCIDENTS.map((_, i) => ({ value: String(i), label: `${st.won.includes(i) ? "✓ " : ""}Incident ${i + 1}` }))} />
              <span className="tm-budget" role="img" aria-label={`${st.checks.length} of ${MAX_CHECKS} checks used`}>
                {Array.from({ length: MAX_CHECKS }, (_, i) => <i key={i} className={i < st.checks.length ? "used" : ""} />)}
              </span>
            </div>
            <p className="pg-note">Rolling back everything did not stop the failures, so you need the cause. Each check takes {MINUTES} minutes and you have time for {MAX_CHECKS}. Ask a question below, or click a cause to check only that one.</p>
            <div className="tm-map">
              {(Object.keys(PLACE_NAME) as Place[]).map((place) => (
                <div key={place} className="tm-col">
                  <span className="tm-k">{PLACE_NAME[place]}</span>
                  {CAUSES.filter((c) => c.place === place).map((c) => {
                    const out = !st.left.includes(c.id), hit = over && c.id === truth;
                    return (
                      <button key={c.id} className={"tm-cause" + (out ? " out" : "") + (hit ? " hit" : "")} disabled={over || out}
                        onClick={() => dispatch({ type: "check", id: c.id })} aria-label={`${c.name}${out ? ", ruled out" : hit ? ", the cause" : ". Check only this cause"}`}>
                        {c.name}{knowsChange && c.changed && <small>changed today</small>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="tm-line" aria-live="polite"><b>{left.length}</b> of {CAUSES.length} causes left, <b>{MAX_CHECKS - st.checks.length}</b> {MAX_CHECKS - st.checks.length === 1 ? "check" : "checks"} to go.</p>
          </div>

          {!over && (
            <div className="pg-card">
              <div className="tm-head">
                <span className="label">Ask the system a question</span>
                <PgButton onClick={() => dispatch({ type: "splits", on: !st.splits })}>{st.splits ? "Hide the splits" : "Show how each one splits"}</PgButton>
              </div>
              <div className="tm-qs">
                {QUESTIONS.map((q) => {
                  const s = splitOf(q, left), dead = s.yes === 0 || s.no === 0;
                  return (
                    <button key={q.id} className="tm-q" disabled={asked.has(q.id)} onClick={() => dispatch({ type: "ask", id: q.id })}>
                      <span>{q.ask}</span>
                      {st.splits && !asked.has(q.id) && (
                        <span className={"tm-split" + (dead ? " dead" : "")}>
                          <span className="tm-bar" aria-hidden="true"><i style={{ width: `${s.chance * 100}%` }} /></span>
                          <span>{dead ? "answer already known" : `yes leaves ${s.yes}, no leaves ${s.no}`}{best?.id === q.id && " · most even"}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {st.splits && <p className="pg-note">The bar shows how likely a yes is. Something that changed today counts as four times as likely as something that did not, because most outages start with a change.</p>}
            </div>
          )}

          {st.checks.length > 0 && (
            <div className="pg-card">
              <span className="label">Your notes</span>
              <ol className="tm-log" aria-live="polite">
                {st.checks.map((c, i) => <li key={i} className={c.before === c.after ? "none" : ""}><span>{describe(c)}</span> <b>{lesson(c)}</b></li>)}
              </ol>
            </div>
          )}

          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="tm-ch">{CHALLENGES.map((ch) => { const d = challengeDone(st, ch.id); return <li key={ch.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{ch.text}</li>; })}</ol>
          </div>

          {over && (
            <div className="pg-result" aria-live="polite">
              <span className="label">{st.status === "found" ? "Found it" : "Out of time"}</span>
              <p>The cause was: <b>{byId(truth).name.toLowerCase()}</b>. You used {plural(st.checks.length, "check")}, {st.checks.length * MINUTES} minutes{st.status === "late" ? `, and still had ${st.left.length} causes on the list` : ""}.</p>
              <table className="tm-table">
                <thead><tr><th>Method</th><th>This incident</th><th>Average</th></tr></thead>
                <tbody>
                  <tr><td>You</td><td>{st.status === "found" ? st.checks.length : `over ${MAX_CHECKS}`}</td><td>–</td></tr>
                  <tr><td>Most even split</td><td>{halving(truth).checks}</td><td>{AVG_HALF.toFixed(1)}</td></tr>
                  <tr><td>One at a time, most familiar first</td><td>{oneByOne(truth)}</td><td>{AVG_ONE.toFixed(1)}</td></tr>
                </tbody>
              </table>
              <p className="pg-takeaway">{takeaway(st)}</p>
              <div className="pg-actions">
                <PgButton primary onClick={() => dispatch({ type: "incident", n: (st.incident + 1) % INCIDENTS.length })}>Next incident</PgButton>
                <PgButton onClick={() => dispatch({ type: "incident", n: st.incident })}>Try this one again</PgButton>
              </div>
            </div>
          )}
        </>
      )}
      <PgSources links={[
        { title: "Julia Evans' debugging puzzles", href: "https://jvns.ca/blog/2021/04/16/notes-on-debugging-puzzles/" },
        { title: "the SRE book's chapter on troubleshooting", href: "https://sre.google/sre-book/effective-troubleshooting/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tm-head { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center; }
.tm-budget { display: inline-flex; gap: 4px; }
.tm-budget i { width: 18px; height: 10px; border: 1px solid var(--ink-2); }
.tm-budget i.used { background: var(--pain); border-color: var(--pain); }
.tm-map { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.tm-col { display: grid; gap: 5px; align-content: start; grid-auto-rows: minmax(0, auto); }
.tm-k { font-family: var(--f-code); font-size: .6rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.tm-cause { border: 1px solid var(--accent); background: var(--surface); color: var(--ink); padding: 6px 7px; font-size: .84rem; line-height: 1.25; min-height: 50px; text-align: left; display: grid; align-content: center; gap: 2px; overflow-wrap: anywhere; transition: opacity .3s; }
.tm-cause small { font-family: var(--f-code); font-size: .6rem; color: var(--pain); }
.tm-cause:disabled { cursor: default; }
.tm-cause.out { opacity: .42; border-color: var(--line); border-style: dashed; text-decoration: line-through; }
.tm-cause.hit { opacity: 1; background: var(--good-bg); border: 2px solid var(--good); text-decoration: none; }
.tm-line { margin: 0; font-size: .95rem; }
.tm-qs { display: grid; gap: 6px; }
.tm-q { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 7px 10px; text-align: left; font-size: .95rem; display: grid; gap: 4px; }
.tm-q:hover:not(:disabled) { border-color: var(--accent); }
.tm-q:disabled { opacity: .45; cursor: default; }
.tm-split { display: grid; grid-template-columns: minmax(60px, 140px) minmax(0, 1fr); gap: 8px; align-items: center; font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.tm-split.dead { color: var(--pain); }
.tm-bar { height: 8px; background: var(--surface-2); border: 1px solid var(--line); }
.tm-bar i { display: block; height: 100%; background: var(--accent); }
.tm-log, .tm-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.tm-log b { color: var(--good); font-weight: 600; } .tm-log .none b { color: var(--pain); }
.tm-ch li.done { color: var(--good); }
.tm-table { width: 100%; border-collapse: collapse; font-size: .92rem; font-variant-numeric: tabular-nums; }
.tm-table th { font-family: var(--f-code); font-size: .6rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.tm-table th, .tm-table td { padding: 5px 6px; border-bottom: 1px solid var(--line); text-align: right; }
.tm-table th:first-child, .tm-table td:first-child { text-align: left; }
@media (max-width: 560px) { .tm-cause { font-size: .74rem; padding: 5px; } }
@media (prefers-reduced-motion: reduce) { .tm-cause { transition: none; } }
`;
