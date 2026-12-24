"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { B_PARTS, EXPORTS, LOSING, SIZES, START, SWITCHES, TOTAL, init, play, runOf, step, type Guess, type Place, type Size } from "./model";

const CSS = `
.osrc-strip { display: grid; gap: 0; }
.osrc-op { border: 1px solid var(--line); background: var(--surface); padding: 5px 10px; font-family: var(--f-code); font-size: .76rem; }
.osrc-op.in { border-left: 3px solid var(--accent); }
.osrc-gap { border: 1px dashed transparent; background: transparent; color: var(--ink-2); padding: 5px 10px; font: inherit; font-size: .82rem; text-align: left; cursor: pointer; display: flex; justify-content: space-between; gap: 8px; }
.osrc-gap:hover { border-color: var(--accent); }
.osrc-gap[aria-pressed="true"] { border: 1px solid var(--accent); color: var(--ink); }
.osrc-gap .ok { color: var(--good); }
.osrc-gap .no { color: var(--pain); font-weight: 600; }
.osrc-tr { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.osrc-tr li { display: grid; grid-template-columns: 3.2em minmax(0, 1fr) 2.4em; gap: 8px; font-size: .92rem; border-left: 3px solid var(--line); padding: 2px 0 2px 8px; }
.osrc-tr li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.osrc-tr li span { font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; color: var(--ink-2); padding-top: 3px; }
.osrc-tr li b { text-align: right; font-variant-numeric: tabular-nums; }
.osrc-t { border-collapse: collapse; width: 100%; font-size: .9rem; }
.osrc-t th, .osrc-t td { border-top: 1px solid var(--line); padding: 4px 6px; text-align: left; font-variant-numeric: tabular-nums; }
.osrc-t th { font-weight: 500; color: var(--ink-2); }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "none", label: "None" },
  { value: "one", label: "1" },
  { value: "six", label: `All ${B_PARTS}` },
];
const fmt = (n: number) => n.toLocaleString("en-US");

export default function RacePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const out = s.place ? play(s.place, s.lock) : null;
  const gap = (place: Place, label: string) => {
    const lost = s.tried[place];
    return (
      <button className="osrc-gap" aria-pressed={s.place === place} onClick={() => dispatch({ type: "place", place })}>
        <span>{label}</span>
        {lost !== undefined && <span className={lost ? "no" : "ok"}>{lost ? `${lost} lost` : "nothing lost"}</span>}
      </button>
    );
  };
  const mine = SIZES.map((size) => ({ size, plain: runOf(s, size, false), lock: runOf(s, size, true) }));
  const best = s.runs.filter((r) => !r.lock).at(-1), fixed = s.runs.filter((r) => r.lock).at(-1);
  return (
    <PgFrame title="Where does the timer land?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        One core, two workers. {START} of {TOTAL} parts are done, and the export is published when the count reaches {TOTAL}. <b>Press a place in worker A&apos;s loop to let the timer stop it there. Find the places that lose counts.</b>
      </p>

      <PgPredict<Guess>
        question={`The timer stops A after it read the count and before it writes. B then finishes ${B_PARTS} parts and counts them. How many of B's counts are lost when A continues?`}
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.hit} answer="six"
        explain={`A still has the old count in its register. It writes that plus 1 over everything B did in its time slice.`}
      />

      <PgChoice label="Protection" value={s.lock ? "lock" : "plain"} onChange={(v) => dispatch({ type: "lock", on: v === "lock" })}
        options={[{ value: "plain", label: "count += 1" }, { value: "lock", label: "In a critical section" }]} />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Worker A&apos;s loop. Press a gap</span>
          <div className="osrc-strip">
            {gap("work", "timer lands during the work")}
            <div className="osrc-op">finish the part</div>
            {gap("read", "timer lands here")}
            {s.lock && <div className="osrc-op in">lock</div>}
            <div className={"osrc-op" + (s.lock ? " in" : "")}>read count</div>
            {gap("add", "timer lands here")}
            <div className={"osrc-op" + (s.lock ? " in" : "")}>add 1</div>
            {gap("write", "timer lands here")}
            <div className={"osrc-op" + (s.lock ? " in" : "")}>write count</div>
            {s.lock && <div className="osrc-op in">unlock</div>}
            {gap("after", "timer lands here")}
          </div>
        </div>
        <div className="pg-card" aria-live="polite">
          <span className="label">What happened, and the count</span>
          {!out ? <p className="pg-empty">The timer has not fired yet.</p> : <>
            <ol className="osrc-tr">
              {out.lines.map((l, i) => <li key={i} className={l.bad ? "bad" : ""}><span>{l.who}</span>{l.text}<b>{l.count}</b></li>)}
            </ol>
            <p><b>{out.count} of {TOTAL}.</b> {out.lost
              ? `All parts are finished, and the count will never reach ${TOTAL}. The export hangs.`
              : out.waited ? "B had to wait a moment, and nothing was lost. The export is published." : "The export is published."}</p>
          </>}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">How rare is it?</span>
        <p className="pg-note">Now the timer picks the place. Each export gets {SWITCHES} switches at random instructions. How long is one round of the loop?</p>
        <PgChoice label="Instructions in one round" value={String(s.size)} onChange={(v) => dispatch({ type: "size", size: Number(v) as Size })}
          options={SIZES.map((n) => ({ value: String(n), label: `${fmt(n)} instructions` }))} />
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run {fmt(EXPORTS)} exports</PgButton></div>
        {s.runs.length > 0 && (
          <table className="osrc-t" aria-live="polite">
            <thead><tr><th>One round</th><th>Losing places</th><th>Hung</th><th>Hung with lock</th></tr></thead>
            <tbody>
              {mine.map(({ size, plain, lock }) => (plain || lock) && (
                <tr key={size}><td>{fmt(size)}</td><td>{LOSING} in {fmt(size)}</td><td>{plain ? fmt(plain.hung) : "–"}</td><td>{lock ? fmt(lock.hung) : "–"}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {best && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>With {fmt(best.size)} instructions in each round, <b>{fmt(best.hung)} of {fmt(EXPORTS)}</b> exports hung.{fixed && <> With the critical section, it was <b>{fixed.hung}</b>.</>}</p>
          <p className="pg-takeaway">
            {fixed ? "The timer still lands in the same places. It no longer matters, because nobody else can touch the count until A is done."
              : best.size === 10 ? "A test that does nothing but count hits the bug almost every time. Your real code hides it behind the work in between."
              : `Only ${LOSING} places in ${fmt(best.size)} lose counts. A few test runs will probably pass. Try the shortest loop, then the critical section.`}
          </p>
        </div>
      )}
      <p className="pg-note">The playground gives every instruction the same chance of being interrupted. On several cores no timer is needed, because both workers run at the same time.</p>

      <PgSources links={[
        { title: "OSTEP homework, x86.py", href: "https://github.com/remzi-arpacidusseau/ostep-homework/tree/master/threads-intro" },
        { title: "Processes and Threads Simulator", href: "https://engineersuniverse.com/labs/ai-computing/computer-science/processes-and-threads" },
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
