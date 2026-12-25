"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHANGES, BLIPS, MEMBERS, MESSAGES, ON_SCREEN, SCREENS, SCRIPT, SIZES, byClock, clock, compare, conversation, day, init, outOfPlace, short, step, yesAnswers,
  type Audience, type Message,
} from "./model";

const n = (x: number) => x.toLocaleString("en-US");

export default function ChatPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const top = s.ran ? Math.max(s.ran.messages, s.ran.status) : 1;
  const list = conversation(s.sent, s.skew), sorted = byClock(list), wrong = outOfPlace(list);
  const all = day({ ...s, audience: "all" }), looking = day({ ...s, audience: "looking" });
  const done = s.sent === SCRIPT.length, reads = yesAnswers(sorted);

  return (
    <PgFrame title="A day of chat" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`5,000 people are connected to one company chat. Each sends ${MESSAGES} messages a day to conversations of ${MEMBERS}, and turns online or away ${CHANGES} times. Every change of status is sent to everybody. What fills the connections?`}
        options={[{ value: "messages", label: "Mostly messages" }, { value: "same", label: "About half each" }, { value: "status", label: "Nearly all status" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.ran !== null}
        answer="status"
        explain="With 5,000 people, a message goes to 11 others and a status to 4,999. That is 2.2 million deliveries of messages against 200 million of status."
      />

      <div className="pg-card">
        <span className="label">One working day</span>
        <div className="cp-row"><span>People</span>
          <PgChoice label="People in the company" value={String(s.people)} options={SIZES.map((p) => ({ value: String(p), label: n(p) }))} onChange={(v) => dispatch({ type: "people", people: Number(v) })} />
        </div>
        <div className="cp-row"><span>Send a status to</span>
          <PgChoice<Audience> label="Send a status to" value={s.audience} options={[{ value: "all", label: "Everybody" }, { value: "looking", label: "Those with the name on screen" }]} onChange={(audience) => dispatch({ type: "audience", audience })} />
        </div>
        <div className="cp-row"><span>Say away</span>
          <PgChoice label="When to say away" value={s.grace ? "30" : "0"} options={[{ value: "0", label: "At once" }, { value: "30", label: "After 30 s without a connection" }]} onChange={(v) => dispatch({ type: "grace", on: v === "30" })} />
        </div>
        {!s.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the day</PgButton></div>}
        {s.ran && (
          <div className="cp-bars" aria-live="polite">
            {([["Messages", s.ran.messages, ""], ["Status", s.ran.status, s.ran.status > 1.5 * s.ran.messages ? "bad" : ""]] as const).map(([name, v, tone]) => (
              <div key={name} className={"cp-bar " + tone}><span>{name}</span><b>{short(v)}</b><i aria-hidden="true"><em style={{ width: `${(100 * v) / top}%` }} /></i></div>
            ))}
            <p className="cp-note">Status makes {compare(s.ran)}.{s.people === 50 && s.audience === "all" ? " In a small team, sending it to everybody is fine." : ""}</p>
          </div>
        )}
      </div>

      <div className="pg-card">
        <span className="label">One conversation, a message every 10 seconds</span>
        <div className="cp-row"><span>Ana&apos;s clock</span>
          <PgChoice label="Ana's clock" value={String(s.skew)} options={[{ value: "-15", label: "15 s slow" }, { value: "0", label: "Right" }, { value: "15", label: "15 s fast" }]} onChange={(v) => dispatch({ type: "skew", skew: Number(v) })} />
        </div>
        <div className="pg-actions">
          {done ? <PgButton onClick={() => dispatch({ type: "clear" })}>Start again</PgButton>
            : <PgButton primary onClick={() => dispatch({ type: "send" })}>{SCRIPT[s.sent].by} writes</PgButton>}
        </div>
        <div className="pg-sides" aria-live="polite">
          <Phone title="Sorted by the phones' clocks" list={sorted} mark={(m) => clock(m.stamp)} moved />
          <Phone title="Sorted by the server's number" list={list} mark={(m) => `no. ${m.seq}`} />
        </div>
        {done && <p className="cp-note">{wrong === 0
          ? "Both clocks are right today, so both lists agree. Nothing tells you when they stop being right."
          : reads === SCRIPT[0].text
            ? "On the left, the yes stands under the question about payments. Ana restarts it in the middle of an export."
            : "On the left, both questions come first and then a no and a yes. Nobody can tell which answer belongs to which."}</p>}
      </div>

      {(s.ran || done) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your run</span>
          {s.ran && <p>With {n(s.people)} people, status sent to everybody makes {short(all.status)} deliveries a day. Sent to those looking, it makes {short(looking.status)}. Messages make {short(s.ran.messages)} either way.</p>}
          {done && <p>{wrong === 0 ? "With right clocks, no message was out of place." : `A clock ${Math.abs(s.skew)} seconds off put ${wrong} of ${SCRIPT.length} messages out of place. The server's numbers put none.`}</p>}
          <p className="pg-takeaway">Send a status only to those who are looking, and let one place number the messages of each conversation.</p>
        </div>
      )}
      <p className="cp-small">Assumed: {ON_SCREEN} names on each screen, and {SCREENS} changes of screen per person a day. Each of these asks once for the status of the new names and is counted. {BLIPS} of the {CHANGES} status changes are connections that drop and return within 30 seconds.</p>

      <PgSources links={[
        { title: "a channel fan-out visualiser", href: "https://shijisohail.github.io/system-design-course/days/day28.html" },
        { title: "Slack's note on presence by subscription", href: "https://docs.slack.dev/changelog/2017-10-making-rtm-presence-subscription-only" },
      ]} />
    </PgFrame>
  );
}

function Phone({ title, list, mark, moved }: { title: string; list: Message[]; mark: (m: Message) => string; moved?: boolean }) {
  return (
    <div className="pg-side">
      <span className="pg-place">{title}</span>
      {list.length === 0 && <p className="cp-note">No messages yet.</p>}
      <ol className="cp-list">
        {list.map((m, i) => (
          <li key={m.seq} className={moved && m.seq !== i + 1 ? "off" : ""}><b>{m.by}</b><small>{mark(m)}</small><span>{m.text}</span></li>
        ))}
      </ol>
    </div>
  );
}

const CSS = `
.cp-row { display: grid; gap: 4px; justify-items: start; font-size: .92rem; }
.cp-bars { display: grid; gap: 8px; }
.cp-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; }
.cp-bar b { font-variant-numeric: tabular-nums; }
.cp-bar i { grid-column: 1 / -1; display: block; height: 10px; background: var(--surface-2); }
.cp-bar em { display: block; height: 100%; min-width: 1px; background: var(--accent); transition: width .35s var(--ease); }
.cp-bar.bad em { background: var(--pain); } .cp-bar.bad b { color: var(--pain); }
.cp-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.cp-list li { border-left: 3px solid var(--line); background: var(--surface); padding: 5px 9px; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0 8px; align-items: baseline; }
.cp-list li.off { border-left-color: var(--pain); }
.cp-list small { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.cp-list span { grid-column: 1 / -1; }
.cp-note { margin: 0; font-size: .95rem; }
.cp-small { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .cp-bar em { transition: none; } }
`;
