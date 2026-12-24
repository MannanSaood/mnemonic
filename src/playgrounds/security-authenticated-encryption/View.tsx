"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  LEN, altText, altered, combine, flipped, goals, init, mine, step, theirs,
  type Delivery, type Protect, type State,
} from "./model";

const num = (n: number) => n.toLocaleString("en-US");
const hex = (n: number, w = 2) => n.toString(16).padStart(w, "0");
const show = (c: string) => (c >= " " && c <= "~" ? c : "·");
const bits = (n: number) => `${n} bit${n === 1 ? "" : "s"}`;

function Lanes({ s, pick }: { s: State; pick: (i: number) => void }) {
  const text = altText(s), cipher = altered(s);
  return (
    <div className="sae-lanes" role="group" aria-label="Your payout, byte by byte">
      {Array.from({ length: LEN }, (_, i) => (
        <button key={i} className={"sae-cell" + (s.flips[i] ? " hit" : "")} aria-pressed={s.at === i} onClick={() => pick(i)}
          aria-label={`Byte ${i + 1}: ${hex(cipher[i])}, decrypts to ${text[i] === " " ? "space" : show(text[i])}`}>
          <b>{show(text[i])}</b><span>{hex(cipher[i])}</span>
        </button>
      ))}
    </div>
  );
}

function Outcome({ d }: { d: Delivery }) {
  const changed = d.flips > 0;
  if (!d.accepted) return <p><b>Refused.</b> The tag does not fit the ciphertext, so the bank stops before it decrypts anything.{d.forged && d.tries > 0 ? ` None of your ${d.tries} worked-out tags fitted either.` : ""}</p>;
  if (d.paid === null) return <p><b>Accepted, then unreadable.</b> The bank decrypted &quot;{Array.from(d.read ?? "", show).join("")}&quot; and could not make a payout of it. It had no way to tell tampering from a bug.</p>;
  return (
    <p><b className={changed ? "sae-bad" : ""}>Paid {num(d.paid)}.</b>{" "}
      {!changed ? "The message arrived as it was sent."
        : d.forged ? `You asked for ${num(d.asked)}. Tag ${d.tries} of those you worked out fitted, so the bank took the changed message for a real one.`
          : `You asked for ${num(d.asked)} and changed ${bits(d.flips)} without the key. Nothing in the message told the bank.`}
    </p>
  );
}

function Result({ s }: { s: State }) {
  const got = s.log.filter((d) => d.paid !== null && d.paid !== d.asked && d.accepted);
  const plain = got.find((d) => d.protect === "only"), forged = got.find((d) => d.forged);
  const refused = s.log.filter((d) => !d.accepted).length;
  const lines: string[] = [];
  if (plain) lines.push(`With encryption alone, ${bits(plain.flips)} turned your ${num(plain.asked)} into ${num(plain.paid!)}.`);
  if (refused) lines.push(`The tag stopped ${refused === 1 ? "one changed message" : `${refused} changed messages`}.`);
  if (s.leaked) lines.push(`One repeated nonce showed you another customer's payout of ${num(Number(s.leaked.slice(4, 11)))}.`);
  if (forged) lines.push("The same repeat gave you a tag that the bank accepted.");
  lines.push("Encryption hides a message. Only a tag shows that nobody changed it, and only while no nonce is used twice.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "error" | "garbage" | "one";

export default function AeadPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s);
  const last = s.log[s.log.length - 1];
  const n = flipped(s);
  const other = theirs(s);
  const byte = altered(s)[s.at];

  return (
    <PgFrame title="Change it without the key" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<G>
        question="You run the queue that carries encrypted payouts to a bank. You have no key. You flip one bit in the encrypted amount. What does the bank get when it decrypts?"
        options={[
          { value: "error", label: "An error" },
          { value: "garbage", label: "Scrambled text" },
          { value: "one", label: "The same message, one character changed" },
        ]}
        value={guess} onChange={setGuess} revealed={s.log.some((d) => d.protect === "only" && d.flips > 0)} answer="one"
        explain="This kind of encryption combines each bit of text with one secret bit. Flip a bit of the result and the same bit of the text flips. No other bit is touched, and nothing fails."
      />

      <div className="sae-controls">
        <div><span className="label">Messages have</span>
          <PgChoice<Protect> label="Protection" value={s.protect} onChange={(value) => dispatch({ type: "protect", value })}
            options={[{ value: "only", label: "Encryption only" }, { value: "tag", label: "Encryption and a tag" }]} />
        </div>
        <div><span className="label">Nonce</span>
          <PgChoice<string> label="Nonce" value={s.reuse ? "same" : "fresh"} onChange={(v) => dispatch({ type: "reuse", value: v === "same" })}
            options={[{ value: "fresh", label: "New for each message" }, { value: "same", label: "Used twice" }]} />
        </div>
        <label><span className="label">You asked to be paid</span>
          <input type="number" min={0} max={9999999} value={s.amount} onChange={(e) => dispatch({ type: "amount", value: Number(e.target.value) })} />
        </label>
      </div>

      <div className="pg-card">
        <span className="label">Your own payout in the queue</span>
        <Lanes s={s} pick={(index) => dispatch({ type: "at", index })} />
        <p className="sae-small muted">Below: the encrypted bytes, which you can change. Above: what each decrypts to. You asked for this payout, so you know its text.</p>
        <div className="sae-bits" role="group" aria-label={`Bits of encrypted byte ${s.at + 1}`}>
          <span className="sae-small">Byte {s.at + 1}, flip a bit:</span>
          {[7, 6, 5, 4, 3, 2, 1, 0].map((b) => (
            <button key={b} className={s.flips[s.at] & (1 << b) ? "hit" : ""} aria-pressed={(s.flips[s.at] & (1 << b)) !== 0}
              aria-label={`Bit ${b}, now ${(byte >> b) & 1}`} onClick={() => dispatch({ type: "bit", bit: b })}>{(byte >> b) & 1}</button>
          ))}
        </div>
        <p className="sae-small">Nonce {mine(s).nonce}.{s.protect === "tag" && <> Tag <code>{hex(mine(s).tag, 4)}</code>{s.forged && s.forged.length > 0 && <>, replaced by {s.forged.map((t) => <code key={t} className="sae-new">{hex(t, 4)}</code>)}</>}.</>} {n === 0 ? "Unchanged." : `${bits(n)} changed.`}</p>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "deliver" })}>Deliver to the bank</PgButton>
          <PgButton onClick={() => dispatch({ type: "clear" })} disabled={n === 0}>Undo changes</PgButton>
        </div>
        {last && <div key={s.log.length} className={"sae-out" + (last.accepted && last.flips > 0 ? " bad" : "")} aria-live="polite"><Outcome d={last} /></div>}
      </div>

      <div className="pg-card">
        <span className="label">Another customer&apos;s payout in the queue</span>
        <p className="sae-hex">{other.cipher.map((c) => hex(c)).join(" ")}</p>
        <p className="sae-small">Nonce {other.nonce}{s.reuse ? ", the same as yours" : ""}.{s.protect === "tag" && <> Tag <code>{hex(other.tag, 4)}</code>.</>}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "combine" })}>Combine it with yours</PgButton>
          {s.protect === "tag" && <PgButton onClick={() => dispatch({ type: "forge" })} disabled={n === 0} title={n === 0 ? "Change your payout first" : undefined}>Work out a tag for your change</PgButton>}
        </div>
        {s.combined && (
          <div aria-live="polite">
            <p className="sae-hex big">{Array.from(combine(s), show).join("")}</p>
            <p className="sae-small">{s.reuse ? "The same nonce made the same secret bits. They cancel when you combine the two, and your own known text gives you the other." : "Each nonce made its own secret bits. They do not cancel, and what is left is noise."}</p>
          </div>
        )}
        {s.forged && (
          <p className="sae-small" aria-live="polite">{s.reuse
            ? `Both tags hide behind the same secret number. Subtracting them removes it, and ${s.forged.length} ${s.forged.length === 1 ? "tag fits" : "tags fit"} what is left. Deliver, and the bank says which is right.`
            : `Each tag hides behind its own secret number, so subtracting them removes nothing. ${s.forged.length === 0 ? "No candidate came out." : `The ${s.forged.length} that came out are guesses.`} Deliver to check.`}</p>
        )}
      </div>

      {s.log.some((d) => d.flips > 0) && <div className="pg-result"><span className="label">What you did without a key</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="sae-goals">
          <li className={g.raise ? "done" : ""}>{g.raise ? "✓" : "○"} Get paid more than you asked for.</li>
          <li className={g.refused ? "done" : ""}>{g.refused ? "✓" : "○"} Add the tag and have the same change refused.</li>
          <li className={g.leak ? "done" : ""}>{g.leak ? "✓" : "○"} Use a nonce twice and read the other customer&apos;s payout.</li>
          <li className={g.forge ? "done" : ""}>{g.forge ? "✓" : "○"} With the tag on, get a changed payout accepted.</li>
        </ul>
      </div>

      <p className="muted sae-small">The cipher and tag are toys with the same structure as AES-GCM and ChaCha20-Poly1305. The tag is 16 bits here so that the search is instant; real tags are normally 128 bits. Everything runs in your browser.</p>

      <PgSources links={[
        { title: "Bit-flipping attack", href: "https://en.wikipedia.org/wiki/Bit-flipping_attack" },
        { title: "AES modes lab", href: "https://systemslibrarian.github.io/crypto-lab-aes-modes" },
      ]} />

      <style>{`
        .sae-controls { display: flex; flex-wrap: wrap; gap: 10px 18px; }
        .sae-controls > * { display: grid; gap: 4px; align-content: start; justify-items: start; }
        .sae-controls input { font-family: var(--f-code); font-size: .85rem; padding: 4px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); width: 9em; }
        .sae-lanes { display: grid; grid-template-columns: repeat(auto-fill, minmax(30px, 1fr)); gap: 3px; }
        .sae-cell { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 3px 0; display: grid; justify-items: center; font-family: var(--f-code); min-width: 0; }
        .sae-cell b { font-size: .95rem; min-height: 1.4em; }
        .sae-cell span { font-size: .66rem; color: var(--ink-2); }
        .sae-cell.hit { background: var(--pain-bg); border-color: var(--pain); }
        .sae-cell.hit b, .sae-cell.hit span { color: var(--pain); }
        .sae-cell[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -2px; }
        .sae-bits { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
        .sae-bits button { font-family: var(--f-code); font-size: .85rem; width: 28px; height: 28px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 0; }
        .sae-bits button.hit { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); font-weight: 700; }
        .sae-small { font-size: .8rem; margin: 0; }
        .sae-hex { margin: 0; font-family: var(--f-code); font-size: .78rem; overflow-wrap: anywhere; }
        .sae-hex.big { font-size: .95rem; font-weight: 600; white-space: pre-wrap; }
        .sae-out { border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; }
        .sae-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .sae-out p { margin: 0; font-size: .95rem; }
        .sae-bad { color: var(--pain); }
        .sae-new { color: var(--pain); margin-left: 4px; }
        .sae-goals { list-style: none; padding-left: 0 !important; }
        .sae-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
