"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, ENCS, NAMES,
  canRepeat, codePoint, hex, init, revealed, step, stored,
  type Coded, type Enc, type Form, type Guess, type Outcome, type State, type Trip,
} from "./model";

const CSS = `
.pytvb-pick { display: grid; gap: 4px; justify-items: start; }
.pytvb-input { width: 100%; max-width: 16em; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 5px 8px; font: inherit; font-size: .95rem; }
.pytvb-units { display: flex; flex-wrap: wrap; gap: 4px; }
.pytvb-unit { border: 1px solid var(--line); background: var(--surface); padding: 4px 6px; display: grid; gap: 1px; justify-items: center; min-width: 34px; }
.pytvb-unit b { font-size: 1.05rem; line-height: 1.3; }
.pytvb-unit code { font-size: .64rem; background: none; padding: 0; }
.pytvb-unit i { font-style: normal; font-family: var(--f-code); font-size: .56rem; color: var(--ink-2); }
.pytvb-unit.odd { border-color: var(--accent); }
.pytvb-unit.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.pytvb-got { margin: 0; font-size: 1.15rem; font-weight: 600; overflow-wrap: anywhere; }
.pytvb-got.bad { color: var(--pain); }
.pytvb-got.ok { color: var(--good); }
.pytvb-got code { font-size: .82rem; font-weight: 400; }
.pytvb-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pytvb-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pytvb-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pytvb-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const ENC: Record<Enc, string> = { "utf-8": "UTF-8", cp1252: "Windows-1252" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "error", label: "It stops with a UnicodeDecodeError" },
  { value: "wrong", label: "It runs, and the name is wrong" },
  { value: "right", label: "It runs, and the name is right" },
];
const encOptions = ENCS.map((e) => ({ value: e, label: ENC[e] }));
/** An accent on its own is drawn on a dotted circle. */
const glyph = (ch: string) => (/\p{M}/u.test(ch) ? `\u25cc${ch}` : ch === " " ? "\u2423" : /[\p{C}\p{Z}]/u.test(ch) ? "\u00b7" : ch);

function Units({ coded, label }: { coded: Coded; label: string }) {
  return (
    <div className="pytvb-units" role="group" aria-label={label}>
      {coded.units.map((u, i) => (
        <span key={i} className={"pytvb-unit" + (u.cp > 0x7f ? " odd" : "")}>
          <b>{glyph(u.ch)}</b><i>{codePoint(u.cp)}</i><code>{u.bytes.map(hex).join(" ")}</code>
        </span>
      ))}
      {coded.fail && <span className="pytvb-unit bad"><b>!</b><i>stops here</i><code>{coded.fail.what}</code></span>}
    </div>
  );
}

function why(t: Trip): string {
  const f = t.written.fail ?? t.read?.fail;
  switch (t.outcome) {
    case "write-error": return `${f!.reason}. The writer stops, and no file is made.`;
    case "read-error": return t.config.reader === "utf-8"
      ? `Byte ${f!.what} at position ${f!.at}: ${f!.reason}. UTF-8 has rules about which bytes may follow each other, and these bytes break them. The error is the good case.`
      : `Byte ${f!.what} at position ${f!.at} is one of the five that Windows-1252 leaves empty. That was luck. Most letters give no error here.`;
    case "garbled": return `Each accented letter was written as two bytes or more, and the reader took every byte for a character. To Windows-1252 these are ordinary characters, so there is nothing to complain about.`;
    case "twin": return `The text arrived exactly as it was sent. It is ${[...t.got!].length} code points long, and the name in the customer table is ${[...stored(t.config.name)].length}. They look the same and are not equal.`;
    case "found":
      if (t.config.writer !== t.config.reader) return "Every character here is ASCII, and both encodings use the same bytes for ASCII. This is why the wrong encoding passes a test with plain names.";
      return t.config.tidy && t.config.form === "NFD" ? "The letter and its accent were joined into one code point on the way in, so the two names are equal." : "Both sides used the same encoding, so the text that comes out is the text that went in.";
  }
}

const OUT: Record<Outcome, string> = { found: "customer found", twin: "not found, looks right", garbled: "not found, no error", "write-error": "UnicodeEncodeError", "read-error": "UnicodeDecodeError" };

function Takeaway({ st }: { st: State }) {
  const n = st.trips.length, silent = st.trips.filter((t) => t.outcome === "garbled" || t.outcome === "twin"), loud = st.trips.filter((t) => t.outcome === "read-error" || t.outcome === "write-error").length;
  if (n < 2) return <p className="pg-note">Send at least two files, with different settings.</p>;
  return (
    <p className="pg-takeaway">
      You sent {n} files. {silent.length} went wrong without an error{silent.length > 0 ? ` (one of them made "${silent[silent.length - 1].got}")` : ""}, and {loud} stopped with one.{" "}
      The bytes never say how they were written, so the reader has to know. Name the encoding where bytes come in and where they go out, bring the text into one form at the same place, and use only text in between.
    </p>
  );
}

export default function TextVsBytes() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config, t = st.last;
  const good = t?.outcome === "found";
  return (
    <PgFrame title="A name goes through a file" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A partner writes a customer&apos;s name to a file. Your job reads it and looks the customer up. <b>Choose the encoding on each side and send the file.</b>
      </p>

      <PgPredict<Guess>
        question="The partner writes José in UTF-8. Your job reads the file as Windows-1252. What happens?"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="wrong"
        explain="UTF-8 writes é as two bytes, C3 and A9. In Windows-1252 those are the characters Ã and ©, so the reader is content and your table gets JosÃ©." />

      <div className="pg-card">
        <div className="pytvb-pick">
          <span className="label">The name</span>
          <PgChoice label="The name" value={c.name} onChange={(name) => dispatch({ type: "name", name })} options={NAMES.map((n) => ({ value: n as string, label: n }))} />
          <input className="pytvb-input" aria-label="Or type a name" value={c.name} onChange={(e) => dispatch({ type: "name", name: e.target.value })} />
        </div>
        <div className="pytvb-pick">
          <span className="label">Accents are stored as</span>
          <PgChoice<Form> label="Accents are stored as" value={c.form} onChange={(form) => dispatch({ type: "form", form })} options={[{ value: "NFC", label: "one code point" }, { value: "NFD", label: "letter + accent" }]} />
        </div>
        <div className="pytvb-pick">
          <span className="label">The partner writes</span>
          <PgChoice<Enc> label="The partner writes" value={c.writer} onChange={(enc) => dispatch({ type: "writer", enc })} options={encOptions} />
        </div>
        <div className="pytvb-pick">
          <span className="label">Your job reads</span>
          <PgChoice<Enc> label="Your job reads" value={c.reader} onChange={(enc) => dispatch({ type: "reader", enc })} options={encOptions} />
        </div>
        <div className="pytvb-pick">
          <span className="label">After reading</span>
          <PgChoice label="After reading" value={c.tidy ? "nfc" : "raw"} onChange={(v) => dispatch({ type: "tidy", on: v === "nfc" })} options={[{ value: "raw", label: "use it as it is" }, { value: "nfc", label: "normalize to NFC" }]} />
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "send" })} disabled={!c.name}>Send the file</PgButton>
          <PgButton onClick={() => dispatch({ type: "again" })} disabled={!canRepeat(st)}>Send the result on</PgButton>
        </div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">{t && t.round > 1 ? `What happened, trip ${t.round}` : "What happened"}</span>
        {!t && <p className="pg-empty">Not sent yet with these settings.</p>}
        {t && (
          <>
            <span className="label">Written as {ENC[t.config.writer]}: character, code point, bytes</span>
            <Units coded={t.written} label="What the partner wrote" />
            {t.read && (
              <>
                <span className="label">The same bytes, read as {ENC[t.config.reader]}</span>
                <Units coded={t.read} label="What your job read" />
              </>
            )}
            <p className={"pytvb-got " + (good ? "ok" : "bad")}>{t.got === null ? "" : `${t.got} `}<code>{OUT[t.outcome]}</code></p>
            <p className="pg-note">{why(t)}</p>
          </>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pytvb-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st) ? "met" : ""}>{ch.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your files showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "Pragmatic Unicode", href: "https://nedbatchelder.com/text/unipain.html" },
        { title: "the Encoding Explorer", href: "https://werat.dev/encoding-explorer" },
        { title: "the Python Unicode HOWTO", href: "https://docs.python.org/3/howto/unicode.html" },
      ]} />
    </PgFrame>
  );
}
