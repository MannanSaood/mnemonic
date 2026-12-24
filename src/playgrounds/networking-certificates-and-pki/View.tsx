"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { apply, CASES, init, outcome, step, worldOf, type CaseId, type Cert, type Fix } from "./model";

const FIXES: { value: Fix; label: string; at: "Server" | "Client" }[] = [
  { value: "intermediate", label: "Send the intermediate too", at: "Server" },
  { value: "renew", label: "Renew the certificate", at: "Server" },
  { value: "reissue", label: "Get one that names this host", at: "Server" },
  { value: "clock", label: "Set the clock", at: "Client" },
  { value: "addRoot", label: "Install the CA's root", at: "Client" },
  { value: "skip", label: "Turn the checks off", at: "Client" },
];
const LEARNT: Record<CaseId, string> = {
  missing: "The client trusted the right root all along. It could not get there, because the server left out a step. Browsers often hide this gap.",
  root: "The chain was complete and ended at a root this client did not hold. Trust is a list on the client. No server can extend it.",
  expired: "The statement had an end date. Nobody took the certificate back; time did.",
  clock: "The certificate was fine. The client judged it by a wrong date, so a client can break while every other one works.",
  name: "The certificate was real and spoke about another name. A valid certificate for one host proves nothing about the next.",
};

export default function CertificatesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const broken = worldOf(st.id);
  const before = outcome(broken);
  const w = apply(broken, st.fix);
  const o = outcome(w);
  const solved = st.fix !== null && st.fix !== "skip" && o.accepted;

  return (
    <PgFrame title="Why was it refused?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A browser opens the API without a warning. A service that trusts the same roots refuses the same certificate, because it does not know who issued it. What is wrong?"
        options={[{ value: "expired", label: "The certificate expired" }, { value: "intermediate", label: "The server sends too little" }, { value: "root", label: "The service needs another root" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.solved.includes("missing")}
        answer="intermediate"
        explain="The server sent its own certificate and not the one that signed it. The browser still had that one from another site. The service had not."
      />

      <div className="pg-card">
        <PgChoice<CaseId> label="Case" value={st.id} options={CASES.map((id, i) => ({ value: id, label: `Case ${i + 1}${st.solved.includes(id) ? " ✓" : ""}` }))} onChange={(id) => dispatch({ type: "case", id })} />
        <p className="ncp-said">The payments service connects to <code>{w.host}</code>. <b>{before.accepted ? "It works." : "Refused: certificate verify failed."}</b> The {w.other.label} on the same network: <b>{before.other ? "works." : "refused too."}</b></p>

        <div className="pg-grid">
          <div className="ncp-side">
            <span className="label">The server sends</span>
            {w.sent.map((c, i) => <CertCard key={c.subject} cert={c} kind={i === 0 ? "server" : "intermediate"} />)}
          </div>
          <div className="ncp-side">
            <span className="label">The service has</span>
            <div className="ncp-fact"><span>clock</span><code>{w.client.clock}</code></div>
            {w.client.roots.map((c) => <CertCard key={c.subject} cert={c} kind="trusted root" />)}
          </div>
        </div>

        {(["Server", "Client"] as const).map((at) => (
          <div key={at} className="pg-actions" role="group" aria-label={`Change at the ${at.toLowerCase()}`}>
            <span className="label ncp-at">{at}</span>
            {FIXES.filter((f) => f.at === at).map((f) => <PgButton key={f.value} primary={st.fix === f.value} onClick={() => dispatch({ type: "fix", value: f.value })}>{f.label}</PgButton>)}
          </div>
        ))}
        <p className="pg-note">Each change starts from the broken state, so you test one idea at a time.</p>
      </div>

      {st.fix && (
        <div className="pg-card" aria-live="polite">
          <span className="label">The service checks again</span>
          {st.fix === "skip" ? <p className="ncp-check bad"><b>–</b><span>Checks nothing and connects.</span></p> : o.checks.map((c) => (
            <p key={c.label} className={"ncp-check " + (c.ok ? "ok" : "bad")}><b>{c.ok ? "✓" : "✗"}</b><span><b>{c.label}.</b> {c.detail}</span></p>
          ))}
          <p className={"ncp-check " + (o.impostor ? "bad" : "ok")}><b>{o.impostor ? "✗" : "✓"}</b><span><b>An impostor</b> with a home-made certificate for {w.host} would be {o.impostor ? "accepted as well." : "refused."}</span></p>
        </div>
      )}

      {st.fix && (
        <div className="pg-result" aria-live="polite">
          <span className="label">{solved ? "Repaired" : st.fix === "skip" ? "Connected, not repaired" : "Still refused"}</span>
          <p>{st.solved.length} of {CASES.length} causes found with {st.tries} {st.tries === 1 ? "change" : "changes"}.{!solved && " The first ✗ above says what is still missing."}</p>
          <p className="pg-takeaway">{solved ? LEARNT[st.id] : st.fix === "skip" ? "The error is gone and so is the proof. The service now talks to anybody who answers." : "Compare the names, the issuers and the dates on the cards. If the other client works, ask what it has that this one has not."}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Everything you should know about certificates and PKI by Smallstep", href: "https://smallstep.com/blog/everything-pki/" },
        { title: "badssl.com", href: "https://badssl.com/" },
      ]} />
    </PgFrame>
  );
}

function CertCard({ cert, kind }: { cert: Cert; kind: string }) {
  return (
    <div className={"ncp-cert " + (kind === "trusted root" ? "root" : "")}>
      <b>{cert.subject}</b><em>{kind}</em>
      <span>signed by</span><code>{cert.issuer === cert.subject ? "itself" : cert.issuer}</code>
      {cert.names.length > 0 && <><span>names</span><code>{cert.names.join(", ")}</code></>}
      <span>valid</span><code>{cert.from} to {cert.to}</code>
    </div>
  );
}

const CSS = `
.ncp-said { margin: 0; }
.ncp-side { display: grid; gap: 6px; align-content: start; min-width: 0; }
.ncp-cert { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 1px 8px; border: 1px solid var(--line); border-left: 3px solid var(--ink-2); background: var(--surface); padding: 6px 8px; font-size: .78rem; align-items: baseline; }
.ncp-cert.root { border-left-color: var(--good); }
.ncp-cert b { grid-column: 1 / -1; font-family: var(--f-code); font-size: .82rem; overflow-wrap: anywhere; }
.ncp-cert em { grid-column: 1 / -1; font-style: normal; color: var(--ink-2); }
.ncp-cert span, .ncp-fact span { color: var(--ink-2); }
.ncp-cert code, .ncp-fact code { background: none; padding: 0; font-size: .74rem; overflow-wrap: anywhere; }
.ncp-fact { display: flex; gap: 8px; align-items: baseline; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-size: .78rem; }
.ncp-at { min-width: 56px; align-self: center; }
.ncp-check { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 4px; margin: 0; font-size: .9rem; overflow-wrap: anywhere; }
.ncp-check.ok > b:first-child { color: var(--good); }
.ncp-check.bad > b:first-child { color: var(--pain); }
`;
