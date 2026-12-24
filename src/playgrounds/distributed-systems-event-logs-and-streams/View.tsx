"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { PARTITIONS, STORY, init, label, lane, lost, step, waiting, type Goal } from "./model";

const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "past", title: "Let a new reader read events that the mailer has already handled", note: "reading removes nothing" },
  { id: "twice", title: "Send the same email twice", note: "the work was done and the position was not saved" },
  { id: "never", title: "Lose an email", note: "the position was saved and the work was not done" },
  { id: "order", title: "Tell a customer the news in the wrong order", note: "two partitions have no order between them" },
  { id: "safe", title: "Crash the mailer, and still send every email in order", note: "the order as key, and the commit after the work" },
];
const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;

export default function EventLogPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<"none" | "all" | "resend" | null>(null);
  const handled = s.mailer[0] + s.mailer[1], gone = lost(s), left = waiting(s);
  const repeats = s.mails.filter((m) => m.repeat).length, early = s.mails.filter((m) => m.early).length;

  return (
    <PgFrame title="One log, two readers" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"none" | "all" | "resend">
        question="A mailer has handled four order events from a log. Today you deploy a second reader, a sales report. How many of those four can it still read?"
        options={[{ value: "none", label: "None, they were consumed" }, { value: "all", label: "All four" }, { value: "resend", label: "Only if the shop sends them again" }]}
        value={guess} onChange={setGuess} revealed={s.done.includes("past")} answer="all"
        explain="The mailer only moved its own position. The events are still in the log, and the report has a position of its own that starts at 0."
      />

      <div className="pg-req">
        <div className="dslog-row"><span>Message key</span>
          <PgChoice<"order" | "none"> label="Message key" value={s.keyed ? "order" : "none"} onChange={(v) => dispatch({ type: "keyed", on: v === "order" })}
            options={[{ value: "order", label: "The order" }, { value: "none", label: "No key" }]} /></div>
        <div className="dslog-row"><span>The mailer</span>
          <PgChoice<"after" | "before"> label="When the mailer saves its position" value={s.commitFirst ? "before" : "after"} onChange={(v) => dispatch({ type: "commitFirst", on: v === "before" })}
            options={[{ value: "after", label: "sends, then saves its position" }, { value: "before", label: "saves its position, then sends" }]} /></div>
      </div>

      {PARTITIONS.map((p) => {
        const cells = lane(s, p), at = s.mailer[p], none = at >= cells.length;
        return (
          <div key={p} className="pg-card">
            <span className="label">Partition {p} · oldest on the left</span>
            <div className="dslog-scroll"><ol className="dslog-lane">
              {[...cells, -1].map((i, off) => (
                <li key={off} className={i < 0 ? "end" : ""}>
                  {i < 0 ? <span className="dslog-ev muted">end</span> : <span className={`dslog-ev dslog-o${STORY[i].order}${gone.includes(i) ? " lost" : ""}`}><b>{STORY[i].order}</b>{STORY[i].stage}</span>}
                  <span className="dslog-off">{off}</span>
                  <span className="dslog-pins">
                    {at === off && <i className="m" title="The mailer reads this next">mail</i>}
                    {s.report?.[p] === off && <i className="r" title="The sales report reads this next">report</i>}
                  </span>
                </li>
              ))}
            </ol></div>
            <div className="pg-actions">
              <PgButton primary={!none} disabled={none} onClick={() => dispatch({ type: "handle", part: p })}>{none ? "Mailer is at the end" : `Mail "${label(cells[at])}"`}</PgButton>
              <PgButton disabled={none} onClick={() => dispatch({ type: "crash", part: p })} title={s.commitFirst ? "Crash after saving the position, before sending" : "Crash after sending, before saving the position"}>Crash halfway through it</PgButton>
            </div>
          </div>
        );
      })}

      <div className="pg-actions">
        <PgButton disabled={s.published === STORY.length} onClick={() => dispatch({ type: "publish" })}>Publish one more event</PgButton>
        <PgButton disabled={!!s.report && s.report[0] === lane(s, 0).length && s.report[1] === lane(s, 1).length} onClick={() => dispatch({ type: "report" })}>{s.report ? "Report: read to the end" : "Add a sales report that starts at 0"}</PgButton>
        {s.report && <PgButton onClick={() => dispatch({ type: "rewind" })}>Report: go back to 0</PgButton>}
      </div>

      <div className="pg-card">
        <span className="label">Emails the customers got · {n(left, "event")} still waiting</span>
        <ul className="dslog-mails">{s.mails.length === 0 && <li className="muted">No emails yet.</li>}
          {s.mails.map((m, k) => <li key={k} className={m.repeat || m.early ? "bad" : ""}>{label(m.event)}{m.repeat ? " · again" : m.early ? " · too early" : ""}</li>)}
          {gone.map((i) => <li key={`x${i}`} className="bad gone">{label(i)} · never sent</li>)}
        </ul>
      </div>

      <PgLog entries={s.log} reduced={reduced} empty="Handle a few events with the mailer first. Then add the sales report." />

      <div className="pg-req">
        <span className="label">Try to: {s.done.length} of {GOALS.length}</span>
        <ul className="dslog-list">{GOALS.map((g) => {
          const got = s.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {(s.report || s.crashes > 0) && handled > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>The mailer moved past {n(handled, "event")} and all {s.published} are still in the log.{s.report ? ` The report could read all ${s.published}, and ${s.past} of them had already been handled when it read them. A queue that deletes handled messages would not have had those.` : ""} You crashed the mailer {n(s.crashes, "time")}, with {n(repeats, "repeated email")}, {gone.length} lost and {early} too early.</p>
          <p className="pg-takeaway">The log belongs to nobody, and each reader owns only a number. That is why a new reader can start in the past. It is also why a crash repeats or loses exactly the work between doing it and saving the number. Order holds inside one partition, so give events that must stay in order the same key.</p>
        </div>
      )}

      <PgSources links={[
        { title: "SoftwareMill's Kafka visualization", href: "https://softwaremill.com/kafka-visualisation/" },
        { title: "Jay Kreps's essay The Log", href: "https://engineering.linkedin.com/distributed-systems/log-what-every-software-engineer-should-know-about-real-time-datas-unifying" },
      ]} />
      <style>{`
        .dslog-row { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
        .dslog-row > span:first-child { min-width: 6.5em; font-size: .92rem; }
        .dslog-scroll { overflow-x: auto; }
        .dslog-lane { list-style: none; margin: 0; padding: 0; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(42px, 68px); gap: 3px; }
        .dslog-lane li { display: grid; gap: 2px; align-content: start; text-align: center; }
        .dslog-ev { border: 1px solid var(--line); background: var(--surface); padding: 5px 1px; display: grid; font: 500 .56rem/1.35 var(--f-code); }
        .dslog-ev b { font-size: .95rem; }
        .dslog-ev.dslog-oA { background: color-mix(in srgb, var(--accent) 24%, var(--bg)); }
        .dslog-ev.dslog-oB { background: color-mix(in srgb, var(--ink) 14%, var(--bg)); }
        .dslog-ev.lost { border: 1px dashed var(--pain); color: var(--pain); }
        .dslog-lane .end .dslog-ev { border-style: dashed; align-content: center; min-height: 100%; background: transparent; }
        .dslog-off { font: 500 .6rem/1.2 var(--f-code); color: var(--ink-2); }
        .dslog-pins { display: grid; gap: 2px; min-height: 2.3rem; align-content: start; }
        .dslog-pins i { font: 600 .56rem/1.7 var(--f-code); border-top: 3px solid; }
        .dslog-pins .m { color: var(--accent); }
        .dslog-pins .r { color: var(--good); }
        .dslog-mails { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px; }
        .dslog-mails li { font: 500 .7rem/1.7 var(--f-code); border: 1px solid var(--line); padding: 1px 7px; background: var(--surface); }
        .dslog-mails li.bad { border-color: var(--pain); color: var(--pain); background: var(--pain-bg); }
        .dslog-mails li.gone { border-style: dashed; }
        .dslog-mails li.muted { border: 0; background: none; padding: 0; }
        .dslog-list { list-style: none; padding-left: 0 !important; }
        .dslog-list li.got { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
