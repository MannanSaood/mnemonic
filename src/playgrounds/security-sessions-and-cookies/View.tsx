"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  DESIGN_NAME, FLAG_NAME, LIVES, ROUTES, SESSION_LIFE, check, clock, goals, init, lookupsPerRequest, remaining, span, step,
  type Cred, type Design, type Flag, type State,
} from "./model";

const FLAGS: Flag[] = ["httpOnly", "secure", "sameSite", "rotate"];
const credName = (d: Design, c: Cred) => `${d === "session" ? "id" : "token"}-${String(c.id).padStart(2, "0")}`;

function ServerMemory({ s }: { s: State }) {
  if (s.design === "session") return (
    <>
      <p className="ssc-small">Session table</p>
      {s.live.length ? <ul className="ssc-rows">{s.live.map((i) => <li key={i}>id-{String(i).padStart(2, "0")} → ana</li>)}</ul> : <p className="muted ssc-small">empty</p>}
    </>
  );
  return (
    <>
      <p className="ssc-small">Stores no logins. Checks the signature and the expiry time.</p>
      {s.design === "denylist" && <p className="ssc-small">Deny list: {s.denied.length ? s.denied.map((i) => `token-${String(i).padStart(2, "0")}`).join(", ") : "empty"}</p>}
    </>
  );
}

function Result({ s }: { s: State }) {
  const uses = s.log.filter((e) => e.kind === "use");
  const ghosts = uses.filter((e) => e.ok && e.afterLogout !== null);
  const longest = ghosts.reduce((m, e) => Math.max(m, e.afterLogout!), 0);
  const tries = s.log.filter((e) => e.route);
  const blocked = tries.filter((e) => !e.ok);
  const lines = [`You used a copied credential ${uses.length} ${uses.length === 1 ? "time" : "times"}, and the portal believed you ${uses.filter((e) => e.ok).length} of them.`];
  if (ghosts.length) lines.push(`${ghosts.length} of those came after ana had logged out${longest ? `, up to ${span(longest)} later` : ""}, because a signed token stays valid until it expires.`);
  if (uses.some((e) => !e.ok && e.design === "session" && e.afterLogout !== null)) lines.push("With a server session, her logout ended your copy at once.");
  if (blocked.length) lines.push(`Of your ${tries.length} attempts to get or borrow her cookie, ${blocked.length} failed.`);
  lines.push("A cookie flag closes one way in. Ending a copy that already got out takes something the server can delete.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "loggedout" | "expiry" | "browser";

export default function SessionPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s);
  const left = remaining(s);
  const copyOk = s.copy ? check(s, s.copy).ok : false;
  const reset = () => { setGuess(null); dispatch({ type: "reset" }); };

  return (
    <PgFrame title="Be ana after she logs out" onReset={reset}>
      <PgPredict<G>
        question="The portal signs ana a token that is valid for 60 minutes. You copy it at 10:00. She presses Log out at 10:10. At 10:20 you send your copy. What happens?"
        options={[
          { value: "loggedout", label: "Refused: she logged out" },
          { value: "expiry", label: "Accepted: it works until 11:00" },
          { value: "browser", label: "Refused: it came from another browser" },
        ]}
        value={guess} onChange={setGuess} revealed={g.ghost} answer="expiry"
        explain="Logout removed the cookie from her browser. Your copy still has a valid signature and time left, and the server keeps no record that could say otherwise. Switch to a server session and do the same again."
      />

      <div className="ssc-controls">
        <div><span className="label">How the server remembers a login</span>
          <PgChoice<Design> label="How the server remembers a login" value={s.design} onChange={(value) => dispatch({ type: "design", value })}
            options={(["token", "session", "denylist"] as Design[]).map((d) => ({ value: d, label: DESIGN_NAME[d] }))} />
        </div>
        {s.design !== "session" && (
          <div><span className="label">Token valid for</span>
            <PgChoice<string> label="Token lifetime" value={String(s.life)} onChange={(v) => dispatch({ type: "life", value: Number(v) })}
              options={LIVES.map((m) => ({ value: String(m), label: span(m) }))} />
          </div>
        )}
        <div><span className="label">Cookie flags and login</span>
          <div className="pg-actions">
            {FLAGS.map((f) => (
              <button key={f} className="pg-btn ssc-flag" aria-pressed={s.flags[f]} onClick={() => dispatch({ type: "flag", flag: f })}>{s.flags[f] ? "✓ " : ""}{FLAG_NAME[f]}</button>
            ))}
          </div>
        </div>
        <p className="muted ssc-small">Changing a setting starts the story again at 10:00, with ana freshly logged in.</p>
      </div>

      <div className="ssc-stage">
        <section className="ssc-box" aria-label="Ana's browser">
          <span className="label">Ana&apos;s browser · {clock(s.now)}</span>
          <p className="ssc-cred">{s.browser ? credName(s.design, s.browser) : "no cookie"}</p>
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "logout" })} disabled={!s.browser}>Log out</PgButton>
            <PgButton onClick={() => dispatch({ type: "relogin" })}>Start again</PgButton>
          </div>
        </section>
        <section className="ssc-box" aria-label="Portal server">
          <span className="label">Portal server</span>
          <ServerMemory s={s} />
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "wait", minutes: 10 })}>+10 min</PgButton>
            <PgButton onClick={() => dispatch({ type: "wait", minutes: 60 })}>+1 h</PgButton>
          </div>
        </section>
        <section className={"ssc-box you" + (copyOk ? " hot" : "")} aria-label="You, the thief">
          <span className="label">You, the thief</span>
          <p className="ssc-cred">{s.copy ? credName(s.design, s.copy) : "nothing yet"}</p>
          <PgButton primary onClick={() => dispatch({ type: "use" })} disabled={!s.copy}>Open ana&apos;s invoices</PgButton>
        </section>
      </div>

      <div>
        <span className="label">Ways to get at her session</span>
        <div className="ssc-routes">
          {ROUTES.map((r) => (
            <div key={r.id} className="ssc-route">
              <PgButton onClick={() => dispatch({ type: "take", route: r.id })}>{r.title}</PgButton>
              <span className="muted ssc-small">{r.how}</span>
            </div>
          ))}
        </div>
      </div>

      <dl className="pg-stats ssc-stats">
        <div className={left ? "bad" : ""}><dt>Your copy still works for</dt><dd>{left ? span(left) : s.copy ? "it is dead" : "no copy"}</dd></div>
        <div><dt>Ana</dt><dd>{s.browser ? "logged in" : `logged out ${clock(s.logoutAt ?? s.now)}`}</dd></div>
        <div><dt>Server lookups per request</dt><dd>{lookupsPerRequest(s.design)}</dd></div>
      </dl>

      <div className="pg-log" aria-live="polite">
        {s.log.length === 0 && <p className="pg-empty">Take her cookie, log her out, then open her invoices.</p>}
        {[...s.log].reverse().map((e, i) => (
          <div key={e.n} className={"pg-entry" + (e.who === "you" && e.ok ? " fail" : "") + (i === 0 && !reduced ? " fresh" : "")}>
            <div className="pg-path"><span>{clock(e.at)}</span><span>{e.who}</span><span>{e.kind === "logout" ? "log out" : e.kind === "use" ? "use the copy" : ROUTES.find((r) => r.id === e.route)?.title}</span></div>
            <p>{e.text}</p>
          </div>
        ))}
      </div>

      {s.log.some((e) => e.kind === "use") && (
        <div className="pg-result"><span className="label">What your theft shows</span><Result s={s} /></div>
      )}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="ssc-goals">
          <li className={g.ghost ? "done" : ""}>{g.ghost ? "✓" : "○"} Read ana&apos;s invoices after she has logged out.</li>
          <li className={g.killed ? "done" : ""}>{g.killed ? "✓" : "○"} Find the design where her logout ends your copy.</li>
          <li className={g.stopped ? "done" : ""}>{g.stopped ? "✓" : "○"} With server sessions, block the script, the wifi and the planted id.</li>
          <li className={g.ride ? "done" : ""}>{g.ride ? "✓" : "○"} Get past all three cookie flags without the cookie.</li>
        </ul>
      </div>

      <p className="muted ssc-small">Everything is simulated. Server sessions here last {span(SESSION_LIFE)} at most.</p>

      <PgSources links={[
        { title: "MDN's session management guide", href: "https://developer.mozilla.org/en-US/docs/Web/Security/Authentication/Session_management" },
        { title: "OWASP's Session Management Cheat Sheet", href: "https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html" },
      ]} />

      <style>{`
        .ssc-controls { display: grid; gap: 10px; }
        .ssc-controls > div { display: grid; gap: 4px; justify-items: start; }
        .ssc-flag[aria-pressed="true"] { border-color: var(--good); color: var(--good); background: var(--good-bg); }
        .ssc-small { font-size: .78rem; margin: 0; }
        .ssc-stage { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
        .ssc-box { border: 1px solid var(--line); background: var(--bg); padding: 10px; display: grid; gap: 8px; align-content: space-between; min-width: 0; }
        .ssc-box.hot { border-color: var(--pain); background: var(--pain-bg); }
        .ssc-cred { margin: 0; font-family: var(--f-code); font-size: 1rem; }
        .ssc-rows { list-style: none; margin: 0; padding: 0; font-family: var(--f-code); font-size: .85rem; }
        .ssc-routes { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px; margin-top: 4px; }
        .ssc-route { border: 1px solid var(--line); padding: 8px; display: grid; gap: 4px; justify-items: start; align-content: start; }
        .ssc-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .ssc-goals { list-style: none; padding-left: 0 !important; }
        .ssc-goals li.done { color: var(--good); }
        @media (max-width: 640px) { .ssc-stage, .ssc-stats { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
    </PgFrame>
  );
}
