"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ACCOUNTS, ACCOUNT_LIMIT, ADDRESSES, ADDRESS_LIMIT, ATTACKS, SITE_LIMIT, extra, goals, init, refused, step, sums,
  type Attack, type Defence, type Run, type State,
} from "./model";

const count = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const nameOf = (a: Attack) => ATTACKS.find((x) => x.id === a)!.name;
const names = (list: number[]) => list.map((i) => ACCOUNTS[i]).join(" and ");

const SWITCHES: { key: keyof Defence; label: string; note: string }[] = [
  { key: "account", label: "Count per account", note: `refuse after ${ACCOUNT_LIMIT} failures (adds up a row)` },
  { key: "address", label: "Count per address", note: `refuse after ${ADDRESS_LIMIT} failures (adds up a column)` },
  { key: "site", label: "Count for the whole site", note: `after ${SITE_LIMIT} failures, unknown devices must also enter a code from an email` },
  { key: "devices", label: "Count known devices apart", note: "a browser that signed in before does not share the counters of strangers" },
];

function Grid({ run }: { run: Run | undefined }) {
  const cells = run?.cells ?? ACCOUNTS.map(() => Array<number>(ADDRESSES).fill(0));
  const s = sums(cells), d = run?.defence;
  return (
    <table className="sbf-grid">
      <caption className="label">Failed guesses the login checked. Rows are accounts, columns are addresses.</caption>
      <thead><tr><th scope="col"><span className="sbf-sr">Account</span></th>{s.cols.map((_, k) => <th key={k} scope="col">{k + 1}</th>)}<th scope="col">sum</th></tr></thead>
      <tbody>
        {cells.map((row, r) => (
          <tr key={r} className={run?.opened.includes(r) ? "sbf-open" : ""}>
            <th scope="row">{ACCOUNTS[r]}</th>
            {row.map((v, k) => <td key={k} className={v ? "sbf-hit" : ""}>{v || ""}</td>)}
            <td className={"sbf-sum" + (d?.account && s.rows[r] >= ACCOUNT_LIMIT ? " sbf-trip" : "")}>{s.rows[r]}</td>
          </tr>
        ))}
        <tr>
          <th scope="row">sum</th>
          {s.cols.map((v, k) => <td key={k} className={"sbf-sum" + (d?.address && v >= ADDRESS_LIMIT ? " sbf-trip" : "")}>{v}</td>)}
          <td className={"sbf-sum" + (d?.site && s.all >= SITE_LIMIT ? " sbf-trip" : "")}>{s.all}</td>
        </tr>
      </tbody>
    </table>
  );
}

function why(r: Run): string {
  const s = sums(r.cells), top = Math.max(...s.rows), col = Math.max(...s.cols), d = r.defence, out: string[] = [];
  const parts = [
    r.stopped.account && `the account counter refused ${r.stopped.account}`,
    r.stopped.address && `the address counter refused ${r.stopped.address}`,
    r.stopped.site && `the code from the email stopped ${r.stopped.site}`,
  ].filter(Boolean);
  if (parts.length) { const t = parts.join(", and "); out.push(t[0].toUpperCase() + t.slice(1) + "."); }
  else out.push(`Nothing stopped a single guess. The largest row is ${top} and the largest column is ${col}.`);
  if (d.account && !r.stopped.account && r.attack !== "lockout" && top < ACCOUNT_LIMIT) out.push(`The account counter stops at ${ACCOUNT_LIMIT}, and no row got there.`);
  if (r.attack === "lockout" && refused(r) > 1) out.push("The attacker never had a right password. The lock did the damage for them.");
  if (r.stopped.site && r.opened.length) out.push(`The total was noticed after ${SITE_LIMIT} failures, too late for the second most common password on the list.`);
  return out.join(" ");
}

function Result({ s }: { s: State }) {
  const byOpen = [...s.runs].sort((a, b) => b.opened.length - a.opened.length)[0], byRefused = [...s.runs].sort((a, b) => refused(b) - refused(a))[0];
  const lines: string[] = [];
  lines.push(byOpen.opened.length
    ? `Your worst attack opened ${count(byOpen.opened.length, "account")} with ${byOpen.checked} checked guesses (${nameOf(byOpen.attack).toLowerCase()}).`
    : `None of your ${count(s.runs.length, "attack")} opened an account.`);
  if (refused(byRefused)) lines.push(`Your own counters refused up to ${count(refused(byRefused), "honest customer")} (${nameOf(byRefused.attack).toLowerCase()}).`);
  lines.push("A counter stops only what it adds up, so count per account, per address and in total. And do not let strangers use up the tries of the owner.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "deep" | "wide" | "same";

export default function BruteForcePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s), last = s.runs[s.runs.length - 1];
  const reset = () => { setGuess(null); dispatch({ type: "reset" }); };

  return (
    <PgFrame title="Forty guesses" onReset={reset}>
      <PgPredict<G>
        question="Your login locks an account after five wrong passwords. An attacker has 40 guesses. Where do they get the furthest?"
        options={[
          { value: "deep", label: "All 40 on one account" },
          { value: "wide", label: "4 on each of ten accounts" },
          { value: "same", label: "It makes no difference" },
        ]}
        value={guess} onChange={setGuess} revealed={g.held && g.past} answer="wide"
        explain="On one account, the lock ends it after five guesses. Four on each account never reach five, so all 40 are checked, and two customers have a password that common."
      />

      <div className="sbf-block">
        <span className="label">What the login counts</span>
        <div className="sbf-switches">
          {SWITCHES.map((w) => (
            <label key={w.key}>
              <input type="checkbox" checked={s.defence[w.key]} onChange={() => dispatch({ type: "toggle", key: w.key })} />
              <span><b>{w.label}</b> <span className="muted">{w.note}</span></span>
            </label>
          ))}
        </div>
      </div>

      <div className="sbf-block">
        <span className="label">The attack</span>
        <PgChoice<Attack> label="Attack" value={s.attack} onChange={(attack) => dispatch({ type: "attack", attack })}
          options={ATTACKS.map((a) => ({ value: a.id, label: a.name }))} />
        <p className="muted sbf-small">It tries {ATTACKS.find((a) => a.id === s.attack)!.note}.</p>
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Run this attack</PgButton>
      </div>

      <div className="sbf-block">
        <Grid run={last} />
        <div aria-live="polite" className="sbf-block">
          {last ? (
            <>
              <p className="sbf-out"><b>{last.checked} of {last.sent} guesses were checked. {last.opened.length ? `Opened: ${count(last.opened.length, "account")} (${names(last.opened)}).` : "No account opened."}</b> {why(last)}</p>
              <dl className="pg-stats sbf-three">
                <div className={last.opened.length ? "bad" : ""}><dt>Accounts opened</dt><dd>{last.opened.length}</dd></div>
                <div className={refused(last) ? "bad" : ""}><dt>Owners refused after it</dt><dd>{refused(last)} of 10</dd></div>
                <div><dt>Owners asked for a code</dt><dd>{extra(last)} of 10</dd></div>
              </dl>
            </>
          ) : <p className="muted sbf-small">Run an attack to fill the grid. Afterwards all ten owners sign in with the right password.</p>}
        </div>
      </div>

      {last && <div className="pg-result"><span className="label">What your attacks show</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="sbf-goals">
          <li className={g.held ? "done" : ""}>{g.held ? "✓" : "○"} Stop 40 guesses on one account.</li>
          <li className={g.past ? "done" : ""}>{g.past ? "✓" : "○"} Open two accounts while the account counter is on.</li>
          <li className={g.weapon ? "done" : ""}>{g.weapon ? "✓" : "○"} Get all ten owners refused without knowing one password.</li>
          <li className={g.spared ? "done" : ""}>{g.spared ? "✓" : "○"} Repeat that attack with known devices counted apart.</li>
          <li className={g.left ? "done" : ""}>{g.left ? "✓" : "○"} Switch everything on, and find the attack that still opens one.</li>
        </ul>
      </div>

      <p className="muted sbf-small">The numbers are a model. Counters start at zero for each run. Accounts F, B and C have the 2nd, 4th and 23rd password on the attacker&apos;s list. Customers H and I share address 1 with the attacker, and I has a new phone.</p>

      <PgSources links={[
        { title: "OWASP's Credential Stuffing Prevention Cheat Sheet", href: "https://cheatsheetseries.owasp.org/cheatsheets/Credential_Stuffing_Prevention_Cheat_Sheet.html" },
        { title: "OWASP's Authentication Cheat Sheet", href: "https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html" },
      ]} />

      <style>{`
        .sbf-block { display: grid; gap: 8px; justify-items: start; align-content: start; width: 100%; min-width: 0; }
        .sbf-small { font-size: .82rem; margin: 0; }
        .sbf-out { margin: 0; }
        .sbf-switches { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 8px 14px; width: 100%; }
        .sbf-switches label { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; align-items: start; font-size: .88rem; cursor: pointer; }
        .sbf-switches input { accent-color: var(--accent); width: 18px; height: 18px; margin: 2px 0 0; }
        .sbf-grid { width: 100%; table-layout: fixed; border-collapse: collapse; font-family: var(--f-code); font-size: .74rem; margin: 0; }
        .sbf-grid caption { text-align: left; padding-bottom: 6px; }
        .sbf-grid th, .sbf-grid td { border: 1px solid var(--line); padding: 2px 0 !important; text-align: center; height: 24px; background: var(--bg); }
        .sbf-grid th { border-color: transparent; background: none; font-weight: 500; }
        .sbf-grid td.sbf-hit { background: color-mix(in srgb, var(--pain) 22%, var(--bg)); }
        .sbf-grid td.sbf-sum { border-color: transparent; background: none; }
        .sbf-grid td.sbf-trip { border: 2px solid var(--accent); font-weight: 700; }
        .sbf-grid tr.sbf-open th { color: var(--pain); font-weight: 700; text-decoration: underline; }
        .sbf-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
        .sbf-three { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); width: 100%; }
        .sbf-goals { list-style: none; padding-left: 0 !important; }
        .sbf-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
