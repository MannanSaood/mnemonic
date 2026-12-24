"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  blockedEndpoints, endpoint, found, goals, init, live, openEndpoints, step, unpatched,
  type Endpoint, type Fix, type Id, type NewRule, type Send, type State,
} from "./model";

const FIX_NOTE: Record<Fix, string> = {
  none: "The app as it is. The page shows Nia only her own expenses and hides the Approve button from her.",
  random: "Expense numbers become long random ids. The handlers stay as they are.",
  each: "Somebody adds the missing check to each handler you caught.",
  gate: "Every route passes one gate, which loads the expense and applies the route's rule. A route without a rule is refused.",
};
const address = (e: Endpoint, id: Id, fix: Fix) => `/expenses/${fix === "random" ? (id === 311 ? "x7Qv…" : "k2Rd…") : id}${e.tail}`;
const times = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function Result({ s }: { s: State }) {
  const leaks = s.sends.filter((x) => x.allowed && !x.should), f = found(s);
  const later = f.filter((e) => e.later).length, open = openEndpoints(s).length, blocked = blockedEndpoints(s).length;
  const lines = [`You sent ${times(s.sends.length, "request")} as Nia. ${leaks.length} did something she may not do, through ${times(f.length, "endpoint")}.`];
  if (later) lines.push(`${later} of those ${later === 1 ? "was" : "were"} written after the audit.`);
  lines.push(`With this fix, ${open} of ${live(s).length} endpoints are still open${blocked ? `, and ${blocked} refuse their own user until someone writes a rule` : ""}.`);
  lines.push("Signing in says who you are. Ask on the server, for every record, whether this user may do this, and make a forgotten answer mean no.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "each" | "random" | "gate" | "hide";

export default function BrokenAccessPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s), eps = live(s), open = openEndpoints(s), blocked = blockedEndpoints(s), missed = unpatched(s);
  const reset = () => { setGuess(null); dispatch({ type: "reset" }); };
  const lastFor = (e: Endpoint): Send | undefined => [...s.sends].reverse().find((x) => x.endpoint === e.id && x.id === s.id && x.fix === s.fix);
  const recent = s.sends.slice(-6).reverse();

  return (
    <PgFrame title="Audit your own app" onReset={reset}>
      <PgPredict<G>
        question="Some endpoints of your expenses app never ask whose expense it is. You fix that. Next month the team adds three more endpoints. Which fix covers those too?"
        options={[
          { value: "hide", label: "Hide the buttons" },
          { value: "random", label: "Unguessable ids" },
          { value: "each", label: "Add the check to each handler" },
          { value: "gate", label: "One gate that refuses routes without a rule" },
        ]}
        value={guess} onChange={setGuess} revealed={s.shipped} answer="gate"
        explain="Two of the three new handlers were written without the check, and nobody noticed, because every page worked. Behind the gate the same slip shows up as a page that refuses everybody, on the first day."
      />

      <div className="sba-block">
        <span className="label">You are signed in as Nia, an employee. Change the id in the address</span>
        <PgChoice label="Which expense" value={String(s.id)} onChange={(v) => dispatch({ type: "id", id: Number(v) as Id })}
          options={[{ value: "311", label: "311, yours" }, { value: "312", label: "312, Omar's" }]} />
        <ul className="sba-list">
          {eps.map((e) => {
            const r = lastFor(e), bad = r && r.allowed !== r.should;
            const pending = s.fix === "gate" && e.later && !s.rules[e.id];
            return (
              <li key={e.id} className={bad ? "bad" : ""}>
                <span className="sba-addr"><b>{e.method}</b> {address(e, s.id, s.fix)}{e.later && <i> new</i>}</span>
                <span className="sba-status" aria-live="polite">{r ? (r.allowed ? `200, ${e.gives}` : pending ? "403, no rule" : "404") : "not sent yet"}{bad ? (r!.allowed ? ". Not allowed to her" : ". Hers, and refused") : ""}</span>
                <PgButton onClick={() => dispatch({ type: "send", endpoint: e.id })}>Send</PgButton>
                {pending && (
                  <span className="sba-rule">
                    <span className="muted sba-small">Rule:</span>
                    {(["owner", "signedin"] as NewRule[]).map((rule) => (
                      <PgButton key={rule} onClick={() => dispatch({ type: "rule", endpoint: e.id, rule })}>{rule === "owner" ? "Owner or approver" : "Anyone signed in"}</PgButton>
                    ))}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "sweep" })} disabled={!g.other && !g.self} title={!g.other && !g.self ? "Find one open endpoint by hand first" : undefined}>Send all of them, with both ids</PgButton>
          <PgButton onClick={() => dispatch({ type: "ship" })} disabled={s.shipped}>{s.shipped ? "✓ Next month shipped" : "Ship next month's three endpoints"}</PgButton>
        </div>
      </div>

      <div className="sba-block">
        <span className="label">Your fix</span>
        <PgChoice<Fix> label="Fix" value={s.fix} onChange={(fix) => dispatch(fix === "each" ? { type: "patch" } : { type: "fix", fix })}
          options={[
            { value: "none", label: "Hidden buttons only" },
            { value: "random", label: "Random ids" },
            { value: "each", label: "Patch what I found" },
            { value: "gate", label: "One gate" },
          ]} />
        <p className="muted sba-small">{FIX_NOTE[s.fix]}{s.fix === "each" ? ` Patched: ${s.patched.length ? s.patched.map((id) => endpoint(id).method + " " + (endpoint(id).tail || "/{id}")).join(", ") : "none, because you have not caught any yet"}.` : ""}</p>
        {s.fix === "each" && missed.length > 0 && <PgButton primary onClick={() => dispatch({ type: "patch" })}>Patch the {missed.length} you found since</PgButton>}
        {s.fix === "random" && <PgButton onClick={() => dispatch({ type: "paste" })} disabled={s.pasted}>{s.pasted ? "✓ Omar's link is in the team chat" : "Omar pastes his link in the team chat"}</PgButton>}
      </div>

      <dl className="pg-stats sba-two">
        <div className={found(s).length ? "bad" : ""}><dt>Open endpoints you caught</dt><dd>{found(s).length}</dd></div>
        <div className={g.other || g.self ? (open.length ? "bad" : "") : ""}><dt>Still open with this fix</dt><dd>{g.other || g.self ? `${open.length} of ${eps.length}` : "find one first"}</dd></div>
        <div className={blocked.length ? "bad" : ""}><dt>Refuse their own user</dt><dd>{blocked.length} of {eps.length}</dd></div>
      </dl>

      <div className="pg-log" aria-live="polite">
        {recent.length === 0 && <p className="pg-empty">No requests yet. Everything works with 311. Then try 312.</p>}
        {recent.map((x, i) => {
          const e = endpoint(x.endpoint);
          return (
            <div key={x.n} className={"pg-entry" + (x.allowed === x.should ? "" : " fail") + (i === 0 && !reduced ? " fresh" : "")}>
              <div className="pg-path"><span>nia</span><span>{e.method} {address(e, x.id, x.fix)}</span><span>{x.allowed ? "200" : "refused"}</span></div>
              <p>{x.allowed ? "Answered" : "Refused"}: {x.why}.</p>
            </div>
          );
        })}
      </div>

      {s.sends.length > 0 && <div className="pg-result"><span className="label">What your audit shows</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="sba-goals">
          <li className={g.other ? "done" : ""}>{g.other ? "✓" : "○"} Get something of Omar&apos;s.</li>
          <li className={g.self ? "done" : ""}>{g.self ? "✓" : "○"} Do something to your own expense that you should not be able to do.</li>
          <li className={g.link ? "done" : ""}>{g.link ? "✓" : "○"} Get past random ids.</li>
          <li className={g.month ? "done" : ""}>{g.month ? "✓" : "○"} Patch what you found, ship next month&apos;s work, and find a new hole.</li>
          <li className={g.gate ? "done" : ""}>{g.gate ? "✓" : "○"} Behind the gate, get all eight endpoints right.</li>
        </ul>
      </div>

      <p className="muted sba-small">The app and its people are simulated. Try this only on applications you own or have permission to test.</p>

      <PgSources links={[
        { title: "the Web Security Academy's access control topic", href: "https://portswigger.net/web-security/access-control" },
        { title: "OWASP's cheat sheet on object references", href: "https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html" },
      ]} />

      <style>{`
        .sba-block { display: grid; gap: 8px; justify-items: start; }
        .sba-small { font-size: .82rem; margin: 0; }
        .sba-list { list-style: none; margin: 0; padding: 0 !important; width: 100%; border: 1px solid var(--line); }
        .sba-list li { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) auto; gap: 4px 10px; align-items: center; padding: 6px 8px; background: var(--bg); }
        .sba-list li + li { border-top: 1px solid var(--line); }
        .sba-list li.bad { background: var(--pain-bg); }
        .sba-addr { font-family: var(--f-code); font-size: .76rem; overflow-wrap: anywhere; }
        .sba-addr i { font-style: normal; color: var(--accent); }
        .sba-status { font-size: .82rem; color: var(--ink-2); }
        .sba-list li.bad .sba-status { color: var(--pain); }
        .sba-rule { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .sba-two { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .sba-goals { list-style: none; padding-left: 0 !important; }
        .sba-goals li.done { color: var(--good); }
        @media (max-width: 560px) {
          .sba-list li { grid-template-columns: minmax(0, 1fr) auto; }
          .sba-status { grid-column: 1; }
          .sba-list li > .pg-btn { grid-column: 2; grid-row: 1 / span 2; }
        }
      `}</style>
    </PgFrame>
  );
}
