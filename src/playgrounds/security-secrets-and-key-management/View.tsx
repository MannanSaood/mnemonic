"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DOCS, ITEM, PER_HOUR, PLACES, goals, hasCopies, holds, init, nameOf, step, type Leak, type Settings, type State } from "./model";

const n0 = (x: number) => x.toLocaleString("en-US");
const count = (n: number, w: string) => `${n0(n)} ${w}${n === 1 ? "" : "s"}`;
const lasts = (h: number) => (h < 1 ? `${h * 60} minutes` : count(h, "hour"));
const size = (mb: number) => (mb >= 1000 ? `${n0(mb / 1000)} GB` : `${n0(mb)} MB`);
const setup = (s: Settings) => `${s.cred === "static" ? "permanent credential" : `credential for ${lasts(s.life)}`}, ${s.keys === "one" ? "one document key" : "a key per document"}`;
const CELL = DOCS / 40;

function Opened({ n }: { n: number }) {
  const full = Math.floor(n / CELL), some = n % CELL > 0;
  return (
    <div className="ssk-grid" role="img" aria-label={`${n0(n)} of ${n0(DOCS)} documents opened`}>
      {Array.from({ length: 40 }, (_, i) => <i key={i} className={i < full ? "on" : i === full && some ? "part" : ""} />)}
    </div>
  );
}

function why(l: Leak): string {
  if (!l.items.length) return "Nothing there. This place holds no key and no credential.";
  if (l.items.includes("docKey")) return "The document key was there. It opens every copy of every document, and shutting off a credential does not change that.";
  if (l.opened === 0) return "The credential there expires, and the documents need a key that was not in this place.";
  const cred = l.items.includes("staticCred")
    ? `The permanent credential worked for ${count(l.hours, "hour")}, until you noticed. The key service unlocked up to ${n0(PER_HOUR)} documents per hour.`
    : `The credential worked for ${lasts(l.hours)}. The key service unlocked up to ${n0(PER_HOUR)} documents per hour, and logged each one.`;
  return cred + (l.items.includes("inMemory") ? " The keys in memory opened the documents being served." : "");
}

function Result({ s }: { s: State }) {
  const worst = [...s.leaks].sort((a, b) => b.opened - a.opened || a.n - b.n)[0], best = [...s.leaks].sort((a, b) => a.opened - b.opened || b.n - a.n)[0];
  const lines: string[] = [];
  if (worst) lines.push(`Your worst leak opened ${n0(worst.opened)} documents (${nameOf(worst.place).toLowerCase()}; ${setup(worst.settings)}).`);
  if (worst && best && best.opened < worst.opened) lines.push(`Your smallest opened ${n0(best.opened)} (${nameOf(best.place).toLowerCase()}; ${setup(best.settings)}).`);
  const one = s.rotations.find((r) => r.keys === "one"), env = s.rotations.find((r) => r.keys === "envelope");
  if (one && env) lines.push(`Changing the top key rewrote ${size(one.megabytes)} with one key, and ${size(env.megabytes)} with a key per document.`);
  lines.push("Count the copies of a secret, and ask how long each one works. Then make both small.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "short" | "envelope" | "both";

export default function SecretsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s), set = s.settings, last = s.leaks[s.leaks.length - 1], rot = s.rotations[s.rotations.length - 1];
  const reset = () => { setGuess(null); dispatch({ type: "reset" }); };
  const change = (patch: Partial<Settings>) => dispatch({ type: "set", patch });

  return (
    <PgFrame title="Leak it on purpose" onReset={reset}>
      <PgPredict<G>
        question="A laptop with the service's settings file is stolen, and you notice three days later. The file holds a permanent credential and the key to all 40,000 documents. Which change makes that loss small?"
        options={[
          { value: "short", label: "Credentials that last an hour" },
          { value: "envelope", label: "A key per document, locked by a main key" },
          { value: "both", label: "It takes both" },
        ]}
        value={guess} onChange={setGuess} revealed={g.half && (g.none || g.small)} answer="both"
        explain="With an hourly credential alone, the document key is still in the file and opens everything. With separate document keys alone, the permanent credential asks the key service to unlock them for three days. With both, nothing worth stealing is copied around."
      />

      <div className="ssk-row">
        <div className="ssk-block"><span className="label">Credential of the service</span>
          <PgChoice<Settings["cred"]> label="Credential" value={set.cred} onChange={(cred) => change({ cred })}
            options={[{ value: "static", label: "Permanent" }, { value: "short", label: "Issued at run time, expires" }]} />
          {set.cred === "short" && <PgChoice label="Lifetime" value={String(set.life)} onChange={(v) => change({ life: Number(v) })}
            options={[{ value: "0.25", label: "15 min" }, { value: "1", label: "1 hour" }, { value: "12", label: "12 hours" }]} />}
        </div>
        <div className="ssk-block"><span className="label">Keys for the documents</span>
          <PgChoice<Settings["keys"]> label="Document keys" value={set.keys} onChange={(keys) => change({ keys })}
            options={[{ value: "one", label: "One key for all" }, { value: "envelope", label: "A key per document" }]} />
          <p className="muted ssk-small">{set.keys === "one" ? "The key sits next to the credential, wherever the settings are copied." : "Each is stored locked. The main key never leaves the key service."}</p>
        </div>
      </div>
      <label className="ssk-slider"><span>You notice a leak after <b>{count(set.notice, "hour")}</b></span>
        <input type="range" min={1} max={96} step={1} value={set.notice} aria-valuetext={count(set.notice, "hour")} onChange={(e) => change({ notice: Number(e.target.value) })} /></label>

      <div className="ssk-block">
        <span className="label">Where copies are, and what each one holds</span>
        <ul className="ssk-places">
          {PLACES.map((p) => {
            const items = holds(s, p.id), copied = s.copies.includes(p.id);
            return (
              <li key={p.id} className={last?.place === p.id ? "last" : ""}>
                <b>{p.name}</b>
                <span className="pg-chips">{items.length ? items.map((i) => <code key={i} className={i === "docKey" || i === "staticCred" ? "ssk-hot" : ""}>{ITEM[i].name}</code>) : <span className="muted ssk-small">nothing</span>}</span>
                <span className="ssk-do">
                  {hasCopies(set) && p.id !== "server" && <PgButton onClick={() => dispatch({ type: "copy", place: p.id })}>{copied ? "Remove the copy" : "Put it back"}</PgButton>}
                  <PgButton primary title={p.leak} onClick={() => dispatch({ type: "leak", place: p.id })}>Leak this</PgButton>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {last && (
        <div className="ssk-block" aria-live="polite">
          <span className="label">Leak {last.n}: {PLACES.find((p) => p.id === last.place)!.leak.toLowerCase()}</span>
          <Opened n={last.opened} />
          <p className="ssk-out"><b>{n0(last.opened)} of {n0(DOCS)} documents opened.</b> {why(last)}</p>
          <dl className="pg-stats ssk-two">
            <div className={last.update ? "bad" : ""}><dt>Places to update by hand</dt><dd>{last.update}</dd></div>
            <div className={last.rewrite ? "bad" : ""}><dt>Documents to encrypt again</dt><dd>{n0(last.rewrite)}</dd></div>
          </dl>
        </div>
      )}

      <div className="ssk-block">
        <PgButton onClick={() => dispatch({ type: "rotate" })}>Change the top key, as a routine</PgButton>
        {rot && <p className="ssk-small" aria-live="polite">{rot.keys === "one"
          ? `Every document was read, opened, locked with the new key and written back: ${size(rot.megabytes)}. The new key then went to ${count(rot.places, "place")}.`
          : `The key service locked 40,000 small document keys again: ${size(rot.megabytes)}. The documents stayed as they were, and no settings changed.`}</p>}
      </div>

      {(s.leaks.length > 0 || rot) && <div className="pg-result"><span className="label">What your leaks show</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="ssk-goals">
          <li className={g.all ? "done" : ""}>{g.all ? "✓" : "○"} Open all 40,000 documents with one leak.</li>
          <li className={g.half ? "done" : ""}>{g.half ? "✓" : "○"} Make only one of the two changes, and still lose everything.</li>
          <li className={g.none ? "done" : ""}>{g.none ? "✓" : "○"} Leak a place and have nothing found there.</li>
          <li className={g.small ? "done" : ""}>{g.small ? "✓" : "○"} Leak the running server and lose fewer than 2,001.</li>
          <li className={g.rotate ? "done" : ""}>{g.rotate ? "✓" : "○"} Change the top key in both designs, and compare the work.</li>
        </ul>
      </div>

      <p className="muted ssk-small">The numbers are a model: 5 MB per document, 200 bytes per locked key, {n0(PER_HOUR)} unlocks per hour, and a thief who already has the encrypted files. Removing a copy from a real repository does not take it out of the history or out of other people&apos;s clones.</p>

      <PgSources links={[
        { title: "Google Cloud's envelope encryption guide", href: "https://docs.cloud.google.com/kms/docs/envelope-encryption" },
        { title: "Vault's tutorial on static and dynamic secrets", href: "https://developer.hashicorp.com/vault/tutorials/get-started/understand-static-dynamic-secrets" },
        { title: "OWASP's Secrets Management Cheat Sheet", href: "https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html" },
      ]} />

      <style>{`
        .ssk-block { display: grid; gap: 8px; justify-items: start; align-content: start; }
        .ssk-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 12px; }
        .ssk-small { font-size: .82rem; margin: 0; }
        .ssk-slider { display: grid; gap: 4px; font-size: .9rem; }
        .ssk-slider input { width: 100%; accent-color: var(--accent); }
        .ssk-places { list-style: none; margin: 0; padding: 0 !important; width: 100%; border: 1px solid var(--line); }
        .ssk-places li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) auto; gap: 6px 10px; align-items: center; padding: 7px 8px; background: var(--bg); font-size: .88rem; }
        .ssk-places li + li { border-top: 1px solid var(--line); }
        .ssk-places li.last { box-shadow: inset 3px 0 0 var(--accent); }
        .ssk-hot { color: var(--pain); }
        .ssk-do { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
        .ssk-grid { width: 100%; display: grid; grid-template-columns: repeat(20, minmax(0, 1fr)); gap: 2px; }
        .ssk-grid i { height: 12px; border: 1px solid var(--line); background: var(--surface); }
        .ssk-grid i.on { background: var(--pain); border-color: var(--pain); }
        .ssk-grid i.part { background: linear-gradient(to right, var(--pain) 35%, transparent 35%); border-color: var(--pain); }
        .ssk-out { margin: 0; }
        .ssk-two { grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; }
        .ssk-goals { list-style: none; padding-left: 0 !important; }
        .ssk-goals li.done { color: var(--good); }
        @media (max-width: 560px) {
          .ssk-places li { grid-template-columns: minmax(0, 1fr); }
          .ssk-do { justify-content: flex-start; }
        }
      `}</style>
    </PgFrame>
  );
}
