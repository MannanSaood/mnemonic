"use client";
import { useMemo, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CUTS, currentGuess, currentOpened, goals, init, rivalBid, step, type Bits, type Cut, type State } from "./model";

const eur = (n: number) => `€${n.toLocaleString("en-US")}`;
const head = (c: bigint, bits: Bits) => c.toString(16).padStart(bits / 4, "0").slice(0, 24).replace(/(.{4})/g, "$1 ").trim();

function Result({ s }: { s: State }) {
  const read = s.guesses.filter((g) => g.price !== null), cut = s.opened.filter((o) => o.mine !== null), last = cut[cut.length - 1];
  const failed = s.opened.length - cut.length, blind = s.guesses.filter((g) => g.price === null);
  const lines: string[] = [];
  if (read.length) lines.push(`You read a sealed price with ${read[read.length - 1].tries} guesses.`);
  if (last) lines.push(`You turned ${eur(last.rival)} into ${eur(last.mine!)} without opening the bid.`);
  if ([...read, ...cut].some((x) => x.bits === 3072)) lines.push("A key of 3,072 bits did not get in your way.");
  if (blind.length) lines.push(`Against OAEP, ${blind[blind.length - 1].tries} guesses gave no match.`);
  if (failed) lines.push(`${failed === 1 ? "One changed bid was" : `${failed} changed bids were`} thrown out when the buyer opened ${failed === 1 ? "it" : "them"}.`);
  lines.push(blind.length || failed ? "The key makes RSA hard to undo. The padding makes it safe to use." : "You never needed the private key. Everything here used the public one.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "nothing" | "read" | "both";

export default function RsaPaddingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const [cut, setCut] = useState<Cut>(10);
  const [first, second] = useMemo(() => [rivalBid(s), rivalBid(s, 2)], [s.bits, s.padding, s.round]); // eslint-disable-line react-hooks/exhaustive-deps
  const g = goals(s), found = currentGuess(s), opened = currentOpened(s);
  const reset = () => { setGuess(null); setCut(10); dispatch({ type: "reset" }); };

  return (
    <PgFrame title="Beat a sealed bid" onReset={reset}>
      <PgPredict<G>
        question="Bids are encrypted with the buyer's public RSA key of 2,048 bits, with no padding. The portal shows the sealed bids to everyone. The lowest price wins. You have the public key only. What can you do with a rival's sealed bid?"
        options={[
          { value: "nothing", label: "Nothing until it is opened" },
          { value: "read", label: "Find out the price, no more" },
          { value: "both", label: "Find the price, and bid exactly 10% less without it" },
        ]}
        value={guess} onChange={setGuess} revealed={g.read && g.undercut} answer="both"
        explain="Anyone can seal a price, so you can seal each likely one and compare. And RSA is a power, so multiplying two sealed numbers multiplies the prices inside. Neither trick touches the key."
      />

      <div className="srp-block">
        <span className="label">Bids are sealed with</span>
        <div className="srp-row">
          <PgChoice label="Padding" value={s.padding} onChange={(padding) => dispatch({ type: "set", patch: { padding } })}
            options={[{ value: "none", label: "RSA alone" }, { value: "oaep", label: "RSA with OAEP" }]} />
          <PgChoice label="Key length" value={String(s.bits) as "2048" | "3072"} onChange={(b) => dispatch({ type: "set", patch: { bits: Number(b) as Bits } })}
            options={[{ value: "2048", label: "2,048 bits" }, { value: "3072", label: "3,072 bits" }]} />
        </div>
      </div>

      <div className="srp-block">
        <span className="label">Tender {s.round}, the rival&apos;s sealed bid</span>
        <code className="srp-bid">{head(first, s.bits)} …</code>
        <p className="muted srp-small">The same price sealed a second time: <code>{head(second, s.bits).slice(0, 14)} …</code> {first === second ? "It is identical." : "It looks different."}</p>
      </div>

      <div className="srp-two">
        <div className="srp-card">
          <span className="label">1. Find the price</span>
          <p className="srp-small">Seal every price from €100,000 to €500,000 in steps of €1,000, and compare with the rival&apos;s bid.</p>
          <PgButton primary onClick={() => dispatch({ type: "guess" })}>Try all likely prices</PgButton>
          <div aria-live="polite">
            {found && (found.price !== null
              ? <p className="srp-out bad">Match after {found.tries} tries. The rival bids <b>{eur(found.price)}</b>.</p>
              : <p className="srp-out">{found.tries} tries, no match. Each sealing uses new random bytes, so even the right price looks different.</p>)}
          </div>
        </div>
        <div className="srp-card">
          <span className="label">2. Undercut it unseen</span>
          <p className="srp-small">Multiply the sealed bid with a sealed factor, hand it in as yours, and let the buyer open both.</p>
          <div className="srp-row">
            <PgChoice label="Bid lower by" value={String(cut) as "1" | "10" | "25"} onChange={(c) => setCut(Number(c) as Cut)}
              options={CUTS.map((c) => ({ value: String(c) as "1" | "10" | "25", label: `${c}% less` }))} />
            <PgButton primary onClick={() => dispatch({ type: "undercut", cut })}>Hand it in</PgButton>
          </div>
          <div aria-live="polite">
            {opened && (
              <div className={"srp-out" + (opened.mine !== null ? " bad" : "")}>
                <dl className="srp-bids"><div><dt>Rival</dt><dd>{eur(opened.rival)}</dd></div><div><dt>You</dt><dd>{opened.mine !== null ? eur(opened.mine) : "invalid"}</dd></div></dl>
                <p>{opened.mine !== null ? `Exactly ${opened.cut}% less. You win the tender.` : "The padding inside is destroyed. The buyer refuses the bid."}</p>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "next" })}>Next tender, new price</PgButton></div>

      {(s.guesses.length > 0 || s.opened.length > 0) && <div className="pg-result"><span className="label">What the public key was enough for</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="srp-goals">
          <li className={g.read ? "done" : ""}>{g.read ? "✓" : "○"} Find the rival&apos;s price.</li>
          <li className={g.undercut ? "done" : ""}>{g.undercut ? "✓" : "○"} Win a tender by multiplying.</li>
          <li className={g.longer ? "done" : ""}>{g.longer ? "✓" : "○"} Do both against the longer key.</li>
          <li className={g.padded ? "done" : ""}>{g.padded ? "✓" : "○"} Try both against OAEP.</li>
        </ul>
      </div>

      <p className="muted srp-small">The keys, the arithmetic and OAEP are real and run in your browser. The random bytes come from a simple generator, so that the page repeats. Never write this yourself for a product.</p>

      <PgSources links={[
        { title: "When Textbook RSA is Used to Protect the Privacy of Hundreds of Millions of Users", href: "https://arxiv.org/pdf/1802.03367" },
        { title: "the RSA and OAEP notebook of Cryptography From First Principles", href: "https://cocalc.com/github/duyuefeng0708/Cryptography-From-First-Principle/blob/main/foundations/04-number-theory-rsa/connect/rsa-oaep-padding.ipynb" },
      ]} />

      <style>{`
        .srp-block { display: grid; gap: 8px; justify-items: start; }
        .srp-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .srp-small { margin: 0; font-size: .84rem; overflow-wrap: anywhere; }
        .srp-bid { display: block; width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--line); background: var(--bg); overflow-wrap: anywhere; white-space: normal; }
        .srp-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
        .srp-card { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; justify-items: start; min-width: 0; }
        .srp-out { margin: 0; border-left: 3px solid var(--good); padding-left: 10px; font-size: .95rem; }
        .srp-out.bad { border-left-color: var(--pain); }
        .srp-out p { margin: 4px 0 0; }
        .srp-bids { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 18px; }
        .srp-bids div { display: grid; }
        .srp-bids dt { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
        .srp-bids dd { margin: 0; font-family: var(--f-code); font-weight: 600; }
        .srp-goals { list-style: none; padding-left: 0 !important; }
        .srp-goals li.done { color: var(--good); }
        @media (max-width: 640px) { .srp-two { grid-template-columns: 1fr; } }
      `}</style>
    </PgFrame>
  );
}
