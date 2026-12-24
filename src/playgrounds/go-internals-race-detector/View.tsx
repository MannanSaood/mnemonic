"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, NAMES, buggy, canRun, caught, done, init, keyOf, program, revealed, step,
  type Clock, type Guess, type State, type Var, type Who,
} from "./model";

const CSS = `
.grd-lanes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.grd-lane { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 5px; align-content: start; min-width: 0; }
.grd-name { font-family: var(--f-code); font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; font-weight: 700; }
.grd-line { font-family: var(--f-code); font-size: .76rem; border: 1px solid var(--line); background: var(--bg); padding: 5px 6px; overflow-wrap: anywhere; }
.grd-line.ran { background: var(--hl); }
.grd-line.next { border-color: var(--accent); border-left-width: 3px; }
.grd-line.off { color: var(--ink-2); border-style: dashed; }
.grd-state { display: grid; grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); margin: 0; }
.grd-state div { background: var(--surface); padding: 6px 8px; }
.grd-state dt { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); }
.grd-state dd { margin: 0; font-family: var(--f-code); font-size: .8rem; font-variant-numeric: tabular-nums; }
.grd-note { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 8px; background: var(--surface); }
.grd-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.grd-note.good { border-left-color: var(--good); background: var(--good-bg); }
.grd-set { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.grd-set > div { display: grid; gap: 4px; }
.grd-scroll { overflow-x: auto; }
.grd-runs { width: 100%; border-collapse: collapse; font-size: .84rem; }
.grd-runs th, .grd-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; }
.grd-runs th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.grd-runs td.bad { color: var(--pain); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "none", label: "This code has no data race" },
  { value: "run", label: "Nothing unordered happened in that run" },
  { value: "values", label: "Every value came out right" },
];
const clock = (c: Clock) => `handler ${c[0]} · flusher ${c[1]}`;
const order = (o: string) => [...o].join(" ");
const yes = (label: string): { value: "off" | "on"; label: string }[] => [{ value: "off", label: "no" }, { value: "on", label }];

function Lane({ st, who, onStep }: { st: State; who: Who; onStep: () => void }) {
  const lines = program(st)[who];
  const at = st.exec.pos[who];
  const can = canRun(st, st.exec, who);
  return (
    <div className="grd-lane">
      <span className="grd-name">{NAMES[who]}</span>
      {lines.map((l, i) => <code key={i} className={"grd-line" + (i < at ? " ran" : i === at ? " next" : "")}>{l.text}</code>)}
      {who === 0 && !st.fail && <code className="grd-line off">lastErr = err (not run)</code>}
      <div><PgButton onClick={onStep} disabled={!can}>{at >= lines.length ? "Finished" : can ? `Step ${NAMES[who]}` : "Waiting for the lock"}</PgButton></div>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (st.past.length === 0) return null;
  const clean = st.past.filter((p) => p.vars.length === 0);
  const falseClean = clean.filter(buggy).length;
  const right = st.past.filter((p) => p.vars.includes("hits") && p.hits === 1).length;
  const found = caught(st);
  const tally = st.tallies[keyOf(st)];
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your runs</span>
      <div className="grd-scroll">
        <table className="grd-runs">
          <thead><tr><th scope="col">Order</th><th scope="col">Request</th><th scope="col">Flusher read</th><th scope="col">Detector</th></tr></thead>
          <tbody>
            {st.past.map((p) => (
              <tr key={p.id}>
                <td>{order(p.order)}</td><td>{p.fail ? "failed" : "ok"}{p.fixHits ? ", hits locked" : ""}{p.fixErr ? ", lastErr locked" : ""}</td><td>hits = {p.hits}</td>
                <td className={p.vars.length ? "bad" : ""}>{p.vars.length ? `race on ${p.vars.join(" and ")}` : "clean"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {clean.length} of your last {st.past.length} run{st.past.length === 1 ? " was" : "s were"} clean{falseClean > 0 ? `, and ${falseClean} of the clean ones ran code that still has a race` : ""}.
        {right > 0 && ` In ${right} reported run${right === 1 ? "" : "s"} the flusher still read the right count.`}
        {tally && ` For the code as it is now, ${tally.reported} of ${tally.orders} possible orders are reported.`}
      </p>
      <p className="pg-takeaway">
        {found.length === 0
          ? "Nothing found yet, and both variables are unprotected. Change the order, or make the request fail."
          : found.length === 1
            ? `You have caught the race on ${found[0]}. ${found[0] === "hits" ? "The other one is in code that has not run while the detector was watching." : "The one on hits depends on who goes first."}`
            : "The detector judges only the accesses it sees, and asks only whether they were ordered. A report is a real race even when the values are right. Silence covers one run, so run it where the failing paths and the overlaps happen."}
      </p>
    </div>
  );
}

export default function RaceDetector() {
  const { state: st, dispatch } = useModel(step, init);
  const e = st.exec;
  const end = done(st, e);
  const tally = st.tallies[keyOf(st)];
  const shadow = (v: Var) => e.shadow[v].map((x) => `${NAMES[x.who]} ${x.write ? "wrote" : "read"} at ${x.at}`).join(", ") || "no access yet";
  return (
    <PgFrame title="Clock keeper" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A request handler and a flusher share <code>hits</code> and <code>lastErr</code>. Neither is protected, although the code does use a mutex for something else.{" "}
        <b>Run the program under a race detector. Get one clean run first, then make it report both bugs.</b>
      </p>

      <PgPredict<Guess>
        question="The test passes with -race, and nothing is reported. What do you know now?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="You have seen the same bug stay silent in one run and be reported in another. The detector compares accesses that really happened, in the order they happened. It says nothing about the rest."
      />

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "finish", first: 0 })}>Run, handler first</PgButton>
        <PgButton onClick={() => dispatch({ type: "finish", first: 1 })}>Run, flusher first</PgButton>
        <PgButton onClick={() => dispatch({ type: "again" })} disabled={e.pos[0] + e.pos[1] === 0}>Back to the start</PgButton>
      </div>

      <div className="grd-lanes">
        <Lane st={st} who={0} onStep={() => dispatch({ type: "step", who: 0 })} />
        <Lane st={st} who={1} onStep={() => dispatch({ type: "step", who: 1 })} />
      </div>

      <dl className="grd-state">
        <div><dt>Handler knows</dt><dd>{clock(e.clocks[0])}</dd></div>
        <div><dt>Flusher knows</dt><dd>{clock(e.clocks[1])}</dd></div>
        <div><dt>Left on the mutex</dt><dd>{clock(e.mutex)}</dd></div>
        <div><dt>hits = {e.hits}</dt><dd>{shadow("hits")}</dd></div>
        <div><dt>lastErr {e.lastErr ? "set" : "nil"}</dt><dd>{shadow("lastErr")}</dd></div>
      </dl>
      <p className={"grd-note" + (e.reports.length ? " bad" : end ? " good" : "")} role="status">
        {e.reports.map((r) => <span key={r.v}><b>{r.text}.</b> </span>)}
        {end && e.reports.length === 0 && <b>Finished with no report. </b>}{e.note}
      </p>

      <div className="grd-set">
        <div><span className="label">Does the request fail?</span><PgChoice<"off" | "on"> label="Does the request fail?" value={st.fail ? "on" : "off"} options={yes("yes, set lastErr")} onChange={(v) => dispatch({ type: "set", fail: v === "on" })} /></div>
        <div><span className="label">hits under the lock</span><PgChoice<"off" | "on"> label="hits under the lock" value={st.fixHits ? "on" : "off"} options={yes("fixed")} onChange={(v) => dispatch({ type: "set", fixHits: v === "on" })} /></div>
        <div><span className="label">lastErr under the lock</span><PgChoice<"off" | "on"> label="lastErr under the lock" value={st.fixErr ? "on" : "off"} options={yes("fixed")} onChange={(v) => dispatch({ type: "set", fixErr: v === "on" })} /></div>
      </div>
      <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "every" })}>Try every order</PgButton>
        {tally && <span role="status">{tally.reported} of {tally.orders} orders report a race{tally.reported === 0 && !st.fixErr && !st.fail ? ", and the race on lastErr is still in the code" : ""}.</span>}</div>

      <Result st={st} />

      <p className="pg-note">
        A small version of the method. A clock is stamped on each access, Unlock leaves the clock on the mutex, and Lock picks it up. The real detector sees one order per run. It cannot try them all.
      </p>
      <PgSources links={[
        { title: "go run -race Under the Hood by Kavya Joshi", href: "https://speakerdeck.com/kavya719/go-run-race-under-the-hood" },
        { title: "the ThreadSanitizer algorithm", href: "https://github.com/google/sanitizers/wiki/ThreadSanitizerAlgorithm" },
        { title: "Data Race Patterns in Go", href: "https://www.uber.com/blog/data-race-patterns-in-go/" },
      ]} />
    </PgFrame>
  );
}
