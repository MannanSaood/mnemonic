"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CORES, HOLD, PAUSE, USES, has, init, isRun, revealed, same, simulate, step, type Cores, type Guess, type Kind, type Setting, type State } from "./model";

const CSS = `
.cql-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.cql-row > div { display: grid; gap: 4px; justify-items: start; }
.cql-bars { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 8px; }
.cql-bar { display: grid; gap: 2px; font-size: .86rem; }
.cql-track { display: flex; height: 16px; background: var(--bg); border: 1px solid var(--line); }
.cql-track i { display: block; height: 100%; }
.cql-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.cql-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; }
.cql-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.cql-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "same", label: "About the same" }, { value: "three", label: "About 3 times as many" }, { value: "ten", label: "About 10 times as many" },
];
const KINDS: Record<Kind, string> = { word: "one shared word", queue: "a queue" };
const n = (x: number) => Math.round(x).toLocaleString("en-US");

function say(s: Setting): { good: boolean; text: string } {
  const r = simulate(s);
  if (r.standstill) return { good: false, text: `The next in line was paused, and all ${s.cores} cores stood still for ${n(r.standstill)} ticks. The rest of the run was as quick as ever.` };
  if (r.useful < 0.5) return { good: false, text: `Each use takes ${r.perUse} ticks, and only ${HOLD} of them are work. The rest is ${s.cores - 1} cores fetching the same word.` };
  return { good: true, text: `Each use takes ${r.perUse} ticks, and ${HOLD} of them are work.${s.pause ? " One waiter was paused, and the others went on without it." : ""}` };
}

function Bars({ st }: { st: State }) {
  const max = Math.max(...st.tried.map((t) => simulate(t).time));
  return (
    <div className="cql-bars">
      <span className="label">Time for {n(USES)} uses of the lock</span>
      {st.tried.map((t) => {
        const r = simulate(t), w = (x: number) => ({ width: `${(x / max) * 100}%` }), work = USES * HOLD;
        return (
          <div className="cql-bar" key={`${t.cores}${t.kind}${t.pause}`}>
            <span style={{ fontWeight: same(t, st) ? 600 : 400 }}>{t.cores} cores, {KINDS[t.kind]}{t.pause ? ", one paused" : ""}: {n(r.time)} ticks. Longest wait {n(r.longest)}.</span>
            <div className="cql-track" aria-hidden="true">
              <i style={{ ...w(work), background: "var(--accent)" }} />
              <i style={{ ...w(r.time - work - r.standstill), background: "var(--ink-2)", opacity: 0.45 }} />
              <i style={{ ...w(r.standstill), background: "var(--pain)" }} />
            </div>
          </div>
        );
      })}
      <div className="cql-key">
        <span><i style={{ background: "var(--accent)" }} />work under the lock</span>
        <span><i style={{ background: "var(--ink-2)", opacity: 0.45 }} />handing over</span>
        <span><i style={{ background: "var(--pain)" }} />standing still</span>
      </div>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const word = simulate({ cores: 64, kind: "word", pause: false }), queue = simulate({ cores: 64, kind: "queue", pause: false });
  const paused = st.tried.find((t) => t.pause && t.kind === "queue"), few = (["word", "queue"] as const).every((kind) => has(st, { cores: 4, kind, pause: false }));
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With 64 cores, a use took {word.perUse} ticks with one shared word and {queue.perUse} with a queue. The longest wait was {n(word.longest)} and {n(queue.longest)} ticks.
        {few && <> With 4 cores it was {simulate({ cores: 4, kind: "word", pause: false }).perUse} against {simulate({ cores: 4, kind: "queue", pause: false }).perUse}.</>}
        {paused && <> One paused waiter cost the queue {n(simulate(paused).standstill)} ticks.</>}
      </p>
      <p className="pg-takeaway">A queue makes the handover cheap and fair for any number of cores. It also makes everybody depend on the next in line, so use it only where waiters cannot lose their core.</p>
      {!paused ? <p className="muted">Next: pause one waiter, with the queue and with the shared word.</p> : !few && <p className="muted">Next: compare both with 4 cores.</p>}
    </div>
  );
}

export default function QueueLocks() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), v = say(st);
  return (
    <PgFrame title="One lock, many cores" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">All cores want the same lock, over and over. Each holds it for {HOLD} ticks. A tick is one trip of the lock&apos;s cache line to another core. <b>Run it with one shared word and with a queue.</b></p>
      <PgPredict<Guess>
        question="64 cores. In the same time, how many more uses of the lock will the queue get done?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="With one shared word, 63 waiters fetch it after each release, and then all try to swap it. With a queue, one word is written and one core reads it."
      />
      <div className="cql-row">
        <div><span className="label">Cores</span>
          <PgChoice<string> label="Cores" value={String(st.cores)} onChange={(c) => dispatch({ type: "cores", cores: Number(c) as Cores })} options={CORES.map((c) => ({ value: String(c), label: String(c) }))} /></div>
        <div><span className="label">Waiters watch</span>
          <PgChoice<Kind> label="Waiters watch" value={st.kind} onChange={(kind) => dispatch({ type: "kind", kind })} options={(["word", "queue"] as const).map((k) => ({ value: k, label: KINDS[k] }))} /></div>
        <div><span className="label">Halfway through</span>
          <PgChoice<string> label="Halfway through" value={st.pause ? "pause" : "calm"} onChange={(p) => dispatch({ type: "pause", pause: p === "pause" })} options={[{ value: "calm", label: "nothing happens" }, { value: "pause", label: "one waiter is paused" }]} /></div>
      </div>
      <div className="pg-actions"><PgButton primary disabled={done} onClick={() => dispatch({ type: "run" })}>Use the lock {n(USES)} times</PgButton></div>
      {st.tried.length > 0 && <Bars st={st} />}
      {done && <p className={"cql-say" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      <Result st={st} />
      <p className="pg-note">A model. Trips of the same cache line happen one after the other, and the paused waiter is away for {n(PAUSE)} ticks. In the queue it is the next in line.</p>
      <PgSources links={[
        { title: "MCS locks and qspinlocks", href: "https://lwn.net/Articles/590243/" },
      ]} />
    </PgFrame>
  );
}
