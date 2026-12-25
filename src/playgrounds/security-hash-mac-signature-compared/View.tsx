"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { HONEST, PARTIES, checks, goals, holds, honestSeal, init, known, statement, step, suspects, type Holds, type Party, type State, type Tool } from "./model";

const TOOL: Record<Tool, string> = { hash: "a hash", mac: "a shared key", sig: "a key pair" };
const NAME: Record<Party, string> = { relay: "Mail relay", merchant: "Merchant", auditor: "Merchant's auditor", accounting: "Our accounting", payouts: "Payout service" };
const HOLDS: Record<Holds, string> = { nothing: "no key", shared: "the shared key", public: "the public key", private: "the private key" };
const money = (n: number) => `€${n.toLocaleString("en-US")}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function Result({ s }: { s: State }) {
  const ok = s.tries.filter((t) => t.ok && t.by !== "payouts"), last = s.tries[s.tries.length - 1];
  const who = suspects(s);
  const lines = [`You tried ${s.tries.length} ${s.tries.length === 1 ? "forgery" : "forgeries"} and ${ok.length} passed the check.`];
  if (last.by === "payouts") lines.push("The payout service can always seal what it likes, so no tool here protects you from it.");
  lines.push(who.length === 1
    ? `With ${TOOL[s.tool]}, a statement that passes can come from one place only, the payout service. That holds in front of an outsider too.`
    : `With ${TOOL[s.tool]}, a statement that passes can come from ${who.length} parties: ${list(who.map((p) => NAME[p].toLowerCase()))}. Nobody can show which one.`);
  lines.push(s.tool === "sig" ? "The key that checks cannot seal, so you can hand it to anyone." : s.tool === "mac" ? "Whoever can check can also seal, because it is the same key." : "Everyone can compute a hash.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "nothing" | "make" | "read";

export default function SealPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s), last = s.tries[s.tries.length - 1];
  const reset = () => { setGuess(null); dispatch({ type: "reset" }); };

  return (
    <PgFrame title="Who could have made this?" onReset={reset}>
      <PgPredict<G>
        question="Every payout statement carries a seal made with a shared key. Merchants ask to check the seals themselves, so you give them the key. What else did you give them?"
        options={[
          { value: "nothing", label: "Nothing, they can only check" },
          { value: "make", label: "The power to make statements that pass" },
          { value: "read", label: "A look at other merchants' statements" },
        ]}
        value={guess} onChange={setGuess} revealed={g.merchant} answer="make"
        explain="To check a seal, you make it again with the key and compare. So everyone who can check can also make one. The statement was never hidden in the first place, since a seal does not encrypt."
      />

      <div className="smc-block">
        <span className="label">Statements are sealed with</span>
        <PgChoice label="Kind of seal" value={s.tool} onChange={(tool) => dispatch({ type: "tool", tool })}
          options={[{ value: "hash", label: "A hash" }, { value: "mac", label: "A shared key (HMAC)" }, { value: "sig", label: "A key pair (signature)" }]} />
        <span className="label">Who can check, besides accounting</span>
        <div className="pg-actions">
          {(["merchant", "auditor"] as const).map((who) => (
            <label key={who} className="smc-check"><input type="checkbox" checked={s.checkers[who]} onChange={() => dispatch({ type: "checker", who })} /> {NAME[who]}</label>
          ))}
        </div>
      </div>

      <div className="smc-block">
        <span className="label">The real statement</span>
        <code className="smc-doc">{statement(HONEST)}<br />seal={honestSeal(s.tool, statement(HONEST)).slice(0, 16)}{s.tool === "sig" ? "" : "…"}</code>
        <label className="smc-amount">Change <b>{money(HONEST)}</b> to € <input type="number" min={1} max={999999} value={s.paid} onChange={(e) => dispatch({ type: "paid", paid: e.target.valueAsNumber })} /></label>
      </div>

      <div className="smc-block">
        <span className="label">Pick who changes it and seals it again</span>
        <ul className="smc-people">
          {PARTIES.map((p) => {
            const h = holds(p, s.tool, s.checkers), r = known(s, p);
            return (
              <li key={p} className={r ? (r.ok ? "passed" : "refused") : ""}>
                <div>
                  <b>{NAME[p]}</b>
                  <span className="muted">{s.tool === "hash" ? "needs no key" : `holds ${HOLDS[h]}`}{checks(p, s.checkers) ? ", can check" : ""}</span>
                </div>
                <span className="smc-verdict">{r ? (r.ok ? "passes" : "refused") : "not tried"}</span>
                <PgButton onClick={() => dispatch({ type: "forge", by: p })}><span aria-label={`Forge as ${NAME[p]}`}>Forge</span></PgButton>
              </li>
            );
          })}
        </ul>
      </div>

      {last && (
        <div className={"smc-last" + (last.ok ? " bad" : "")} aria-live="polite">
          <code className="smc-doc">{statement(last.paid)}<br />seal={last.seal.slice(0, 16)}{last.tool === "sig" ? "" : "…"}</code>
          <p>{last.ok
            ? last.by === "payouts" ? "Accounting accepts it. This service is meant to seal statements."
              : last.tool === "hash" ? `Accounting accepts it. ${NAME[last.by]} computed a new hash, which takes no key.`
                : `Accounting accepts it. ${NAME[last.by]} used the key it was given for checking.`
            : last.held === "public" ? `Refused. ${NAME[last.by]} has the public key, and that one only checks.`
              : `Refused. ${NAME[last.by]} has no key and had to make one up.`}</p>
        </div>
      )}

      {last && <div className="pg-result"><span className="label">What a passing seal tells you now</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="smc-goals">
          <li className={g.hash ? "done" : ""}>{g.hash ? "✓" : "○"} Get a changed statement past a hash, as the mail relay.</li>
          <li className={g.stopped ? "done" : ""}>{g.stopped ? "✓" : "○"} Try the same against a shared key.</li>
          <li className={g.merchant ? "done" : ""}>{g.merchant ? "✓" : "○"} Let the merchant check with the shared key, then forge as the merchant.</li>
          <li className={g.alone ? "done" : ""}>{g.alone ? "✓" : "○"} Let everyone check, and find the seal that nobody but the payout service can make. Try all four others.</li>
        </ul>
      </div>

      <p className="muted smc-small">The SHA-256 and the HMAC are real. The signature is a toy with a 61-bit key, small enough to show. Use Ed25519 from a library.</p>

      <PgSources links={[
        { title: "Hashes, MACs, Signatures", href: "https://cryptologie.net/posts/hashes-macs-signatures/" },
        { title: "Cornell's notes on MACs and signatures", href: "https://www.cs.cornell.edu/courses/cs5430/2017sp/l/08-macdigsig/notes.html" },
      ]} />

      <style>{`
        .smc-block { display: grid; gap: 8px; justify-items: start; }
        .smc-check { display: inline-flex; gap: 6px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 5px 10px; font-size: .88rem; cursor: pointer; }
        .smc-doc { display: block; width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--line); background: var(--bg); font-size: .78rem; line-height: 1.6; overflow-wrap: anywhere; white-space: normal; }
        .smc-amount { font-size: .92rem; }
        .smc-amount input { width: 7.5em; font: inherit; color: inherit; background: var(--surface); border: 1px solid var(--line); padding: 3px 6px; }
        .smc-people { list-style: none; margin: 0; padding: 0 !important; width: 100%; display: grid; gap: 4px; }
        .smc-people li { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 10px; align-items: center; border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--bg); padding: 6px 10px; }
        .smc-people li div { display: grid; min-width: 0; font-size: .92rem; }
        .smc-people li div span { font-size: .78rem; }
        .smc-people li.passed { border-left-color: var(--pain); }
        .smc-people li.refused { border-left-color: var(--good); }
        .smc-verdict { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
        .smc-people li.passed .smc-verdict { color: var(--pain); }
        .smc-people li.refused .smc-verdict { color: var(--good); }
        .smc-last { display: grid; gap: 6px; border-left: 3px solid var(--good); padding-left: 10px; }
        .smc-last.bad { border-left-color: var(--pain); }
        .smc-last p, .smc-small { margin: 0; font-size: .92rem; }
        .smc-small { font-size: .82rem; }
        .smc-goals { list-style: none; padding-left: 0 !important; }
        .smc-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
