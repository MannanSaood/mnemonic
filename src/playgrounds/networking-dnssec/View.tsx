"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { answer, chain, init, moved, step, verdict, type Got } from "./model";

const GOT: Record<Got, { text: string; cls: string }> = {
  real: { text: "192.0.2.10, the real address", cls: "good" },
  forged: { text: "203.0.113.66, the forged address", cls: "bad" },
  servfail: { text: "SERVFAIL, no address", cls: "bad" },
};

export default function DnssecPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const v = verdict(st), checked = answer(st, true), plain = answer(st, false);
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  return (
    <PgFrame title="A chain of fingerprints" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You move example.com to a new DNS provider. Its servers give all the right answers, signed with its own key. The fingerprint of the old key stays in the com zone. Who can still reach you?"
        options={[{ value: "all", label: "Everybody" }, { value: "plain", label: "Only users whose resolver does not check" }, { value: "none", label: "Nobody" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="plain"
        explain="A resolver that checks finds a key that fits no fingerprint. It cannot tell your move from an attack, so it gives no answer at all. A resolver that does not check never notices."
      />

      <div className="dsc-cols">
        <div className="pg-card">
          <span className="label">What a checking resolver does</span>
          <ol className="dsc-chain">
            {chain(st).map((l) => (
              <li key={l.name} className={l.ok === null ? "none" : l.ok ? "ok" : "bad"}>
                <b><span aria-hidden="true">{l.ok === null ? "–" : l.ok ? "✓" : "✗"}</span> {l.name}</b><span>{l.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="pg-card">
          <span className="label">Two users ask for pay.example.com</span>
          <div className={`dsc-user ${GOT[checked].cls}`}><b>Resolver that checks</b><span>{GOT[checked].text}</span></div>
          <div className={`dsc-user ${GOT[plain].cls}`}><b>Resolver that does not</b><span>{GOT[plain].text}</span></div>
          <p className="pg-note">Fingerprints in com now: {st.parent.old || st.parent.new ? [st.parent.old && "old key", st.parent.new && "new key"].filter(Boolean).join(", ") : "none"}. Resolvers remember the earlier ones for up to a day. This model leaves out other caches.</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Attack and neglect</span>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "forge" })}>{st.forged ? "Stop the forgery" : "Forge the address on the way"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "expire" })}>{st.expired ? "Sign again" : "Let the signature run out"}</PgButton>
        </div>
        <span className="label">Move to the new provider · day {st.day}</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "switch" })}>{st.provider === "old" ? "Switch to the new servers" : "Switch back to the old servers"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "ds", key: "new" })}>{st.parent.new ? "Remove" : "Add"} new fingerprint in com</PgButton>
          <PgButton onClick={() => dispatch({ type: "ds", key: "old" })}>{st.parent.old ? "Remove" : "Add"} old fingerprint in com</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait" })}>Wait a day</PgButton>
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">{moved(st) ? "Your move" : "What you see now"}</span>
        {moved(st) && !st.forged && !st.expired
          ? <p>The move took {days(st.day)}. Users with a checking resolver were cut off for {days(st.badDays)}.</p>
          : <p>{v === "secure" ? "Every link fits, from the root down to the address." : v === "insecure" ? "com says that this zone is not signed. The checking resolver accepts whatever it gets." : "A link does not fit, so the checking resolver answers with an error."}{st.badDays ? ` Cut off so far: ${days(st.badDays)}.` : ""}</p>}
        <p className="pg-takeaway">
          {moved(st) && !st.forged && !st.expired
            ? st.badDays === 0 ? "At every moment one fingerprint that resolvers remember fitted the key in use. That is the whole rule." : "Reset and try again: the new fingerprint has to be known everywhere before the servers change."
            : st.forged ? checked === "servfail" ? "The forged answer hits only the user whose resolver does not check. For the other one, no answer is better than a wrong one."
              : "Without a fingerprint in com, the checking resolver believes the forgery too. Signing your zone does nothing until the parent vouches for the key."
            : st.expired && v === "bogus" ? "Nobody attacked you. A signing job stopped, and the zone went dark for all who check."
            : v === "bogus" ? "All your servers are up and correct. The outage sits in a record of the parent zone. A test through a resolver that does not check will not show it."
            : v === "insecure" ? "Nothing breaks in this state, and nothing is protected. It is a safe step in the middle of a move."
            : st.provider === "new" ? "The new key works. Remove the old fingerprint and wait to finish the move."
            : "Try to forge the address. Then move to the new provider without one failed day."}
        </p>
      </div>

      <PgSources links={[
        { title: "DNSViz", href: "https://dnsviz.net/" },
        { title: "Cloudflare, How DNSSEC works", href: "https://www.cloudflare.com/learning/dns/dnssec/how-dnssec-works/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dsc-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
.dsc-chain { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 6px; }
.dsc-chain li { border: 1.5px solid var(--line); border-left-width: 5px; padding: 6px 9px; margin: 0; display: grid; gap: 2px; font-size: .84rem; }
.dsc-chain b, .dsc-user b { font-family: var(--f-code); font-size: .8rem; overflow-wrap: anywhere; }
.dsc-chain li.ok { border-color: var(--accent); }
.dsc-chain li.bad { border-color: var(--pain); background: var(--pain-bg); }
.dsc-chain li.none { opacity: .7; }
.dsc-user { border: 1.5px solid var(--line); padding: 7px 9px; margin-top: 6px; display: grid; gap: 2px; font-size: .88rem; }
.dsc-user.good { border-color: var(--good); }
.dsc-user.bad { border-color: var(--pain); background: var(--pain-bg); }
`;
