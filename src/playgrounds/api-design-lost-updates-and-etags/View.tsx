"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANA, benForm, init, result, step, type After, type Edits, type Program, type Rule } from "./model";

const BEN = { saved: "is saved", retype: "is gone, and he has to type it again", stuck: "is not saved, and his app says so", asked: "waits for his decision" };

export default function EtagPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), form = benForm(s.edits);
  const meets412 = s.program === "page" && s.rule !== "ignore";
  return (
    <PgFrame title="Ana saves, then Ben saves" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The API checks If-Match when a client sends it. Ana has just saved. Now last year's app saves the same ticket and sends no If-Match. What happens?"
        options={[{ value: "refused", label: "The save is refused" }, { value: "erased", label: "Ana's change is erased" }, { value: "merged", label: "Both changes are kept" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.seenLoss}
        answer="erased"
        explain="Without a tag there is nothing to compare, so the check is skipped. The careless client keeps its change, and the careful one loses hers."
      />
      <div className="ale-two">
        <div className="pg-card">
          <span className="label">Ana · already saved</span>
          <p className="ale-form"><span>owner</span><b>nobody → Ana</b><span>note</span><i>Parcel is late</i></p>
          <p className="pg-note">She read version 7. The ticket is at version 8 now.</p>
        </div>
        <div className="pg-card">
          <span className="label">Ben · read version 7 as well</span>
          <PgChoice<Edits> label="What Ben changes" value={s.edits} options={[{ value: "other", label: "changes the note" }, { value: "same", label: "changes the owner too" }]} onChange={(value) => dispatch({ type: "edits", value })} />
          <p className="ale-form"><span>owner</span>{s.edits === "same" ? <b>nobody → Ben</b> : <i>{form.owner}</i>}<span>note</span>{s.edits === "other" ? <b>late → lost</b> : <i>{form.note}</i>}</p>
          <PgChoice<Program> label="Ben's program" value={s.program} options={[{ value: "oldApp", label: "last year's app, no tag" }, { value: "page", label: "new page, sends If-Match" }]} onChange={(value) => dispatch({ type: "program", value })} />
        </div>
      </div>
      <div className="pg-card">
        <span className="label">Your rule for If-Match</span>
        <PgChoice<Rule> label="Rule for If-Match" value={s.rule} options={[{ value: "ignore", label: "ignore it" }, { value: "optional", label: "check it if it is sent" }, { value: "required", label: "require it" }]} onChange={(value) => dispatch({ type: "rule", value })} />
        <span className="label">What Ben&apos;s page does after a 412{meets412 ? "" : " (does not come to that here)"}</span>
        <PgChoice<After> label="After a 412" value={s.after} options={[{ value: "discard", label: "say \"failed\", start over" }, { value: "resend", label: "fetch the new tag and send again" }, { value: "merge", label: "merge the fields" }, { value: "show", label: "show the difference" }]} onChange={(value) => dispatch({ type: "after", value })} />
        <div className="pg-actions"><PgButton primary disabled={s.saved} onClick={() => dispatch({ type: "save" })}>{s.saved ? "Ben has saved" : "Let Ben save"}</PgButton></div>
      </div>
      {s.saved && (
        <div className="ale-two">
          <div className="pg-card">
            <span className="label">On the wire</span>
            <ol className="ale-log" aria-live="polite">{r.log.map((m, i) => <li key={i} className={m.bad ? "bad" : ""}><b>{m.from}</b> {m.text}</li>)}</ol>
          </div>
          <div className="pg-card">
            <span className="label">The ticket now · version {r.version}</span>
            <p className="ale-form" aria-live="polite">
              <span>owner</span><b className={r.ticket.owner === ANA.owner ? "" : "bad"}>{r.ticket.owner}</b>
              <span>note</span><b>{r.ticket.note}</b>
            </p>
            <p className="pg-note">Ana&apos;s change {r.anaErased ? "is gone, and nobody told her." : "is still there."} Ben&apos;s change {BEN[r.ben]}.</p>
          </div>
        </div>
      )}
      {s.saved && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your design</span>
          <p>{r.anaErased ? `Ana's work was lost with a 200 for both.${r.status === 412 ? " The server had refused once, and the client went around it." : ""}` : `Nothing was lost in silence. The first answer to Ben was ${r.status}.`}</p>
          <p className="pg-takeaway">{r.anaErased && r.status === 412
            ? "A tag says: I have seen this version. Fetching a new one without looking at the data makes that a lie."
            : r.anaErased ? "A check that a client can skip does not protect the others. Require the version on every write."
              : r.ben === "stuck" ? "An error that people see gets reported and fixed. A lost change is found weeks later, or never."
                : r.ben === "retype" ? "The data is safe and Ben is unhappy. Send the present record with the 412, and his page can do better."
                  : "The server refuses and hands over what is there now. The client merges what does not collide, and a person decides the rest."}</p>
        </div>
      )}
      <PgSources links={[{ title: "RFC 9110, If-Match", href: "https://www.rfc-editor.org/rfc/rfc9110#section-13.1.1" }, { title: "RFC 6585, status 428", href: "https://www.rfc-editor.org/rfc/rfc6585#section-3" }]} />
      <p className="pg-note">Both programs send the whole ticket, as most forms do.</p>
    </PgFrame>
  );
}

const CSS = `
.ale-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ale-form { margin: 0; display: grid; grid-template-columns: 3.6em minmax(0, 1fr); gap: 3px 8px; font-size: .95rem; }
.ale-form span { font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); align-self: center; }
.ale-form i { font-style: normal; color: var(--ink-2); }
.ale-form b { color: var(--good); }
.ale-form b.bad { color: var(--pain); }
.ale-log { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: .88rem; }
.ale-log li { border-left: 3px solid var(--line); padding-left: 8px; overflow-wrap: anywhere; }
.ale-log li.bad { border-left-color: var(--pain); }
.ale-log b { font-family: var(--f-code); font-size: .72rem; text-transform: uppercase; }
@media (max-width: 620px) { .ale-two { grid-template-columns: minmax(0, 1fr); } }
`;
