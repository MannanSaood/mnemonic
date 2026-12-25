"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CHANGES, CHANGE_LABEL, CHANGE_TEXT, OVERDUE, PATTERNS, PATTERN_LABEL, PREDICT_ANSWER,
  REMINDER_QUERIES, TEST_WITHOUT_DB, challengeDone, edits, finished, init, step, toFix,
  type Change, type FileEdit, type Pattern, type State,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const HEAD: Record<Change, string> = { rename: "Rename", field: "New field", lines: "Own table" };

function File({ f, fixed, onFix }: { f: FileEdit; fixed: boolean; onFix: () => void }) {
  const hit = f.lines > 0, code = fixed ? f.after : f.before, marks = fixed ? f.fresh : f.old;
  return (
    <div className={"dap-file" + (!hit ? "" : fixed ? " ok" : " bad")}>
      <header>
        <b>{f.file}</b>
        {!hit ? <span className="dap-quiet">no change</span>
          : fixed ? <span className="dap-good">✓ {plural(f.lines, "line")} edited</span>
          : <PgButton onClick={onFix}>{f.isNew ? "Create" : "Edit"}<span className="dap-sr"> {f.file}</span></PgButton>}
      </header>
      <pre tabIndex={0} aria-label={`${f.file}, ${fixed ? "after" : "before"} the change`}>
        {code.length === 0 && <span className="dap-l">this file does not exist yet</span>}
        {code.map((l, i) => <span key={i} className={"dap-l" + (hit && marks[i] ? (fixed ? " new" : " old") : "")}>{l}</span>)}
      </pre>
    </div>
  );
}

function Board({ st }: { st: State }) {
  return (
    <div className="dap-scroll">
      <table className="dap-table">
        <caption className="label">What you edited</caption>
        <thead><tr><th scope="col">Version</th>{CHANGES.map((c) => <th key={c} scope="col">{HEAD[c]}</th>)}</tr></thead>
        <tbody>
          {PATTERNS.map((p) => (
            <tr key={p} className={p === st.pattern ? "on" : ""}>
              <th scope="row">{PATTERN_LABEL[p]}</th>
              {CHANGES.map((c) => {
                const d = st.done[`${p}/${c}`];
                return <td key={c} className={d ? (d.files === 1 ? "one" : "") : "none"}>{d ? <>{plural(d.files, "file")}<br />{plural(d.lines, "line")}{d.alias ? ", alias" : ""}</> : "not yet"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ st }: { st: State }) {
  const of = (p: Pattern, c: Change) => st.done[`${p}/${c}`];
  const other = PATTERNS.filter((p) => p !== "mapper" && of(p, "rename")).sort((a, b) => of(b, "rename")!.files - of(a, "rename")!.files)[0];
  const m = of("mapper", "rename"), o = other && of(other, "rename");
  const f = of("mapper", "field"), f2 = PATTERNS.find((p) => p !== "mapper" && of(p, "field"));
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your edits so far</span>
      <p>
        {o && m ? `The rename cost you ${plural(o.files, "file")} with ${PATTERN_LABEL[other]}${o.alias ? " and an alias" : ""}, and ${plural(m.files, "file")} with the mapper. `
          : "Do the rename with the mapper and with one other version to compare them. "}
        {f && f2 ? `The new field cost ${plural(f.lines, "line")} with the mapper and ${plural(of(f2, "field")!.lines, "line")} with ${PATTERN_LABEL[f2]}. `
          : "Then add the new field to see what the mapper charges. "}
        {of("record", "lines") && `With Active Record and lines in their own table, reminders for ${OVERDUE} invoices run ${REMINDER_QUERIES.record} queries, unless you ask for the lines up front.`}
      </p>
      <p className="pg-takeaway">Keep the SQL in one place first. That contains most changes. Add a mapper when the objects your rules need stop looking like the rows, because you pay for it with every field.</p>
    </div>
  );
}

export default function DataAccessPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const list = edits(st.pattern, st.change, st.alias), todo = toFix(st), left = todo.filter((f) => !st.fixed.includes(f)).length;
  const t = TEST_WITHOUT_DB[st.pattern];
  return (
    <PgFrame title="One schema change, four versions of the code" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An invoice page, a reminder job and a payment handler all use the invoices table. The same feature is written four ways. Change the table, then edit every file that no longer fits.</p>
      </div>

      <PgPredict<Pattern>
        question="The column due_date is renamed to due_on. Which version needs edits in only one file?"
        options={PATTERNS.map((p) => ({ value: p, label: PATTERN_LABEL[p] }))}
        value={st.predict as Pattern | null}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>The mapper turns the column into a field called due, so nobody else ever sees the column name. A gateway and an Active Record hold all the SQL too, but their rows and fields are named after the columns and carry the name into every caller. Switch the alias on and see what that changes.</>}
      />

      <div className="dap-controls">
        <div><span className="label">Change the table</span>
          <PgChoice<Change> label="Schema change" value={st.change} options={CHANGES.map((c) => ({ value: c, label: CHANGE_LABEL[c] }))} onChange={(v) => dispatch({ type: "change", change: v })} /></div>
        <div><span className="label">How the code is written</span>
          <PgChoice<Pattern> label="Data access pattern" value={st.pattern} options={PATTERNS.map((p) => ({ value: p, label: PATTERN_LABEL[p] }))} onChange={(v) => dispatch({ type: "pattern", pattern: v })} /></div>
      </div>
      <p className="dap-text">{CHANGE_TEXT[st.change]}</p>
      {st.change === "rename" && (
        <label className="dap-check">
          <input type="checkbox" checked={st.alias} onChange={(e) => dispatch({ type: "alias", on: e.target.checked })} />
          <span>Keep the old name in the code, with an alias in the SQL{st.pattern === "mapper" ? " (the mapper already does this)" : ""}</span>
        </label>
      )}

      <div className="dap-files">{list.map((f) => <File key={f.file} f={f} fixed={st.fixed.includes(f.file)} onFix={() => dispatch({ type: "fix", file: f.file })} />)}</div>
      <div className="pg-actions">
        <PgButton primary disabled={left === 0} onClick={() => dispatch({ type: "fixAll" })}>{left ? `Edit the ${left === 1 ? "last file" : `${left} files`}` : "All files fit the table"}</PgButton>
      </div>
      <p className="dap-text" aria-live="polite">
        {finished(st) ? `Done: ${plural(todo.length, "file")}. ` : `${plural(left, "file")} left to edit. `}
        {st.change === "lines" && `The reminder job for ${OVERDUE} overdue invoices now runs ${plural(REMINDER_QUERIES[st.pattern], "statement")}${st.pattern === "record" ? ", one for the invoices and one for the lines of each, unless you ask for them together" : ""}. `}
      </p>
      <p className="dap-text"><b>Can you test the payment handler without a database?</b> <span className={t.ok ? "dap-good" : "dap-bad"}>{t.text}</span></p>

      <div className="pg-grid">
        <Board st={st} />
        <div className="pg-card">
          <span className="label">Challenges</span>
          <ol className="dap-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
        </div>
      </div>

      {Object.keys(st.done).length > 0 && <Result st={st} />}

      <PgSources links={[
        { title: "Martin Fowler's pattern catalog", href: "https://martinfowler.com/eaaCatalog/" },
        { title: "Matthias Noback's Active Record versus Data Mapper", href: "https://matthiasnoback.nl/2022/08/simple-solutions-1-active-record-versus-data-mapper/" },
        { title: "TypeORM's page on both styles", href: "https://typeorm.io/docs/guides/active-record-data-mapper/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dap-controls { display: grid; gap: 10px; }
.dap-controls > div { display: grid; gap: 4px; justify-items: start; }
.dap-text { margin: 0; font-size: .95rem; }
.dap-check { display: flex; gap: 8px; align-items: baseline; font-size: .92rem; }
.dap-files { display: grid; gap: 8px; }
.dap-file { border: 1px solid var(--line); border-left-width: 3px; background: var(--bg); min-width: 0; }
.dap-file.bad { border-left-color: var(--pain); }
.dap-file.ok { border-left-color: var(--good); }
.dap-file header { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 4px 10px; min-height: 34px; font-size: .85rem; }
.dap-file header b { font-family: var(--f-code); font-weight: 600; font-size: .8rem; }
.dap-file pre { margin: 0; padding: 6px 0; overflow-x: auto; border-top: 1px solid var(--line); font-family: var(--f-code); font-size: .74rem; line-height: 1.6; background: var(--surface); }
.dap-l { display: block; width: max-content; min-width: 100%; box-sizing: border-box; padding: 0 10px; white-space: pre; }
.dap-l.old { background: var(--pain-bg); color: var(--pain); }
.dap-l.new { background: var(--good-bg); color: var(--good); }
.dap-quiet { color: var(--ink-2); }
.dap-good { color: var(--good); }
.dap-bad { color: var(--pain); }
.dap-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.dap-scroll { overflow-x: auto; min-width: 0; }
.dap-table { border-collapse: collapse; width: 100%; font-size: .84rem; }
.dap-table caption { text-align: left; padding-bottom: 6px; }
.dap-table th, .dap-table td { border: 1px solid var(--line); padding: 5px 7px; text-align: left; vertical-align: top; }
.dap-table thead th { font-family: var(--f-code); font-size: .62rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); background: var(--surface-2); font-weight: 500; }
.dap-table tbody th { font-weight: 500; }
.dap-table tr.on th[scope="row"] { color: var(--accent); font-weight: 600; }
.dap-table td.none { color: var(--ink-2); }
.dap-table td.one { color: var(--good); }
.dap-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.dap-ch li.done { color: var(--good); }
`;
