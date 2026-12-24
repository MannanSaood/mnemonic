"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GROUPS, goals, init, outcomeText, searchable, secretly, step, tonight, type Night, type State, type Way } from "./model";

const n0 = (x: number) => x.toLocaleString("en-US");
const plural = (n: number, w: string) => `${n0(n)} ${w}${n === 1 ? "" : "s"}`;
const WAY: Record<Way, string> = { middle: "read by standing in the middle", search: "read by finding the private number", theft: "read with the stolen disk" };

function Result({ s }: { s: State }) {
  const by = (w: Way) => s.nights.filter((n) => n.read.includes(w)).length;
  const lines = [`You carried ${plural(s.nights.length, "backup")} and read ${s.nights.filter((n) => n.read.length).length}.`];
  const quiet = s.nights.filter(secretly).length, refused = s.nights.filter((n) => n.outcome === "refused").length;
  if (quiet) lines.push(`${quiet} by swapping both numbers, while both servers reported success.`);
  if (by("search")) lines.push(`${by("search")} by trying private numbers, which worked because they were short.`);
  if (refused) lines.push(`The signature stopped you ${refused === 1 ? "once" : `${refused} times`}.`);
  const t = s.thefts[s.thefts.length - 1];
  if (t) lines.push(t.opened ? `The stolen disk opened ${t.opened} of ${t.nights} recorded nights, because the vault had kept the number that made those keys.` : `The stolen disk opened none of the ${t.nights}.`);
  lines.push("Agreeing on a key keeps listeners out. A signature shows who you agreed with. A fresh pair each time protects the nights before a theft.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

function Keys({ n }: { n: Night }) {
  const mine = (k: number | null, same: number | null) => (k === null ? <dd className="muted">cannot compute</dd> : <dd className={k === same ? "sdh-hit" : ""}>{n0(k)}</dd>);
  return (
    <div className="sdh-keys">
      <dl className="pg-stats sdh-two">
        <div><dt>Agent&apos;s key</dt><dd>{n.agentKey === null ? "none made" : n0(n.agentKey)}</dd></div>
        <div><dt>Vault&apos;s key</dt><dd>{n0(n.vaultKey!)}</dd></div>
        <div><dt>Your key with the agent</dt>{mine(n.withAgent, n.agentKey)}</div>
        <div><dt>Your key with the vault</dt>{mine(n.withVault, n.vaultKey)}</div>
      </dl>
    </div>
  );
}

type G = "no" | "swap" | "search";

export default function KeyAgreementPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s), t = tonight(s), last = s.nights[s.nights.length - 1];
  const signedRefusal = s.settings.signed && (s.swaps.up || s.swaps.down);
  const theft = s.thefts[s.thefts.length - 1];
  const reset = () => { setGuess(null); dispatch({ type: "reset" }); };
  const wire = [
    { dir: "up" as const, label: "Agent → vault", real: t.A },
    { dir: "down" as const, label: "Vault → agent", real: t.B },
  ];

  return (
    <PgFrame title="You are the relay" onReset={reset}>
      <PgPredict<G>
        question="Two servers agree on a key by sending each other one number. You run the relay between them, so you can read and change both messages. They have never met. Can you read the backup without anyone noticing?"
        options={[
          { value: "no", label: "No, the key is never sent" },
          { value: "swap", label: "Yes, by sending numbers of my own" },
          { value: "search", label: "Only by trying every key" },
        ]}
        value={guess} onChange={setGuess} revealed={g.middle} answer="swap"
        explain="You agreed on one key with the agent and another with the vault. Each side did everything right, with the wrong partner. Nothing in the numbers says who made them. That takes a signature."
      />

      <div className="sdh-block">
        <span className="label">Both servers use</span>
        <div className="sdh-row">
          <PgChoice label="Length of the numbers" value={String(s.settings.digits)} onChange={(v) => dispatch({ type: "set", patch: { digits: Number(v) as 3 | 7 | 10 } })}
            options={GROUPS.map((x) => ({ value: String(x.digits), label: `${x.digits} digits` }))} />
          <PgChoice label="Signature" value={s.settings.signed ? "yes" : "no"} onChange={(v) => dispatch({ type: "set", patch: { signed: v === "yes" } })}
            options={[{ value: "no", label: "No signature" }, { value: "yes", label: "Vault signs" }]} />
          <PgChoice label="Key pairs" value={s.settings.fresh ? "yes" : "no"} onChange={(v) => dispatch({ type: "set", patch: { fresh: v === "yes" } })}
            options={[{ value: "no", label: "Vault keeps one pair" }, { value: "yes", label: "Fresh pair each night" }]} />
        </div>
      </div>

      <div className="sdh-block">
        <span className="label">Night {t.night}, on your relay</span>
        {wire.map((w) => {
          const swapped = s.swaps[w.dir];
          return (
            <div key={w.dir} className={"sdh-wire" + (swapped ? " swapped" : "")}>
              <span className="pg-place">{w.label}</span>
              <span className="sdh-num">{swapped ? <><s>{n0(w.real)}</s> <b>{n0(t.M)}</b></> : <b>{n0(w.real)}</b>}</span>
              <PgChoice label={`${w.label} message`} value={swapped ? "swap" : "pass"} onChange={(v) => dispatch({ type: "swap", patch: { [w.dir]: v === "swap" } })}
                options={[{ value: "pass", label: "Pass on" }, { value: "swap", label: "Swap for mine" }]} />
            </div>
          );
        })}
        <p className="muted sdh-small">
          {s.settings.signed ? "The vault signs both numbers it saw. The agent knows the vault's public key and checks." : "Neither server can tell whose number arrived."}
          {signedRefusal ? " You cannot sign for the vault." : ""}
        </p>
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Run tonight&apos;s backup</PgButton>
      </div>

      {last && (
        <div className="sdh-block" aria-live="polite">
          <span className="label">Night {last.night}, what each side worked out</span>
          <Keys n={last} />
          <p className={"sdh-out" + (last.read.length ? " bad" : "")}>{outcomeText[last.outcome]}. {last.read.length ? `This backup was ${last.read.map((w) => WAY[w]).join(", and ")}.` : "You could not read it."}</p>
          {searchable(last) && !last.read.includes("search") && (
            <>
              <div className="pg-actions">
                <PgButton onClick={() => dispatch({ type: "search", count: 1000 })}>Try 1,000 private numbers</PgButton>
                <PgButton onClick={() => dispatch({ type: "search", count: 1_000_000 })}>Try 1,000,000</PgButton>
              </div>
              <p className="muted sdh-small">{s.search
                ? `${n0(s.search.tried)} tried of ${n0(last.group.p - 1)}. None gives the agent's ${n0(last.A)} yet.`
                : `You recorded ${n0(last.A)} and ${n0(last.B)}. Find the x for which ${last.group.g}^x mod ${n0(last.group.p)} is the agent's number.`}</p>
            </>
          )}
          {s.search?.found != null && <p className="muted sdh-small">{n0(s.search.found)} was the agent&apos;s private number, found after {n0(s.search.tried)} {s.search.tried === 1 ? "try" : "tries"}. With it you computed the same key.</p>}
        </div>
      )}

      {s.nights.length > 0 && (
        <div className="sdh-block">
          <span className="label">Your recordings</span>
          <ul className="sdh-nights">
            {s.nights.map((n) => (
              <li key={n.night} className={n.read.length ? "bad" : ""} aria-label={`Night ${n.night}, ${n.fresh ? "fresh pair" : "kept pair"}: ${n.read.length ? n.read.map((w) => WAY[w]).join(", ") : n.outcome === "refused" ? "refused" : "sealed"}`}>
                <b>{n.night}</b><span>{n.read.length ? "read" : n.outcome === "refused" ? "refused" : "sealed"}</span>
              </li>
            ))}
          </ul>
          <PgButton onClick={() => dispatch({ type: "steal" })}>Steal the vault&apos;s disk</PgButton>
          {theft && <p className="sdh-small" aria-live="polite">{theft.opened
            ? `The disk held the vault's private number. It rebuilt the key for ${plural(theft.opened, "recorded night")} out of ${theft.nights}.`
            : `The disk held nothing that opens a recording. ${theft.fresh ? "Each night's private number was thrown away in the morning." : ""}`}</p>}
        </div>
      )}

      {s.nights.length > 0 && <div className="pg-result"><span className="label">What your relay learned</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="sdh-goals">
          <li className={g.listen ? "done" : ""}>{g.listen ? "✓" : "○"} Pass both numbers on, and see which key you can compute.</li>
          <li className={g.search ? "done" : ""}>{g.search ? "✓" : "○"} Open that backup by trying private numbers. Then try 10 digits.</li>
          <li className={g.middle ? "done" : ""}>{g.middle ? "✓" : "○"} Read a backup while both servers report success.</li>
          <li className={g.refused ? "done" : ""}>{g.refused ? "✓" : "○"} Let the vault sign, and get caught.</li>
          <li className={g.fresh ? "done" : ""}>{g.fresh ? "✓" : "○"} After a reset, run three nights with fresh pairs, then steal the disk and open none.</li>
        </ul>
      </div>

      <p className="muted sdh-small">The arithmetic is real and the numbers are tiny. Real private numbers have 256 bits or so, about 77 digits. Better methods than trying each one exist, and at that size they are far out of reach too.</p>

      <PgSources links={[
        { title: "Diffie-Hellman MITM lab", href: "https://systemslibrarian.github.io/crypto-lab-diffie-hellman-mitm/" },
        { title: "the Diffie-Hellman Visualizer", href: "https://computerscience.chemeketa.edu/courses/cs160/nine-algorithms/diffiehellman/diffiehellmanplayground/" },
      ]} />

      <style>{`
        .sdh-block { display: grid; gap: 8px; justify-items: start; }
        .sdh-row { display: flex; flex-wrap: wrap; gap: 8px; }
        .sdh-small { font-size: .82rem; margin: 0; }
        .sdh-wire { width: 100%; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
        .sdh-wire.swapped { border-color: var(--accent); }
        .sdh-num { flex: 1 1 9em; font-family: var(--f-code); font-size: .9rem; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
        .sdh-num s { color: var(--ink-2); font-size: .78rem; }
        .sdh-wire.swapped b { color: var(--accent); }
        .sdh-keys { width: 100%; }
        .sdh-two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .sdh-two dd { overflow-wrap: anywhere; }
        .sdh-two dd.sdh-hit { color: var(--pain); }
        .sdh-out { margin: 0; border-left: 3px solid var(--good); padding-left: 10px; }
        .sdh-out.bad { border-left-color: var(--pain); }
        .sdh-nights { list-style: none; margin: 0; padding: 0 !important; display: flex; flex-wrap: wrap; gap: 4px; }
        .sdh-nights li { border: 1px solid var(--line); padding: 3px 8px; display: grid; justify-items: center; font-family: var(--f-code); font-size: .7rem; min-width: 56px; }
        .sdh-nights li.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .sdh-goals { list-style: none; padding-left: 0 !important; }
        .sdh-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
