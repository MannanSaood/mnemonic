"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, init, program, source, step, type Guess, type Setup, type State } from "./model";

const CSS = `
.pyprop-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pyprop-row { display: grid; gap: 4px; margin-top: 6px; }
.pyprop-job { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.pyprop-job li { display: grid; gap: 3px; border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 7px 9px; min-width: 0; }
.pyprop-job li.ok { border-left-color: var(--good); }
.pyprop-job li.fail { border-left-color: var(--pain); }
.pyprop-job li.skipped { opacity: .6; border-style: dashed; }
.pyprop-job code { font-size: .78rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.pyprop-job span { font-size: .82rem; color: var(--ink-2); overflow-wrap: anywhere; }
.pyprop-job li.fail span { color: var(--pain); }
.pyprop-err { border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); padding: 7px 9px; font-size: .84rem; overflow-wrap: anywhere; margin: 6px 0 0; }
.pyprop-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyprop-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyprop-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyprop-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "dry", label: "A dry run" },
  { value: "error", label: "It stops with an error" },
  { value: "charged", label: "Customers are charged" },
];
const n = (x: number) => x.toLocaleString("en-US");

function Takeaway({ st }: { st: State }) {
  if (st.lenient === null || st.strict === null) return <p className="pg-note">Run the job with the typo twice, once with None for unknown names and once with an error.</p>;
  return (
    <p className="pg-takeaway">
      One typo charged {n(st.lenient)} customers when __getattr__ returned None, and {n(st.strict)} when it raised. {st.early
        ? `Over ${st.runs} runs the timeout became a property, and the two lines that use it stayed the same.`
        : "Now try --timeout 0 with a plain attribute and with a property."} __getattr__ sees only names that were not found, so it has to say when a name is wrong.
    </p>
  );
}

export default function PropertiesAndDynamicAttributes() {
  const { state: st, dispatch } = useModel(step, init);
  const set = (setup: Partial<Setup>) => dispatch({ type: "set", setup });
  const s = st.setup;
  const last = st.last;
  return (
    <PgFrame title="One typo in a billing job" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        The shared settings say dry_run = True, so nobody should be charged tonight. The tenant&apos;s settings pass unknown names on to them. <b>Run the job, then change the settings class.</b>
      </p>

      <PgPredict<Guess>
        question="The job reads settings.dry_rnu, a typo. __getattr__ returns None for names it cannot find. What happens?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer="charged"
        explain="The typo gives None and no error. The test reads: if not None, charge everyone." />

      <div className="pg-card">
        <span className="label">The settings class</span>
        <pre className="pyprop-code">{source(s).join("\n")}</pre>
        <div className="pyprop-row">
          <span className="label">timeout is</span>
          <PgChoice<Setup["timeout"]> label="What timeout is" value={s.timeout} onChange={(timeout) => set({ timeout })}
            options={[{ value: "attribute", label: "a plain attribute" }, { value: "property", label: "a property with a check" }]} />
        </div>
        <div className="pyprop-row">
          <span className="label">An unknown name</span>
          <PgChoice<Setup["missing"]> label="What __getattr__ does" value={s.missing} onChange={(missing) => set({ missing })}
            options={[{ value: "lenient", label: "gives None" }, { value: "strict", label: "raises" }, { value: "none", label: "no __getattr__" }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The job, started with --timeout {s.flag}</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the job</PgButton>
          <PgButton onClick={() => set({ typo: !s.typo })}>{s.typo ? "Fix the typo" : "Bring the typo back"}</PgButton>
          <PgButton onClick={() => set({ flag: s.flag === 0 ? 10 : 0 })}>{s.flag === 0 ? "Use --timeout 10" : "Use --timeout 0"}</PgButton>
        </div>
        <div aria-live="polite">
          <ol className="pyprop-job">
            {program(s).map((code, i) => {
              const l = last?.lines[i];
              return <li key={i} className={l?.state ?? ""}><code>{code}</code>{l && <span>{l.note}</span>}</li>;
            })}
          </ol>
          {last?.error && <p className="pyprop-err">{last.error}</p>}
        </div>
        <dl className="pg-stats">
          <div className={last?.charged ? "bad" : ""}><dt>Customers charged</dt><dd>{last ? n(last.charged) : "–"}</dd></div>
          <div><dt>__getattr__ calls</dt><dd>{last ? last.hooks : "–"}</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pyprop-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "the Python documentation of property", href: "https://docs.python.org/3/library/functions.html#property" },
        { title: "Real Python on getters and setters", href: "https://realpython.com/python-getter-setter/" },
      ]} />
    </PgFrame>
  );
}
