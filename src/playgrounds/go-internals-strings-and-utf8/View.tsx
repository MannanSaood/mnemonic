"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BATCH_MB, MAX_BATCHES, NAMES, WAYS, avatar, bytesOf, clusters, codePoint, heldMB, hex, init, pinned, right, runes, step, textBytes, type Piece, type State, type Way } from "./model";

type Guess = "bytes" | "all" | "none";
const WAY: Record<Way, string> = { byte: "name[:1]", rune: "first code point", cluster: "first cluster" };
const show = (t: string) => (t === "\u200d" ? "ZWJ" : t === "\u0301" ? "◌\u0301" : t === " " ? "␣" : t);

function Row({ label, parts, cols }: { label: string; parts: Piece[]; cols: string }) {
  return (
    <div className="gistr-row">
      <span className="gistr-name">{label}: {parts.length}</span>
      <div className="gistr-cells" style={{ gridTemplateColumns: cols }}>
        {parts.map((p) => <span key={p.at} style={{ gridColumn: `${p.at + 1} / span ${p.bytes.length}` }}>{show(p.text)}</span>)}
      </div>
    </div>
  );
}

function ByteNote({ st }: { st: State }) {
  const n = NAMES[st.name], rs = runes(n);
  if (st.at === null) return <p className="pg-note">Click a byte to index the string there.</p>;
  const b = bytesOf(n)[st.at], r = [...rs].reverse().find((x) => x.at <= st.at!)!;
  return (
    <p className="gistr-note" aria-live="polite">
      <code>name[{st.at}]</code> is the byte <b>0x{hex(b)}</b>, the number {b}.{" "}
      {r.at === st.at
        ? <>A code point starts here, so range stops at {r.at} and gives {codePoint(r.text)}.</>
        : <>It is byte {st.at - r.at + 1} of {r.bytes.length} of {codePoint(r.text)}. range never stops here. It goes from {r.at} to {r.at + r.bytes.length}.</>}
    </p>
  );
}

export default function StringsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const n = NAMES[st.name], bytes = bytesOf(n);
  const cols = `repeat(${bytes.length}, minmax(0, 1fr))`;
  const kept = st.batches.length, mb = heldMB(st);
  const goals: [string, boolean][] = [
    ["Click a byte that range never stops at", st.found.inside],
    ["Find a name that the first code point gets wrong", st.tried.some((i) => !avatar(NAMES[i], "rune").ok)],
    ["Keep names and hold whole batches with them", st.found.leak],
    ["Keep names and let the batches go", st.found.freed],
  ];
  return (
    <PgFrame title="What is in a string?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="An import reads ten batches of 4 MB, each as one string. From each batch you keep only one short name, cut out with a slice expression. How much memory stays in use?"
        options={[{ value: "bytes", label: "Under 1 KB" }, { value: "all", label: "About 40 MB" }, { value: "none", label: "Nothing" }]}
        value={guess} onChange={setGuess} revealed={pinned(st) > 0} answer="all"
        explain={<>A slice of a string is a pointer and a length into the same bytes. While one short piece is in use, its whole batch is.</>}
      />

      <div className="pg-card">
        <span className="label">Keep names from the batches</span>
        <PgChoice<"slice" | "clone"> label="How the name is kept" value={st.clone ? "clone" : "slice"} onChange={(v) => dispatch({ type: "clone", on: v === "clone" })}
          options={[{ value: "slice", label: "keep line[a:b]" }, { value: "clone", label: "keep strings.Clone(line[a:b])" }]} />
        <div className="pg-actions">
          <PgButton primary disabled={kept >= MAX_BATCHES} onClick={() => dispatch({ type: "batches", n: 1 })}>Read 1 batch</PgButton>
          <PgButton disabled={kept >= MAX_BATCHES} onClick={() => dispatch({ type: "batches", n: 10 })}>Read 10 batches</PgButton>
        </div>
        {kept > 0 && (
          <div className="gistr-heap" role="img" aria-label={`${pinned(st)} of ${kept} batches still in memory`}>
            {st.batches.map((b, i) => <span key={i} className={b.clone ? "free" : ""}>{!b.clone && <i />}</span>)}
          </div>
        )}
        <p className="pg-note">{kept === 0 ? "Each box will be one batch of 4 MB." : "Filled box: a batch in memory, with the kept name marked in it. Dashed box: a batch that was freed."}</p>
        <dl className="pg-stats gistr-stats">
          <div><dt>names kept</dt><dd>{kept}</dd></div>
          <div><dt>their text</dt><dd>{textBytes(st)} B</dd></div>
          <div className={mb ? "bad" : ""}><dt>memory held</dt><dd>{mb ? `${mb} MB` : kept ? "< 1 KB" : "0"}</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Look inside one name</span>
        <PgChoice<string> label="Name" value={String(st.name)} onChange={(v) => dispatch({ type: "name", i: Number(v) })} options={NAMES.map((x, i) => ({ value: String(i), label: x.label }))} />
        <Row label="People see" parts={clusters(n)} cols={cols} />
        <Row label="range gives" parts={runes(n)} cols={cols} />
        <div className="gistr-row">
          <span className="gistr-name">len(name): {bytes.length}</span>
          <div className="gistr-cells" style={{ gridTemplateColumns: cols }}>
            {bytes.map((b, i) => <button key={i} aria-pressed={st.at === i} aria-label={`byte ${i}`} onClick={() => dispatch({ type: "at", i })}>{hex(b)}</button>)}
          </div>
        </div>
        <ByteNote st={st} />
        <span className="label">The avatar, three ways</span>
        <div className="gistr-avatars">
          {WAYS.map((w) => {
            const a = avatar(n, w);
            return <div key={w} className={a.ok ? "" : "bad"}><b>{a.text}</b><span>{WAY[w]}</span><span>{a.ok ? "right" : "wrong"}</span></div>;
          })}
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your run, in your numbers</span>
        <p>
          You looked at {st.tried.length} {st.tried.length === 1 ? "name" : "names"}. <code>name[:1]</code> drew {right(st, "byte")} of them right, and the first code point {right(st, "rune")}.
          {kept > 0 && <> You kept {kept} {kept === 1 ? "name" : "names"}, {textBytes(st)} bytes of text, and they hold <b>{mb ? `${mb} MB` : "less than 1 KB"}</b>.</>}
        </p>
        <p className="pg-takeaway">A string is a pointer and a length over bytes. Lengths and indexes count bytes, and a piece of a string keeps all {BATCH_MB} MB behind it until you copy the piece.</p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="gistr-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "the Go blog on strings, bytes and runes", href: "https://go.dev/blog/strings" },
        { title: "Go by Example on strings and runes", href: "https://gobyexample.com/strings-and-runes" },
      ]} />
      <style>{`
        .gistr-row { display: grid; gap: 2px; min-width: 0; }
        .gistr-name { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
        .gistr-cells { display: grid; gap: 2px; min-width: 0; }
        .gistr-cells > * { border: 1px solid var(--line); background: var(--surface); color: var(--ink); min-height: 28px; padding: 0; display: grid; place-items: center; font-family: var(--f-code); font-size: .62rem; min-width: 0; overflow: hidden; }
        .gistr-cells > button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); }
        .gistr-note { margin: 0; font-size: .92rem; }
        .gistr-avatars { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
        .gistr-avatars > div { border: 1px solid var(--good); background: var(--surface); padding: 6px 4px; display: grid; justify-items: center; text-align: center; gap: 2px; min-width: 0; }
        .gistr-avatars > div.bad { border-color: var(--pain); background: var(--pain-bg); }
        .gistr-avatars b { font-size: 1.5rem; line-height: 1.3; }
        .gistr-avatars span { font-family: var(--f-code); font-size: .64rem; }
        .gistr-heap { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 3px; }
        .gistr-heap > span { height: 20px; border: 1px solid var(--pain); background: var(--pain-bg); position: relative; }
        .gistr-heap > span.free { border: 1px dashed var(--line); background: transparent; }
        .gistr-heap i { position: absolute; left: 30%; top: 0; bottom: 0; width: 3px; background: var(--accent); }
        .gistr-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .gistr-goals { list-style: none; padding-left: 0 !important; }
        .gistr-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
