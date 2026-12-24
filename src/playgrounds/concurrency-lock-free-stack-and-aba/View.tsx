"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, LETTERS, MODES, MODE_NAMES, NONE, PROGRAMS, SLOTS, damage, finished, freeList, init, linesOf, over, revealed, step,
  type Guess, type Mode, type State,
} from "./model";

const CSS = `
.aba-mem { border: 2px solid var(--accent); background: var(--surface); padding: 10px; display: grid; gap: 8px; min-width: 0; }
.aba-chain { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-family: var(--f-code); font-size: .82rem; }
.aba-chain b { border: 1px solid var(--accent); padding: 2px 8px; background: var(--hl); font-variant-numeric: tabular-nums; }
.aba-chain b.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.aba-slots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.aba-slot { border: 1px solid var(--line); padding: 5px 6px; display: grid; gap: 2px; font-size: .8rem; min-width: 0; }
.aba-slot b { font-family: var(--f-code); font-size: .72rem; }
.aba-slot.used { background: var(--surface-2); }
.aba-slot.bad { border: 2px solid var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.aba-ths { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
.aba-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.aba-name { font-family: var(--f-code); font-size: .72rem; letter-spacing: .06em; text-transform: uppercase; font-weight: 700; }
.aba-op { margin: 0; padding: 0; list-style: none; font-family: var(--f-code); font-size: .72rem; display: grid; gap: 1px; }
.aba-op li { padding: 1px 5px; border-left: 3px solid transparent; color: var(--ink-2); overflow-wrap: anywhere; }
.aba-op li.next { border-left-color: var(--accent); background: var(--hl); color: var(--ink); font-weight: 600; }
.aba-op li.head { color: var(--ink); font-weight: 600; }
.aba-op li.done { text-decoration: line-through; }
.aba-know { font-family: var(--f-code); font-size: .72rem; border: 1px dashed var(--line); padding: 3px 6px; color: var(--ink-2); }
.aba-row { display: flex; flex-wrap: wrap; gap: 6px; }
.aba-note { margin: 0; font-size: .95rem; border-left: 3px solid var(--accent); padding: 4px 8px; background: var(--surface); }
.aba-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.aba-note.win { border-left-color: var(--good); }
.aba-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.aba-tab th, .aba-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.aba-tab th:first-child, .aba-tab td:first-child { text-align: left; }
.aba-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.aba-tab td.bad { color: var(--pain); font-weight: 700; }
.aba-tab td.good { color: var(--good); font-weight: 700; }
.aba-fresh { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .aba-fresh { animation: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "fails", label: "It fails: the stack changed" },
  { value: "fine", label: "It succeeds, and all is well" },
  { value: "broken", label: "It succeeds and breaks the stack" },
];
const n = (x: number) => x.toLocaleString("en-US");
const OP_NAMES = { take: "take a slot", give: "give the first one back" };

function Memory({ st }: { st: State }) {
  const free = freeList(st.w), bad = damage(st.w);
  return (
    <div className="aba-mem">
      <span className="label">Shared memory</span>
      <div className="aba-chain" aria-live="polite">
        <span>head{st.mode === "tag" ? ` (version ${st.w.ver})` : ""}</span>
        {free.map((s) => <span key={s}>→ <b className={bad?.slot === s ? "bad" : ""}>{s}</b></span>)}
        <span>→ end</span>
        {st.w.parked.length > 0 && <span className="muted">held back: {st.w.parked.join(", ")}</span>}
      </div>
      <div className="aba-slots">
        {Array.from({ length: SLOTS }, (_, s) => {
          const users = st.w.w.flatMap((t, i) => (t.using.includes(s) ? [LETTERS[i]] : []));
          const what = users.length ? `${users.join(" and ")} write${users.length > 1 ? "" : "s"} here` : st.w.parked.includes(s) ? "held back" : free.includes(s) ? "free" : "lost";
          return (
            <div key={s} className={"aba-slot" + (bad?.slot === s ? " bad" : users.length ? " used" : "")}>
              <b>slot {s}</b><span>{what}{users.length === 1 && free.includes(s) ? ", and listed as free" : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WorkerCard({ st, i, act }: { st: State; i: number; act: (type: "step" | "run") => void }) {
  const t = st.w.w[i], done = finished(st.w, i);
  const mid = !done && PROGRAMS[i][t.op] === "take" && t.pc > 0;
  return (
    <div className="aba-th">
      <span className="aba-name">Worker {LETTERS[i]}</span>
      <ol className="aba-op" aria-label={`Worker ${LETTERS[i]}'s program`}>
        {PROGRAMS[i].map((op, j) => [
          <li key={j} className={"head" + (j < t.op ? " done" : "")}>{OP_NAMES[op]}</li>,
          ...(j === t.op ? linesOf(st.mode, op).map((l, k) => <li key={`${j}-${k}`} className={k === t.pc ? "next" : ""} aria-current={k === t.pc ? "step" : undefined}>{l}</li>) : []),
        ])}
      </ol>
      {mid && <span className="aba-know">remembers h = {t.head}{st.mode === "tag" ? ` v${t.ver}` : ""}{t.pc > 1 ? `, n = ${t.next === NONE ? "end" : t.next}` : ""}</span>}
      <div className="aba-row">
        <PgButton primary={!done} disabled={done} onClick={() => act("step")}>{done ? "done" : `Step ${LETTERS[i]}`}</PgButton>
        {!done && <PgButton onClick={() => act("run")}>Finish {LETTERS[i]}</PgButton>}
      </div>
    </div>
  );
}

function Result({ st }: { st: State }) {
  const plain = st.rows.find((r) => r.mode === "plain");
  const fixed = st.rows.filter((r) => r.mode !== "plain");
  if (!st.fooled && !plain) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {st.fooled > 0 && <>Your schedules let {st.fooled} stale swap{st.fooled === 1 ? "" : "s"} through. </>}
        {plain && <>With the slot number only, {n(plain.bad)} of {n(plain.total)} orders of A and B leave a buffer listed as free while it is in use. </>}
        {st.caught > 0 && <>The version refused {st.caught} swap{st.caught === 1 ? "" : "s"} in which the slot number matched. </>}
        {fixed.map((r) => <span key={r.mode}>With {MODE_NAMES[r.mode]}, {r.bad} of {n(r.total)} orders. </span>)}
      </p>
      <p className="pg-takeaway">
        Compare-and-swap checks that the value is the same. It cannot see that the slot was taken and came back.
        {fixed.length || st.caught ? " Make every change visible with a version, or keep a slot out of the stack while somebody may still remember it." : " Now try one of the two repairs on the same schedule."}
      </p>
    </div>
  );
}

export default function LockFreeStackAndAba() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const bad = damage(st.w), last = st.trace.at(-1), end = over(st.w);
  const row = st.rows.find((r) => r.mode === st.mode);
  return (
    <PgFrame title="The slot that came back" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Upload workers take a free buffer from a stack and give it back when the file is stored. No locks, only compare-and-swap.{" "}
        <b>You are the scheduler: step A twice, finish B, then step A once more.</b>
      </p>
      <PgPredict<Guess>
        question="A has read head = 0 and next = 1, and then stalls. B takes slots 0 and 1 and gives 0 back. What does A's compare-and-swap do?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="The head is 0 again, as A expects, so the swap goes through. It installs 1 as the new head, and B is still writing to slot 1."
      />
      <PgChoice<Mode> label="What the head holds" value={st.mode} options={MODES.map((m) => ({ value: m, label: MODE_NAMES[m] }))} onChange={(mode) => dispatch({ type: "mode", mode })} />
      <Memory st={st} />
      <div className="aba-ths">
        {PROGRAMS.map((_, i) => <WorkerCard key={i} st={st} i={i} act={(type) => dispatch({ type, i })} />)}
      </div>
      <p key={last?.id ?? 0} className={"aba-note" + (last ? ` ${last.kind === "bad" || (end && bad) ? "bad" : last.kind}` : "") + (last && !reduced ? " aba-fresh" : "")} role="status">
        {last ? `${last.text}.` : "Nothing has run yet. All four slots are free."}
        {bad && (bad.users.length > 1 ? ` ${bad.users.join(" and ")} now write to slot ${bad.slot} at the same time.` : ` Slot ${bad.slot} is listed as free while ${bad.users[0]} uses it. The next take hands it out again.`)}
        {end && !bad && " Everyone is done, and every buffer has one user at most."}
      </p>
      <div className="pg-actions">
        {st.trace.length > 0 && <PgButton primary={end} onClick={() => dispatch({ type: "again" })}>Start again</PgButton>}
        <PgButton onClick={() => dispatch({ type: "every" })} disabled={!!row}>Try every order of A and B</PgButton>
        {row && row.bad > 0 && <PgButton onClick={() => dispatch({ type: "example" })}>Play one that breaks</PgButton>}
      </div>
      {st.rows.length > 0 && (
        <table className="aba-tab">
          <thead><tr><th scope="col">Head holds</th><th scope="col">Orders</th><th scope="col">Broken</th></tr></thead>
          <tbody>{st.rows.map((r) => <tr key={r.mode}><td>{MODE_NAMES[r.mode]}</td><td>{n(r.total)}</td><td className={r.bad ? "bad" : "good"}>{n(r.bad)}</td></tr>)}</tbody>
        </table>
      )}
      <Result st={st} />
      <p className="pg-note">
        A model: each line is one atomic step, and every order counts once. On a real machine these orders are not equally likely. With safe reclamation, the pool holds a returned slot back while any worker is in the middle of a take.
      </p>
      <PgSources links={[
        { title: "the ABA problem on Wikipedia", href: "https://en.wikipedia.org/wiki/ABA_problem" },
        { title: "The Deadlock Empire (you play the scheduler)", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
