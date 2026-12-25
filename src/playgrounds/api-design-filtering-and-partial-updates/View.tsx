"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FIELDS, KNOWS, START, STYLES, init, outcome, step, type App, type Fate, type Style, type Wish } from "./model";

const FATE: Record<Fate, string> = { same: "untouched", done: "as asked", wiped: "wiped", ignored: "ignored" };
const WISH: Record<Wish, string> = { keep: "nothing", set: "set a new number", clear: "remove the number" };

export default function PatchPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const o = outcome(s.app, s.wish, s.style);
  const all = STYLES.map((x) => ({ ...x, o: outcome(s.app, s.wish, x.id) }));
  const good = all.filter((x) => x.o.ok).length;
  return (
    <PgFrame title="An old app saves a phone number" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The old app knows only name and phone. It sends a full replace (PUT) with a new phone number. What happens to the note and the VAT number?"
        options={[{ value: "safe", label: "They stay" }, { value: "gone", label: "They are deleted" }, { value: "error", label: "The server refuses" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.sent}
        answer="gone"
        explain="A full replace means: this is the whole record. The app left out two fields because it has never heard of them, and the server took that as a wish."
      />
      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Which app</span>
          <PgChoice<App> label="Which app" value={s.app} options={[{ value: "old", label: "Old, knows 2 fields" }, { value: "new", label: "New, knows 4" }]} onChange={(value) => dispatch({ type: "app", value })} />
          <span className="label">The person wants for the phone</span>
          <PgChoice<Wish> label="Wish for the phone" value={s.wish} options={[{ value: "set", label: "new number" }, { value: "clear", label: "remove it" }, { value: "keep", label: "no change" }]} onChange={(value) => dispatch({ type: "wish", value })} />
          <span className="label">How the app sends it</span>
          <PgChoice<Style> label="How the app sends it" value={s.style} options={STYLES.map((x) => ({ value: x.id, label: x.name }))} onChange={(value) => dispatch({ type: "style", value })} />
          <pre className="adf-req">{`${o.req.line}\n\n${JSON.stringify(o.req.body, null, 2)}`}</pre>
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "send" })}>{s.sent ? "Sent" : "Send"}</PgButton></div>
        </div>
        <div className="pg-card">
          <span className="label">{s.sent ? "The record after the save" : "The record on the server"}</span>
          <dl className="adf-row" aria-live="polite">
            {FIELDS.map((f) => {
              const fate = s.sent ? o.fate[f] : "same", v = s.sent ? o.row[f] : START[f];
              return <div key={f} className={fate}>
                <dt>{f}{!KNOWS[s.app].includes(f) && <small> unknown to this app</small>}</dt>
                <dd>{fate === "wiped" && <s>{START[f]}</s>} <span>{v ?? "null"}</span>{s.sent && <em>{FATE[fate]}</em>}</dd>
              </div>;
            })}
          </dl>
          {s.sent && s.style === "loose" && s.wish === "clear" && <p className="pg-note">This server skips every null, because it cannot tell it from a field that was not sent.</p>}
          {s.sent && s.style === "mask" && s.wish === "clear" && <p className="pg-note">The mask names phone and the body has none, so the server clears it.</p>}
        </div>
      </div>
      {s.sent && (
        <div className="pg-card">
          <span className="label">The same wish, sent in all four ways</span>
          <div className="adf-table" role="group" aria-label="Result for each way of sending">
            {all.map((x) => (
              <button key={x.id} aria-pressed={x.id === s.style} className={x.o.ok ? "ok" : "bad"} onClick={() => dispatch({ type: "style", value: x.id })}>
                <b>{x.name}</b>
                <span>{x.o.ok ? "exactly as asked" : [x.o.wiped.length ? `wiped ${x.o.wiped.join(", ")}` : "", x.o.ignored.length ? `ignored the wish for ${x.o.ignored.join(", ")}` : ""].filter(Boolean).join("; ")}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {s.sent && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your save did</span>
          <p>The {s.app} app wanted to {s.wish === "keep" ? "change nothing" : WISH[s.wish]}. {o.ok ? "That is all that happened." : o.wiped.length ? `It also deleted ${o.wiped.join(" and ")}, and the server answered 200.` : "The server answered 200 and did nothing."} For this wish, {good} of the 4 ways are right.</p>
          <p className="pg-takeaway">{o.ok && s.style === "put"
            ? "The new app got away with it, because it knows every field today. After the next new field, it is an old app too."
            : o.ok ? (s.style === "loose" ? "A loose patch can set and cannot clear. Try to remove the number." : "The request named the field it meant, so the server had nothing to guess. That stays true for fields that do not exist yet.")
              : o.wiped.length ? "Not knowing a field is not a wish to delete it. The request has to say which fields it means."
                : "Not sent and null are two different wishes. A server that mixes them up can never clear a field."}</p>
        </div>
      )}
      <PgSources links={[{ title: "RFC 7396, JSON Merge Patch", href: "https://www.rfc-editor.org/rfc/rfc7396" }, { title: "AIP-134, update", href: "https://google.aip.dev/134" }]} />
    </PgFrame>
  );
}

const CSS = `
.adf-req { margin: 0; padding: 8px 10px; background: var(--surface); border: 1px solid var(--line); font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; min-height: 9.5em; }
.adf-row { margin: 0; display: grid; gap: 6px; }
.adf-row div { border-left: 3px solid var(--line); padding: 3px 8px; }
.adf-row div.done { border-left-color: var(--good); background: var(--good-bg); }
.adf-row div.wiped, .adf-row div.ignored { border-left-color: var(--pain); background: var(--pain-bg); }
.adf-row dt { font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); }
.adf-row dt small { font-size: .9em; font-style: italic; }
.adf-row dd { margin: 0; display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: baseline; font-size: .95rem; }
.adf-row em { margin-left: auto; font-style: normal; font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; letter-spacing: .06em; }
.adf-table { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.adf-table button { text-align: left; display: grid; gap: 2px; align-content: start; border: 1px solid var(--line); background: var(--surface); padding: 7px 9px; font-size: .86rem; overflow-wrap: anywhere; }
.adf-table button span { font-size: .78rem; color: var(--ink-2); }
.adf-table button.ok { border-top: 3px solid var(--good); }
.adf-table button.bad { border-top: 3px solid var(--pain); }
.adf-table button[aria-pressed="true"] { outline: 2px solid var(--accent); }
@media (max-width: 620px) { .adf-table { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;
