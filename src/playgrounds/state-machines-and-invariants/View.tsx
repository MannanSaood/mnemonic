"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, INVARIANTS, MAX_DEPTH, START, TESTS, eventLabel, explore, inductive, init, invText, key, runTests, step, universe,
  type InvId, type Pay, type State, type Status,
} from "./model";

const SHORT: Record<Status, string> = { created: "created", authorised: "authorised", captured: "captured", cancelled: "cancelled" };
const money = (s: Pay) => `$${s.captured} / $${s.refunded}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function Machine({ bad }: { bad: Set<Status> }) {
  const box = (st: Status, x: number, y: number) => (
    <g key={st} className={"sm-node" + (bad.has(st) ? " bad" : "")}>
      <rect x={x} y={y} width={88} height={30} />
      <text x={x + 44} y={y + 19} textAnchor="middle">{st.toUpperCase()}</text>
    </g>
  );
  return (
    <svg className="sm-svg" viewBox="0 0 340 150" role="img"
      aria-label="State machine. Created goes to authorised on authorise. Authorised goes to captured on capture. Captured loops to itself on capture and refund. Authorised and captured go to cancelled on cancel.">
      <defs>
        <marker id="sm-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L8,4 L0,8 z" className="sm-head" />
        </marker>
      </defs>
      <circle cx="48" cy="5" r="4" className="sm-start" />
      <path d="M48,9 V14" className="sm-edge" markerEnd="url(#sm-arrow)" />
      {box("created", 4, 16)}
      <path d="M92,31 H122" className="sm-edge" markerEnd="url(#sm-arrow)" />
      <text x="107" y="12" className="sm-lbl" textAnchor="middle">authorise</text>
      {box("authorised", 124, 16)}
      <path d="M168,46 V98" className="sm-edge" markerEnd="url(#sm-arrow)" />
      <text x="174" y="76" className="sm-lbl">capture</text>
      {box("captured", 124, 100)}
      <path d="M124,108 C98,100 98,130 124,122" className="sm-edge" markerEnd="url(#sm-arrow)" />
      <text x="96" y="146" className="sm-lbl" textAnchor="middle">capture · refund</text>
      {box("cancelled", 246, 58)}
      <path d="M212,31 C246,31 280,36 288,56" className="sm-edge" markerEnd="url(#sm-arrow)" />
      <path d="M212,115 C246,115 280,108 288,90" className="sm-edge" markerEnd="url(#sm-arrow)" />
      <text x="300" y="34" className="sm-lbl">cancel</text>
      <text x="300" y="116" className="sm-lbl">cancel</text>
    </svg>
  );
}

function Code({ st, dispatch }: { st: State; dispatch: (a: { type: "toggle"; line: "refund" | "cancel" }) => void }) {
  const Line = ({ line, children }: { line: "refund" | "cancel"; children: string }) => (
    <button className={"sm-tog" + (st.g[line] === "fixed" ? " fixed" : "")} onClick={() => dispatch({ type: "toggle", line })}
      title="Click to switch between the shipped and the fixed line">{children}</button>
  );
  return (
    <pre className="sm-code" aria-label="The payment service, with two lines you can switch">
      <span className="c">{"// refund(p, amount)"}</span>{"\n"}
      {"if p.status != CAPTURED: reject\n"}
      {"if "}<Line line="refund">{st.g.refund === "shipped" ? "amount > p.captured" : "p.refunded + amount > p.captured"}</Line>{": reject\n"}
      {"p.refunded += amount\n\n"}
      <span className="c">{"// cancel(p): void or refund, then close"}</span>{"\n"}
      {"if p.status not in (AUTHORISED, CAPTURED): reject\n"}
      {"p.refunded += "}<Line line="cancel">{st.g.cancel === "shipped" ? "p.captured" : "p.captured - p.refunded"}</Line>{"\n"}
      {"p.status = CANCELLED"}
    </pre>
  );
}

function Result({ st }: { st: State }) {
  const t = runTests(st.g, st.inv);
  const x = explore(st.g, st.inv);
  const states = x.nodes.size;
  const trans = x.transitions[x.transitions.length - 1];
  const ind = inductive(st.g, st.inv);
  let take: string;
  if (x.violation) {
    const p = x.violation.path;
    const end = p[p.length - 1].s;
    take = `Your ${TESTS.length} tests visited ${t.visited.size} states and all passed. The checker explored ${states} states and ${trans} transitions and found a ${p.length}-event run, ${p.map((q) => eventLabel(q.event)).join(" → ")}, that ends with $${end.captured} captured and $${end.refunded} refunded. Tests check the paths someone wrote down; the bug lives on a path nobody wrote.`;
  } else if (x.bounded) {
    take = `No bad state in ${states} states within ${MAX_DEPTH} events, but the search hit its bound: refunded can keep growing, so the machine has more states than any search can visit. ${ind.fail ? "" : `The one-step check closes the gap: ${invText(st.inv)} holds at the start and all ${ind.pairs} transitions from states where it holds keep it, so it holds on every run of any length.`}`;
  } else {
    take = `The checker explored all ${states} reachable states and ${trans} transitions and none breaks ${invText(st.inv)}. For a finite machine that is a proof for every run, not just the ${TESTS.length} your tests chose.${ind.fail && !ind.fail.reachable ? ` It is not inductive, though: from ${SHORT[ind.fail.from.status]} ${money(ind.fail.from)}, a state no run reaches, ${eventLabel(ind.fail.event)} breaks it. Strengthen it to refunded ≤ captured ≤ $100 and the one-step proof goes through.` : ""}`;
  }
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your version does</span>
      <p className="pg-takeaway">{take}</p>
    </div>
  );
}

export default function StateMachinePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const t = runTests(st.g, st.inv);
  const x = explore(st.g, st.inv);
  const shownLayers = x.layers.slice(0, st.shown);
  const done = st.shown >= x.layers.length;
  const revealedViolation = done && x.violation ? x.violation : null;
  const shownStates = shownLayers.reduce((n, l) => n + l.length, 0);
  const shownTrans = st.shown === 0 ? 0 : x.transitions[Math.min(st.shown, x.transitions.length) - 1];
  const ind = inductive(st.g, st.inv);
  const onPath = new Set(revealedViolation ? revealedViolation.path.map((p) => key(p.s)) : []);
  const badStatus = new Set<Status>(revealedViolation ? [revealedViolation.path[revealedViolation.path.length - 1]?.s.status ?? START.status] : []);

  return (
    <PgFrame title="Check every reachable state of a payment" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question={`A $100 order is paid by card. All ${TESTS.length} lifecycle tests pass on the shipped service. Can some sequence of events refund more than was captured?`}
        options={[
          { value: "no", label: "No, the tests cover the lifecycle" },
          { value: "short", label: "Yes, in a few events" },
          { value: "long", label: "Only after a long, unlikely run" },
        ]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.sawViolation}
        answer="short"
        explain={<>Four events do it: authorise, capture $50, refund $50, then the same refund again after a timeout. The shipped guard checks each refund against the captured amount on its own, so the retry passes. No test ever sends two refunds for one capture.</>}
      />

      <div className="pg-grid sm-two">
        <div className="pg-card">
          <span className="label">The machine · states and transitions</span>
          <Machine bad={badStatus} />
          <p className="sm-note">Each state also carries two amounts: captured / refunded. The start state is created, $0 / $0.</p>
        </div>
        <div className="pg-card">
          <span className="label">The guards · click a boxed line to switch it</span>
          <Code st={st} dispatch={dispatch} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The invariant to check · safe means it holds in every reachable state</span>
        <div className="sm-invs" role="radiogroup" aria-label="Invariant to check">
          {INVARIANTS.map((i) => (
            <button key={i.id} role="radio" aria-checked={st.inv === i.id} onClick={() => dispatch({ type: "inv", inv: i.id as InvId })}>
              <span>{i.text}</span><small>{i.note}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="pg-grid sm-two">
        <div className="pg-card">
          <span className="label">Testing · the happy paths from the spec</span>
          <PgButton primary={!st.ranTests} onClick={() => dispatch({ type: "tests" })}>Run the {TESTS.length} tests</PgButton>
          <ul className="sm-tests">
            {t.runs.map((r) => (
              <li key={r.name}>
                <span className={!st.ranTests ? "sm-wait" : r.passed ? "sm-ok" : "sm-no"} aria-hidden="true">{!st.ranTests ? "·" : r.passed ? "✓" : "✗"}</span>
                {r.name}{st.ranTests && <small> ends {SHORT[r.end.status]} {money(r.end)}{r.passed ? "" : " (fails)"}</small>}
              </li>
            ))}
          </ul>
          {st.ranTests && <p className="sm-note" aria-live="polite">{t.passed} of {TESTS.length} pass. They visited {t.visited.size} states through {t.transitions} transitions.</p>}
        </div>
        <div className="pg-card">
          <span className="label">Model checking · breadth-first over reachable states</span>
          <div className="pg-actions">
            <PgButton primary={st.shown === 0} onClick={() => dispatch({ type: "layer" })} disabled={done}>{st.shown === 0 ? "Start at created" : "Explore one more event"}</PgButton>
            <PgButton onClick={() => dispatch({ type: "all" })} disabled={done}>Explore everything</PgButton>
          </div>
          <p className="sm-note" aria-live="polite">
            {st.shown === 0 ? "Not run yet." : `${plural(shownStates, "state")} found, ${plural(shownTrans, "transition")} checked.`}
            {done && (x.violation ? " Stopped at the first bad state." : x.bounded ? ` Stopped at the bound of ${MAX_DEPTH} events with states still unexplored.` : " Nothing left to explore.")}
          </p>
        </div>
      </div>

      {st.shown > 0 && (
        <div className={"pg-card" + (reduced ? "" : " sm-anim")}>
          <span className="label">Reachable states by number of events · captured / refunded · T = a test visited it</span>
          <ol className="sm-layers">
            {shownLayers.map((layer, d) => (
              <li key={d}>
                <span className="sm-depth">{d}</span>
                <ul>
                  {layer.map((k) => {
                    const n = x.nodes.get(k)!;
                    return (
                      <li key={k} className={"sm-chip" + (n.bad ? " bad" : "") + (onPath.has(k) || k === key(START) && onPath.size ? " path" : "")}>
                        <b>{SHORT[n.s.status]}</b><span>{money(n.s)}</span>{t.visited.has(k) && st.ranTests && <i title="visited by a test">T</i>}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        </div>
      )}

      {revealedViolation && (
        <div className="pg-card sm-cex" aria-live="polite">
          <span className="label">Counterexample · {revealedViolation.path.length} events from the start state</span>
          <ol>
            <li><code>created $0 / $0</code></li>
            {revealedViolation.path.map((p, i) => (
              <li key={i} className={i === revealedViolation.path.length - 1 ? "bad" : ""}>
                <span>{eventLabel(p.event)}{i === revealedViolation.path.length - 1 && p.event.startsWith("refund") && revealedViolation.path[i - 1]?.event === p.event ? " (a retry after a timeout)" : ""}</span>
                <code>{SHORT[p.s.status]} {money(p.s)}</code>
              </li>
            ))}
          </ol>
          <p className="sm-note">{invText(st.inv)} is false at the end. Every step was allowed by a guard; the guard of the last step is the one to fix.</p>
        </div>
      )}

      <div className="pg-card">
        <span className="label">The invariant principle · one step from any state, reachable or not</span>
        <dl className="pg-stats sm-proof">
          <div className={ind.base ? "" : "bad"}><dt>Start state</dt><dd>{ind.base ? "satisfies it" : "breaks it"}</dd></div>
          <div className={ind.fail ? "bad" : ""}><dt>Every transition</dt><dd>{ind.fail ? "can break it" : `keeps it (${ind.pairs} checked)`}</dd></div>
          <div className={ind.base && !ind.fail ? "" : "bad"}><dt>Verdict</dt><dd>{ind.base && !ind.fail ? "holds on every run" : "no proof"}</dd></div>
        </dl>
        <p className="sm-note">
          {ind.fail
            ? <>From {SHORT[ind.fail.from.status]} {money(ind.fail.from)}, {eventLabel(ind.fail.event)} leads to {SHORT[ind.fail.to.status]} {money(ind.fail.to)}. {ind.fail.reachable ? "That state is reachable, so this is a real bug." : "No run reaches that state, so the code may still be safe, but this invariant is too weak to prove it alone."}</>
            : <>Checked over all {universe().length} states you can write down, not only the reachable ones. No search needed, and no bound.</>}
        </p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="sm-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      {done && <Result st={st} />}

      <PgSources links={[
        { title: "Learn TLA+, Writing an Invariant", href: "https://learntla.com/core/invariants.html" },
        { title: "MIT 6.042J Mathematics for Computer Science (state machines)", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-spring-2015/" },
      ]} />

      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.sm-two { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.sm-svg { width: 100%; height: auto; display: block; }
.sm-node rect { fill: var(--surface); stroke: var(--ink); stroke-width: 1.2; }
.sm-node.bad rect { fill: var(--pain-bg); stroke: var(--pain); stroke-width: 2; }
.sm-node text { font-family: var(--f-code); font-size: 9px; fill: var(--ink); }
.sm-edge { fill: none; stroke: var(--accent); stroke-width: 1.3; }
.sm-head { fill: var(--accent); }
.sm-start { fill: var(--ink); }
.sm-lbl { font-family: var(--f-code); font-size: 8.5px; fill: var(--ink-2); }
.sm-note { margin: 0; font-size: .88rem; color: var(--ink-2); }
.sm-code { margin: 0; font-family: var(--f-code); font-size: .78rem; line-height: 1.7; background: var(--surface); border: 1px solid var(--line); padding: 8px; overflow-x: auto; white-space: pre; }
.sm-code .c { color: var(--ink-2); }
.sm-tog { font: inherit; color: var(--ink); background: var(--pain-bg); border: 1px dashed var(--pain); padding: 0 4px; cursor: pointer; }
.sm-tog.fixed { background: var(--good-bg); border: 1px solid var(--good); }
.sm-invs { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 4px; }
.sm-invs button { text-align: left; display: grid; gap: 1px; padding: 5px 8px; background: var(--surface); border: 1px solid var(--line); color: var(--ink); font: inherit; font-size: .86rem; cursor: pointer; }
.sm-invs button span { font-family: var(--f-code); font-size: .8rem; }
.sm-invs button[aria-checked="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.sm-invs small { color: var(--ink-2); font-size: .76rem; }
.sm-tests { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 3px; font-size: .88rem; }
.sm-tests small { color: var(--ink-2); font-family: var(--f-code); font-size: .72rem; }
.sm-tests span { display: inline-block; width: 1.2em; font-weight: 700; }
.sm-ok { color: var(--good); } .sm-no { color: var(--pain); } .sm-wait { color: var(--ink-2); }
.sm-layers { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 4px; }
.sm-layers > li { display: grid; grid-template-columns: 1.6em minmax(0, 1fr); align-items: start; gap: 4px; }
.sm-depth { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); padding-top: 6px; }
.sm-layers ul { list-style: none; margin: 0; padding: 0 !important; display: flex; flex-wrap: wrap; gap: 4px; }
.sm-chip { position: relative; display: grid; padding: 3px 8px; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .74rem; }
.sm-chip b { font-weight: 400; font-size: .6rem; text-transform: uppercase; color: var(--ink-2); }
.sm-chip i { position: absolute; top: -1px; right: -1px; font-style: normal; font-size: .55rem; padding: 0 2px; background: var(--accent); color: var(--accent-ink); }
.sm-chip.path { border-color: var(--ink); box-shadow: inset 0 -2px 0 var(--ink); }
.sm-chip.bad { border-color: var(--pain); background: var(--pain-bg); outline: 2px solid var(--pain); outline-offset: -2px; }
.sm-anim .sm-layers > li:last-child { animation: pg-hop .3s var(--ease); }
.sm-cex ol { margin: 0; padding-left: 1.4em; display: grid; gap: 2px; font-size: .9rem; }
.sm-cex li { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
.sm-cex li code { font-size: .76rem; }
.sm-cex li.bad { color: var(--pain); font-weight: 600; }
.sm-proof { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.sm-list { list-style: none; padding-left: 0 !important; }
.sm-list li.got { color: var(--good); }
@media (max-width: 700px) { .sm-two { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .sm-anim .sm-layers > li:last-child { animation: none; } }
`;
