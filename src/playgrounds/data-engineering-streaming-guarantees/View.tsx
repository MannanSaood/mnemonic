"use client";
import { Fragment, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CRASH_IN, EUROS, EVENTS, good, init, opName, play, step, steps, type Mail, type Order } from "./model";

const RIGHT = EVENTS * EUROS;

export default function Guarantees() {
  const { state: s, dispatch } = useModel(step, init);
  const [begun, setBegun] = useState(false);
  const ops = steps(s.order, s.mail), r = s.crash === null ? null : play(s.order, s.mail, s.crash), ok = r && good(r);
  const all = s.seen.length === ops.length + 1, runs = s.seen.map((c) => ({ c, g: good(play(s.order, s.mail, c)) }));
  const badPoints = runs.filter((x) => !x.g.points).length, badMails = runs.filter((x) => !x.g.mails).length;
  const crash = (at: number) => { setBegun(true); dispatch({ type: "crash", at }); };
  return (
    <PgFrame title="Crash it anywhere" onReset={() => { setBegun(false); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict
        question="Five purchases give 10 points each. In the third one the job crashes after it has saved the points and before it has saved its place. It starts again and finishes. How many points are there?"
        options={[{ value: "40", label: "40" }, { value: "50", label: "50" }, { value: "60", label: "60" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={begun} answer="60"
        explain="The place still says that the third purchase is to be done. The job reads it again and adds its points a second time." />

      <div className="pg-req">
        <span className="label">Your job, for each purchase</span>
        <PgChoice<Order> label="Order of saving" value={s.order} options={[{ value: "result", label: "points first" }, { value: "place", label: "place first" }, { value: "both", label: "both together" }]} onChange={(value) => dispatch({ type: "order", value })} />
        <PgChoice<Mail> label="How the mail is sent" value={s.mail} options={[{ value: "direct", label: "send the mail directly" }, { value: "numbered", label: "save the mail, send it with a number" }]} onChange={(value) => dispatch({ type: "mail", value })} />
        <p className="muted">Click a lightning bolt to crash the job there, in purchase {CRASH_IN + 1} of {EVENTS}.</p>
        <div className="desg-steps">
          {ops.map((op, i) => (
            <Fragment key={op}>
              {bolt(i)}
              <span className="desg-op">{opName(op, s.mail)}</span>
            </Fragment>
          ))}
          {bolt(ops.length)}
        </div>
        <PgButton onClick={() => { setBegun(true); dispatch({ type: "all" }); }}>Try all crash points</PgButton>
      </div>

      {r && ok && (
        <>
          <div className="desg-out" aria-live="polite">
            <div className={ok.points ? "ok" : "bad"}><span className="label">Points</span><b>{r.points}</b><small>{ok.points ? "right" : r.points > RIGHT ? `should be ${RIGHT}, purchase 3 counts twice` : `should be ${RIGHT}, purchase 3 is lost`}</small></div>
            <div className={ok.mails ? "ok" : "bad"}><span className="label">Mails received</span><b>{r.mails}</b><small>{ok.mails ? r.twice ? `right: ${r.requests} requests, one number was known` : "right" : r.mails > EVENTS ? "one customer got two" : "one customer got none"}</small></div>
            <div><span className="label">After the restart</span><b className="word">{s.crash === 0 || s.crash === ops.length ? "nothing lost" : r.redone ? "reads 3 again" : "goes on with 4"}</b><small>{r.redone ? "its place was not saved" : s.crash === 0 ? "it had not begun with 3" : "its place was saved"}</small></div>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your job</span>
            <p>You crashed it at {s.seen.length} of {ops.length + 1} points. {badPoints ? `The points were wrong at ${badPoints} of them` : "The points were right every time"}, and {badMails ? `the mails at ${badMails}.` : "so were the mails."}{!all && !badPoints && !badMails ? " Try the other points." : ""}{all && badPoints === 0 && badMails === 0 ? " There is no point left at which a crash does harm." : ""}</p>
            <p className="pg-takeaway">Save what you did and where you are in one step. What leaves your system needs a number, so that the other side can see a repeat.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "Kafka on delivery semantics", href: "https://kafka.apache.org/41/design/design/" }]} />
      <p className="pg-note">A small simulation that runs the steps from the saved values. The mail service here never forgets a number. Ask yours how long it remembers.</p>
    </PgFrame>
  );

  function bolt(i: number) {
    const seen = s.seen.includes(i), g = seen ? good(play(s.order, s.mail, i)) : null;
    const where = i === 0 ? "before the first step" : `after: ${opName(ops[i - 1], s.mail)}`;
    return <button className={"desg-bolt" + (g ? (g.points && g.mails ? " ok" : " bad") : "")} aria-pressed={s.crash === i} aria-label={`Crash ${where}${g ? (g.points && g.mails ? ", all right" : ", wrong result") : ""}`} title={`Crash ${where}`} onClick={() => crash(i)}>{g ? (g.points && g.mails ? "✓" : "✗") : "↯"}</button>;
  }
}

const CSS = `
.pg-req > .pg-choice, .pg-req > .pg-btn { justify-self: start; }
.desg-steps { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.desg-op { border: 1px solid var(--line); background: var(--surface); padding: 6px 9px; font-size: .84rem; }
.desg-bolt { width: 34px; height: 34px; border: 1px dashed var(--ink-2); background: var(--bg); color: var(--ink); font-size: 1rem; cursor: pointer; }
.desg-bolt.ok { border: 1px solid var(--good); color: var(--good); }
.desg-bolt.bad { border: 1px solid var(--pain); color: var(--pain); background: var(--pain-bg); }
.desg-bolt[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--accent); }
.desg-out { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.desg-out > div { display: grid; gap: 2px; padding: 8px 10px; border: 1px solid var(--line); border-left: 3px solid var(--line); align-content: start; }
.desg-out > .ok { border-left-color: var(--good); }
.desg-out > .bad { border-left-color: var(--pain); background: var(--pain-bg); }
.desg-out b { font-family: var(--f-code); font-size: 1.4rem; }
.desg-out b.word { font-size: .95rem; padding: 6px 0; }
@media (max-width: 640px) { .desg-out { grid-template-columns: minmax(0, 1fr); } }
`;
