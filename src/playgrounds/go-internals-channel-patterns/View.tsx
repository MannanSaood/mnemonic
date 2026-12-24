"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, BAD_AT, OBJECTS, init, key, passes, revealed, simulate, step,
  type Closer, type Day, type Guess, type Leave, type Outcome, type Run, type Workers,
} from "./model";

const CSS = `
.gcp-set { display: grid; gap: 8px; }
.gcp-set > div { display: grid; gap: 4px; justify-items: start; }
.gcp-lanes { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.gcp-lanes li { display: grid; grid-template-columns: 5.4em minmax(0, 1fr) 13em; gap: 8px; align-items: center; font-size: .8rem; }
.gcp-lanes b { font-family: var(--f-code); font-size: .7rem; font-weight: 400; }
.gcp-lanes svg { width: 100%; height: 16px; display: block; background: var(--surface); border: 1px solid var(--line); }
.gcp-lanes .work { fill: var(--accent); }
.gcp-lanes .wait { fill: var(--line); }
.gcp-lanes .stuck { fill: var(--pain); }
.gcp-lanes .bad { color: var(--pain); }
.gcp-lanes .ok { color: var(--good); }
.gcp-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .8rem; color: var(--ink-2); }
.gcp-key i { display: inline-block; width: 12px; height: 10px; margin-right: 5px; }
.gcp-verdict { margin: 0; font-weight: 600; }
.gcp-verdict.bad { color: var(--pain); }
.gcp-verdict.ok { color: var(--good); }
.gcp-scroll { overflow-x: auto; }
.gcp-tried { width: 100%; border-collapse: collapse; font-size: .82rem; }
.gcp-tried th, .gcp-tried td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; }
.gcp-tried th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.gcp-tried td.bad { color: var(--pain); }
.gcp-tried td.ok { color: var(--good); }
@media (max-width: 620px) {
  .gcp-lanes li { grid-template-columns: 5.4em minmax(0, 1fr); }
  .gcp-lanes li > span { grid-column: 2; }
}
`;

const CLOSERS: { value: Closer; label: string }[] = [
  { value: "none", label: "Nobody" }, { value: "worker", label: "Each worker, when it ends" },
  { value: "reader", label: "The reader, when it leaves" }, { value: "last", label: "One goroutine, after all workers" },
];
const LEAVES: { value: Leave; label: string }[] = [
  { value: "return", label: "Just return" }, { value: "cancel", label: "Cancel a context, then return" },
];
const GUESSES: { value: Guess; label: string }[] = [
  { value: "none", label: "None, they finish by themselves" }, { value: "workers", label: "The 3 workers" }, { value: "all", label: "All 5" },
];
const SHORT_C: Record<Closer, string> = { none: "nobody closes", worker: "each worker closes", reader: "reader closes", last: "closed after all workers" };
const SHORT_L: Record<Leave, string> = { return: "return", cancel: "cancel" };
const WORD: Record<Outcome, string> = { clean: "clean", leak: "leaks", panic: "crashes", hang: "hangs" };

function why(r: Run, closer: Closer, leave: Leave): string {
  if (r.outcome === "leak") return "The workers hold a result that nobody takes. They stop reading jobs, so the lister is stuck too.";
  if (r.outcome === "hang") return closer === "reader" ? "The reader closes only when it leaves, and it leaves only when the channel is closed." : "range ends when the channel is closed, not when the senders stop.";
  if (r.outcome === "panic") return closer === "reader" ? "The reader cannot know that a worker is about to send. Closing is the sender's job." : "The first worker to end closed the channel while the others still use it. No single worker knows that it is the last.";
  return leave === "cancel" && r.got < OBJECTS ? "The cancel reached everyone who was waiting to send." : closer === "last" ? "The channel was closed once, after the last send." : "Every goroutine had a way out this time.";
}

function Lanes({ r }: { r: Run }) {
  const W = 300, x = (t: number) => (t / Math.max(1, r.end)) * W * 0.86;
  return (
    <>
      <ul className="gcp-lanes">
        {r.lanes.map((l) => (
          <li key={l.name}>
            <b>{l.name}</b>
            <svg viewBox={`0 0 ${W} 16`} preserveAspectRatio="none" aria-hidden="true">
              {l.spans.map((s) => <rect key={s.from} className={s.phase} x={x(s.from)} y={3} width={Math.max(0.8, x(s.to) - x(s.from))} height={10} />)}
              {l.fate === "stuck" && <rect className="stuck" x={x(r.end)} y={3} width={W - x(r.end)} height={10} />}
              {l.fate === "panic" && <rect className="stuck" x={x(l.endAt)} y={0} width={5} height={16} />}
            </svg>
            <span className={l.fate === "ended" ? "ok" : "bad"}>{l.note}</span>
          </li>
        ))}
      </ul>
      <p className="gcp-key"><span><i style={{ background: "var(--accent)" }} />working</span><span><i style={{ background: "var(--line)" }} />waiting</span><span><i style={{ background: "var(--pain)" }} />stuck or crashed</span></p>
    </>
  );
}

export default function ChannelPatterns() {
  const { state: s, dispatch } = useModel(step, init);
  const d = s.design;
  const r = s.day ? simulate(d, s.day) : null;
  const cur = s.tried.find((t) => key(t.design) === key(d));
  const winner = s.tried.find(passes);
  const leaked = Math.max(0, ...s.tried.map((t) => t.stuck));
  const cell = (o: Outcome | null) => <td className={o === null ? "" : o === "clean" ? "ok" : "bad"}>{o === null ? "not run" : WORD[o]}</td>;
  const runDay = (day: Day) => dispatch({ type: "run", day });
  return (
    <PgFrame title="Who ends the pipeline" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A backup check. A lister sends {OBJECTS} object names, workers check them, and a reader takes the results and stops at the first corrupt one. <b>Choose how everyone ends. Your design must survive a corrupt backup and a healthy one.</b>
      </p>

      <PgPredict<Guess>
        question={`Object ${BAD_AT} is corrupt, so the reader returns at once. Besides the reader there are a lister, 3 workers and a closer. How many of those 5 never end?`}
        options={GUESSES}
        value={s.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(s)}
        answer={ANSWER}
        explain="Each worker waits for someone to take its result. With no worker reading jobs, the lister waits as well. The closer waits for the workers. One early return strands the whole pipeline."
      />

      <div className="pg-card">
        <span className="label">Your design</span>
        <div className="gcp-set">
          <div><span className="label">Who closes results</span><PgChoice<Closer> label="Who closes the results channel" value={d.closer} options={CLOSERS} onChange={(closer) => dispatch({ type: "set", patch: { closer } })} /></div>
          <div><span className="label">When the reader leaves early</span><PgChoice<Leave> label="What the reader does when it leaves early" value={d.leave} options={LEAVES} onChange={(leave) => dispatch({ type: "set", patch: { leave } })} /></div>
          <div><span className="label">Workers</span><PgChoice<string> label="Number of workers" value={String(d.workers)} options={["1", "3", "8"].map((v) => ({ value: v, label: v }))} onChange={(v) => dispatch({ type: "set", patch: { workers: Number(v) as Workers } })} /></div>
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => runDay("bad")}>Check a corrupt backup</PgButton>
          <PgButton onClick={() => runDay("good")}>Check a healthy backup</PgButton>
        </div>
      </div>

      {r && (
        <div className="pg-card">
          <span className="label">{s.day === "bad" ? `Corrupt backup: object ${BAD_AT} is bad` : `Healthy backup: ${OBJECTS} good objects`}</span>
          <div aria-live="polite">
            <p className={"gcp-verdict " + (r.outcome === "clean" ? "ok" : "bad")}>{r.text}</p>
            <p className="pg-note">{why(r, d.closer, d.leave)}</p>
          </div>
          <Lanes r={r} />
        </div>
      )}

      {s.tried.length > 0 && (
        <div className="gcp-scroll" tabIndex={0} role="group" aria-label="Designs you tried">
          <table className="gcp-tried">
            <thead><tr><th scope="col">Design</th><th scope="col">Corrupt</th><th scope="col">Healthy</th></tr></thead>
            <tbody>{s.tried.map((t) => <tr key={key(t.design)}><td>{SHORT_C[t.design.closer]}, {SHORT_L[t.design.leave]}, {t.design.workers} worker{t.design.workers > 1 ? "s" : ""}</td>{cell(t.bad)}{cell(t.good)}</tr>)}</tbody>
          </table>
        </div>
      )}

      {winner ? (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            You tried {s.tried.length} design{s.tried.length > 1 ? "s" : ""}.{leaked > 0 && ` The worst left ${leaked} goroutines behind per corrupt backup. Checked once an hour, that is ${(leaked * 24).toLocaleString("en-US")} a day.`} This one passes both days: {SHORT_C[winner.design.closer]}, {SHORT_L[winner.design.leave]}, {winner.design.workers} worker{winner.design.workers > 1 ? "s" : ""}.
          </p>
          <p className="pg-takeaway">
            {winner.design.closer === "worker"
              ? "A worker may close the channel here only because it is the one sender. Try the same design with 3 workers."
              : "Closing goes with the flow: the sending side says that nothing more comes, once, after the last send. Cancelling goes against it: the reader says that it has stopped listening. Every goroutine needs to hear one of the two."}
          </p>
        </div>
      ) : cur && (cur.bad === null || cur.good === null) ? <p className="pg-note">Run this design on the other backup too.</p>
        : cur && <p className="pg-note">This design fails on at least one day. Change who closes, or how the reader leaves, and run both again.</p>}

      <p className="pg-note">
        A model of unbuffered channels. The lister and the workers always select on the context, and only the reader decides whether to cancel it. Where real Go could go either way, such as a select with a closed channel and a cancelled context, the model shows the crash.
      </p>
      <PgSources links={[
        { title: "Go Concurrency Patterns: Pipelines and cancellation", href: "https://go.dev/blog/pipelines" },
        { title: "gotrace, a 3D view of goroutines", href: "https://github.com/divan/gotrace" },
      ]} />
    </PgFrame>
  );
}
