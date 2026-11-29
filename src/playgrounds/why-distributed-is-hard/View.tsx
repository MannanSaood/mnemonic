"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AMOUNT, AXIS, CHALLENGES, DEADLINE, FAULTS, FAULT_LABEL, FAULT_WHY, POLICIES, POLICY_LABEL, PROVIDER_SKEW,
  canRun, challengeDone, currentRun, init, logsLie, mergedLogs, outcome, sameSymptom, step, tally,
  type Action, type Ev, type Lane, type Mode, type Run, type State,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
const secs = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
/** A wall-clock reading: 14:02:10 is when the checkout sent the request, by its own clock. */
const clock = (ms: number) => {
  const total = 14 * 3600_000 + 2 * 60_000 + 10_000 + ms;
  const h = Math.floor(total / 3600_000), m = Math.floor(total / 60_000) % 60, sec = (total % 60_000) / 1000;
  return `${h}:${String(m).padStart(2, "0")}:${sec.toFixed(2).padStart(5, "0")}`;
};

/* ---------------- the timeline ---------------- */

const X0 = 74, X1 = 330;
const x = (t: number) => X0 + (Math.min(t, AXIS) / AXIS) * (X1 - X0);
const LANE_Y: Record<Lane, number> = { checkout: 30, network: 62, provider: 94 };
const LANE_NAME: Record<Lane, string> = { checkout: "Checkout", network: "Network", provider: "Provider" };

function Mark({ e }: { e: Ev }) {
  const cx = x(e.t), cy = LANE_Y[e.lane];
  if (e.kind === "pause") return <rect x={cx} y={cy - 5} width={x(e.t + (e.dur ?? 0)) - cx} height={10} className="wd-pause" />;
  if (e.kind === "lost" || e.kind === "crash")
    return <text x={cx} y={cy + 4} textAnchor="middle" className="wd-x">✗</text>;
  const cls = e.kind === "charge" ? "wd-charge" : e.kind === "timeout" ? "wd-timeout" : e.kind === "late" ? "wd-late" : "wd-dot";
  return <circle cx={cx} cy={cy} r={e.kind === "charge" ? 5 : 3.5} className={cls} />;
}

function Timeline({ run, lanes, label }: { run: Run; lanes: Lane[]; label: string }) {
  const events = run.events.filter((e) => lanes.includes(e.lane) && (lanes.length > 1 || e.kind !== "late"));
  const h = LANE_Y[lanes[lanes.length - 1]] + 26;
  return (
    <svg className="wd-tl" viewBox={`0 0 340 ${h}`} role="img" aria-label={`${label}: ${events.map((e) => `${secs(e.t)} ${LANE_NAME[e.lane]} ${e.text}`).join("; ")}`}>
      {[0, 3000, 6000, 9000].map((t) => (
        <text key={t} x={x(t)} y={10} textAnchor="middle" className="wd-tick">{t / 1000}s</text>
      ))}
      <line x1={x(DEADLINE)} y1={14} x2={x(DEADLINE)} y2={h - 4} className="wd-deadline" />
      <text x={x(DEADLINE) + 3} y={h - 6} className="wd-tick">deadline</text>
      {lanes.map((l) => (
        <g key={l}>
          <text x={4} y={LANE_Y[l] + 3} className="wd-lane">{LANE_NAME[l]}</text>
          <line x1={X0} y1={LANE_Y[l]} x2={X1} y2={LANE_Y[l]} className="wd-life" />
        </g>
      ))}
      {events.map((e, i) => <Mark key={i} e={e} />)}
    </svg>
  );
}

function EventList({ run, lanes }: { run: Run; lanes: Lane[] }) {
  const events = run.events.filter((e) => lanes.includes(e.lane) && (lanes.length > 1 || e.kind !== "late"));
  return (
    <ol className="wd-events">
      {events.map((e, i) => (
        <li key={i} className={e.kind === "charge" ? "charge" : e.kind === "lost" || e.kind === "crash" || e.kind === "timeout" ? "bad" : ""}>
          <code>{secs(e.t)}</code> {lanes.length > 1 && <span className="wd-who">{LANE_NAME[e.lane]}</span>} {e.text}
        </li>
      ))}
    </ol>
  );
}

/* ---------------- the two views ---------------- */

function ClientView({ run }: { run: Run }) {
  return (
    <div className="pg-side">
      <header><h4>The checkout&apos;s view</h4><span className={"pg-status" + (run.saw === "ok" ? " done" : "")}>{run.saw === "ok" ? "201 created" : "timeout"}</span></header>
      <Timeline run={run} lanes={["checkout"]} label="What the checkout saw" />
      <EventList run={run} lanes={["checkout"]} />
      <p className="wd-small">This is everything the checkout can know. {run.saw === "timeout" ? "Silence, then its own timer." : "An answer, so it believes it charged once."}</p>
    </div>
  );
}

function TruthView({ run, dispatch }: { run: Run; dispatch: (a: Action) => void }) {
  if (!run.revealed)
    return (
      <div className="pg-side wd-hidden">
        <header><h4>What really happened</h4><span className="pg-status">hidden</span></header>
        <p className="wd-q">{run.hidden ? "A fault you did not see was applied." : `You chose: ${FAULT_LABEL[run.fault]}.`} How many times was the card charged?</p>
        <div className="pg-choice" role="radiogroup" aria-label="How many times was the card charged?">
          {[0, 1, 2].map((k) => (
            <button key={k} role="radio" aria-checked={run.guess === k} onClick={() => dispatch({ type: "guess", charges: k })}>
              {k === 0 ? "Not charged" : k === 1 ? "Charged once" : "Charged twice"}
            </button>
          ))}
        </div>
        <PgButton primary onClick={() => dispatch({ type: "reveal" })}>Reveal the truth</PgButton>
      </div>
    );
  const right = run.guess === null ? null : run.guess === run.charges;
  const logs = mergedLogs(run);
  const lie = logsLie(run);
  return (
    <div className="pg-side">
      <header><h4>What really happened</h4><span className={"pg-status" + (run.charges === 1 ? " done" : "")}>{n(run.charges, "charge")}</span></header>
      <p className="wd-fault">{FAULT_LABEL[run.fault]}</p>
      <Timeline run={run} lanes={["checkout", "network", "provider"]} label="What really happened" />
      <p className={right === false ? "wd-bad" : right ? "wd-good" : ""}>
        {right === null ? "" : right ? "You guessed right. " : `You guessed ${run.guess === 0 ? "not charged" : run.guess === 1 ? "once" : "twice"}. `}
        {FAULT_WHY[run.fault]}
        {run.lateCharge ? ` A lookup made at the timeout would have found no payment.` : ""}
      </p>
      <details className="wd-details">
        <summary>Every event in real time</summary>
        <EventList run={run} lanes={["checkout", "network", "provider"]} />
      </details>
      <details className="wd-details" open={lie}>
        <summary>Both services&apos; logs, merged by timestamp{lie ? " (they lie)" : ""}</summary>
        <ol className="wd-events">
          {logs.map((l, i) => (
            <li key={i} className={lie && l.lane === "provider" && l.text.includes("charges") ? "bad" : ""}>
              <code>{clock(l.stamp)}</code> <span className="wd-who">{LANE_NAME[l.lane]}</span> {l.text}
            </li>
          ))}
        </ol>
        <p className="wd-small">
          The provider&apos;s clock runs {Math.abs(PROVIDER_SKEW) / 1000} s behind.{lie ? " Sorted by timestamp, the charge appears before the timeout, though it happened after it." : " Here the order still happens to look right."}
        </p>
      </details>
    </div>
  );
}

function Policies({ run }: { run: Run }) {
  return (
    <div className="wd-pol" role="table" aria-label="The same run under three checkout policies">
      <div role="row" className="wd-tr head">
        <span role="columnheader">If the checkout&apos;s rule is…</span><span role="columnheader">Customer told</span><span role="columnheader">Charges</span>
      </div>
      {POLICIES.map((p) => {
        const o = outcome(run, p);
        return (
          <div role="row" key={p} className={"wd-tr" + (o.right ? "" : " bad")}>
            <span role="rowheader">{POLICY_LABEL[p]}</span>
            <span role="cell">{p === "unknown" && run.saw === "timeout" ? `“confirming…”, then ${o.told}` : o.told}</span>
            <span role="cell">{o.charges} · ${o.charges * AMOUNT}{o.right ? "" : " ✗"}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- result ---------------- */

function Result({ st }: { st: State }) {
  const t = tally(st);
  if (t.runs === 0) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your checkouts saw</span>
      <p>
        You ran {n(t.runs, "checkout")}. The checkout saw a timeout in {t.timeouts} of them, and in {t.chargedTimeouts} of those the card had been charged anyway
        {t.late ? ` (${t.late} after the checkout had given up)` : ""}.
        {t.guessed ? ` From the checkout's view you guessed the truth wrong ${n(t.wrongGuesses, "time")} out of ${t.guessed}${t.hiddenGuessed ? `, ${t.hiddenWrong} of ${t.hiddenGuessed} with the fault hidden` : ""}.` : ""}
      </p>
      {t.timeouts > 0 && (
        <p>
          Treating a timeout as failed told {n(t.wrong.declined - t.okButDoubled, "customer")} their payment failed when it had not. Retrying once charged {n(t.wrong.retry - t.okButDoubled, "customer")} twice.
          Marking the payment unknown and checking later got {t.timeouts - (t.wrong.unknown - t.okButDoubled)} of {t.timeouts} timeouts right, at the cost of a wait.
          {t.okButDoubled ? ` And ${n(t.okButDoubled, "checkout")} got a 201 for a card charged twice, which no rule on the checkout's side can catch.` : ""}
        </p>
      )}
      <p className="pg-takeaway">
        From the caller&apos;s side a timeout means only “I do not know”. The request may be lost, the work may be done, or it may still be about to happen. Make unknown a real outcome in your code, and ask the side that knows. Making a repeated request harmless is the job of idempotency, the next lesson.
      </p>
    </div>
  );
}

/* ---------------- playground ---------------- */

export default function WhyDistributedIsHardPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const run = currentRun(st);
  const ready = canRun(st);
  const t = tally(st);
  const twins = sameSymptom(st);
  const answerShown = (twins.charged > 0 && twins.notCharged > 0) || t.timeouts >= 3;

  return (
    <PgFrame title="A checkout, a network and a payment provider" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The checkout's call to the payment provider timed out after 3 seconds. Was the card charged?"
        options={[{ value: "no", label: "No, it failed" }, { value: "yes", label: "Yes, it was just slow" }, { value: "unknown", label: "Cannot tell" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={answerShown}
        answer="unknown"
        explain="You have now seen the same timeout with and without a charge on the card. The checkout's view was identical; only the hidden side differed. A timeout is the absence of an answer, not an answer."
      />

      <div className="wd-modes">
        <span className="label">Who picks the fault</span>
        <PgChoice<Mode> label="Who picks the fault" value={st.mode}
          options={[{ value: "pick", label: "You are the network" }, { value: "hidden", label: "Hidden fault" }]}
          disabledOptions={ready ? [] : [st.mode === "pick" ? "hidden" : "pick"]}
          onChange={(m) => dispatch({ type: "setMode", mode: m })} />
      </div>

      <div className="pg-card">
        {st.mode === "pick" ? (
          <>
            <span className="label">Customer pays ${AMOUNT}. What happens on the way?</span>
            <div className="pg-actions">
              {FAULTS.map((f) => (
                <PgButton key={f} primary={f === "dropReply" && st.runs.length === 0} disabled={!ready} onClick={() => dispatch({ type: "run", fault: f })}>{FAULT_LABEL[f]}</PgButton>
              ))}
            </div>
          </>
        ) : (
          <>
            <span className="label">Customer pays ${AMOUNT}. Something happens; you only see the checkout.</span>
            <div className="pg-actions"><PgButton primary disabled={!ready} onClick={() => dispatch({ type: "run" })}>Run a checkout</PgButton></div>
          </>
        )}
        {!ready && <p className="wd-small">Guess and reveal this checkout before running the next.</p>}
      </div>

      {run ? (
        <div className={"pg-sides" + (reduced ? "" : " wd-fade")} key={run.id}>
          <ClientView run={run} />
          <TruthView run={run} dispatch={dispatch} />
        </div>
      ) : (
        <p className="pg-empty">Pick what the network or the provider does. Start with Drop the reply, then try Drop the request.</p>
      )}

      {run?.revealed && (
        <div className="pg-card">
          <span className="label">The same checkout under three rules for a timeout</span>
          <Policies run={run} />
        </div>
      )}

      {t.runs > 0 && (
        <div className="pg-card">
          <span className="label">Your runs · checkout&apos;s view vs truth</span>
          <ol className="wd-runs">
            {st.runs.filter((r) => r.revealed).map((r) => (
              <li key={r.id} className={r.saw === "timeout" && r.charges > 0 ? "bad" : ""}>
                <code>{r.saw === "ok" ? "201" : "timeout"}</code>
                <span>{FAULT_LABEL[r.fault]}{r.hidden ? " (hidden)" : ""}</span>
                <b>{n(r.charges, "charge")}</b>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="wd-ch">
          {CHALLENGES.map((c) => (
            <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>
          ))}
        </ol>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "Martin Kleppmann's Cambridge distributed systems notes", href: "https://www.cl.cam.ac.uk/teaching/2122/ConcDisSys/dist-sys-notes.pdf" },
        { title: "DVIZ, the UW distributed systems visual debugger", href: "https://courses.cs.washington.edu/courses/cse452/18sp/dviz.pdf" },
        { title: "Bailis and Kingsbury's The Network is Reliable", href: "https://queue.acm.org/detail.cfm?id=2655736" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wd-modes { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
.wd-tl { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.wd-tick { font-family: var(--f-code); font-size: 8px; fill: var(--ink-2); }
.wd-lane { font-family: var(--f-code); font-size: 8.5px; letter-spacing: .06em; text-transform: uppercase; fill: var(--ink-2); }
.wd-life { stroke: var(--line); stroke-width: 1; }
.wd-deadline { stroke: var(--pain); stroke-width: 1; stroke-dasharray: 3 3; }
.wd-dot { fill: var(--accent); }
.wd-late { fill: none; stroke: var(--ink-2); stroke-dasharray: 2 2; }
.wd-timeout { fill: var(--pain); }
.wd-charge { fill: var(--good); stroke: var(--surface); stroke-width: 1.5; }
.wd-pause { fill: var(--pain-bg); stroke: var(--pain); stroke-width: .8; }
.wd-x { font-family: var(--f-code); font-size: 12px; font-weight: 700; fill: var(--pain); }
.wd-events { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .86rem; }
.wd-events li { border-left: 3px solid var(--line); padding: 1px 8px; }
.wd-events li.bad { border-left-color: var(--pain); }
.wd-events li.charge { border-left-color: var(--good); }
.wd-events code { background: none; padding: 0; font-size: .7rem; }
.wd-who { font-family: var(--f-code); font-size: .62rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.wd-small { margin: 0; font-size: .86rem; color: var(--ink-2); }
.wd-hidden { border-style: dashed; border-color: var(--accent); }
.wd-q { margin: 0; font-weight: 600; }
.wd-fault { margin: 0; font-family: var(--f-code); font-size: .72rem; letter-spacing: .06em; text-transform: uppercase; color: var(--accent); }
.wd-good { color: var(--good); margin: 0; }
.wd-bad { color: var(--pain); margin: 0; }
.wd-details summary { cursor: pointer; font-size: .88rem; color: var(--ink-2); }
.wd-details[open] { display: grid; gap: 6px; }
.wd-pol { display: grid; border: 1px solid var(--line); background: var(--line); gap: 1px; font-size: .86rem; }
.wd-tr { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(0, .8fr); gap: 1px; }
.wd-tr > span { background: var(--surface); padding: 4px 6px; font-variant-numeric: tabular-nums; }
.wd-tr.head > span { font-family: var(--f-code); font-size: .6rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.wd-tr.bad > span { color: var(--pain); background: var(--pain-bg); }
.wd-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; max-height: 200px; overflow: auto; }
.wd-runs li { display: grid; grid-template-columns: 4.5em minmax(0, 1fr) auto; gap: 8px; border: 1px solid var(--line); background: var(--surface); padding: 2px 8px; font-size: .86rem; }
.wd-runs li.bad { border-color: var(--pain); background: var(--pain-bg); }
.wd-runs code { background: none; padding: 0; font-size: .7rem; }
.wd-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.wd-ch li.done { color: var(--good); }
.wd-fade { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .wd-fade { animation: none; } }
`;
