"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CODE, NAMES, PROP_NAMES, PROPS, PROTOS, init, inside, lineTexts, revealed, step, verify,
  type Guess, type Prop, type Proto, type State, type Tid,
} from "./model";

const CSS = `
.cme-stage { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, .7fr) minmax(0, 1fr); gap: 10px; }
.cme-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.cme-th.in { border-color: var(--accent); }
.cme-th.clash { border-color: var(--pain); background: var(--pain-bg); }
.cme-th header { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; }
.cme-name { font-family: var(--f-code); font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; font-weight: 700; }
.cme-code { margin: 0; padding: 0; list-style: none; font-family: var(--f-code); font-size: .76rem; display: grid; gap: 2px; }
.cme-code li { padding: 2px 5px; border-left: 3px solid transparent; color: var(--ink-2); white-space: pre-wrap; overflow-wrap: anywhere; }
.cme-code li.next { border-left-color: var(--accent); background: var(--hl); color: var(--ink); font-weight: 600; }
.cme-code li.sec { outline: 1px dashed var(--accent); }
.cme-mem { border: 2px solid var(--accent); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: center; }
.cme-mem dl { margin: 0; display: grid; gap: 3px; }
.cme-mem dl div { display: flex; justify-content: space-between; gap: 6px; font-family: var(--f-code); font-size: .76rem; }
.cme-mem dd { margin: 0; font-weight: 700; }
.cme-mem dd.up { color: var(--accent); }
.cme-trace { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; min-height: 1.8em; }
.cme-trace li { font-family: var(--f-code); font-size: .68rem; border: 1px solid var(--line); padding: 2px 6px; background: var(--surface); }
.cme-trace li.A { border-left: 3px solid var(--accent); }
.cme-trace li.B { border-left: 3px solid var(--ink-2); }
.cme-trace li.bad { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); font-weight: 600; }
.cme-fresh { animation: pg-hop .3s var(--ease) both; }
.cme-note { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 8px; background: var(--surface); }
.cme-note.bad { border-left-color: var(--pain); }
.cme-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.cme-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.cme-tab th, .cme-tab td { border: 1px solid var(--line); padding: 4px 5px; text-align: left; vertical-align: top; }
.cme-tab thead th { font-family: var(--f-code); font-size: .6rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cme-tab tr.cur th { box-shadow: inset 3px 0 var(--accent); }
.cme-tab td.no { color: var(--pain); background: var(--pain-bg); font-weight: 600; }
.cme-tab td.yes { color: var(--good); background: var(--good-bg); font-weight: 600; }
@media (max-width: 640px) {
  .cme-stage { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .cme-mem { grid-column: 1 / -1; order: -1; }
}
@media (prefers-reduced-motion: reduce) { .cme-fresh { animation: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "both", label: "Both can get in" },
  { value: "jam", label: "Both can wait forever" },
  { value: "fine", label: "Nothing, it is a lock" },
];
const WHO: Record<Tid, string> = { A: "A · nightly job", B: "B · Run now" };

function ThreadCol({ st, t, onStep }: { st: State; t: Tid; onStep: () => void }) {
  const { section } = CODE[st.proto];
  const isIn = inside(st.proto, st.w, t);
  const label = isIn ? "inside" : st.w[t].want ? "wants in" : "outside";
  return (
    <div className={"cme-th" + (isIn ? " in" : "") + (isIn && st.over === "both" ? " clash" : "")}>
      <header>
        <span className="cme-name">{WHO[t]}</span>
        <PgButton primary={!st.over} disabled={st.over !== null} onClick={onStep} title={`Run ${t}'s next line`}>Step {t}</PgButton>
      </header>
      <ol className="cme-code" aria-label={`Thread ${t}'s code`}>
        {lineTexts(st.proto, t).map((l, i) => (
          <li key={i} className={(i === st.w[t].pc ? "next" : "") + (i === section ? " sec" : "")} aria-current={i === st.w[t].pc ? "step" : undefined}>{l}</li>
        ))}
      </ol>
      <span className="muted">{label}{st.passed[t] > 0 ? ` · passed over ${st.passed[t]}×` : ""}</span>
    </div>
  );
}

function Memory({ st }: { st: State }) {
  const rows: [string, string, boolean][] = st.proto === "check"
    ? [["busy", String(st.w.busy), st.w.busy]]
    : [["flag[A]", String(st.w.flagA), st.w.flagA], ["flag[B]", String(st.w.flagB), st.w.flagB]];
  if (st.proto === "peterson" || st.proto === "swapped") rows.push(["victim", st.w.victim, true]);
  return (
    <div className="cme-mem">
      <span className="label">Shared memory</span>
      <dl>{rows.map(([k, v, up]) => <div key={k}><dt>{k}</dt><dd className={up ? "up" : ""}>{v}</dd></div>)}</dl>
      <span className="muted">batches paid: {st.paid}</span>
    </div>
  );
}

function Verdicts({ st, onShow, onCheck }: { st: State; onShow: (p: Prop) => void; onCheck: () => void }) {
  const cell = (p: Proto, prop: Prop) => {
    const checked = st.checked.includes(p);
    if (st.found[p]?.includes(prop) || (checked && !verify(p).ok[prop])) return "no";
    return checked ? "yes" : "unknown";
  };
  const v = verify(st.proto);
  const checked = st.checked.includes(st.proto);
  return (
    <div className="pg-card">
      <span className="label">What you know about each lock</span>
      <table className="cme-tab">
        <thead><tr><th scope="col">Lock</th>{PROPS.map((p) => <th scope="col" key={p}>{PROP_NAMES[p]}</th>)}</tr></thead>
        <tbody>
          {PROTOS.map((p) => (
            <tr key={p} className={p === st.proto ? "cur" : ""}>
              <th scope="row">{NAMES[p]}</th>
              {PROPS.map((prop) => {
                const c = cell(p, prop);
                return <td key={prop} className={c === "unknown" ? "" : c}>{c === "no" ? "✗ broken" : c === "yes" ? "✓ always" : "?"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cme-row">
        <PgButton onClick={onCheck} disabled={checked}>Try every order for {NAMES[st.proto]}</PgButton>
        {checked && PROPS.filter((p) => v.proof[p] && !(p === "all" && v.proof.in)).map((p) => (
          <PgButton key={p} onClick={() => onShow(p)}>Play the order that breaks “{PROP_NAMES[p].toLowerCase()}”</PgButton>
        ))}
      </div>
      {checked && (
        <p className="pg-note" aria-live="polite">
          Every order leads to one of {v.states} situations, and all of them were checked.{" "}
          {Object.keys(v.proof).length === 0 ? "None breaks a promise." : "Play a failing order to see it happen."}
        </p>
      )}
    </div>
  );
}

function Result({ st }: { st: State }) {
  const broken = PROTOS.filter((p) => (st.found[p]?.length ?? 0) > 0 || (st.checked.includes(p) && !PROPS.every((q) => verify(p).ok[q])));
  if (!broken.length) return null;
  const petersonOk = st.checked.includes("peterson");
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        In {st.steps} step{st.steps === 1 ? "" : "s"} of your own you have {broken.length} broken lock{broken.length === 1 ? "" : "s"} on the table: {broken.map((p) => NAMES[p]).join(", ")}.
        {petersonOk && <> Peterson&apos;s lock kept all three promises in all {verify("peterson").states} situations.</>}
      </p>
      <p className="pg-takeaway">
        A lock has three jobs: keep two threads out, let someone in, and starve nobody. A flag can do one or two of them, and
        only one unlucky order shows what is missing.
        {petersonOk ? " In real code, use the library's lock, which is built on stronger CPU instructions than plain reads and writes." : " Try every order for Peterson next."}
      </p>
    </div>
  );
}

export default function MutualExclusion() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const last = st.trace[st.trace.length - 1];
  return (
    <PgFrame title="Break the lock" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        The nightly job (A) and the Run now button (B) both call <code>payBatch()</code>. A home-made lock should let one in at a time.{" "}
        <b>You are the scheduler: step the threads one line at a time and find the order that breaks the lock.</b>
      </p>

      <PgPredict<Guess>
        question="Each thread raises its own flag, then waits until the other flag is down. What can go wrong?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="Step A, then B: both flags are up, and each thread waits for the other to lower its flag. Two can never be inside together, but nobody gets in either."
      />

      <div className="cme-row">
        <span className="label">Lock</span>
        <PgChoice<Proto> label="Which lock protects the batch" value={st.proto} options={PROTOS.map((p) => ({ value: p, label: NAMES[p] }))} onChange={(p) => dispatch({ type: "proto", proto: p })} />
      </div>

      <div className="cme-stage">
        <ThreadCol st={st} t="A" onStep={() => dispatch({ type: "step", t: "A" })} />
        <Memory st={st} />
        <ThreadCol st={st} t="B" onStep={() => dispatch({ type: "step", t: "B" })} />
      </div>

      <p className={"cme-note" + (last?.bad ? " bad" : "")} role="status">{st.note}</p>
      <ol className="cme-trace" aria-label="Steps so far">
        {st.trace.length === 0 && <li>no steps yet</li>}
        {st.trace.map((x, i) => (
          <li key={x.id} className={x.t + (x.bad ? " bad" : "") + (i === st.trace.length - 1 && !reduced ? " cme-fresh" : "")}>{x.text}</li>
        ))}
      </ol>
      {st.trace.length > 0 && <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "again" })}>Start this lock again</PgButton></div>}

      <Verdicts st={st} onShow={(prop) => dispatch({ type: "show", prop })} onCheck={() => dispatch({ type: "check" })} />
      <Result st={st} />
      <p className="pg-note">
        The highlighted line runs next; the dashed line is the critical section. “Lets someone in” is marked broken when the
        threads reach a dead end, where no order of steps lets anyone in. A model: each line is one step, and every write is
        visible at once and in order. Real CPUs and compilers do not promise that for plain variables.
      </p>

      <PgSources links={[
        { title: "The Deadlock Empire (you play the scheduler)", href: "https://deadlockempire.github.io/" },
        { title: "Peterson's algorithm on Wikipedia", href: "https://en.wikipedia.org/wiki/Peterson%27s_algorithm" },
      ]} />
    </PgFrame>
  );
}
