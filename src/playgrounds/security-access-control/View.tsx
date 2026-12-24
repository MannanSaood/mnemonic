"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  EVENTS, FIX, PEOPLE, RULES, RULE_CODE, RULE_NAME, count, goals, init, matrix, step,
  type Request, type Rule,
} from "./model";

const VERDICT = { right: "", leak: "leak", lockout: "locked out" } as const;
const FAILS: Record<Rule, string> = {
  login: "Being logged in let people read records that were none of their business.",
  role: "A role says what kind of record someone works with, and cannot say which one.",
  attribute: "Attributes went wrong where a copied value was old, or where the rule had no word for the case.",
  relationship: "Relationships went wrong where a row had not been removed or added.",
};

function Result({ requests }: { requests: Request[] }) {
  const leaks = requests.filter((r) => r.allowed && !r.should);
  const locks = requests.filter((r) => !r.allowed && r.should);
  const wrongRules = RULES.filter((k) => [...leaks, ...locks].some((r) => r.rule === k));
  const lines = [`You sent ${requests.length} ${requests.length === 1 ? "request" : "requests"}: ${leaks.length} showed an invoice to the wrong person, and ${locks.length} refused the right one.`];
  const first = leaks[0];
  if (first) lines.push(`${first.who} read invoice ${first.invoice} while properly logged in.`);
  for (const k of wrongRules) lines.push(FAILS[k]);
  lines.push("Ask on every request whether this user may do this to this record, and know what keeps the answer up to date.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "own" | "other" | "login";

export default function AccessPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s);
  const cells = matrix(s);
  const last = s.requests[s.requests.length - 1];
  const reset = () => { setGuess(null); dispatch({ type: "reset" }); };
  const pending = EVENTS.filter((e) => FIX[e.id].pending(s) && FIX[e.id].rule === s.rule);

  return (
    <PgFrame title="Whose invoice is it?" onReset={reset}>
      <PgPredict<G>
        question='The handler for /invoices/1042 checks that the user is logged in and has the role "customer". Invoice 1042 belongs to Acme. Ben is a customer at Birch and types that address. What does he get?'
        options={[
          { value: "other", label: "Acme's invoice" },
          { value: "own", label: "An error: it is not his" },
          { value: "login", label: "The login page" },
        ]}
        value={guess} onChange={setGuess} revealed={g.role} answer="other"
        explain="Ben is logged in, and he is a customer. Both checks are true, and neither one mentions the invoice. The handler has to ask about this record too. Attributes and relationships can. See how each one goes wrong."
      />

      <div className="sac-rule">
        <span className="label">The handler allows the request if</span>
        <PgChoice<Rule> label="Access rule" value={s.rule} onChange={(value) => dispatch({ type: "rule", value })} options={RULES.map((r) => ({ value: r, label: RULE_NAME[r] }))} />
        <code className="sac-code">{RULE_CODE[s.rule]}</code>
      </div>

      <div className="sac-scroll">
        <table className="sac-table">
          <caption className="muted sac-small">Click a cell to send that request.</caption>
          <thead>
            <tr><th scope="col">Who</th>{s.invoices.map((i) => <th key={i.id} scope="col">{i.id}<span>{i.company}, {i.region}</span></th>)}</tr>
          </thead>
          <tbody>
            {PEOPLE.map((p) => (
              <tr key={p.id}>
                <th scope="row">{p.id}<span>{p.id === "dan" && s.happened.includes("contract") ? "contract with Acme ended" : p.id === "cara" ? `${p.about}: ${s.directory.caraRegion}` : p.about}</span></th>
                {cells.filter((c) => c.who === p.id).map((c) => (
                  <td key={c.invoice}>
                    <button className={`sac-cell ${c.verdict}${last && last.who === c.who && last.invoice === c.invoice ? " last" : ""}`}
                      aria-label={`${c.who} opens invoice ${c.invoice}: ${c.allowed ? "allowed" : "refused"}${c.verdict === "right" ? "" : `, ${VERDICT[c.verdict]}`}`}
                      onClick={() => dispatch({ type: "request", who: c.who, invoice: c.invoice })}>
                      <b>{c.allowed ? "200" : "404"}</b>
                      <span>{VERDICT[c.verdict] || "\u00a0"}</span>
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sac-events">
        <span className="label">Then ordinary things happen</span>
        <div className="sac-grid">
          {EVENTS.map((e) => {
            const done = s.happened.includes(e.id);
            return (
              <div key={e.id} className="sac-event">
                <PgButton onClick={() => dispatch({ type: "event", event: e.id })} disabled={done}>{done ? "✓ " : ""}{e.title}</PgButton>
                <span className="muted sac-small">{e.note}</span>
              </div>
            );
          })}
        </div>
        {pending.length > 0 && (
          <div className="pg-actions">
            {pending.map((e) => <PgButton key={e.id} primary onClick={() => dispatch({ type: "fix", event: e.id })}>{FIX[e.id].title}</PgButton>)}
          </div>
        )}
        {s.rule === "relationship" && (
          <div><span className="label">Relationship rows</span><div className="pg-chips">{s.rows.map((r) => <code key={r}>{r}</code>)}</div></div>
        )}
      </div>

      <dl className="pg-stats sac-stats">
        <div className={count(cells, "leak") ? "bad" : ""}><dt>Shown to the wrong person</dt><dd>{count(cells, "leak")} of {cells.length}</dd></div>
        <div className={count(cells, "lockout") ? "bad" : ""}><dt>Refused to the right person</dt><dd>{count(cells, "lockout")} of {cells.length}</dd></div>
      </dl>

      <div className="pg-log" aria-live="polite">
        {!last && <p className="pg-empty">No requests yet. Open Acme&apos;s invoice as ben.</p>}
        {[...s.requests].reverse().map((r, i) => (
          <div key={r.n} className={"pg-entry" + (r.allowed === r.should ? "" : " fail") + (i === 0 && !reduced ? " fresh" : "")}>
            <div className="pg-path"><span>{r.who}</span><span>GET /invoices/{r.invoice}</span><span>{RULE_NAME[r.rule]}</span><span>{r.allowed ? "200" : "404"}</span></div>
            <p>{r.allowed === r.should ? "" : r.allowed ? "Leak. " : "Locked out by mistake. "}{r.allowed ? "Allowed" : "Refused"}: {r.why}.</p>
          </div>
        ))}
      </div>

      {s.requests.length > 0 && (
        <div className="pg-result"><span className="label">What your requests show</span><Result requests={s.requests} /></div>
      )}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="sac-goals">
          <li className={g.role ? "done" : ""}>{g.role ? "✓" : "○"} Read Acme&apos;s invoice as ben, past the role check.</li>
          <li className={g.lockout ? "done" : ""}>{g.lockout ? "✓" : "○"} Under Attributes, find the person who is wrongly refused.</li>
          <li className={g.stale ? "done" : ""}>{g.stale ? "✓" : "○"} Use an out-of-date attribute to open an invoice.</li>
          <li className={g.row ? "done" : ""}>{g.row ? "✓" : "○"} Use a row nobody deleted to open one.</li>
          <li className={g.clean ? "done" : ""}>{g.clean ? "✓" : "○"} Let all three events happen and get relationships back to zero mistakes.</li>
        </ul>
      </div>

      <p className="muted sac-small">People, invoices and rules are simulated. The portal answers 404 when it refuses, so a refusal does not confirm that the invoice exists.</p>

      <PgSources links={[
        { title: "Zanzibar Academy", href: "https://zanzibar.academy/" },
        { title: "OWASP's Authorization Cheat Sheet", href: "https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html" },
      ]} />

      <style>{`
        .sac-rule, .sac-events { display: grid; gap: 8px; justify-items: start; }
        .sac-code { font-size: .78rem; white-space: normal; }
        .sac-small { font-size: .78rem; margin: 0; }
        .sac-scroll { overflow-x: auto; }
        .sac-table { border-collapse: collapse; width: 100%; font-size: .85rem; }
        .sac-table caption { text-align: left; padding-bottom: 4px; }
        .sac-table th { text-align: left; font-family: var(--f-code); font-weight: 600; padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
        .sac-table th span { display: block; font-size: .66rem; font-weight: 400; color: var(--ink-2); }
        .sac-table td { padding: 3px; border-bottom: 1px solid var(--line); }
        .sac-cell { width: 100%; min-width: 52px; padding: 4px 2px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); display: grid; justify-items: center; font-family: var(--f-code); font-size: .78rem; }
        .sac-cell span { font-size: .6rem; }
        .sac-cell.leak { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .sac-cell.lockout { border: 1px dashed var(--pain); color: var(--pain); }
        .sac-cell.last { outline: 2px solid var(--accent); outline-offset: 1px; }
        .sac-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px; width: 100%; }
        .sac-event { border: 1px solid var(--line); padding: 8px; display: grid; gap: 4px; justify-items: start; align-content: start; }
        .sac-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .sac-goals { list-style: none; padding-left: 0 !important; }
        .sac-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
