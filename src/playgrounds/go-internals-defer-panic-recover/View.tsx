"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, FILES, LIMIT, OTHERS, code, init, key, result, solved, step, trace,
  type Close, type FileState, type Guess, type Rec, type Report, type Run, type Setup,
} from "./model";

const CSS = `
.gdp-code { border: 1px solid var(--line); background: var(--surface); overflow-x: auto; font-family: var(--f-code); font-size: .74rem; line-height: 1.55; padding: 6px 0; }
.gdp-code div { white-space: pre; padding: 0 10px; min-width: max-content; border-left: 3px solid transparent; }
.gdp-code .on { background: var(--hl); border-left-color: var(--accent); }
.gdp-code .on.bad { background: var(--pain-bg); border-left-color: var(--pain); }
.gdp-edit { display: grid; gap: 4px; }
.gdp-edit .pg-choice { justify-self: start; max-width: 100%; }
.gdp-files { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 5px; }
.gdp-files button { border: 1px solid var(--line); background: var(--surface); padding: 5px 2px; font-size: .76rem; display: grid; justify-items: center; gap: 1px; min-width: 0; }
.gdp-files button[aria-pressed="true"] { border-style: dashed; border-color: var(--pain); }
.gdp-files .imported { background: var(--good-bg); }
.gdp-files .lost { background: var(--pain-bg); }
.gdp-files span { font-size: .66rem; color: var(--ink-2); }
.gdp-frames { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.gdp-frames li { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 4px; }
.gdp-frames b { font-family: var(--f-code); font-size: .78rem; }
.gdp-frames .d { display: flex; flex-wrap: wrap; gap: 4px; }
.gdp-frames .d code { font-size: .7rem; border: 1px solid var(--line); padding: 1px 6px; }
.gdp-frames .d code.top { border-color: var(--accent); color: var(--accent); }
.gdp-now { border-left: 3px solid var(--accent); padding: 4px 10px; min-height: 3.2em; }
.gdp-now.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.gdp-now.good { border-left-color: var(--good); }
.gdp-scroll { overflow-x: auto; }
.gdp-runs { width: 100%; border-collapse: collapse; font-size: .82rem; }
.gdp-runs th, .gdp-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; }
.gdp-runs tr.cur td { background: var(--hl); }
.gdp-runs td.bad { color: var(--pain); }
`;

const FILE: Record<FileState, string> = { waiting: "not read", imported: "imported", lost: "failed" };
const name = (c: Setup) => [
  c.run === "handler" ? "in the handler" : "own goroutine",
  c.close === "loop" ? "defer in the loop" : "a call per file",
  c.rec === "none" ? "no recover" : `recover in ${c.rec}`,
  c.bad ? `file ${c.bad} bad` : "no bad file",
].join(", ");

export default function DeferPanicRecover() {
  const { state: s, dispatch } = useModel(step, init);
  const c = s.setup;
  const t = trace(c), e = s.at > 0 ? t[s.at - 1] : null, done = s.at === t.length;
  const set = (patch: Partial<Setup>) => dispatch({ type: "set", patch });
  const r = result(c), first = s.runs.length > 0;
  const dead = s.runs.filter((x) => result(x).dead), saved = s.runs.find(solved);
  const bad = e !== null && ["panic", "dead", "error"].includes(e.kind);
  return (
    <PgFrame title="Whose defer runs, and when" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        An upload of six files is imported in the background. File 3 makes the parser panic. <b>Run it, then move the defers until only file 3 is lost.</b>
      </p>

      <PgPredict<Guess>
        question="Import defers a recover and starts the batch with go. File 3 panics. What is lost?"
        options={[{ value: "file", label: "Only file 3" }, { value: "batch", label: "The rest of the batch" }, { value: "server", label: "The whole server" }]}
        value={s.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={first}
        answer={ANSWER}
        explain={`The panic is in another goroutine, and Import's recover cannot reach it. No deferred call there recovers, so Go stops the process, and ${OTHERS} other requests end with it.`}
      />

      <div className="pg-card">
        <span className="label">import.go</span>
        <div className="gdp-edit"><span className="label">Import runs the batch</span>
          <PgChoice<Run> label="Which goroutine runs the batch" value={c.run} options={[{ value: "handler", label: "itself" }, { value: "goroutine", label: "with go" }]} onChange={(run) => set({ run })} /></div>
        <div className="gdp-edit"><span className="label">defer f.Close() is in</span>
          <PgChoice<Close> label="Where the file is closed" value={c.close} options={[{ value: "loop", label: "the loop" }, { value: "own", label: "a function per file" }]} onChange={(close) => set({ close })} /></div>
        <div className="gdp-edit"><span className="label">recover is deferred in</span>
          <PgChoice<Rec> label="Which function defers a recover" value={c.rec} options={[{ value: "none", label: "nowhere" }, { value: "Import", label: "Import" }, { value: "importAll", label: "importAll" }, { value: "importOne", label: "importOne" }]} onChange={(rec) => set({ rec })} /></div>
        <div className="gdp-edit"><span className="label">The report is deferred as</span>
          <PgChoice<Report> label="How the report is deferred" value={c.report} options={[{ value: "arg", label: "report(done)" }, { value: "closure", label: "a func that calls it" }]} onChange={(report) => set({ report })} /></div>
        <div className="gdp-code" tabIndex={0} role="group" aria-label="The program">
          {code(c).map((l, i) => <div key={i} className={e && l.at?.includes(e.kind) ? (bad ? "on bad" : "on") : ""}>{l.text}</div>)}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The batch · press a file to break or repair it</span>
        <div className="gdp-files">
          {Array.from({ length: FILES }, (_, i) => {
            const st = e ? e.files[i] : "waiting";
            return (
              <button key={i} className={st} aria-pressed={c.bad === i + 1} onClick={() => set({ bad: c.bad === i + 1 ? 0 : i + 1 })} aria-label={`File ${i + 1}${c.bad === i + 1 ? ", broken" : ""}, ${FILE[st]}`}>
                <b>{i + 1}</b><span>{c.bad === i + 1 && st === "waiting" ? "broken" : FILE[st]}</span>
              </button>
            );
          })}
        </div>
        <div className="pg-actions">
          <PgButton primary disabled={done} onClick={() => dispatch({ type: "end" })}>Run to the end</PgButton>
          <PgButton disabled={done} onClick={() => dispatch({ type: "next" })}>Next step</PgButton>
          <PgButton disabled={s.at === 0} onClick={() => dispatch({ type: "rewind" })}>Back to the start</PgButton>
        </div>
        <p className={"pg-note gdp-now" + (bad ? " bad" : e?.kind === "recovered" ? " good" : "")} aria-live="polite">
          {e ? <><b>Step {s.at} of {t.length}.</b> {e.text}</> : "Nothing has run yet."}
        </p>
        <dl className="pg-stats">
          <div className={e && e.open >= LIMIT ? "bad" : ""}><dt>Files open</dt><dd>{e?.open ?? 0} of {LIMIT}</dd></div>
          <div><dt>Imported</dt><dd>{e ? e.files.filter((f) => f === "imported").length : 0} of {FILES}</dd></div>
          <div className={e?.kind === "dead" ? "bad" : ""}><dt>Server</dt><dd>{e?.kind === "dead" ? "stopped" : "running"}</dd></div>
          <div className={e?.kind === "dead" ? "bad" : ""}><dt>Other requests</dt><dd>{e?.kind === "dead" ? "0" : OTHERS}</dd></div>
        </dl>
        {e && e.frames.length > 0 && (
          <>
            <span className="label">Functions on this goroutine, and what each has deferred</span>
            <ul className="gdp-frames">
              {e.frames.map((f) => (
                <li key={f.fn}><b>{f.fn}</b>
                  <div className="d">{f.deferred.length === 0 ? <span className="pg-empty">nothing deferred</span> : f.deferred.map((d, i) => <code key={i} className={i === f.deferred.length - 1 ? "top" : ""}>{d}{i === f.deferred.length - 1 ? ", first to run" : ""}</code>)}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {first && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your runs</span>
          <div className="gdp-scroll" tabIndex={0} role="group" aria-label="Table of your runs">
            <table className="gdp-runs">
              <thead><tr><th scope="col">Setup</th><th scope="col">Imported</th><th scope="col">Most open</th><th scope="col">Other requests cut</th></tr></thead>
              <tbody>{s.runs.map((x) => { const y = result(x); return <tr key={key(x)} className={done && key(x) === key(c) ? "cur" : ""}><td>{name(x)}</td><td>{y.imported} of {FILES}</td><td>{y.peak}</td><td className={y.dead ? "bad" : ""}>{y.cut}</td></tr>; })}</tbody>
            </table>
          </div>
          {saved ? (
            <p className="pg-takeaway">
              With a call per file and a recover in that call, you imported {result(saved).imported} of {FILES} and never had more than {result(saved).peak} file open.{dead.length > 0 && ` The same bad file cut ${OTHERS} other requests in ${dead.length === 1 ? "one of your runs" : `${dead.length} of your runs`}.`} A deferred call belongs to one function call on one goroutine, so put it in the call it should clean up.
            </p>
          ) : (
            <p>{r.dead && done ? "The recover has to be in the goroutine that panics." : c.bad === 0 ? "Break a file again, then try to lose only that one." : "Now lose only the broken file, with the batch still in its own goroutine."}</p>
          )}
        </div>
      )}

      <p className="pg-note">The order of the steps is that of the real program, run with Go 1.25 in all these variants. The limit of {LIMIT} open files is small on purpose. <code>caught</code> is a small function that calls <code>recover</code>.</p>
      <PgSources links={[
        { title: "Defer, Panic, and Recover, the Go blog", href: "https://go.dev/blog/defer-panic-and-recover" },
        { title: "the Go specification on handling panics", href: "https://go.dev/ref/spec#Handling_panics" },
      ]} />
    </PgFrame>
  );
}
