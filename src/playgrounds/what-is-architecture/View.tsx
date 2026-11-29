"use client";
import { PgButton, PgChoice, PgFrame, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CONTEXT, DECISIONS, DEFAULT_DESIGN, GUESS_OPTIONS, OPTIONS, SCENARIOS, SCENARIO_IDS, STAGES,
  canDecide, challengeDone, currentStage, formatValue, init, launchDesign, measure, passes, reversalWeeks,
  score, step, summarize, worstReversal,
  type Action, type Decision, type Design, type Guess, type ScenarioId, type State, type When,
} from "./model";

const DECISION_LABEL: Record<Decision, string> = { unit: "Deployment unit", integration: "Checkout to invoicing", data: "Data ownership", ops: "Who runs it" };
const optionLabel = (d: Decision, v: string) => OPTIONS[d].find((o) => o.value === v)?.label ?? v;
const attr = (id: ScenarioId) => SCENARIOS[id].attribute;
const list = (ids: string[]) => ids.length <= 1 ? ids.join("") : `${ids.slice(0, -1).join(", ")} and ${ids[ids.length - 1]}`;
const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

/** One line of why, per option. */
const WHY: Record<string, string> = {
  monolith: "One deployable is the fastest way for one team to ship. Its costs, a release train and one codebase for 45 people, arrive with growth.",
  modular: "Enforced module boundaries cost a little speed now, and make a later split into services far cheaper.",
  services: "Six people now run three deployables, a network between them and contracts to version. Slower and dearer at launch.",
  sync: "Checkout's p99 now includes invoicing and the portal's 900 ms, and a portal outage fails every checkout.",
  async: "Checkout answers after one local commit. You pay for a queue and a relay, and one more contract to change.",
  shared: "One schema is simple and cheap, until five teams and month-end reports share it.",
  split: "Each part owns its tables, at the price of another database and a contract on every cross-cutting change.",
  managed: "A higher bill but few upkeep hours. Cheaper while the team is small.",
  selfrun: "A lower bill, but the upkeep hours land on the two people on call.",
};

/* ---------------- deciding one stage ---------------- */

function Stage({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const stage = currentStage(st);
  if (!stage) return null;
  const opt = OPTIONS[stage.decision].find((o) => o.value === st.pending);
  return (
    <div className="pg-req">
      <span className="label">Decision {st.stage + 1} of {STAGES.length} · {stage.title}</span>
      <p>{stage.requirement}</p>
      <PgChoice<string> label={DECISION_LABEL[stage.decision]} value={st.pending ?? ""}
        options={OPTIONS[stage.decision].map((o) => ({ value: o.value, label: o.label, note: o.note }))}
        onChange={(v) => dispatch({ type: "choose", option: v })} />
      <p className="pg-rule">{opt ? opt.note : "Pick an option."}</p>
      <div className="pg-predict">
        <span className="label">Predict first</span>
        <p className="pg-q">Which scenario will this choice make worse at launch, compared with the other options?</p>
        <div className="pg-choice" role="radiogroup" aria-label="Which scenario gets worse">
          {GUESS_OPTIONS.map((g) => (
            <button key={g.value} role="radio" aria-checked={st.guess === g.value} onClick={() => dispatch({ type: "guess", guess: g.value as Guess })}>{g.label}</button>
          ))}
        </div>
      </div>
      <div className="pg-actions">
        <PgButton primary disabled={!canDecide(st)} onClick={() => dispatch({ type: "decide" })}>Decide and record ADR-{String(st.adrs.length + 1).padStart(3, "0")}</PgButton>
      </div>
    </div>
  );
}

/* ---------------- what every option would have done ---------------- */

function Reveal({ st }: { st: State }) {
  const decision = st.reveal;
  if (!decision) return null;
  const p = st.predictions.find((x) => x.decision === decision);
  if (!p) return null;
  // The other decisions as they were when this one was made.
  const idx = DECISIONS.indexOf(decision);
  const base: Design = { ...launchDesign(st) };
  for (const later of DECISIONS.slice(idx + 1)) (base as Record<Decision, string>)[later] = DEFAULT_DESIGN[later];
  return (
    <div className="pg-card" aria-live="polite">
      <span className="label">ADR-{String(st.predictions.length).padStart(3, "0")} · every option for {DECISION_LABEL[decision].toLowerCase()}, at launch</span>
      <p className={"wia-verdict " + (p.correct ? "good" : "bad")}>
        <b>{p.correct ? "You called it. " : "Not quite. "}</b>
        You guessed {p.guess === "none" ? "none" : attr(p.guess)}. {optionLabel(decision, p.option)} makes {p.hurt.length ? list(p.hurt.map(attr)) : "nothing"} worse at launch. {WHY[p.option]}
      </p>
      <div className="wia-scroll">
        <table className="wia-table">
          <thead>
            <tr><th scope="col">Option</th>{SCENARIO_IDS.map((id) => <th key={id} scope="col">{attr(id)}</th>)}<th scope="col">Reverse later</th></tr>
          </thead>
          <tbody>
            {OPTIONS[decision].map((o) => {
              const m = measure({ ...base, [decision]: o.value } as Design, "launch");
              return (
                <tr key={o.value} className={o.value === p.option ? "mine" : ""}>
                  <th scope="row">{o.label}{o.value === p.option ? " (yours)" : ""}</th>
                  {SCENARIO_IDS.map((id) => <td key={id} className={passes(id, m[id], "launch") ? "" : "bad"}>{formatValue(id, m[id])}</td>)}
                  <td>up to {worstReversal(decision, o.value as never)} wk</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="pg-note">No row wins every column. Undecided choices count as the defaults: monolith, synchronous, one database, managed.</p>
    </div>
  );
}

/* ---------------- the scorecard ---------------- */

function Scorecard({ st }: { st: State }) {
  const whens: When[] = ["launch", "later"];
  const decided = st.stage >= STAGES.length;
  const designFor = (w: When) => (w === "launch" ? launchDesign(st) : st.design);
  const rows = whens.map((w) => score(designFor(w), w));
  return (
    <div className="wia-scroll">
      <table className="wia-table">
        <caption className="label">Quality-attribute scenarios</caption>
        <thead>
          <tr>
            <th scope="col">Scenario</th>
            {whens.map((w) => (
              <th key={w} scope="col">{CONTEXT[w].label}<span className="wia-ctx">{CONTEXT[w].engineers} engineers · {n(CONTEXT[w].teams, "team")} · {CONTEXT[w].ordersPerMin} orders/min · budget ${CONTEXT[w].budget.toLocaleString("en-US")}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SCENARIO_IDS.map((id, i) => (
            <tr key={id}>
              <th scope="row"><b>{attr(id)}</b><span className="wia-ctx">{SCENARIOS[id].text}</span></th>
              {whens.map((w, j) => {
                const hidden = w === "later" && !st.later;
                const sc = rows[j][i];
                return hidden ? <td key={w} className="wia-hidden">?</td> : (
                  <td key={w} className={sc.pass ? "good" : "bad"}>{sc.pass ? "✓ " : "✗ "}{formatValue(id, sc.value)}</td>
                );
              })}
            </tr>
          ))}
          <tr>
            <th scope="row">Passing</th>
            <td>{decided ? `${rows[0].filter((r) => r.pass).length} of 5` : `${rows[0].filter((r) => r.pass).length} of 5 so far`}</td>
            <td>{st.later ? `${rows[1].filter((r) => r.pass).length} of 5` : "?"}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- a year later: reverse decisions ---------------- */

function Reverse({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  if (!st.later) return null;
  return (
    <div className="pg-card">
      <span className="label">A year later · change a decision, pay the reversal</span>
      <p className="pg-note">45 engineers in 5 teams, 30 times the orders. Every switch below costs engineer-weeks, because a year of code, data and habits now depends on the old choice.</p>
      <ul className="pg-places">
        {DECISIONS.map((d) => (
          <li key={d}>
            <span className="pg-place">{DECISION_LABEL[d]}</span>
            <PgChoice<string> label={DECISION_LABEL[d]} value={st.design[d]}
              options={OPTIONS[d].map((o) => {
                const wk = reversalWeeks(d, st.design[d] as never, o.value as never);
                return { value: o.value, label: o.value === st.design[d] ? o.label : `${o.label} +${wk} wk`, note: o.note };
              })}
              onChange={(v) => dispatch({ type: "reverse", decision: d, option: v })} />
            <span />
          </li>
        ))}
      </ul>
      <p className="wia-weeks" aria-live="polite">Reversals so far: <b>{n(st.weeks, "engineer-week")}</b></p>
    </div>
  );
}

/* ---------------- the decision log ---------------- */

function DecisionLog({ st }: { st: State }) {
  return (
    <div className="pg-card">
      <span className="label">Decision log (ADRs)</span>
      {st.adrs.length === 0 ? <p className="pg-empty">Empty. Each decision you make is recorded here with what it made worse.</p> : (
        <ol className="wia-adrs">
          {st.adrs.map((r) => (
            <li key={r.n} className={r.supersededBy ? "old" : ""}>
              <b>ADR-{String(r.n).padStart(3, "0")}</b> {DECISION_LABEL[r.decision]}: {optionLabel(r.decision, r.option)}.
              {" "}Consequences: {r.hurt.length ? `worse ${list(r.hurt.map(attr).map((s) => s.toLowerCase()))}` : "nothing worse yet"}{r.when === "launch" ? "" : ` a year later; cost ${r.weeks} wk to switch`}.
              {" "}<span className="wia-status">{r.supersededBy ? `Superseded by ADR-${String(r.supersededBy).padStart(3, "0")}` : r.supersedes ? `Accepted, supersedes ADR-${String(r.supersedes).padStart(3, "0")}` : "Accepted"}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!st.later) return null;
  const s = summarize(st);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your decisions did</span>
      <p>
        Your four decisions passed {s.launchPass} of 5 scenarios at launch and {s.laterBaseline} of 5 a year later.
        {" "}{s.reversals ? `You changed ${n(s.reversals, "decision")} for ${n(s.weeks, "engineer-week")}, and now pass ${s.laterNow} of 5.` : "You have not reversed anything yet."}
        {" "}You predicted {s.predicted} of {s.predictions} trade-offs correctly.
      </p>
      <p className="pg-takeaway">
        No set of decisions passes all five at both times; the right answer depends on which quality attributes matter, and those change as the team and traffic grow. Name them as measurable scenarios, write down what each decision gives up, and when you cannot tell yet, pick the option that is cheaper to reverse.
      </p>
    </div>
  );
}

export default function ArchitecturePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const decided = st.stage >= STAGES.length;
  return (
    <PgFrame title="Architecture decisions for a billing product" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A subscription-billing product: checkout, invoicing, and a slow tax portal every invoice must be registered with. Four decisions arrive one at a time. For each, pick an option, predict what it makes worse, then see every option scored against five quality-attribute scenarios.</p>
      </div>

      <Stage st={st} dispatch={dispatch} />
      <Reveal st={st} />

      <Scorecard st={st} />

      {decided && !st.later && (
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "forward" })}>Jump a year later</PgButton>
        </div>
      )}
      <Reverse st={st} dispatch={dispatch} />

      <div className="pg-grid">
        <DecisionLog st={st} />
        <div className="pg-card">
          <span className="label">Challenges</span>
          <ol className="wia-ch">
            {CHALLENGES.map((ch) => (
              <li key={ch.id} className={challengeDone(st, ch.id) ? "done" : ""}>{challengeDone(st, ch.id) ? "✓ " : ""}{ch.text}</li>
            ))}
          </ol>
        </div>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "the DecidArch card game (VU Amsterdam)", href: "https://research.vu.nl/en/publications/decidarch-playing-cards-as-software-architects/" },
        { title: "the SEI's Smart Decisions architecture game", href: "https://www.sei.cmu.edu/library/smart-decisions-an-architecture-design-game/" },
        { title: "Michael Nygard's Documenting Architecture Decisions", href: "https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wia-scroll { overflow-x: auto; }
.wia-table { border-collapse: collapse; width: 100%; font-size: .84rem; min-width: 320px; }
.wia-table caption { text-align: left; padding-bottom: 6px; }
.wia-table th, .wia-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; vertical-align: top; }
.wia-table thead th { font-family: var(--f-code); font-size: .62rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); font-weight: 500; background: var(--surface-2); }
.wia-table tbody th { font-weight: 500; }
.wia-table td.bad { color: var(--pain); background: var(--pain-bg); font-weight: 600; }
.wia-table td.good { color: var(--good); }
.wia-table tr.mine th { color: var(--accent); font-weight: 700; }
.wia-table tr.mine td { box-shadow: inset 0 2px 0 var(--accent), inset 0 -2px 0 var(--accent); }
.wia-table td { transition: background .2s var(--ease), color .2s var(--ease); }
.wia-hidden { color: var(--ink-2); text-align: center !important; }
.wia-ctx { display: block; font-family: var(--f-text); text-transform: none; letter-spacing: 0; font-size: .78rem; color: var(--ink-2); font-weight: 400; }
.wia-verdict { margin: 0; font-size: .95rem; }
.wia-verdict.good b { color: var(--good); }
.wia-verdict.bad b { color: var(--pain); }
.wia-adrs { margin: 0; padding-left: 0; list-style: none; display: grid; gap: 6px; font-size: .88rem; }
.wia-adrs li { border-left: 3px solid var(--accent); padding-left: 8px; }
.wia-adrs li.old { border-left-color: var(--line); color: var(--ink-2); text-decoration: line-through; text-decoration-color: var(--line); }
.wia-status { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.wia-weeks { margin: 0; }
.wia-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.wia-ch li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .wia-table td { transition: none; } }
`;
