"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUDGETS, BUGS, COUNT, KINDS, MAX, PLACE_NAME, PREDICT_ANSWER, PRESETS, RULE_CASES, SECONDS, STEP,
  best, catchers, init, isUnitOnly, over, predictRevealed, reach, seconds, step, whyEscaped,
  type Action, type Kind, type Mix, type Outcome, type Place, type Predict, type State, type Wire,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
const time = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min${Math.round(s % 60) ? ` ${Math.round(s % 60)} s` : ""}`);

const KIND: Record<Kind, { name: string; note: string }> = {
  unit: { name: "Unit tests", note: "One piece, every connection mocked" },
  integration: { name: "Integration tests", note: "One real connection each" },
  e2e: { name: "End-to-end tests", note: "One journey through everything" },
};
const CATCH: Record<Kind, string> = { unit: "a unit test", integration: "an integration test", e2e: "an end-to-end test" };

function Budget({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const total = seconds(st.mix);
  const scale = Math.max(st.budget, total);
  return (
    <div className="pg-card">
      <span className="label">Your suite</span>
      {KINDS.map((k) => (
        <div key={k} className={`pyr-row ${k}`}>
          <label htmlFor={`pyr-${k}`}><b>{KIND[k].name}</b><span>{KIND[k].note} · {SECONDS[k]} s each</span></label>
          <div className="pyr-ctl">
            <button className="pg-btn" onClick={() => dispatch({ type: "set", kind: k, value: st.mix[k] - STEP[k] })} disabled={st.mix[k] === 0} aria-label={`Fewer ${KIND[k].name.toLowerCase()}`}>−</button>
            <input id={`pyr-${k}`} type="range" min={0} max={MAX[k]} step={STEP[k]} value={st.mix[k]} onChange={(e) => dispatch({ type: "set", kind: k, value: Number(e.target.value) })} />
            <button className="pg-btn" onClick={() => dispatch({ type: "set", kind: k, value: st.mix[k] + STEP[k] })} disabled={st.mix[k] === MAX[k]} aria-label={`More ${KIND[k].name.toLowerCase()}`}>+</button>
            <output htmlFor={`pyr-${k}`}>{st.mix[k]}</output>
          </div>
        </div>
      ))}
      <div className="pyr-time">
        <span className="pyr-bar" role="img" aria-label={`Build time ${time(total)} of ${time(st.budget)}`}>
          {KINDS.map((k) => <i key={k} className={k} style={{ width: `${(100 * st.mix[k] * SECONDS[k]) / scale}%` }} />)}
          <b style={{ left: `${(100 * st.budget) / scale}%` }} />
        </span>
        <span className={over(st) ? "pyr-over" : ""}>{time(total)} of {time(st.budget)}{over(st) ? ". Too slow, take something out." : ""}</span>
      </div>
      <div className="pyr-set">
        <span className="label">Time budget</span>
        <PgChoice label="Time budget" value={String(st.budget)} options={BUDGETS.map((b) => ({ value: String(b), label: `${b / 60} min` }))} onChange={(v) => dispatch({ type: "budget", value: Number(v) })} />
      </div>
      <div className="pg-actions">
        {PRESETS.map((p) => <PgButton key={p.id} onClick={() => dispatch({ type: "preset", mix: p.mix })}>{p.label}</PgButton>)}
      </div>
    </div>
  );
}

function Spot({ place, st, dispatch }: { place: Place; st: State; dispatch: (a: Action) => void }) {
  const r = reach(st.mix);
  const wire = place in r.wires ? r.wires[place as Wire] : null;
  const product = place === "product";
  const live = wire ? wire.run > 0 : product ? st.mix.e2e > 0 : r.cases > 0;
  const state = wire
    ? wire.run === 0 ? "mocked in every test" : `${wire.run} of ${wire.of} cases run for real`
    : product ? (st.mix.e2e ? "visited by end-to-end tests" : "no test goes here")
      : r.cases === RULE_CASES ? "all rule cases run" : r.cases >= 10 ? "some rule cases run" : r.cases ? "a few rule cases run" : "never run";
  return (
    <li className={`pyr-spot ${wire ? "wire" : product ? "product" : "piece"}${live ? " live" : ""}`}>
      <b>{PLACE_NAME[place]}</b>
      <span>{state}</span>
      <div className="pyr-dots">
        {BUGS.filter((b) => b.place === place).map((b) => {
          if (!st.shipped) return <i key={b.id} aria-hidden="true">?</i>;
          const ok = catchers(st.shipped.mix, b).length > 0;
          return <button key={b.id} className={ok ? "ok" : "no"} aria-pressed={st.picked === b.id} onClick={() => dispatch({ type: "pick", bug: b.id })} aria-label={`${ok ? "Caught" : "Reached production"}: ${b.text}`}>{ok ? "✓" : "✗"}</button>;
        })}
      </div>
    </li>
  );
}

function Picked({ st }: { st: State }) {
  if (!st.shipped) return <p className="pyr-note">Each ? is a bug waiting in that spot. Boxes are code, dashed boxes are connections.</p>;
  const b = BUGS.find((x) => x.id === st.picked);
  if (!b) return <p className="pyr-note">Press any ✓ or ✗ to see the bug and what happened to it.</p>;
  const by = catchers(st.shipped.mix, b);
  return (
    <p className={"pyr-pick " + (by.length ? "ok" : "no")} aria-live="polite">
      <b>{b.text}.</b> {by.length
        ? `Caught by ${CATCH[by[0]]}.${by[0] === "e2e" && b.kind === "wiring" ? " It only says that the journey failed, so you still have four connections to search." : ""}`
        : `Reached production. ${whyEscaped(b, st.shipped.mix)}`}
    </p>
  );
}

function Stats({ o }: { o: Outcome }) {
  return (
    <dl className="pg-stats">
      <div className={o.escapedBy.rule ? "bad" : ""}><dt>Rule bugs shipped</dt><dd>{o.escapedBy.rule} of {COUNT.rule}</dd></div>
      <div className={o.escapedBy.wiring ? "bad" : ""}><dt>Wiring bugs shipped</dt><dd>{o.escapedBy.wiring} of {COUNT.wiring}</dd></div>
      <div className={o.escapedBy.journey ? "bad" : ""}><dt>Product bugs shipped</dt><dd>{o.escapedBy.journey} of {COUNT.journey}</dd></div>
      <div className={o.falseRed >= 5 ? "bad" : ""}><dt>Red for no reason</dt><dd>{o.falseRed}% of builds</dd></div>
    </dl>
  );
}

const mixText = (m: Mix) => `${m.unit} / ${m.integration} / ${m.e2e}`;

function hint(o: Outcome): string {
  const { rule, wiring, journey } = o.escapedBy;
  if (!o.escaped.length) return "Nothing got through. Many cheap tests for the rules, one integration test per connection case, and a couple of journeys to prove the whole thing is plugged in.";
  if (wiring === COUNT.wiring) return "Every wiring bug got through. Each piece agreed with its mocks, and no test ran a real connection.";
  if (wiring) return "Some connections are still only tested on the ordinary path, or not at all. Integration tests reach the unusual cases, such as a duplicate or a crash, for a fraction of the time.";
  if (rule) return "The connections are covered, but rules are getting through. Unit tests are the cheapest way to run many cases.";
  if (journey) return "Only problems in the deployed product got through. One or two end-to-end journeys would see them.";
  return "";
}

function Result({ st }: { st: State }) {
  const last = st.shipped ?? st.history[st.history.length - 1];
  if (!last) return null;
  const units = [...st.history].reverse().find(isUnitOnly);
  const top = best(st)!;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What reached production</span>
      <p>Your {time(last.seconds)} build let {last.escaped.length} of {BUGS.length} bugs through. {hint(last)}</p>
      {st.history.length > 1 && (
        <table className="pyr-table">
          <thead><tr><th>Unit / integration / end-to-end</th><th>Time</th><th>Shipped</th></tr></thead>
          <tbody>{st.history.slice(-5).map((o, i) => <tr key={i} className={o === top ? "best" : ""}><td>{mixText(o.mix)}</td><td>{time(o.seconds)}</td><td>{o.escaped.length}</td></tr>)}</tbody>
        </table>
      )}
      {units && top !== units && (
        <p className="pg-takeaway">{n(units.mix.unit, "unit test")} let {n(units.escaped.length, "bug")} through. Your best mix, {mixText(top.mix)}, let {top.escaped.length} through in {time(top.seconds)}. The mix decides which bugs you ship. More of a test that cannot reach a bug never finds it.</p>
      )}
    </div>
  );
}

export default function PyramidPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  return (
    <PgFrame title="Spend the build budget" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={"pyr" + (reduced ? " still" : "")}>
        <div className="pg-req">
          <span className="label">The setup</span>
          <p>A sign-up flow has {BUGS.length} bugs waiting in it. Some sit in the rules inside a piece of code, some in the connections between pieces. Your build may take {time(st.budget)}. Choose the tests, ship, and see what customers find.</p>
        </div>
        <PgPredict<Predict>
          question={`300 unit tests pass, with every connection mocked. How many of the ${COUNT.wiring} wiring bugs do they catch?`}
          options={[{ value: "none", label: "None" }, { value: "half", label: "About half" }, { value: "most", label: "Most of them" }]}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={predictRevealed(st)} answer={PREDICT_ANSWER}
          explain="A mock answers the way the author expected the real thing to answer. If that expectation is wrong, the code and the mock are wrong together, and the test passes."
        />
        <div className="pg-grid">
          <Budget st={st} dispatch={dispatch} />
          <div className="pg-card">
            <span className="label">What your tests run</span>
            <ul className="pyr-map">
              {(["page", "http", "service", "db", "queue", "worker", "mail", "product"] as Place[]).map((p) => <Spot key={p} place={p} st={st} dispatch={dispatch} />)}
            </ul>
            <Picked st={st} />
          </div>
        </div>
        <div className="pg-actions">
          <PgButton primary disabled={over(st) || !!st.shipped} onClick={() => dispatch({ type: "ship" })}>Run the build and ship</PgButton>
          {st.shipped && <span className="pyr-note">Change the mix to ship again.</span>}
        </div>
        {st.shipped && <Stats o={st.shipped} />}
        <Result st={st} />
        <p className="pyr-goal">{st.history.some((o) => !o.escaped.length) ? "✓ " : "○ "}Challenge: ship nothing broken inside 3 minutes.</p>
        <p className="pyr-note">The times, the bugs and the 2% chance that an end-to-end test fails for no reason are example figures. Tests run one after another. Your own numbers will move the best mix.</p>
      </div>
      <PgSources links={[
        { title: "Google Testing Blog: Just Say No to More End-to-End Tests", href: "https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html" },
        { title: "Ham Vocke: The Practical Test Pyramid", href: "https://martinfowler.com/articles/practical-test-pyramid.html" },
        { title: "Google Testing Blog: Fixing a Test Hourglass", href: "https://testing.googleblog.com/2020/11/fixing-test-hourglass.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pyr { display: grid; gap: 12px; }
.pyr p { margin: 0; }
.pyr-row { display: grid; gap: 3px; border-left: 3px solid var(--line); padding-left: 8px; }
.pyr-row label { display: grid; font-size: .92rem; }
.pyr-row label span { font-size: .8rem; color: var(--ink-2); }
.pyr-ctl { display: grid; grid-template-columns: auto minmax(0, 1fr) auto 2.6em; gap: 6px; align-items: center; }
.pyr-ctl input { width: 100%; min-width: 0; accent-color: var(--accent); }
.pyr-ctl output { font-family: var(--f-code); font-size: .85rem; text-align: right; }
.pyr-row.unit { border-left-color: var(--good); }
.pyr-row.integration { border-left-color: var(--accent); }
.pyr-row.e2e { border-left-color: var(--ink-2); }
.pyr-time { display: grid; gap: 4px; font-size: .88rem; }
.pyr-bar { position: relative; display: flex; height: 14px; border: 1px solid var(--line); background: var(--surface); }
.pyr-bar i { height: 100%; transition: width .25s var(--ease); }
.pyr-bar i.unit { background: var(--good); }
.pyr-bar i.integration { background: var(--accent); }
.pyr-bar i.e2e { background: var(--ink-2); }
.pyr-bar b { position: absolute; top: -3px; bottom: -3px; width: 2px; background: var(--pain); transform: translateX(-2px); }
.pyr-over { color: var(--pain); font-weight: 600; }
.pyr-set { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.pyr-map { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyr-spot { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; opacity: .72; transition: opacity .25s var(--ease), border-color .25s var(--ease); }
.pyr-spot.live { opacity: 1; border-color: var(--accent); }
.pyr-spot.wire { border-style: dashed; margin: 0 14px; background: transparent; }
.pyr-spot.product { border-width: 2px; margin-top: 6px; }
.pyr-spot b { font-size: .88rem; }
.pyr-spot > span { grid-row: 2; font-size: .76rem; color: var(--ink-2); }
.pyr-dots { grid-row: 1 / span 2; grid-column: 2; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 3px; max-width: 9.5em; }
.pyr-dots i, .pyr-dots button { width: 24px; height: 24px; display: grid; place-items: center; border: 1px solid var(--line); background: var(--bg); font-style: normal; font-family: var(--f-code); font-size: .74rem; padding: 0; color: var(--ink-2); }
.pyr-dots .ok { border-color: var(--good); background: var(--good-bg); color: var(--good); }
.pyr-dots .no { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.pyr-dots [aria-pressed="true"] { outline: 2px solid var(--ink); }
.pyr-pick { border-left: 3px solid var(--good); padding-left: 8px; font-size: .92rem; }
.pyr-pick.no { border-left-color: var(--pain); }
.pyr-note { font-size: .85rem; color: var(--ink-2); }
.pyr-goal { font-size: .95rem; }
.pyr-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.pyr-table th, .pyr-table td { border-bottom: 1px solid var(--line); padding: 3px 4px; text-align: right; }
.pyr-table th:first-child, .pyr-table td:first-child { text-align: left; }
.pyr-table tr.best td { font-weight: 700; color: var(--good); }
@media (max-width: 760px) { .pyr .pg-grid { grid-template-columns: 1fr; } .pyr .pg-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.pyr.still * { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .pyr-bar i, .pyr-spot { transition: none; } }
`;
