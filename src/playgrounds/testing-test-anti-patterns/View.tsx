"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BREAKS, EDITS, HARMLESS, LINES, PREDICT_ANSWER, TEST, init, invoice, isBreak, revealed, runSuite, score, step, takeaway,
  type Action, type EditId, type Predict, type State,
} from "./model";

function EditButton({ e, st, dispatch }: { e: EditId; st: State; dispatch: (a: Action) => void }) {
  const on = st.active === e;
  return (
    <button className={"tap-edit" + (isBreak(e) ? " break" : "") + (on ? " on" : "")} aria-pressed={on} title={EDITS[e].what}
      aria-label={`${isBreak(e) ? "Break" : "Harmless edit"}: ${EDITS[e].label}${st.tried.includes(e) ? ", tried" : ""}`}
      onClick={() => dispatch({ type: "edit", edit: e })}>
      {EDITS[e].label}{st.tried.includes(e) ? " ✓" : ""}
    </button>
  );
}

export default function TestAntiPatternsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const results = runSuite(st.fixed, st.active);
  const k = score(st);
  const red = results.filter((r) => r.red).length;
  const bill = st.active && isBreak(st.active) ? invoice(st.active) : null;

  let verdict = "";
  if (st.active) {
    if (isBreak(st.active)) verdict = red ? `${red} of 4 tests noticed.` : "All four tests are green. This ships.";
    else verdict = red ? "The suite is red, and every invoice is right. That is a false alarm." : "Green, and every invoice is right.";
  }

  return (
    <PgFrame title="Break the invoice, watch the tests" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The code · tax and discount on an invoice</span>
        <p>Four tests cover this code and all four pass. <b>Click an edit beside a line.</b> Red edits make invoices wrong. Teal edits change nothing a customer sees.</p>
        <div className="tap-code">
          {LINES.map((l) => {
            const hit = st.active && l.edits.includes(st.active) ? st.active : null;
            const gone = l.id === "flag" && st.fixed.flag;
            return (
              <div key={l.id} className={"tap-line" + (hit ? (isBreak(hit) ? " bad" : " ok") : "") + (gone ? " gone" : "")}>
                <code>{hit ? EDITS[hit].code : l.code}{gone && " (removed)"}</code>
                {l.edits.length > 0 && <span>{l.edits.map((e) => <EditButton key={e} e={e} st={st} dispatch={dispatch} />)}</span>}
              </div>
            );
          })}
        </div>
      </div>

      <PgPredict<Predict>
        question="The tax rate is typed as 2% instead of 20%. How many of the four tests, as they are now, will notice?"
        options={[{ value: "0", label: "None" }, { value: "2", label: "Two" }, { value: "4", label: "All four" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={revealed(st)}
        answer={PREDICT_ANSWER}
        explain="None of the four original tests notices. The first works out its expected number from TAX_RATE, so the expectation is wrong by the same amount. The others never look at a taxed total."
      />

      <div className={"tap-now" + (st.active ? (isBreak(st.active) ? " bad" : " ok") : "")} aria-live="polite">
        {st.active ? (
          <>
            <p><b>{verdict}</b> {EDITS[st.active].what}</p>
            {bill && <p className="tap-bill">{bill.who}: should be <b>{bill.right}</b>, billed <b>{bill.billed}</b></p>}
            <PgButton onClick={() => dispatch({ type: "undo" })}>Undo the edit</PgButton>
          </>
        ) : <p className="muted">The code is right and all four tests are green.</p>}
      </div>

      <div className="tap-tests">
        {results.map((r) => {
          const t = TEST[r.id], fixed = st.fixed[r.id];
          return (
            <section key={r.id} className={"tap-test" + (r.red ? " red" : "") + (fixed ? " fixed" : "")} aria-label={`Test: ${fixed ? t.fixedName : t.name}`}>
              <header><b>{r.red ? "✗" : "✓"} {fixed ? t.fixedName : t.name}</b><span className={"pg-status" + (r.red ? "" : " done")}>{r.red ? "red" : "green"}</span></header>
              <code>{fixed ? t.fixedCode : t.code}</code>
              <dl><div><dt>want</dt><dd>{r.want}</dd></div><div><dt>got</dt><dd>{r.got}</dd></div></dl>
              {!fixed && <p className="muted">{t.flaw}</p>}
              <button className="tap-fix" aria-pressed={fixed} onClick={() => dispatch({ type: "repair", test: r.id })}>{fixed ? "Bring the old test back" : `Repair: ${t.repair}`}</button>
            </section>
          );
        })}
      </div>

      <dl className="pg-stats tap-stats">
        <div className={k.unnoticed ? "bad" : ""}><dt>Wrong code, all green</dt><dd>{k.unnoticed} of {k.breaks}</dd></div>
        <div className={k.alarms ? "bad" : ""}><dt>Right code, red</dt><dd>{k.alarms} of {k.harmless}</dd></div>
        <div><dt>Edits tried</dt><dd>{st.tried.length} of {BREAKS.length + HARMLESS.length}</dd></div>
        <div><dt>Tests repaired</dt><dd>{k.repaired} of 4</dd></div>
      </dl>

      {st.tried.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What this suite is worth</span>
          <p>With {k.repaired} of 4 tests repaired, {k.unnoticed} of the {k.breaks} bug{k.breaks === 1 ? "" : "s"} you made would reach a customer, and {k.alarms} of {k.harmless} harmless edit{k.harmless === 1 ? "" : "s"} would stop the build.</p>
          <p className="pg-takeaway">{takeaway(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Stryker: what is mutation testing", href: "https://stryker-mutator.io/docs/" },
        { title: "Google Testing Blog: Don't Put Logic in Tests", href: "https://testing.googleblog.com/2014/07/testing-on-toilet-dont-put-logic-in.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tap-code { border: 1px solid var(--line); background: var(--surface); display: grid; }
.tap-line { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 10px; padding: 4px 8px; border-left: 3px solid transparent; border-bottom: 1px solid var(--line); min-height: 38px; }
.tap-line:last-child { border-bottom: 0; }
.tap-line code { font-size: .76rem; overflow-wrap: anywhere; flex: 1 1 240px; }
.tap-line > span { display: flex; flex-wrap: wrap; gap: 4px; }
.tap-line.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.tap-line.ok { border-left-color: var(--accent); background: var(--hl); }
.tap-line.gone code { text-decoration: line-through; color: var(--ink-2); }
.tap-edit { border: 1px solid var(--accent); background: var(--bg); color: var(--ink); padding: 4px 8px; font-family: var(--f-code); font-size: .72rem; }
.tap-edit.break { border-color: var(--pain); }
.tap-edit.on { background: var(--ink); color: var(--bg); }
.tap-now { border: 1px solid var(--line); background: var(--surface); padding: 8px 12px; display: grid; gap: 6px; justify-items: start; align-content: center; min-height: 112px; }
.tap-now p { margin: 0; }
.tap-now.bad { border-color: var(--pain); }
.tap-now.ok { border-color: var(--accent); }
.tap-bill { font-family: var(--f-code); font-size: .82rem; }
.tap-tests { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
.tap-test { border: 1px solid var(--line); border-top: 3px solid var(--good); background: var(--bg); padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.tap-test.red { border-top-color: var(--pain); background: var(--pain-bg); }
.tap-test header { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.tap-test code { font-size: .74rem; overflow-wrap: anywhere; }
.tap-test dl { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 0; }
.tap-test dl div { border: 1px solid var(--line); background: var(--surface); padding: 3px 8px; }
.tap-test dt { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); }
.tap-test dd { margin: 0; font-family: var(--f-code); font-size: .88rem; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.tap-test .muted { font-size: .84rem; }
.tap-fix { margin-top: auto; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; text-align: left; font-size: .84rem; }
.tap-test.fixed .tap-fix { border-style: dashed; color: var(--ink-2); }
@media (max-width: 760px) { .tap-tests { grid-template-columns: 1fr; } }
`;
