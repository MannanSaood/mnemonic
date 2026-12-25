"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PUZZLES, branches, comparisons, deciding, init, keepTable, step, summary, under, words, type Name, type Prediction } from "./model";

export default function NeverGoBackPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { text, pattern: p } = PUZZLES[st.puzzle], keep = keepTable(p), open = deciding(st);
  const list = words(st.extra), next = useMemo(() => branches(list, st.prefix), [list, st.prefix]), below = useMemo(() => under(list, st.prefix), [list, st.prefix]);
  const isWord = list.includes(st.prefix), one = comparisons(text, p, false), table = comparisons(text, p, true);
  return (
    <PgFrame title="Never go back" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="You look for FFFL in a log: three failed logins, then a login. The log so far reads FFF and then another F, where the pattern wants L. You may not look at the log again. Where does the pattern go?"
        options={[{ value: "scratch", label: "1 place on, and compare from its first letter" }, { value: "keep", label: "1 place on, with 2 letters already matching" }, { value: "past", label: "Past everything that was read" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="keep"
        explain="The three letters that matched are the start of the pattern itself. They end in FF and the pattern starts with FF, so 2 letters match after a move of 1. Nothing has to be read again, and nothing is skipped."
      />

      <div className="pg-card">
        <span className="label">{`Find ${p}: ${PUZZLES[st.puzzle].about.toLowerCase()}`}</span>
        <div className="ast-grid" style={{ gridTemplateColumns: `repeat(${text.length}, minmax(0, 1fr))` }} role="img"
          aria-label={`The log reads ${text.slice(0, st.read) || "nothing yet"}. ${st.done ? "" : `The pattern ${p} starts at place ${st.at + 1}, with ${st.matched} letters matching.`}`}>
          {[...text].map((c, i) => <span key={i} className={"ast-cell" + (i >= st.read ? " dark" : "") + (st.found.some((f) => i >= f && i < f + p.length) ? " found" : "")} style={{ gridColumn: i + 1, gridRow: 1 }}>{i < st.read ? c : "·"}</span>)}
          {!st.done && [...p].map((c, j) => <span key={`p${j}`} className={"ast-cell pat" + (j < st.matched ? " yes" : j === st.matched && st.mismatch ? " no" : "")} style={{ gridColumn: st.at + j + 1, gridRow: 2 }}>{c}</span>)}
        </div>
        <p className="ast-note" aria-live="polite">{st.note}</p>
        {open ? (
          <div className="pg-actions" role="group" aria-label="How far may the pattern move?">
            {Array.from({ length: st.matched }, (_, i) => i + 1).map((n) => <PgButton key={n} onClick={() => dispatch({ type: "move", size: n })}>{n === 1 ? "Move 1 place" : `Move ${n}`}</PgButton>)}
          </div>
        ) : (
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "read" })} disabled={st.done}>Read on</PgButton></div>
        )}
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "rest", by: "one" })} disabled={st.done}>Rest: one place at a time</PgButton>
          <PgButton onClick={() => dispatch({ type: "rest", by: "table" })} disabled={st.done}>Rest: by the table</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })} disabled={!st.compared}>Cover the log</PgButton>
        </div>
        <PgChoice<Name> label="Pattern" value={st.puzzle} options={(Object.keys(PUZZLES) as Name[]).map((k) => ({ value: k, label: PUZZLES[k].pattern }))} onChange={(name) => dispatch({ type: "puzzle", name })} />
        {st.revealed && (
          <div className="ast-scroll">
            <table className="ast-table">
              <caption>Made from the pattern alone, before any reading</caption>
              <tbody>
                <tr><th scope="row">Letters matched</th>{keep.map((_, i) => <td key={i} className={open && st.matched === i + 1 ? "on" : ""}>{i + 1}</td>)}</tr>
                <tr><th scope="row">Still match after the move</th>{keep.map((k, i) => <td key={i} className={open && st.matched === i + 1 ? "on" : ""}>{k}</td>)}</tr>
                <tr><th scope="row">Move</th>{keep.map((k, i) => <td key={i} className={open && st.matched === i + 1 ? "on" : ""}>{i + 1 - k}</td>)}</tr>
              </tbody>
            </table>
          </div>
        )}
        <dl className="pg-stats">
          <div><dt>Comparisons</dt><dd>{st.compared}</dd></div>
          <div className={st.back ? "bad" : ""}><dt>Places back</dt><dd>{st.back}</dd></div>
          <div><dt>Found</dt><dd>{st.found.length}</dd></div>
          <div className={st.skipped.length ? "bad" : ""}><dt>Jumped over</dt><dd>{st.skipped.length}</dd></div>
        </dl>
      </div>

      {st.done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your search</span>
          <p className="pg-takeaway">{summary(st)}</p>
          {([["You", st.compared], ["One place at a time", one], ["By the table", table]] as const).map(([name, v]) => (
            <div className="ast-bar" key={name}><span>{name}</span><b>{v}</b><i><em style={{ width: `${(100 * v) / Math.max(one, st.compared)}%` }} /></i></div>
          ))}
        </div>
      )}

      <div className="pg-card">
        <span className="label">Many words: press a letter to walk the trie</span>
        <PgChoice label="Number of words" value={st.extra ? "many" : "few"} options={[{ value: "few", label: "8 words" }, { value: "many", label: "10,008 words" }]} onChange={(v) => dispatch({ type: "extra", on: v === "many" })} />
        <p className="ast-word"><b>{st.prefix || "start"}</b>{isWord && <span className="ast-end">a word ends here</span>}</p>
        <div className="pg-actions" role="group" aria-label="Next letter">
          {next.map(([ch, n]) => <button key={ch} className="pg-btn ast-key" onClick={() => dispatch({ type: "letter", ch })} aria-label={`${ch}, ${n} ${n === 1 ? "word" : "words"}`}>{ch}<small>{n}</small></button>)}
          {st.prefix && <PgButton onClick={() => dispatch({ type: "up" })}>Back one letter</PgButton>}
        </div>
        <p className="ast-note" aria-live="polite">
          {`${st.prefix.length} ${st.prefix.length === 1 ? "step" : "steps"} down. ${below.length.toLocaleString("en-US")} of ${list.length.toLocaleString("en-US")} words ${below.length === 1 ? "is" : "are"} left${below.length <= 6 ? `: ${below.join(", ")}` : ""}.`}
          {st.prefix && ` Checking each word in turn would touch all ${list.length.toLocaleString("en-US")}.`}
        </p>
      </div>

      <PgSources links={[
        { title: "String Matching in Algorithm Playground", href: "https://linnps.github.io/algorithm-playground/09-string/" },
        { title: "the KMP failure function animation by Y. Daniel Liang", href: "https://liveexample.pearsoncmg.com/dsanimation/StringMatchKMPFail.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.ast-grid { display: grid; grid-template-rows: 26px 26px; gap: 4px 1px; }
.ast-cell { display: grid; place-items: center; min-width: 0; font-family: var(--f-code); font-size: .78rem; border: 1px solid var(--line); background: var(--surface); }
.ast-cell.dark { background: var(--surface-2); color: var(--ink-2); }
.ast-cell.found { border-color: var(--good); background: var(--good-bg); }
.ast-cell.pat { border-color: var(--ink-2); } .ast-cell.pat.yes { border-color: var(--accent); background: var(--hl); font-weight: 700; } .ast-cell.pat.no { border: 2px solid var(--pain); background: var(--pain-bg); }
.ast-note { margin: 0; min-height: 4.2em; }
.ast-scroll { overflow-x: auto; }
.ast-table { border-collapse: collapse; font-size: .86rem; } .ast-table caption { text-align: left; color: var(--ink-2); padding-bottom: 4px; }
.ast-table th { text-align: left; font-weight: 400; padding: 2px 10px 2px 0; } .ast-table td { font-family: var(--f-code); border: 1px solid var(--line); padding: 2px 8px; text-align: center; } .ast-table td.on { background: var(--hl); font-weight: 700; }
.ast-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; font-size: .92rem; width: 100%; }
.ast-bar i { grid-column: 1 / -1; height: 8px; background: var(--surface-2); display: block; } .ast-bar em { display: block; height: 100%; background: var(--accent); }
.ast-word { margin: 0; font-family: var(--f-code); font-size: 1.05rem; display: flex; gap: 10px; align-items: center; min-height: 28px; }
.ast-end { font-size: .7rem; color: var(--good); border: 1px solid var(--good); padding: 1px 6px; }
.ast-key { display: inline-flex; gap: 6px; align-items: baseline; font-family: var(--f-code); padding: 4px 8px; } .ast-key small { color: var(--ink-2); font-size: .66rem; }
`;
