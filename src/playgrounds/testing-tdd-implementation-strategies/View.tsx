"use client";
import { usePrefs } from "@/components/Prefs";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  EXAMPLES, PREDICT_ANSWER, challenges, codeLines, failing, fee, init, left, missing, money, step, styleOf, takeaway,
  type Bar, type Known, type Predict, type State,
} from "./model";

const BAR: Record<Bar, string> = { red: "red, as expected", green: "green", surprise: "red, unexpected" };
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

function Tests({ st }: { st: State }) {
  return (
    <div className="pg-card">
      <span className="label">The examples · {st.tests} of {EXAMPLES.length}</span>
      <ul className="tis-tests">
        {EXAMPLES.map((e, i) => {
          const on = i < st.tests, got = fee(st.code, e.cents), ok = got === e.want;
          return (
            <li key={e.rule} className={on ? (ok ? "ok" : "bad") : ""}>
              <b>{on ? (ok ? "✓" : "✗") : "○"} fee({money(e.cents)}) = {money(e.want)}</b>
              <span>{e.name}{on && !ok ? `. Got ${money(got)}` : ""}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function GearsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { lang } = usePrefs();
  const last = st.tests === EXAMPLES.length, miss = missing(st).length, rest = left(st).length;
  const take = takeaway(st.history);
  return (
    <PgFrame title="How big a step?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="tis">
        <div className="pg-req">
          <span className="label">The job</span>
          <p>Write the fee for a card payment. It is 2.9%, rounded to the nearest cent, at least $0.30 and at most $40.00. There is one example for each rule. Go from red to green in steps of any size you like.</p>
        </div>
        <PgPredict<Predict>
          question="The only example says fee($100.00) = $2.90, and the whole function is return 290. What colour is the bar?"
          options={[{ value: "red", label: "Red" }, { value: "green", label: "Green" }]}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={st.bars.length > 1 || st.history.length > 0} answer={PREDICT_ANSWER}
          explain="Green. One example cannot tell a constant from the real rule. That is why you replace the constant, or add a second example that it cannot satisfy."
        />
        <div className="tis-known">
          <span className="label">How well do you know this rule?</span>
          <PgChoice<Known> label="How well do you know this rule?" value={st.known} options={[{ value: "new", label: "New to me" }, { value: "well", label: "I have written it before" }]} onChange={(v) => dispatch({ type: "again", known: v })} />
        </div>
        <div className="tis-bars" aria-label={`Runs so far: ${st.bars.map((b) => BAR[b]).join(", ")}`}>
          <span className="label">Every run</span>
          <div>{st.bars.map((b, i) => <i key={i} className={b} title={BAR[b]}>{b === "green" ? "✓" : b === "surprise" ? "!" : "✗"}</i>)}</div>
        </div>
        <p className={"tis-now " + st.phase} aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          {st.phase === "red" && <>
            <PgButton onClick={() => dispatch({ type: "fake" })}>Fake it: return {money(EXAMPLES[st.tests - 1].want)}</PgButton>
            <PgButton onClick={() => dispatch({ type: "rule" })}>Write {miss === 1 ? "the one rule it asks for" : `the ${miss} rules the examples ask for`}</PgButton>
            {rest > miss && <PgButton onClick={() => dispatch({ type: "all" })}>Write {rest === 4 ? "all four rules" : `all ${rest} rules left`} at once</PgButton>}
          </>}
          {st.phase === "green" && <>
            {st.code.fakes.length > 0 && <PgButton primary onClick={() => dispatch({ type: "rule" })}>Replace the constant with the rule</PgButton>}
            {!last && <PgButton primary={!st.code.fakes.length} onClick={() => dispatch({ type: "next" })}>Add the next example</PgButton>}
            {last && <PgButton primary={!st.code.fakes.length} onClick={() => dispatch({ type: "ship" })}>Ship it</PgButton>}
          </>}
          {st.phase === "surprise" && <PgButton onClick={() => dispatch({ type: "back" })}>Go back and take a smaller step</PgButton>}
          {st.phase === "done" && <PgButton primary onClick={() => dispatch({ type: "again", known: st.known })}>Start again with other steps</PgButton>}
        </div>
        <div className="pg-grid">
          <Tests st={st} />
          <div className="pg-card">
            <span className="label">{st.suspects.length ? `The code · ${n(st.suspects.length, "line")} to suspect` : "The code"}</span>
            <div className="tis-code">
              {codeLines(st.code, lang).map((l, i) => {
                const rule = l.rule && st.suspects.includes(l.rule) ? l.rule : null;
                return rule
                  ? <button key={i} onClick={() => dispatch({ type: "look", rule })} title="I think the fault is here"><code>{l.text}</code><small>this one?</small></button>
                  : <div key={i}><code>{l.text}</code></div>;
              })}
            </div>
            {st.suspects.length > 0 && <p className="tis-note">Red now: {failing(st).map((e) => `fee(${money(e.cents)})`).join(", ")}.</p>}
          </div>
        </div>
        {st.history.length > 0 && (
          <div className="pg-result" aria-live="polite">
            <span className="label">Your attempts</span>
            <div className="tis-scroll"><table className="tis-table">
              <thead><tr><th>Steps</th><th>Runs</th><th>Unexpected red</th><th>Most suspects</th><th>Wrong fees</th></tr></thead>
              <tbody>{st.history.map((f, i) => <tr key={i}><td>{styleOf(f)}, {f.known === "new" ? "new to it" : "known"}</td><td>{f.runs}</td><td>{f.surprises}</td><td>{f.most}</td><td>{f.wrong} of 5</td></tr>)}</tbody>
            </table></div>
            {take && <p className="pg-takeaway">{take}</p>}
          </div>
        )}
        <ul className="tis-goals">{challenges(st).map((c) => <li key={c.text}>{c.done ? "✓ " : "○ "}{c.text}</li>)}</ul>
        <p className="tis-note">When the rule is new to you, the model puts a slip in two of the four lines. The lines change with every attempt. mills holds the fee in thousandths of a cent.</p>
      </div>
      <PgSources links={[
        { title: "TDD Buddy: TDD Gears", href: "https://www.tddbuddy.com/references/tdd-gears.html" },
        { title: "Robert C. Martin: The Transformation Priority Premise", href: "https://blog.cleancoder.com/uncle-bob/2013/05/27/TheTransformationPriorityPremise.html" },
        { title: "Kent Beck: Canon TDD", href: "https://newsletter.kentbeck.com/p/canon-tdd" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tis { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
.tis p { margin: 0; }
.tis-known, .tis-bars { display: grid; gap: 4px; justify-items: start; }
.tis-bars > div { display: flex; flex-wrap: wrap; gap: 3px; }
.tis-bars i { width: 20px; height: 22px; display: grid; place-items: center; font-style: normal; font-size: .74rem; border: 1px solid var(--line); }
.tis-bars i.green { background: var(--good-bg); color: var(--good); border-color: var(--good); }
.tis-bars i.red { background: var(--surface); color: var(--ink-2); }
.tis-bars i.surprise { background: var(--pain-bg); color: var(--pain); border: 2px solid var(--pain); font-weight: 700; }
.tis-now { border-left: 3px solid var(--accent); padding: 4px 10px; background: var(--surface); }
.tis-now.green, .tis-now.done { border-left-color: var(--good); }
.tis-now.surprise { border-left-color: var(--pain); background: var(--pain-bg); }
.tis-tests, .tis-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.tis-tests li { display: grid; border-left: 3px solid var(--line); padding: 2px 8px; font-size: .88rem; color: var(--ink-2); }
.tis-tests li.ok { border-left-color: var(--good); color: var(--ink); }
.tis-tests li.bad { border-left-color: var(--pain); background: var(--pain-bg); color: var(--ink); }
.tis-code { border: 1px solid var(--line); background: var(--surface); padding: 6px 0; display: grid; overflow-x: auto; }
.tis-code > * { padding: 2px 8px; min-height: 24px; }
.tis-code code { background: none; padding: 0; font-size: .74rem; white-space: pre; }
.tis-code button { display: flex; justify-content: space-between; gap: 8px; align-items: center; text-align: left; border: 0; border-left: 3px solid var(--pain); background: var(--pain-bg); color: var(--ink); padding-left: 5px; }
.tis-code button:hover { background: var(--hl); }
.tis-code small { font-size: .7rem; color: var(--pain); white-space: nowrap; }
.tis-note { font-size: .85rem; color: var(--ink-2); }
.tis-scroll { overflow-x: auto; width: 100%; }
.tis-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.tis-table th, .tis-table td { border-bottom: 1px solid var(--line); padding: 3px 5px; text-align: right; }
.tis-table th:first-child, .tis-table td:first-child { text-align: left; }
`;
