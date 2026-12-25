"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LIMIT, T_MAX, T_MIN, doubles, init, isPaid, payments, step, type Cause, type Day, type Outcome } from "./model";

const NAME: Record<Cause, string> = { dead: "It is dead", slow: "It is slow", cut: "It is cut off" };
const TRUTH: Record<Cause, string> = {
  dead: "Crashed before paying anything.",
  slow: "Paused. It will pay when it wakes up.",
  cut: "Paid at 3 s. Its report is stuck.",
};
const DAY: Record<Day, string> = { ordinary: "an ordinary day", nolimit: "a day with no limit on delay", promised: `a day with a promised limit of ${LIMIT} s` };
const times = (n: number) => (n === 0 ? "not paid" : n === 1 ? "paid once" : n === 2 ? "paid twice" : `paid ${n} times`);

function Strip({ o, timeout }: { o: Outcome; timeout: number }) {
  const end = Math.max(60, timeout + 25, (o.report ?? 0) + 5);
  const x = (t: number) => 6 + (t / end) * 228;
  const heard = o.report !== null && !o.handedOver ? o.report : timeout;
  return (
    <svg className="dsfm-svg" viewBox="0 0 240 78" role="img"
      aria-label={`The coordinator hears nothing for ${heard} seconds. Payments at ${o.paidAt.join(" and ")} seconds.`}>
      <text x={6} y={11} className="dsfm-cap">Coordinator hears</text>
      <rect x={x(0)} y={17} width={x(heard) - x(0)} height={12} className="dsfm-quiet" />
      <text x={x(heard) + 4} y={26} className="dsfm-t">{o.handedOver ? `gives up, ${timeout} s` : `report, ${o.report} s`}</text>
      <text x={6} y={46} className="dsfm-cap">Batch paid</text>
      <line x1={6} x2={234} y1={62} y2={62} className="dsfm-axis" />
      {o.paidAt.map((t, i) => (
        <g key={i}>
          <rect x={x(t) - 4} y={57} width={9} height={10} className={i > 0 ? "dsfm-bad" : "dsfm-ok"} />
          <text x={x(t) + 8} y={i > 0 ? 75 : 54} className="dsfm-t">{t} s</text>
        </g>
      ))}
    </svg>
  );
}

type Guess = "short" | "long" | "none";

export default function FailureModelsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const run = st.run;
  const p = payments(st);
  const done = isPaid(st);
  const full = st.attempts.length >= 8;
  const late = p.refused;
  const wrong = run ? doubles(run) : 0;

  return (
    <PgFrame title="One silent worker, three causes" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A worker that pays salaries has gone silent. After a timeout, the coordinator gives the batch to a standby. Which timeout is right whether the worker is dead, slow or cut off?"
        options={[{ value: "short", label: "A short one, 10 s" }, { value: "long", label: "A long one, 60 s" }, { value: "none", label: "No number is always right" }]}
        value={guess} onChange={setGuess} revealed={st.beaten.length > 0} answer="none"
        explain={<>60 s works on the ordinary day. It stops working when a delay lasts longer, and nobody promised that it would not. The coordinator only ever sees silence.</>}
      />

      <div className="pg-req">
        <span className="label">1 · Choose how long to wait</span>
        <label className="dsfm-slider"><span className="pg-place">Give up after {st.timeout} s of silence</span>
          <input type="range" min={T_MIN} max={T_MAX} step={5} value={st.timeout} onChange={(e) => dispatch({ type: "timeout", s: Number(e.target.value) })} /></label>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run", day: "ordinary" })}>Run an ordinary day</PgButton>
          <PgButton onClick={() => dispatch({ type: "run", day: "nolimit" })}>Run with no limit on delay</PgButton>
          <PgButton onClick={() => dispatch({ type: "run", day: "promised" })}>Run with delays promised under {LIMIT} s</PgButton>
        </div>
      </div>

      {run && <>
        <div className="dsfm-worlds">
          {run.outcomes.map((o) => (
            <section key={o.cause} className="pg-side" aria-label={NAME[o.cause]}>
              <header><h4>{NAME[o.cause]}</h4></header>
              <p className="dsfm-small muted">{TRUTH[o.cause]}</p>
              <Strip o={o} timeout={run.timeout} />
              <p className={"dsfm-small" + (o.paidAt.length > 1 ? " dsfm-pain" : "")}>
                {o.paidAt.length > 1 ? `Handed over too early. Everyone is paid twice.` : o.cause === "dead" ? `Right to hand over. Salaries waited ${run.timeout} s for nothing.` : "Waited long enough. Paid once."}
              </p>
            </section>
          ))}
        </div>
        <p className="dsfm-small" aria-live="polite">
          {run.timeout} s on {DAY[run.day]}: {wrong === 0 ? "no batch was paid twice" : wrong === 1 ? "one of three batches was paid twice" : "two of three batches were paid twice"}, and a real crash cost {run.timeout} s.{" "}
          {run.day === "nolimit" ? "Move the slider and run it again. The delay can always be longer than your number." : run.day === "promised" && wrong === 0 ? "With a limit that always holds, longer silence proves that the worker is dead. An ordinary network does not promise one." : wrong > 0 ? "The gray bar is all the coordinator had to go on when it gave up." : "Your number was long enough today."}
        </p>
      </>}

      <div className="pg-req">
        <span className="label">2 · Now you are the network</span>
        <p className="dsfm-small">The same batch, with numbered attempts. Before each attempt the coordinator records its number with the ledger. The coordinator waits twice as long every time. You decide what happens to each payment message.</p>
        <div className="pg-actions">
          <PgButton primary disabled={done || full} onClick={() => dispatch({ type: "delay" })}>Delay attempt {done ? "" : st.attempts.length + 1} past its timeout</PgButton>
          <PgButton disabled={done || full} onClick={() => dispatch({ type: "through" })}>Let it through</PgButton>
          {st.attempts.length > 0 && <PgButton onClick={() => dispatch({ type: "again" })}>New batch</PgButton>}
        </div>
        {st.attempts.length > 0 && (
          <ol className="dsfm-att" aria-label="Attempts so far">
            {st.attempts.map((a) => <li key={a.n} className={a.late ? "" : "ok"}>#{a.n} · waited {a.late ? `${a.timeout} s, late` : "a moment, arrived"}</li>)}
          </ol>
        )}
        {full && !done && <p className="dsfm-small">Eight delays in a row. You could go on like this. Start a new batch, and let one through this time.</p>}
        <div className="pg-sides">
          <section className="pg-side" aria-label="Every message pays">
            <header><h4>Every message that arrives pays</h4></header>
            <p className={"dsfm-big" + (p.trusting > 1 ? " dsfm-pain" : "")}>{times(p.trusting)}</p>
            <p className="dsfm-small muted">Counted after the late messages arrive too.</p>
          </section>
          <section className="pg-side" aria-label="Only the newest attempt pays">
            <header><h4>Only the newest number pays, once</h4></header>
            <p className={"dsfm-big" + (done ? " dsfm-good" : "")}>{times(p.numbered)}</p>
            <p className="dsfm-small muted">{late === 0 ? "No message was late." : `${late} late ${late === 1 ? "message" : "messages"} refused.`}</p>
          </section>
        </div>
      </div>

      {(st.beaten.length > 0 || late > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you showed</span>
          <p>
            {st.beaten.length > 0 && `You tried ${st.beaten.map((b) => `${b} s`).join(", ")} without a limit on delay, and ${st.beaten.length === 1 ? "it was" : "all were"} too short. `}
            {late > 0 && (done
              ? `You held up ${late} ${late === 1 ? "attempt" : "attempts"}. The trusting rule paid ${p.trusting} times. The numbered rule paid once, on the first attempt you let through.`
              : `You have held up ${late} ${late === 1 ? "attempt" : "attempts"}. The numbered rule has not paid yet, and it has not paid twice.`)}
          </p>
          <p className="pg-takeaway">A timeout is a guess, so let a wrong guess cost only time. Delays can keep a safe design from finishing. They cannot make it do the wrong thing.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Henry Robinson, A Brief Tour of FLP Impossibility", href: "https://www.the-paper-trail.org/post/2008-08-13-a-brief-tour-of-flp-impossibility" },
        { title: "the FLP lecture notes of Harvard's CS 2620", href: "https://read.seas.harvard.edu/cs2620/2026/lectures/flp" },
      ]} />
      <style>{`
        .dsfm-small { font-size: .88rem; margin: 0; }
        .dsfm-big { font-size: 1.2rem; margin: 0; }
        .dsfm-pain { color: var(--pain); }
        .dsfm-good { color: var(--good); }
        .dsfm-slider { display: grid; gap: 4px; }
        .dsfm-slider input { width: 100%; accent-color: var(--accent); }
        .dsfm-worlds { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); }
        .dsfm-svg { width: 100%; max-width: 420px; height: auto; display: block; }
        .dsfm-cap { font-family: var(--f-code); font-size: 9px; letter-spacing: .05em; text-transform: uppercase; fill: var(--ink-2); }
        .dsfm-t { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
        .dsfm-quiet { fill: var(--line); }
        .dsfm-axis { stroke: var(--line); }
        .dsfm-ok { fill: var(--good); }
        .dsfm-bad { fill: var(--pain); }
        .dsfm-att { list-style: none; padding: 0 !important; margin: 0; display: flex; flex-wrap: wrap; gap: 6px; font-family: var(--f-code); font-size: .78rem; }
        .dsfm-att li { border: 1px solid var(--line); padding: 3px 7px; margin: 0; }
        .dsfm-att li.ok { border-color: var(--good); color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
