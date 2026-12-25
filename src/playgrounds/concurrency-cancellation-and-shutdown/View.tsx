"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, ASK_AFTER, BEFORE, GRACE, MODES, MODE_NAMES, SIGNAL, designName, init, range, sameDesign, simulate, step, tells, verdict,
  type Cell, type End, type Guess, type Mode, type Run, type Setup, type State, type Task,
} from "./model";

const CSS = `
.ccs-row { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.ccs-row input { width: min(320px, 100%); accent-color: var(--accent); min-height: 28px; }
.ccs-row b { font-family: var(--f-code); }
.ccs-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 8px; min-width: 0; }
.ccs-task { display: grid; gap: 2px; min-width: 0; }
.ccs-task svg { display: block; width: 100%; height: 18px; }
.ccs-task p { margin: 0; font-size: .88rem; }
.ccs-task .cut { color: var(--pain); font-weight: 700; }
.ccs-axis { position: relative; height: 1.2em; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.ccs-axis span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
.ccs-axis span:last-child { transform: translateX(-100%); }
.ccs-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.ccs-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--line); }
.ccs-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.ccs-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ccs-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.ccs-tab th, .ccs-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; font-variant-numeric: tabular-nums; }
.ccs-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.ccs-tab .bad { color: var(--pain); font-weight: 700; }
.ccs-tab tr.now td { background: var(--surface-2); }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "0", label: "None, it waits for them" },
  { value: "2", label: "Two of them" },
  { value: "3", label: "All three" },
];
const TASK_NAMES: Record<Task, string> = { payout: "Payout, 8 s each", export: "Export, several minutes", call: "Partner call, no answer yet" };
const FILL: Record<Cell, string> = { half: "var(--accent)", safe: "var(--good)", clean: "var(--good)", off: "transparent" };
const MARK: Record<End, string> = { finished: "Done. ", stopped: "Clean stop. ", cut: "Cut. ", lucky: "Lucky. " };
const COLS = BEFORE + GRACE + 2, pct = (s: number) => `${((s + BEFORE) / COLS) * 100}%`;

function Chart({ run, u }: { run: Run; u: Setup }) {
  const W = 400, w = W / COLS, x = (s: number) => (s + BEFORE) * w;
  return (
    <div className="ccs-chart">
      {run.rows.map((r) => (
        <div className="ccs-task" key={r.task}>
          <span className="label">{TASK_NAMES[r.task]}</span>
          <svg viewBox={`0 0 ${W} 18`} preserveAspectRatio="none" aria-hidden="true">
            <rect x={0} y={2} width={W} height={14} fill="var(--surface-2)" />
            {r.cells.map((c, i) => c !== "off" && <rect key={i} x={i * w + .3} y={2} width={w - .6} height={14} fill={FILL[c]} opacity={c === "half" ? .75 : 1} />)}
            <line x1={x(0)} x2={x(0)} y1={0} y2={18} stroke="var(--ink)" strokeWidth={1.5} />
            {u.mode === "ask" && <line x1={x(ASK_AFTER)} x2={x(ASK_AFTER)} y1={0} y2={18} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="3 2" />}
            <line x1={x(GRACE)} x2={x(GRACE)} y1={0} y2={18} stroke="var(--pain)" strokeWidth={2} />
            {r.end === "cut" && <rect x={x(r.at) - 2} y={0} width={5} height={18} fill="var(--pain)" />}
          </svg>
          <p className={r.end === "cut" ? "cut" : ""}>{r.end === "cut" ? "" : MARK[r.end]}{tells(r)}</p>
        </div>
      ))}
      <div className="ccs-axis" aria-hidden="true">
        <span style={{ left: pct(0) }}>signal</span>
        {u.mode === "ask" && <span style={{ left: pct(ASK_AFTER) }}>asked</span>}
        <span style={{ left: "100%" }}>killed</span>
      </div>
      <div className="ccs-key">
        <span><i style={{ background: "var(--accent)", opacity: .75 }} />something is half done</span>
        <span><i style={{ background: "var(--good)" }} />safe to stop here</span>
        <span><i style={{ background: "var(--pain)" }} />cut</span>
      </div>
    </div>
  );
}

const cuts = (u: Setup) => { const r = range(u); return r.min === r.max ? String(r.min) : `${r.min} to ${r.max}`; };

function Tried({ st }: { st: State }) {
  if (st.tried.length < 2) return null;
  return (
    <table className="ccs-tab">
      <thead><tr><th scope="col">Way to stop</th><th scope="col">Tasks cut, over all moments</th></tr></thead>
      <tbody>{st.tried.map((u) => (
        <tr key={designName(u)} className={sameDesign(u, st.setup) ? "now" : ""}><td>{designName(u)}</td><td className={range(u).max ? "bad" : ""}>{cuts(u)}</td></tr>
      ))}</tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  if (!st.waited) return null;
  const clean = st.tried.find((u) => range(u).max === 0);
  const asked = st.tried.some((u) => u.mode === "ask");
  const r = clean && simulate({ ...clean, signal: st.setup.signal });
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        Waiting politely still cut {cuts({ ...st.setup, mode: "wait", intake: false })} of 3 tasks, {GRACE} seconds later.
        {r && <> With “{designName(clean!)}” the process was out after {r.exit} seconds and cut nothing, whenever the signal came.</>}
      </p>
      <p className="pg-takeaway">
        You cannot stop a task well from outside. You can ask, and the task has to look and choose a safe point.{" "}
        {!asked ? "Now ask the tasks to stop, and see who listens." : !clean ? "Now make both long tasks listen." : "Stop taking work, finish what is short, ask the rest, and leave before the platform's limit."}
      </p>
    </div>
  );
}

const YES_NO = (yes: string, no: string) => [{ value: "no", label: no }, { value: "yes", label: yes }];

export default function Shutdown() {
  const { state: st, dispatch } = useModel(step, init);
  const u = st.setup, run = simulate(u), v = verdict(run);
  const set = (part: Partial<Setup>) => dispatch({ type: "set", part });
  const deaf = u.mode !== "ask";
  return (
    <PgFrame title="Shutdown drill" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A deploy sends the stop signal while three tasks run. {GRACE} seconds later the platform kills whatever is left. <b>Find a way to stop that cuts nothing, whenever the signal comes.</b>
      </p>
      <PgPredict<Guess>
        question={`A payout has a few seconds to go, an export several minutes, and a partner call does not answer. The process waits for its tasks before it exits. How many are cut?`}
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.waited}
        answer={ANSWER}
        explain="Waiting is enough for the payout. The export and the call go on, because nobody asked them to stop, until the platform kills the process."
      />
      <div className="ccs-row"><span className="label">When the signal comes</span>
        <PgChoice<Mode> label="What the process does" value={u.mode} options={MODES.map((m) => ({ value: m, label: MODE_NAMES[m] }))} onChange={(mode) => set({ mode })} /></div>
      <div className="ccs-row"><span className="label">New jobs after the signal</span>
        <PgChoice<string> label="New jobs after the signal" value={u.intake ? "yes" : "no"} disabledOptions={u.mode === "exit" ? ["yes", "no"] : []} options={YES_NO("go on taking them", "take none")} onChange={(x) => set({ intake: x === "yes" })} /></div>
      <div className="ccs-row"><span className="label">The export</span>
        <PgChoice<string> label="Does the export look for the request" value={u.exportChecks ? "yes" : "no"} disabledOptions={deaf ? ["yes", "no"] : []} options={YES_NO("looks after every chunk", "never looks")} onChange={(x) => set({ exportChecks: x === "yes" })} /></div>
      <div className="ccs-row"><span className="label">The partner call</span>
        <PgChoice<string> label="Does the call listen" value={u.callListens ? "yes" : "no"} disabledOptions={deaf ? ["yes", "no"] : []} options={YES_NO("ends when asked", "waits for the answer")} onChange={(x) => set({ callListens: x === "yes" })} /></div>
      <label className="ccs-row"><span>The signal comes at second <b>{u.signal}</b></span>
        <input type="range" min={SIGNAL.min} max={SIGNAL.max} step={1} value={u.signal} aria-valuetext={`second ${u.signal}`} onChange={(e) => set({ signal: Number(e.target.value) })} /></label>
      <Chart run={run} u={u} />
      <p className={"ccs-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>
      <Tried st={st} />
      <Result st={st} />
      <p className="pg-note">
        A model: the export and the call only see the request in the third way to stop, so their settings are dimmed in the other two. The table looks at all {SIGNAL.max - SIGNAL.min + 1} moments of the slider.
      </p>
      <PgSources links={[
        { title: "Java's note on why stopping a thread was given up", href: "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/doc-files/threadPrimitiveDeprecation.html" },
        { title: "the graceful shutdown chapter of Learn by Building", href: "https://its-saeed.github.io/learn-by-building/async/21-graceful-shutdown.html" },
      ]} />
    </PgFrame>
  );
}
