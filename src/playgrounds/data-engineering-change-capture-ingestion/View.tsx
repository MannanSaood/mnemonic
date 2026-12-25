"use client";
import { Fragment } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COPY_AT, MAX_EXTRA, compare, copyEnd, init, log, right, source, step, target, total, type Event, type Fault, type Mode, type Write } from "./model";

const FAULT: Record<Fault, string> = { twice: "twice", gone: "deleted at the source", old: "old value", missing: "missing" };
const say = (e: Event) => (e.op === "delete" ? `delete ${e.id}` : e.op === "insert" ? `insert ${e.id} €${e.euros}` : `change ${e.id} to €${e.euros}${e.silent ? " (by hand)" : ""}`);

export default function ChangeCapture() {
  const { state: s, dispatch } = useModel(step, init);
  const events = log(s), end = copyEnd(s), rows = compare(s), ran = s.mode === "poll" || s.from !== null, ok = right(s);
  const bad = rows.filter((r) => r.fault);
  return (
    <PgFrame title="Copy a table while it changes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You copy a table while people use it, and then you follow its log of changes. From where in the log do you read, so that nothing is lost and nothing is repeated?"
        options={[{ value: "end", label: "From where the copy ended" }, { value: "start", label: "From where the copy began" }, { value: "zero", label: "From the oldest entry" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.from !== null} answer="start"
        explain="The copy shows the table as it was when it began. Whatever happened during the copying is in the log and not in the copy." />

      <div className="decc-main">
        <div className="pg-req">
          <span className="label">The log of the live database. Choose where to begin</span>
          <ol className="decc-log">
            {Array.from({ length: events.length + 1 }, (_, i) => (
              <Fragment key={i}>
                <li>
                  <button className={"decc-gap" + (s.mode === "log" && s.from === i ? " on" : "")} aria-pressed={s.mode === "log" && s.from === i} onClick={() => dispatch({ type: "from", position: i })}>
                    {s.mode === "log" && s.from === i ? "▶ reading from here" : "start here"}{i === COPY_AT ? " · the copy begins" : i === end ? " · the copy is done" : ""}
                  </button>
                </li>
                {i < events.length && <li className={"decc-ev " + events[i].phase + (s.mode === "log" && s.from !== null && i >= s.from ? " used" : "")}><code>{i + 1}</code><span>{say(events[i])}</span></li>}
              </Fragment>
            ))}
          </ol>
          <span className="label">Do something while the copy runs</span>
          <div className="pg-actions">
            <PgButton disabled={s.extra.length >= MAX_EXTRA} onClick={() => dispatch({ type: "do", op: "insert" })}>Insert</PgButton>
            <PgButton disabled={s.extra.length >= MAX_EXTRA} onClick={() => dispatch({ type: "do", op: "change" })}>Change</PgButton>
            <PgButton disabled={s.extra.length >= MAX_EXTRA} onClick={() => dispatch({ type: "do", op: "delete" })}>Delete</PgButton>
          </div>
        </div>

        <div className="pg-req">
          <PgChoice<Mode> label="How to follow the table" value={s.mode} options={[{ value: "log", label: "Follow the log" }, { value: "poll", label: "Ask for updated_at > last time" }]} onChange={(value) => dispatch({ type: "mode", value })} />
          {s.mode === "log" && <>
            <PgChoice<Write> label="How events are written" value={s.write} options={[{ value: "key", label: "write by key" }, { value: "insert", label: "insert as they come" }]} onChange={(value) => dispatch({ type: "write", value })} />
            <PgChoice label="Failure" value={s.again ? "yes" : "no"} options={[{ value: "no", label: "no failure" }, { value: "yes", label: "reader restarts, gets it all again" }]} onChange={(v) => dispatch({ type: "again", on: v === "yes" })} />
          </>}
          <div className="decc-two" aria-live="polite">
            <div><span className="label">Source · €{total(source(s))}</span><ul>{source(s).map((r) => <li key={r.id}><code>{r.id}</code><code>€{r.euros}</code></li>)}</ul></div>
            <div><span className="label">{ran ? "Your copy" : "The bare copy"} · €{total(target(s))}</span><ul>{rows.map((r, i) => <li key={r.id + i} className={r.fault ? "bad" : ""}><code>{r.id}</code><code>{r.fault === "missing" ? "–" : `€${r.euros}`}</code>{r.fault && <small>{FAULT[r.fault]}</small>}</li>)}</ul></div>
          </div>
          {ran && <p className={"decc-verdict " + (ok ? "ok" : "bad")}>{ok ? "The copy equals the source." : `${bad.length} ${bad.length === 1 ? "row is" : "rows are"} wrong.`}</p>}
        </div>
      </div>

      {ran && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What happened</span>
          <p>{s.mode === "poll"
            ? `Asking for changed rows found ${events.slice(COPY_AT).filter((e) => e.op !== "delete" && !e.silent).length} changes. It cannot see a deleted row, because there is no row left to ask for, and it missed the change that somebody made by hand without setting the time.`
            : s.from! > COPY_AT ? `You began ${s.from! - COPY_AT} ${s.from! - COPY_AT === 1 ? "event" : "events"} after the point that the copy shows. ${s.from! - COPY_AT === 1 ? "It is" : "They are"} neither in the copy nor in what you read.`
              : s.write === "insert" && !ok ? "Some inserts were applied to a copy that already had them. The log told you the truth, and the writing repeated it."
                : s.from! < COPY_AT || s.again ? "You read some events twice. Because each one sets a row by its key, the second time changed nothing." : "Everything the copy shows is before this point, and everything else is after it. No gap and no overlap."}</p>
          <p className="pg-takeaway">Note the position in the log, copy the table as of that position, then read on from there. If you are unsure, begin earlier and write by key.</p>
        </div>
      )}
      <PgSources links={[{ title: "Debezium's PostgreSQL connector", href: "https://debezium.io/documentation/reference/stable/connectors/postgresql.html" }, { title: "PostgreSQL on logical decoding", href: "https://www.postgresql.org/docs/current/logicaldecoding-explanation.html" }]} />
      <p className="pg-note">A small simulation of a database log. Only the order of the events matters here.</p>
    </PgFrame>
  );
}

const CSS = `
.decc-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 12px; }
.decc-main .pg-req { align-content: start; }
.decc-main .pg-choice { justify-self: start; }
.decc-log { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 2px; }
.decc-gap { width: 100%; border: 0; border-top: 1px dashed var(--line); background: transparent; color: var(--ink-2); font-family: var(--f-code); font-size: .7rem; text-align: left; padding: 3px 4px; }
.decc-gap.on { border-top: 2px solid var(--accent); color: var(--accent); font-weight: 600; }
.decc-ev { display: flex; gap: 8px; align-items: baseline; padding: 2px 8px; background: var(--surface); border-left: 3px solid var(--line); font-size: .84rem; }
.decc-ev.during { border-left-color: var(--ink-2); }
.decc-ev.used { border-left-color: var(--accent); }
.decc-ev code { background: none; padding: 0; font-size: .7rem; color: var(--ink-2); }
.decc-two { display: grid; grid-template-columns: minmax(0, .8fr) minmax(0, 1.2fr); gap: 10px; }
.decc-two > div { display: grid; gap: 4px; align-content: start; }
.decc-two ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.decc-two li { display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: baseline; padding: 2px 6px; background: var(--surface); border-left: 3px solid var(--line); }
.decc-two li code { background: none; padding: 0; font-size: .76rem; }
.decc-two li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.decc-two small { color: var(--pain); }
.decc-verdict { padding: 4px 8px; border: 1px solid var(--line); }
.decc-verdict.ok { border-color: var(--good); color: var(--good); }
.decc-verdict.bad { border-color: var(--pain); color: var(--pain); }
@media (max-width: 760px) { .decc-main { grid-template-columns: minmax(0, 1fr); } }
`;
