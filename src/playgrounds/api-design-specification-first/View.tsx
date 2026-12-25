"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FIELDS, clientType, init, mock, reply, result, step, type Sends } from "./model";

export default function SpecificationPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  return (
    <PgFrame title="Change the file, change the server" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The app's types are made from the file. The server team changes created_at to createdAt, in the code only. What does the customer see?"
        options={[{ value: "build", label: "Nothing, the app no longer compiles" }, { value: "date", label: "The right date" }, { value: "invalid", label: "Invalid Date" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.touched}
        answer="invalid"
        explain="The file still says created_at, so the type says it too, and the app compiles. The value is not there when the reply arrives."
      />
      {!s.touched && <p className="pg-note">To see it, set created_at in the server to createdAt.</p>}
      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>The file</h4><span className="pg-status done">openapi.yaml</span></header>
          {FIELDS.map((f) => {
            const x = s.spec[f.id];
            return (
              <div key={f.id} className="asf-field">
                <label><input type="checkbox" checked={x.listed} onChange={() => dispatch({ type: "listed", field: f.id })} /> <code>{f.id}</code></label>
                <label className={x.listed ? "" : "off"}><input type="checkbox" checked={x.nullable} disabled={!x.listed} onChange={() => dispatch({ type: "nullable", field: f.id })} /> may be null</label>
              </div>
            );
          })}
          <span className="label">Type in the app, generated</span>
          <pre className="asf-code">{clientType(s)}</pre>
          <span className="label">Stand-in server, generated</span>
          <pre className="asf-code">{mock(s)}</pre>
        </div>
        <div className="pg-side">
          <header><h4>The server</h4><span className="pg-status done">returns api</span></header>
          {FIELDS.map((f) => (
            <label key={f.id} className="asf-field"><code>{f.id}</code>
              <select value={s.server[f.id]} onChange={(e) => dispatch({ type: "sends", field: f.id, value: e.target.value as Sends })}>
                <option value="value">sends a value</option>
                <option value="null">sends null</option>
                <option value="other">calls it {f.other}</option>
                <option value="nothing">does not send it</option>
              </select>
            </label>
          ))}
          <span className="label">Real reply</span>
          <pre className="asf-code">{reply(s)}</pre>
          <label className="asf-check"><input type="checkbox" checked={s.check} onChange={() => dispatch({ type: "check" })} /> The build compares a real reply with the file</label>
        </div>
      </div>
      <div className="pg-card" aria-live="polite">
        <span className="label">{r.stopped ? "The build of the server" : "What the customer sees"}</span>
        {r.stopped ? (
          <div className="pg-entry fail"><p><b>Build stopped.</b> The reply does not fit the file:</p><ul className="asf-list">{r.wrong.map((w) => <li key={w.text}>{w.text}</li>)}</ul></div>
        ) : (
          <ul className="asf-screen">{r.seen.map((x) => <li key={x.field} className={x.ok ? "" : "bad"}>{x.text}</li>)}</ul>
        )}
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your contract</span>
        <p>The file and the server differ in {r.wrong.length} {r.wrong.length === 1 ? "place" : "places"}. {r.stopped ? "The build found it, and no customer did." : r.broken ? `The app compiles, and ${r.broken} of ${r.seen.length} lines on the screen ${r.broken === 1 ? "is" : "are"} wrong.` : r.wrong.length ? "Nothing on the screen is wrong today. Somebody will start to use the field that is not in the file." : "The screen is right."}</p>
        <p className="pg-takeaway">{r.stopped
          ? "Now somebody has to choose: change the server back, or change the file and tell the app team. Either is fine. Not knowing was the problem."
          : r.broken ? "Types, docs and the stand-in are all made from the file, so all of them are wrong together. Only a check of a real reply can tell."
            : s.spec.refund_cents.nullable ? "The type now says number | null. The compiler of the app asks what to show without an amount, before the first null arrives."
              : "Everything agrees. Change one side alone and see who notices."}</p>
      </div>
      <PgSources links={[{ title: "the OpenAPI Specification", href: "https://spec.openapis.org/oas/latest.html" }]} />
      <p className="pg-note">A small simulation. The types and the stand-in are made from your boxes by a few lines of code, in the way real generators do it.</p>
    </PgFrame>
  );
}

const CSS = `
.asf-field { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 10px; min-height: 30px; font-size: .86rem; }
.asf-field label, .asf-check { display: inline-flex; align-items: center; gap: 6px; }
.asf-field label.off { opacity: .45; }
.asf-field input, .asf-check input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; flex: none; }
.asf-field select { font: inherit; background: var(--surface); color: var(--ink); border: 1px solid var(--line); padding: 3px 6px; max-width: 100%; }
.asf-code { margin: 0; padding: 8px 10px; background: var(--surface); border: 1px solid var(--line); font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.asf-check { font-size: .92rem; font-weight: 600; }
.asf-list { margin: 0; padding-left: 1.2em; font-size: .92rem; }
.asf-screen { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.asf-screen li { border: 1px solid var(--line); background: var(--surface); padding: 5px 10px; font-size: .92rem; }
.asf-screen li.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 600; }
`;
