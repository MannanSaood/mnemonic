"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LIFE, SCOPES, init, result, step, type Way } from "./model";

export default function OauthPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  return (
    <PgFrame title="Lend a right, then lose it" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The app has a token with only invoices:read, valid for one hour. The API checks the token and the scope, and nothing else. What can a thief read with it?"
        options={[{ value: "one", label: "This shop's invoices" }, { value: "all", label: "The invoices of all shops" }, { value: "none", label: "Nothing, tokens cannot be copied" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.sawOthers}
        answer="all"
        explain="The scope says invoices. It does not say whose. If the server does not ask, the thief tries one id after the other."
      />
      <div className="pg-grid">
        <div className="pg-card aok-set">
          <span className="label">What does the shop give to the app?</span>
          <PgChoice<Way> label="Credential" value={s.way} options={[{ value: "password", label: "its password" }, { value: "key", label: "its API key" }, { value: "token", label: "an OAuth token" }]} onChange={(value) => dispatch({ type: "way", value })} />
          <fieldset disabled={s.way !== "token"} className={s.way === "token" ? "" : "off"}>
            <legend className="label">Scopes of the token</legend>
            {SCOPES.map((x) => <label key={x.id}><input type="checkbox" checked={s.scopes.includes(x.id)} onChange={() => dispatch({ type: "scope", value: x.id })} /> <code>{x.id}</code></label>)}
            <span className="label">Valid for</span>
            <PgChoice<string> label="Life of the token" value={String(s.hours)} options={LIFE.map((h) => ({ value: String(h), label: h === 0 ? "for ever" : h === 1 ? "1 hour" : "24 hours" }))} onChange={(v) => dispatch({ type: "hours", value: Number(v) })} />
          </fieldset>
          <span className="label">On your server</span>
          <label><input type="checkbox" checked={s.record} onChange={() => dispatch({ type: "record" })} /> check for each record whose it is</label>
        </div>
        <div className="pg-card">
          <span className="label">What the customer sees</span>
          <p className="aok-page">{r.sees}</p>
          <p className={"pg-note" + (r.works ? "" : " aok-no")}>{r.works ? "The app can do its work. It reads the invoices." : "The app cannot do its work. It may not read invoices."}</p>
          {!s.stolen && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "steal" })}>Steal it from the app&apos;s server</PgButton></div>}
          {s.stolen && (
            <div aria-live="polite">
              <span className="label">What the thief can do, {r.until}</span>
              <ul className="aok-can">{r.can.map((c) => <li key={c.id} className={c.ok ? "bad" : ""}><b>{c.ok ? "Yes" : "No"}</b><span>{c.label}<small>{c.why}</small></span></li>)}</ul>
            </div>
          )}
        </div>
      </div>
      {s.stolen && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your damage</span>
          <p>{r.count} of 5 deeds are possible, {r.until}. To stop it: {r.stop}</p>
          <p className="pg-takeaway">{!r.works ? "Safe and useless. The app needs invoices:read for the one thing it is there for."
            : s.way !== "token" ? "The app needed one right and got all of them. That is what a shared key or password means."
              : r.can[1].ok ? "The scope kept the thief away from refunds and orders. It did not keep them away from other shops. That is the job of a check for each record."
                : r.count === 1 && s.hours ? "One shop, one kind of data, a short time. This is the least you can lend and still have a useful app."
                  : "Each extra scope is an extra line in this list. Each extra hour makes it longer."}</p>
        </div>
      )}
      <PgSources links={[{ title: "RFC 9700, security for OAuth 2.0", href: "https://www.rfc-editor.org/rfc/rfc9700" }, { title: "the OWASP API security list", href: "https://owasp.org/API-Security/editions/2023/en/0x11-t10/" }]} />
      <p className="pg-note">A small simulation. No real credential is made. The API key here has no scopes of its own, as many first versions have none.</p>
    </PgFrame>
  );
}

const CSS = `
.aok-set { justify-items: start; }
.aok-set fieldset { border: 0; margin: 0; padding: 0; display: grid; gap: 6px; justify-items: start; }
.aok-set fieldset.off { opacity: .4; }
.aok-set label { display: inline-flex; align-items: center; gap: 6px; font-size: .92rem; }
.aok-set input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; flex: none; }
.aok-page { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 12px 14px; font-weight: 600; }
.aok-no { color: var(--pain); }
.aok-can { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 4px; }
.aok-can li { display: grid; grid-template-columns: 2.6em minmax(0, 1fr); gap: 8px; border-left: 3px solid var(--good); background: var(--surface); padding: 4px 8px; font-size: .9rem; }
.aok-can li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.aok-can small { display: block; color: var(--ink-2); font-size: .8rem; }
`;
