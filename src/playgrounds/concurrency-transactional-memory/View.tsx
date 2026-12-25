"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ACCOUNTS, ANSWER, TRANSFERS, WORKERS, has, init, isRun, revealed, same, simulate, step, type Accounts, type Guess, type Mail, type Setting, type State, type Way } from "./model";

const CSS = `
.ctm-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.ctm-row > div { display: grid; gap: 4px; justify-items: start; }
.ctm-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.ctm-card { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 2px; font-size: .84rem; align-content: start; }
.ctm-card b { font-family: var(--f-code); font-size: 1.35rem; }
.ctm-card.bad { border-color: var(--pain); background: var(--pain-bg); }
.ctm-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.ctm-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ctm-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.ctm-tab th, .ctm-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.ctm-tab th:first-child, .ctm-tab td:first-child { text-align: left; }
.ctm-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.ctm-tab tr.now td { background: var(--hl); }
.ctm-tab td.no { color: var(--pain); font-weight: 600; }
.ctm-tab small { display: block; color: var(--ink-2); }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "same", label: "Exactly 1,000" }, { value: "more", label: "About 1,010" }, { value: "many", label: "More than 1,500" },
];
const WAYS: Record<Way, string> = { steps: "two locked steps", tx: "one transaction" };
const MAILS: Record<Mail, string> = { inside: "before the end", after: "when it is done" };
const n = (x: number) => x.toLocaleString("en-US");

function say(s: Setting): { good: boolean; text: string } {
  const r = simulate(s);
  if (r.wrong) return { good: false, text: `The auditor looked while money was on its way and got a wrong total ${n(r.wrong)} times. In the end nothing is missing.` };
  if (r.mails > TRANSFERS) return { good: false, text: `Every total was right. But ${n(r.reruns)} transactions had to run again, and each run sent its mail once more.` };
  return { good: true, text: `Every total was right, and each customer got one mail. ${n(r.reruns)} transactions ran again, and nobody noticed.` };
}

function Cards({ s }: { s: Setting }) {
  const r = simulate(s);
  return (
    <div className="ctm-cards">
      <div className={"ctm-card" + (r.wrong ? " bad" : "")}><span className="label">Wrong totals</span><b>{n(r.wrong)}</b><span>of {n(r.audits)} looks</span></div>
      <div className="ctm-card"><span className="label">Ran again</span><b>{n(r.reruns)}</b><span>for {n(TRANSFERS)} transfers</span></div>
      <div className={"ctm-card" + (r.mails > TRANSFERS ? " bad" : "")}><span className="label">Mails sent</span><b>{n(r.mails)}</b><span>for {n(TRANSFERS)} transfers</span></div>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const steps = st.tried.find((t) => t.way === "steps"), few = simulate({ way: "tx", accounts: 4, mail: "inside" });
  const after = st.tried.find((t) => t.way === "tx" && t.mail === "after"), wide = st.tried.find((t) => t.way === "tx" && t.accounts === 200);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With 4 accounts, {n(few.reruns)} transactions ran again and {n(few.mails)} mails went out. No total was wrong.
        {steps && <> With two locked steps, {n(simulate(steps).wrong)} totals were.</>}
        {after && <> Sent after the transaction, it was {n(simulate(after).mails)} mails.</>}
        {wide && <> With 200 accounts, only {simulate(wide).reruns} ran again.</>}
      </p>
      <p className="pg-takeaway">A transaction makes several changes appear as one step, and it can be built from smaller ones. It may run more than once, so whatever cannot be taken back belongs after it.</p>
      {!after ? <p className="muted">Next: send the mail when the transfer is done.</p> : !wide ? <p className="muted">Next: try 200 accounts.</p> : !steps && <p className="muted">Next: run two locked steps, and look at the totals.</p>}
    </div>
  );
}

export default function TransactionalMemory() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), v = say(st);
  return (
    <PgFrame title="Transfer without locks" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">{WORKERS} workers make {n(TRANSFERS)} transfers between random accounts, and each transfer sends a mail. An auditor adds up all accounts again and again. <b>Choose how a transfer works, and run it.</b></p>
      <PgPredict<Guess>
        question="One transaction for each transfer, 4 accounts, and the mail is sent inside the transaction. How many mails go out for 1,000 transfers?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="With so few accounts, two transfers often touch the same one. The later one has to run again, from the start, and that includes its mail."
      />
      <div className="ctm-row">
        <div><span className="label">A transfer is</span>
          <PgChoice<Way> label="A transfer is" value={st.way} onChange={(way) => dispatch({ type: "way", way })} options={(["steps", "tx"] as const).map((w) => ({ value: w, label: WAYS[w] }))} /></div>
        <div><span className="label">Accounts</span>
          <PgChoice<string> label="Accounts" value={String(st.accounts)} onChange={(a) => dispatch({ type: "accounts", accounts: Number(a) as Accounts })} options={ACCOUNTS.map((a) => ({ value: String(a), label: String(a) }))} /></div>
        <div><span className="label">The mail is sent</span>
          <PgChoice<Mail> label="The mail is sent" value={st.mail} onChange={(mail) => dispatch({ type: "mail", mail })} options={(["inside", "after"] as const).map((m) => ({ value: m, label: MAILS[m] }))} /></div>
      </div>
      <div className="pg-actions"><PgButton primary disabled={done} onClick={() => dispatch({ type: "run" })}>Make {n(TRANSFERS)} transfers</PgButton></div>
      {done && <Cards s={st} />}
      {done && <p className={"ctm-say" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {st.tried.length > 1 && (
        <table className="ctm-tab">
          <thead><tr><th scope="col">Your runs</th><th scope="col">Wrong totals</th><th scope="col">Ran again</th><th scope="col">Mails</th></tr></thead>
          <tbody>{st.tried.map((t) => { const r = simulate(t); return (
            <tr key={`${t.way}${t.accounts}${t.mail}`} className={same(t, st) ? "now" : ""}><td>{WAYS[t.way]}<small>{t.accounts} accounts, mail {MAILS[t.mail]}</small></td>
              <td className={r.wrong ? "no" : ""}>{n(r.wrong)}</td><td>{n(r.reruns)}</td><td className={r.mails > TRANSFERS ? "no" : ""}>{n(r.mails)}</td></tr>
          ); })}</tbody>
        </table>
      )}
      <Result st={st} />
      <p className="pg-note">A model. In each step one random worker does one thing, and the auditor looks every ten steps.{has(st, { way: "steps", accounts: st.accounts, mail: st.mail }) ? " It adds up in one go, so every wrong total comes from the transfers." : ""}</p>
      <PgSources links={[
        { title: "The stm crate for Rust", href: "https://docs.rs/stm/latest/stm/" },
        { title: "Clojure: refs and transactions", href: "https://clojure.org/reference/refs" },
      ]} />
    </PgFrame>
  );
}
