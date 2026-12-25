"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COMMENTS, LABELS, SIZES, TOTAL, init, score, step } from "./model";

export default function ReviewPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const longest = Math.max(1, ...s.runs.map((r) => r.last)), sc = score(s), last = s.runs[0];
  const sizes = new Set(s.runs.map((r) => r.size));
  return (
    <PgFrame title="One reviewer, 1,200 lines" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The same 1,200 lines go to the same reviewer, once as one change and once as six. What is different?"
        options={[{ value: "nothing", label: "Only the number of clicks" }, { value: "earlier", label: "The first part lands earlier, and more faults are found" }, { value: "longer", label: "Six take longer to read" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={sizes.size > 1} answer="earlier"
        explain="The reading time is equal. A part can be merged when it has been read, and attention is best at the start of each change."
      />
      <p className="pg-explain">Lines per change</p>
      <PgChoice label="Lines per change" value={String(s.size)} onChange={(v) => dispatch({ type: "size", value: Number(v) })} options={SIZES.map((n) => ({ value: String(n), label: String(n) }))} />
      <label className="grev-in">Time the reviewer has per day: {s.hours < 1 ? "30 minutes" : `${s.hours} ${s.hours === 1 ? "hour" : "hours"}`}
        <input type="range" min={0.5} max={4} step={0.5} value={s.hours} onChange={(e) => dispatch({ type: "hours", value: Number(e.target.value) })} />
      </label>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Review the {TOTAL.toLocaleString("en")} lines</PgButton></div>
      {s.runs.length > 0 && (
        <ul className="grev-runs" aria-live="polite">
          {s.runs.map((r) => (
            <li key={`${r.size}-${r.hours}`}>
              <b>{r.parts} {r.parts === 1 ? "change" : "changes"} of {r.size} lines, {r.hours} h per day</b>
              <span className="track" aria-hidden="true"><i className="first" style={{ width: `${(r.first / longest) * 100}%` }} /><i className="all" style={{ width: `${((r.last - r.first) / longest) * 100}%` }} /></span>
              <span>First part merged on day {r.first}, all on day {r.last}, for {r.reading} hours of reading. Faults found: {r.found}, missed: {r.missed}.</span>
            </li>
          ))}
        </ul>
      )}

      <div className="pg-card">
        <span className="label">Ten comments, {sc.done} sorted</span>
        <ul className="grev-comments">
          {COMMENTS.map((c) => {
            const mine = s.sorted[c.id];
            return (
              <li key={c.id}>
                <span>{c.text}</span>
                <span className="opts" role="radiogroup" aria-label={c.text}>
                  {LABELS.map((l) => <button key={l.id} role="radio" aria-checked={mine === l.id} onClick={() => dispatch({ type: "sort", id: c.id, label: l.id })}>{l.label}</button>)}
                </span>
                {mine && <span className={"why" + (mine === c.label ? " ok" : "")}>{mine === c.label ? "" : `Better: ${LABELS.find((l) => l.id === c.label)!.label.toLowerCase()}. `}{c.why}</span>}
              </li>
            );
          })}
        </ul>
      </div>

      {(last || sc.done === COMMENTS.length) && (
        <div className="pg-result">
          <span className="label">Your reviews</span>
          <p>
            {last && `With changes of ${last.size} lines, the author waits until day ${last.first} for the first merge, and ${last.missed} of 24 faults stay in. `}
            {sc.done === COMMENTS.length && `You sorted ${sc.right} of 10 comments as we would. Faults let through: ${sc.let}. Merges held up for small things: ${sc.stopped}.`}
          </p>
          <p className="pg-takeaway">
            {last && last.size > 400 ? "Try 200 lines. Nobody reads faster, and the first part is merged while the rest waits."
              : sc.done === COMMENTS.length ? "Four comments need the author, three need nobody. In your next review, put a label on each comment before you send it."
              : "Now the comments. Which of them would you hold up a merge for?"}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Google Engineering Practices, Code Review", href: "https://google.github.io/eng-practices/review/" },
        { title: "DORA, Working in small batches", href: "https://dora.dev/capabilities/working-in-small-batches/" },
      ]} />
      <p className="pg-note">A small simulation. Rules: 300 lines an hour, one fault in 50 lines, 8 of 10 found in the first 200 lines of a change and 3 of 10 after that. These numbers are chosen, not measured.</p>
    </PgFrame>
  );
}

const CSS = `
.grev-in { display: grid; gap: 4px; font-size: .92rem; }
.grev-in input { width: 100%; accent-color: var(--accent); }
.grev-runs, .grev-comments { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.grev-runs li, .grev-comments li { display: grid; gap: 4px; margin: 0; font-size: .9rem; }
.grev-runs .track { display: flex; height: 11px; background: var(--surface-2); border: 1px solid var(--line); }
.grev-runs i { display: block; height: 100%; transition: width .25s; }
.grev-runs .first { background: var(--accent); }
.grev-runs .all { background: var(--hl); }
.grev-comments li { border-top: 1px solid var(--line); padding-top: 7px; }
.grev-comments .opts { display: flex; flex-wrap: wrap; gap: 4px; }
.grev-comments button { border: 1px solid var(--line); background: var(--surface); padding: 3px 9px; font-size: .84rem; }
.grev-comments button[aria-checked="true"] { border-color: var(--accent); background: var(--hl); }
.grev-comments .why { color: var(--pain); font-size: .86rem; }
.grev-comments .why.ok { color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .grev-runs i { transition: none; } }
`;
