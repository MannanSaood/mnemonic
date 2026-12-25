"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, FAULTS, STAGES, finished, init, resultOf, step, tally, type Fault, type Link, type Prediction } from "./model";

const LINKS: { value: Link; label: string }[] = [{ value: "static", label: "Static: copy it in" }, { value: "shared", label: "Shared: find it at start" }];

export default function CompilationPipelinePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const over = finished(st);
  const last = st.rows[st.rows.length - 1];
  const t = tally(st);
  const cell = (f: Fault, l: Link) => {
    const r = resultOf(st, f, l);
    if (!r) return "·";
    return r.stop ? `stops: ${r.stop}` : r.fault === "units" ? `runs, wrong: ${r.refund}` : "runs";
  };
  return (
    <PgFrame title="Follow one call from text to process" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="The library team renames fee_cents to fee_minor in pricing.c and forgets the header. refund.c still calls fee_cents. Who complains first?"
        options={[{ value: "compile", label: "The compiler" }, { value: "link", label: "The linker" }, { value: "load", label: "The loader" }, { value: "nobody", label: "Nobody" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="link"
        explain={<>The compiler reads refund.c and the header, and those two agree. It never opens pricing.c. The linker is the first program that has all the pieces and has to fill the hole.</>}
      />

      <div className="pg-req">
        <span className="label">Plant a mistake</span>
        <PgChoice<Fault> label="Mistake" value={st.fault} onChange={(v) => dispatch({ type: "fault", value: v })} options={FAULTS.map((f) => ({ value: f.id, label: f.label }))} />
        <p className="cpl-what">{FAULTS.find((f) => f.id === st.fault)!.what}</p>
        <PgChoice<Link> label="Link" value={st.link} onChange={(v) => dispatch({ type: "link", value: v })} options={LINKS} />
        <div className="pg-actions">
          <PgButton primary disabled={over} onClick={() => dispatch({ type: "next" })}>{over ? "Finished" : `Run stage: ${STAGES[st.rows.length]}`}</PgButton>
          <PgButton disabled={over} onClick={() => dispatch({ type: "all" })}>Run to the end</PgButton>
          <PgButton disabled={!st.rows.length} onClick={() => dispatch({ type: "again" })}>Start over</PgButton>
        </div>
      </div>

      <ol className="cpl-stages" aria-label="Stages">
        {STAGES.map((name, i) => {
          const r = st.rows[i];
          return (
            <li key={name} className={r ? (r.ok ? "ok" : "bad") : over ? "never" : ""}>
              <span className="cpl-name">{name}<small>{i < 4 ? "build machine" : "server"}</small></span>
              <span className="cpl-call"><small>the call</small><code>{r ? r.call : "–"}</code></span>
              <span className="cpl-made"><small>makes</small>{r ? r.made : over ? "never reached" : "–"}</span>
            </li>
          );
        })}
      </ol>
      <p className={"cpl-note" + (last && !last.ok ? " bad" : "")} aria-live="polite">{last ? last.note : "Press the button and watch what the call turns into."}</p>

      <div className="pg-req">
        <span className="label">Your results</span>
        <div className="cpl-scroll">
          <table className="cpl-table">
            <thead><tr><th scope="col">Mistake</th><th scope="col">Static</th><th scope="col">Shared</th></tr></thead>
            <tbody>{FAULTS.map((f) => <tr key={f.id}><th scope="row">{f.label}</th><td>{cell(f.id, "static")}</td><td>{cell(f.id, "shared")}</td></tr>)}</tbody>
          </table>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="cpl-list">{CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}</ul>
      </div>

      {st.results.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your builds showed</span>
          <p>Of your {st.results.length} {st.results.length === 1 ? "program" : "programs"}, the compiler stopped {t.compile}, the linker {t.link} and the loader {t.load}. {t.right} ran correctly{t.wrong ? `, and ${t.wrong} ran and refunded the wrong amount` : ""}.</p>
          <p className="pg-takeaway">The compiler leaves a hole with a name on it, and a later stage fills it. Each stage checks only the files it can see. The later a name is matched to its code, the closer to your users a mismatch shows up.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Beginner's Guide to Linkers", href: "https://lurklurk.org/linkers/linkers.html" },
        { title: "Compiler Explorer", href: "https://godbolt.org/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.cpl-what { margin: 0; font-size: .92rem; min-height: 2.8em; }
.cpl-stages { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 4px; }
.cpl-stages li { margin: 0; display: grid; grid-template-columns: 8em minmax(0, 11em) minmax(0, 1fr); gap: 4px 12px; border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 5px 9px; }
.cpl-stages li.ok { border-left-color: var(--accent); }
.cpl-stages li.bad { border-color: var(--pain); background: var(--pain-bg); }
.cpl-stages li.never { opacity: .55; }
.cpl-stages span { display: grid; align-content: start; font-size: .84rem; overflow-wrap: anywhere; }
.cpl-stages small { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); }
.cpl-stages code { font-size: .78rem; padding: 0; border: 0; background: none; }
.cpl-name { font-family: var(--f-code); }
.cpl-note { margin: 0; min-height: 4.4em; padding: 6px 10px; border-left: 3px solid var(--accent); font-size: .95rem; overflow-wrap: anywhere; }
.cpl-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cpl-scroll { overflow-x: auto; }
.cpl-table { width: 100%; border-collapse: collapse; font-size: .8rem; }
.cpl-table th, .cpl-table td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--line); font-weight: 400; }
.cpl-table td { font-family: var(--f-code); font-size: .72rem; }
.cpl-list { list-style: none; padding-left: 0 !important; }
.cpl-list li.got { color: var(--good); }
@media (max-width: 560px) { .cpl-stages li { grid-template-columns: 1fr 1fr; } .cpl-made { grid-column: 1 / -1; } }
`;
