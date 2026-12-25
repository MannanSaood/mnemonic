"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KINDS, MOVES, can, init, result, step, type Move } from "./model";

const DID: Record<Move, string> = { mail: "Mail sent", headers: "Headers added", count: "Calls counted by client", brownout: "v1 failed for 10 minutes", write: "Personal letters", off: "v1 switched off" };

export default function RetiringPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), left = new Set(s.left), mailed = s.log.some((x) => x.move === "mail");
  return (
    <PgFrame title="Forty clients and an end date" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Forty customers call v1. You mail all of them that it ends in six months. How many move because of the mail?"
        options={[{ value: "12", label: "12" }, { value: "28", label: "28" }, { value: "40", label: "40" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={mailed}
        answer="12"
        explain="In this example it is 12. The mail reached the address of whoever signed up, and in most companies that is not the person who looks after the program."
      />
      <div className="pg-card">
        <span className="label">Clients · {s.counted ? "you know them by name" : "you see only a total"}</span>
        <div className="avr-grid" role="img" aria-label={`${r.moved} clients have moved, ${s.left.length} still call v1`}>
          {KINDS.map((_, i) => <i key={i} className={left.has(i) ? (s.off ? "broken" : "v1") : "moved"}>{s.counted || s.off ? i + 1 : ""}</i>)}
        </div>
        <p className="avr-key"><span><i className="v1" />calls v1: {s.off ? 0 : s.left.length}</span><span><i className="moved" />has moved: {r.moved}</span>{s.off && <span><i className="broken" />broken: {r.broken}</span>}</p>
      </div>
      <div className="pg-card">
        <span className="label">What do you do in month {r.months + 1}?</span>
        <div className="avr-acts">
          {MOVES.map((m) => <PgButton key={m.id} disabled={!can(s, m.id)} title={m.id === "write" && !s.counted ? "You do not know who they are. Count the calls first." : undefined} onClick={() => dispatch({ type: "do", move: m.id })}>{m.label}</PgButton>)}
          <PgButton primary disabled={!can(s, "off")} onClick={() => dispatch({ type: "do", move: "off" })}>Switch v1 off</PgButton>
        </div>
        {!s.counted && !s.off && <p className="pg-note">Writing to those who are left needs their names.</p>}
        {s.log.length > 0 && (
          <ol className="avr-log" aria-live="polite">
            {s.log.map((x, i) => <li key={i}><b>{x.move === "off" ? "End" : `Month ${i + 1}`}</b> {DID[x.move]}. {x.move === "count" ? "Nobody moved, and now you have a list." : x.move === "off" ? (r.broken ? `${r.broken} clients broke.` : "Nobody noticed.") : x.moved ? `${x.moved} moved.` : "Nobody new moved."}{x.angry ? ` ${x.angry} clients saw errors that nobody had told them about.` : ""}</li>)}
          </ol>
        )}
      </div>
      {s.log.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your plan</span>
          <p>{r.moved} of 40 clients moved in {r.months} {r.months === 1 ? "month" : "months"}, and keeping v1 alive cost {r.work} days of work.{s.off ? r.broken ? ` ${r.broken} clients broke on the last day.` : " Nobody broke on the last day." : ""}</p>
          <p className="pg-takeaway">{!s.off
            ? s.counted ? "You have names. A list of clients gets shorter, a feeling does not." : "You know how many are left. You do not know who, and one of them may be your largest customer."
            : r.broken === 0 ? "Every way reached a different group. The count told you when you were done."
              : !s.counted ? "You pulled the plug without knowing who was still there. Count the calls by client before you set the date."
                : "You knew who was left and stopped anyway. Sometimes that is right. Now it is at least a decision."}</p>
        </div>
      )}
      <PgSources links={[{ title: "RFC 8594, the Sunset header", href: "https://www.rfc-editor.org/rfc/rfc8594" }, { title: "RFC 9745, the Deprecation header", href: "https://www.rfc-editor.org/rfc/rfc9745" }, { title: "APIs as infrastructure", href: "https://stripe.com/blog/api-versioning" }]} />
      <p className="pg-note">A small simulation with invented numbers. The groups are real: people who read mail, tools that watch headers, programs that are noticed only when they fail, and those that need a phone call.</p>
    </PgFrame>
  );
}

const CSS = `
.avr-grid { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; }
.avr-grid i { height: 24px; display: grid; place-items: center; font: normal 600 .68rem var(--f-code); }
.avr-grid i, .avr-key i { border: 1px solid var(--line); transition: background-color .3s; }
.avr-grid .v1, .avr-key .v1 { background: var(--surface-2); }
.avr-grid .moved, .avr-key .moved { background: var(--good-bg); border-color: var(--good); color: var(--good); }
.avr-grid .broken, .avr-key .broken { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
.avr-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .82rem; color: var(--ink-2); }
.avr-key span { display: inline-flex; align-items: center; gap: 6px; }
.avr-key i { width: 12px; height: 12px; }
.avr-acts { display: flex; flex-wrap: wrap; gap: 6px; }
.avr-log { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .88rem; }
.avr-log b { font-family: var(--f-code); font-size: .74rem; }
@media (prefers-reduced-motion: reduce) { .avr-grid i { transition: none; } }
`;
