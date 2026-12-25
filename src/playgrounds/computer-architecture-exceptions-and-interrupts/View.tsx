"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AMOUNT, CODE, PER_SECOND, found, init, saved, step, type Prediction, type StopKind } from "./model";

const STOPS: Record<StopKind, { name: string; what: string }> = {
  fault: { name: "Page fault", what: "This line could not finish, because the page with the invoice is not in memory. The kernel has now loaded the page." },
  interrupt: { name: "Interrupt", what: "This line finished. Then the network card signalled, and the kernel took the packet. Your program had no part in it." },
  trap: { name: "System call", what: "This line asked the kernel to send the receipt, and the kernel has sent it." },
  error: { name: "Divide error", what: "This line could not finish, because parts is 0. The kernel cannot repair that, so it sends the process a signal." },
};
const RETURNS: Record<Exclude<StopKind, "error">, string> = {
  fault: "Page fault: run the same line again",
  interrupt: "Interrupt: go on with the next line",
  trap: "System call: go on with the next line",
};
const n = (v: number) => v.toLocaleString("en-US");

export default function SavedAddressPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const stop = st.stop;
  const choosing = stop !== null && stop.kind !== "error";
  const f = found(st);
  const last = st.outcomes[0];
  const wrong = st.picks.filter((p) => !p.right);

  return (
    <PgFrame title="Where does it go on?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A line divides by zero. The process has a signal handler that writes a log entry and returns. What happens then?"
        options={[{ value: "next", label: "The next line runs" }, { value: "again", label: "The same line runs again" }, { value: "ends", label: "The process ends" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={f.stuck}
        answer="again"
        explain={`The saved address is the line that failed. Nothing has changed, so it fails again. Your handler ran ${n(st.handled)} times and no receipt went out.`}
      />

      <div className="pg-card">
        <span className="label">A billing program · invoice {n(AMOUNT)} cents, {st.parts} parts</span>
        <ol className="caei-code" aria-label="Program">
          {CODE.map((line, i) => {
            const here = stop?.at === i;
            const text = <><span className="caei-n" aria-hidden="true">{i + 1}</span><span>{line}</span>{here && <em>{stop.kind === "fault" || stop.kind === "error" ? "not finished" : "finished"}</em>}</>;
            return (
              <li key={line} className={here ? "here" : ""}>
                {choosing
                  ? <button className="caei-line" onClick={() => dispatch({ type: "resume", line: i })} aria-label={`Go on with line ${i + 1}: ${line}`}>{text}</button>
                  : <div className="caei-line">{text}</div>}
              </li>
            );
          })}
        </ol>
        <div aria-live="polite">
          {stop && <p><b>{STOPS[stop.kind].name}.</b> {STOPS[stop.kind].what}</p>}
          {choosing && <p className="caei-ask">Click the line where the program should go on.</p>}
          {!stop && !st.ended && <p className="muted">The program has not started.</p>}
          {st.ended === "done" && <p>The program ended.</p>}
          {st.ended === "killed" && <p>The process was stopped. {st.receipts.length > 1 ? "It kept sending the same receipt." : "The job is reported as failed, and nobody got a wrong receipt."}</p>}
        </div>
        <div className="pg-actions">
          {!stop && !st.ended && <PgButton primary onClick={() => dispatch({ type: "go" })}>Start the program</PgButton>}
          {st.ended && <PgButton primary onClick={() => dispatch({ type: "again", parts: 4 })}>Run it again</PgButton>}
          {!stop && <PgButton onClick={() => dispatch({ type: "again", parts: 0 })}>Try an invoice with 0 parts</PgButton>}
        </div>
      </div>

      {stop?.kind === "error" && (
        <div className="pg-req">
          <span className="label">What does the process do with the signal?</span>
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "handler", value: "log" })}>Log it and return</PgButton>
            <PgButton onClick={() => dispatch({ type: "handler", value: "second" })}>… for one second</PgButton>
            <PgButton onClick={() => dispatch({ type: "handler", value: "skip" })}>Return to the next line</PgButton>
            <PgButton onClick={() => dispatch({ type: "handler", value: "none" })}>No handler, let it die</PgButton>
          </div>
          {st.handled > 0 && <p aria-live="polite">The handler has run {n(st.handled)} {st.handled === 1 ? "time" : "times"}. It returned to line {saved(stop) + 1}, which failed again.</p>}
        </div>
      )}

      <dl className="pg-stats">
        <div><dt>amount</dt><dd>{n(st.amount)}</dd></div>
        <div><dt>total</dt><dd>{n(st.total)}</dd></div>
        <div><dt>share</dt><dd>{n(st.share)}</dd></div>
        <div className={st.receipts.length > 1 ? "bad" : ""}><dt>Receipts sent</dt><dd>{st.receipts.length ? st.receipts.map(n).join(", ") : "none"}</dd></div>
      </dl>

      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your run shows</span>
          <p>
            {last.right && `One receipt for ${n(last.receipts[0])} cents, which is ${n(AMOUNT)} in ${last.parts} parts. The program never noticed that it was stopped.`}
            {!last.right && last.receipts.length > 1 && `The customer got ${last.receipts.length} receipts, because a line that had finished ran again.`}
            {!last.right && last.receipts.length === 1 && last.parts > 0 && `The receipt says ${n(last.receipts[0])} cents, and it should say ${n(AMOUNT / last.parts)}.`}
            {!last.right && last.receipts.length === 1 && last.parts === 0 && `A receipt for ${n(last.receipts[0])} cents went out. Skipping the failed line left an old value in share.`}
            {!last.right && last.receipts.length === 0 && "No receipt went out, and the failure is visible."}
            {wrong.length > 0 && st.ended && " The CPU would have chosen:"}
          </p>
          {wrong.length > 0 && st.ended && <ul>{[...new Set(wrong.map((w) => w.kind))].map((k) => k !== "error" && <li key={k}>{RETURNS[k]}.</li>)}</ul>}
          <p className="pg-takeaway">A fault returns to the line that failed, so its handler has to repair the cause. An interrupt or a system call returns to the next line, because the last one is done.</p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Try to</span>
        <ul className="caei-list">
          {([
            [f.right, "Send one correct receipt."],
            [f.twice, "Send the same receipt twice."],
            [f.zero, "Send a receipt for 0 cents by skipping a line."],
            [f.stuck, `With 0 parts, let the logging handler run for a second (about ${n(PER_SECOND)} times).`],
          ] as const).map(([ok, text]) => <li key={text} className={ok ? "got" : ""}><span aria-hidden="true">{ok ? "■" : "□"}</span> {text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "the HMC CS105 notes on exceptional control flow", href: "https://www.cs.hmc.edu/courses/2026/spring/cs105/lectures/lec13-ecf/" },
        { title: "the JMU slides on exceptions and interrupts", href: "https://w3.cs.jmu.edu/bernstdh/web/common/lectures/slides_exceptions-and-interrupts.php" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.caei-code { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 4px; }
.caei-code li { margin: 0; }
.caei-line { width: 100%; box-sizing: border-box; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; text-align: left; padding: 7px 9px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .8rem; }
button.caei-line { cursor: pointer; border-color: var(--accent); }
button.caei-line:hover { background: var(--surface-2); }
.caei-code .here .caei-line { border-left: 4px solid var(--pain); }
.caei-n { color: var(--ink-2); }
.caei-line em { margin-left: auto; font-style: normal; font-size: .65rem; text-transform: uppercase; letter-spacing: .05em; color: var(--pain); }
.caei-ask { font-weight: 600; }
.caei-list { list-style: none; padding-left: 0 !important; }
.caei-list li.got { color: var(--good); }
`;
