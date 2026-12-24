"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, FAILED, FILE, LANES, SIZES, STAGES, TRUE_TOTAL,
  done, init, project, revealed, step, summary, trace,
  type Attempt, type FrameState, type Guess, type Lane, type Mode, type Second, type Stage,
} from "./model";

const CSS = `
.pygen-stages { display: grid; gap: 6px; }
.pygen-stage { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 4px; }
.pygen-stage.on { border-color: var(--accent); }
.pygen-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; }
.pygen-top code { font-size: .74rem; overflow-wrap: anywhere; }
.pygen-state { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.pygen-state.closed { color: var(--pain); }
.pygen-state.running { color: var(--accent); }
.pygen-rows { display: flex; flex-wrap: wrap; gap: 3px; min-height: 20px; }
.pygen-rows span { font-family: var(--f-code); font-size: .68rem; min-width: 20px; text-align: center; border: 1px solid var(--accent); padding: 0 3px; }
.pygen-rows em { font-size: .78rem; color: var(--ink-2); font-style: normal; }
.pygen-strip { width: 100%; height: auto; background: var(--surface); border: 1px solid var(--line); }
.pygen-strip text { font-family: var(--f-code); font-size: 8px; fill: var(--ink-2); }
.pygen-strip rect { fill: var(--accent); }
.pygen-strip rect.drop { fill: none; stroke: var(--ink-2); }
.pygen-strip rect.write { fill: var(--good); }
.pygen-strip text.in { fill: var(--accent-ink); }
.pygen-strip text.drop { fill: var(--ink-2); }
.pygen-strip line { stroke: var(--line); }
.pygen-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pygen-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pygen-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pygen-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
.pygen-scroll { overflow-x: auto; }
.pygen-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.pygen-table th, .pygen-table td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; font-variant-numeric: tabular-nums; }
.pygen-table .bad { color: var(--pain); font-weight: 600; }
`;

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const count = (n: number) => n.toLocaleString("en-US");
const VAR: Record<Stage, string> = { read: "rows", parse: "payments", keep: "failed" };
const EXPR: Record<Stage, string> = { read: "parse_line(line) for line in file", parse: "Payment(*r) for r in rows", keep: "p for p in payments if p.failed" };
const LANE: Record<Lane, string> = { read: "read", parse: "parse", keep: "filter", write: "write" };
const STATE: Record<FrameState, string> = { created: "not started", running: "running", suspended: "paused at yield", closed: "closed, frame gone", list: "list, fully built" };
const HOW: Record<Second, string> = { same: "Loop over failed again", fresh: "Build the pipeline again", tally: "Add up inside the one loop" };

const GUESSES: { value: Guess; label: string }[] = [
  { value: "right", label: money(TRUE_TOTAL) },
  { value: "zero", label: "0, no error" },
  { value: "error", label: "It raises an exception" },
];

function shape(a: Attempt) {
  const lists = STAGES.filter((s) => a.modes[s] === "list");
  return lists.length ? `${lists.map((s) => VAR[s]).join(", ")} as list` : "all generators";
}

function explain(a: Attempt): string {
  if (a.how === "same" && !a.right) return `failed is closed. The for inside sum() asks for a row, gets StopIteration at once, and adds up nothing: ${money(0)}. Python treats an empty loop as normal, so nothing is logged.`;
  if (a.how === "same") return `failed is a list, so each loop gets a fresh iterator over the same ${FAILED.length} rows. The price was a peak of ${a.peak} rows in memory.`;
  if (a.how === "fresh") return `A new call makes new generators, which open the file again. Right total, and the file was read ${a.fileReads} times.`;
  return `The loop that writes each row also adds it up. One pass is enough, so the generator never has to be walked again.`;
}

export default function IteratorsAndGenerators() {
  const { state: st, dispatch } = useModel(step, init);
  const ops = useMemo(() => trace(st.modes), [st.modes]);
  const sum = useMemo(() => summary(st.modes), [st.modes]);
  const cur = st.cursor > 0 ? ops[st.cursor - 1] : null;
  const seen = ops.slice(0, st.cursor);
  const finished = done(st);
  const wrote = seen.filter((o) => o.lane === "write").length;
  const readsBefore = (() => { const i = seen.findIndex((o) => o.lane === "write"); return i < 0 ? null : seen.slice(0, i).filter((o) => o.lane === "read").length; })();
  const last = st.attempts[st.attempts.length - 1];
  const W = 500 / 40;
  const wrong = st.attempts.find((a) => !a.right), right = [...st.attempts].reverse().find((a) => a.right);
  return (
    <PgFrame title="One row at a time, one time only" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A job writes the failed payments from a {FILE.length}-row file. Three stages feed the loop. <b>Run it as generators, then turn a stage into a list and compare the pattern of work.</b>
      </p>

      <PgPredict<Guess>
        question="The loop has written every failed payment. The next line is total = sum(p.amount for p in failed). With failed as a generator, total is…"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="zero"
        explain="The first loop used the generator up. A second loop over it is an empty loop, and an empty loop is not an error." />

      <div className="pg-card">
        <span className="label">The pipeline</span>
        <div className="pygen-stages">
          {STAGES.map((s) => {
            const list = st.modes[s] === "list";
            const state: FrameState = cur ? cur.states[s] : list ? "list" : "created";
            const rows = cur ? cur.holds[s] : [];
            return (
              <div key={s} className={"pygen-stage" + (cur?.lane === s ? " on" : "")}>
                <div className="pygen-top">
                  <code>{VAR[s]} = {list ? "[" : "("}{EXPR[s]}{list ? "]" : ")"}</code>
                  <PgChoice<Mode> label={`${VAR[s]} is a`} value={st.modes[s]} onChange={(m) => dispatch({ type: "mode", stage: s, mode: m })}
                    options={[{ value: "gen", label: "( ) generator" }, { value: "list", label: "[ ] list" }]} />
                </div>
                <span className={`pygen-state ${state}`}>{st.cursor === 0 && list ? "list, not built yet" : STATE[state]}</span>
                <div className="pygen-rows">{rows.length ? rows.map((r) => <span key={r}>{r}</span>) : <em>holds no rows</em>}</div>
              </div>
            );
          })}
        </div>
        <div className="pg-actions">
          <PgButton primary disabled={finished} onClick={() => dispatch({ type: "next" })}>Write the next failed payment</PgButton>
          <PgButton disabled={finished} onClick={() => dispatch({ type: "step" })}>One step</PgButton>
          <PgButton disabled={finished} onClick={() => dispatch({ type: "end" })}>Run to the end</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Order of work, left to right</span>
        <svg className="pygen-strip" viewBox="0 0 560 92" role="img" aria-label={seen.length ? `Work so far: ${seen.map((o) => `${LANE[o.lane]} row ${o.row}${o.pass ? "" : ", dropped"}`).join("; ")}` : "No work done yet"}>
          {LANES.map((l, i) => (
            <g key={l}>
              <text x="4" y={17 + i * 22}>{LANE[l]}</text>
              <line x1="48" x2="556" y1={25 + i * 22} y2={25 + i * 22} />
            </g>
          ))}
          {seen.map((o, i) => {
            const y = 7 + LANES.indexOf(o.lane) * 22, x = 50 + i * W;
            return (
              <g key={i}>
                <rect className={o.lane === "write" ? "write" : o.pass ? "" : "drop"} x={x} y={y} width={W - 1} height="14" />
                <text className={o.pass ? "in" : "drop"} x={x + (W - 1) / 2} y={y + 10} textAnchor="middle">{o.row}</text>
              </g>
            );
          })}
        </svg>
        <p className="pg-note" aria-live="polite">
          {!cur ? "Nothing has run. Building generators reads nothing; the file is untouched until the loop asks."
            : st.modes.read === "gen" && st.modes.parse === "gen" && st.modes.keep === "gen" ? "Each row goes through every stage before the next one is read. The work runs on the diagonal."
            : "A list stage finishes all its rows before the next stage gets any. The work runs in blocks."}
        </p>
        <dl className="pg-stats">
          <div><dt>Rows in memory now</dt><dd>{cur ? cur.held : 0}</dd></div>
          <div className={seen.some((o) => o.held > 1) ? "bad" : ""}><dt>Peak so far</dt><dd>{seen.length ? Math.max(...seen.map((o) => o.held)) : 0}</dd></div>
          <div><dt>Reads before first write</dt><dd>{readsBefore ?? "–"}</dd></div>
          <div><dt>Failed rows written</dt><dd>{wrote} of {FAILED.length}</dd></div>
        </dl>
        <span className="label">If your file had</span>
        <PgChoice<string> label="Rows in your file" value={String(st.size)} onChange={(v) => dispatch({ type: "size", size: Number(v) })}
          options={SIZES.map((n) => ({ value: String(n), label: `${count(n)} rows` }))} />
        <p className="pg-note">This pipeline would hold {project(st.modes, st.size) === 1 ? "1 row" : `${count(project(st.modes, st.size))} rows`} at its peak.</p>
      </div>

      <div className="pg-card">
        <span className="label">Now add up the failed amounts</span>
        <div className="pg-actions">
          {(["same", "fresh", "tally"] as Second[]).map((h) => <PgButton key={h} disabled={!finished} onClick={() => dispatch({ type: "second", how: h })}>{HOW[h]}</PgButton>)}
        </div>
        <p className="pg-note" aria-live="polite">{!finished ? "Run the first loop to the end to unlock this." : last ? explain(last) : "The first loop has finished. Pick a way to get the total."}</p>
        {st.attempts.length > 0 && (
          <div className="pygen-scroll">
            <table className="pygen-table">
              <thead><tr><th>How</th><th>Stages</th><th>Total</th><th>File reads</th><th>Peak rows</th></tr></thead>
              <tbody>{st.attempts.map((a) => (
                <tr key={a.key}><th scope="row">{HOW[a.how]}</th><td>{shape(a)}</td><td className={a.right ? "" : "bad"}>{money(a.cents)}</td><td>{a.fileReads}</td><td>{a.peak}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <ul className="pygen-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st.attempts) ? "met" : ""}>{c.text}</li>)}</ul>
        <p className="pg-note">Simplified: here a paused stage lets go of its row when asked for the next. In CPython a loop variable lives until it is rebound, so two rows can overlap for a moment.</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        {wrong && right ? (
          <p className="pg-takeaway">
            The second loop over a used generator gave {money(wrong.cents)} instead of {money(right.cents)}, and nothing complained. You got the right total with {HOW[right.how].toLowerCase()} ({shape(right)}): {right.fileReads === 1 ? "one read" : "two reads"} of the file and a peak of {right.peak} {right.peak === 1 ? "row" : "rows"}. With {count(st.size)} rows that shape would hold {count(project(right.modes, st.size))}. A generator works only when asked, holds one row, and can be walked once.
          </p>
        ) : <p className="pg-note">{finished ? `This shape held ${sum.peak} ${sum.peak === 1 ? "row" : "rows"} at its peak. ` : ""}Get one wrong total and one right total to compare them.</p>}
      </div>

      <PgSources links={[
        { title: "Python Tutor", href: "https://pythontutor.com/" },
        { title: "the Python Functional Programming HOWTO", href: "https://docs.python.org/3/howto/functional.html" },
      ]} />
    </PgFrame>
  );
}
