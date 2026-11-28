"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CHALLENGES, MAX_CUSTOM_BYTES, SAMPLES, analyse, charAt, debugChar, goPreview, isCharBoundary, isExtender, jsPreview,
  pythonPreview, revealed, step, init, type Guess, type OtherRun, type SampleId, type State,
} from "./model";

const CSS = `
.slices-and-strings-mem { border: 1px solid var(--line); background: var(--surface); padding: 10px; display: grid; gap: 10px; min-width: 0; }
.slices-and-strings-ptrs { display: grid; gap: 4px; }
.slices-and-strings-ptr { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; border: 1px solid var(--line); background: var(--bg); padding: 4px 8px; font-family: var(--f-code); font-size: .76rem; }
.slices-and-strings-ptr b { font-weight: 700; }
.slices-and-strings-ptr .slices-and-strings-f { border: 1px solid var(--accent); color: var(--accent); padding: 0 5px; }
.slices-and-strings-ptr.bad .slices-and-strings-f.len { border-color: var(--pain); color: var(--pain); }
.slices-and-strings-ptr.good .slices-and-strings-f.len { border-color: var(--good); color: var(--good); }
.slices-and-strings-ptr small { color: var(--ink-2); font-family: var(--f-text); font-size: .8rem; }
.slices-and-strings-heap { display: flex; flex-wrap: wrap; gap: 6px 3px; align-items: flex-end; }
.slices-and-strings-char { display: grid; gap: 2px; justify-items: stretch; }
.slices-and-strings-glyph { text-align: center; font-size: .95rem; min-height: 1.3em; border-bottom: 2px solid var(--line); }
.slices-and-strings-glyph.wide { border-bottom-color: var(--accent); }
.slices-and-strings-glyph.ext { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
.slices-and-strings-bytes { display: flex; }
.slices-and-strings-cell { width: 30px; padding: 2px 0; display: grid; justify-items: center; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .7rem; cursor: pointer; position: relative; transition: background .15s var(--ease); }
.slices-and-strings-cell + .slices-and-strings-cell { border-left-style: dotted; }
.slices-and-strings-cell i { font-style: normal; font-size: .56rem; color: var(--ink-2); }
.slices-and-strings-cell.in { background: var(--hl); }
.slices-and-strings-cell.cont { color: var(--ink-2); }
.slices-and-strings-cell.endok { box-shadow: 3px 0 0 0 var(--good); z-index: 1; }
.slices-and-strings-cell.endbad { box-shadow: 3px 0 0 0 var(--pain); z-index: 1; }
.slices-and-strings-cell.startmark { box-shadow: -3px 0 0 0 var(--good); }
.slices-and-strings-cell:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.slices-and-strings-drag { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.slices-and-strings-drag input[type=range] { flex: 1 1 160px; min-width: 120px; accent-color: var(--accent); }
.slices-and-strings-status { margin: 0; font-size: .9rem; }
.slices-and-strings-status.bad { color: var(--pain); }
.slices-and-strings-status.good { color: var(--good); }
.slices-and-strings-text { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.slices-and-strings-text input { flex: 1 1 200px; min-width: 0; font: inherit; padding: 4px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
.slices-and-strings-panic { margin: 0; padding: 8px 10px; border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); font-family: var(--f-code); font-size: .78rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.slices-and-strings-ok { margin: 0; padding: 8px 10px; border: 1px solid var(--good); background: var(--good-bg); font-size: .92rem; overflow-wrap: anywhere; }
.slices-and-strings-ok code { font-family: var(--f-code); }
.slices-and-strings-fresh { animation: pg-hop .35s var(--ease) both; }
.slices-and-strings-table { width: 100%; border-collapse: collapse; font-size: .82rem; }
.slices-and-strings-table th, .slices-and-strings-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.slices-and-strings-table th { font-family: var(--f-code); font-size: .6rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); font-weight: 600; }
.slices-and-strings-table td code { font-family: var(--f-code); font-size: .76rem; }
.slices-and-strings-table td.bad { color: var(--pain); font-weight: 600; }
.slices-and-strings-table td.good { color: var(--good); }
.slices-and-strings-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.slices-and-strings-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.slices-and-strings-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.slices-and-strings-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .slices-and-strings-fresh { animation: none; } .slices-and-strings-cell { transition: none; } }
`;

const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, "0");
const plural = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

function glyph(cp: number): { label: string; ext: boolean } {
  if (cp === 0x20) return { label: "␠", ext: false };
  if (isExtender(cp) || debugChar(cp).startsWith("'\\u")) return { label: `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`, ext: true };
  return { label: String.fromCodePoint(cp), ext: false };
}

function Memory({ st, setLimit }: { st: State; setLimit: (n: number) => void }) {
  const chars = analyse(st.text);
  const bytes = chars.flatMap((c) => c.bytes);
  const len = bytes.length;
  const n = st.limit;
  const fits = len <= n;
  const ok = isCharBoundary(bytes, n);
  const inside = ok ? undefined : charAt(chars, n);
  const strLen = fits ? len : n;
  return (
    <div className="slices-and-strings-mem">
      <span className="label">Stack · three fat pointers into one buffer</span>
      <div className="slices-and-strings-ptrs">
        <div className="slices-and-strings-ptr">
          <b>body: String</b>
          <span className="slices-and-strings-f">ptr → byte 0</span>
          <span className="slices-and-strings-f">len {len}</span>
          <span className="slices-and-strings-f">cap {len}</span>
          <small>owns the heap bytes</small>
        </div>
        <div className={"slices-and-strings-ptr " + (fits || ok ? "good" : "bad")}>
          <b>&amp;body[..{n}]: &amp;str</b>
          <span className="slices-and-strings-f">ptr → byte 0</span>
          <span className="slices-and-strings-f len">len {strLen}</span>
          <small>{fits ? "the whole body fits, preview() returns it as is" : ok ? "ends on a char boundary" : "cannot exist: it would end inside a char"}</small>
        </div>
        <div className="slices-and-strings-ptr good">
          <b>&amp;body.as_bytes()[..{n}]: &amp;[u8]</b>
          <span className="slices-and-strings-f">ptr → byte 0</span>
          <span className="slices-and-strings-f len">len {Math.min(n, len)}</span>
          <small>bytes may end anywhere</small>
        </div>
      </div>

      <span className="label">Heap · {len} bytes of UTF-8 · click a byte to end the slice after it</span>
      <div className="slices-and-strings-heap" role="group" aria-label="Heap bytes, grouped by character">
        {chars.map((c) => {
          const g = glyph(c.cp);
          return (
            <div key={c.start} className="slices-and-strings-char">
              <span className={"slices-and-strings-glyph" + (c.bytes.length > 1 ? " wide" : "") + (g.ext ? " ext" : "")} aria-hidden="true">{g.label}</span>
              <div className="slices-and-strings-bytes">
                {c.bytes.map((b, k) => {
                  const i = c.start + k;
                  const cls = ["slices-and-strings-cell", i < n ? "in" : "", k > 0 ? "cont" : "",
                    i === n - 1 ? (ok ? "endok" : "endbad") : "", n === 0 && i === 0 ? "startmark" : ""].join(" ");
                  return (
                    <button key={i} className={cls} onClick={() => setLimit(i + 1)}
                      aria-label={`Byte ${i}: 0x${hex(b)}, ${k === 0 ? "first byte of" : "continuation byte of"} ${g.label}. End the slice after it.`}
                      aria-pressed={i === n - 1}>
                      {hex(b)}<i>{i}</i>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="slices-and-strings-drag">
        <span className="label">Slice end</span>
        <PgButton onClick={() => setLimit(n - 1)} disabled={n <= 0} title="One byte less">−1</PgButton>
        <input type="range" min={0} max={len} step={1} value={n} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Slice end, in bytes" />
        <PgButton onClick={() => setLimit(n + 1)} disabled={n >= len} title="One byte more">+1</PgButton>
        <span className="pg-place">max = {n}</span>
      </div>
      <p className={"slices-and-strings-status " + (ok ? "good" : "bad")} aria-live="polite">
        {ok
          ? `Byte ${n} is a char boundary. ${n === len ? "It is the end of the string." : ""}`
          : `Byte ${n} is inside ${glyph(inside!.cp).label} (bytes ${inside!.start}..${inside!.start + inside!.bytes.length}). Bytes 80 to BF are continuation bytes; a char never starts on one.`}
      </p>
    </div>
  );
}

function verdict(r: OtherRun, kind: "go" | "py" | "js"): { text: string; bad: boolean } {
  if (kind === "go" && r.broken) return { text: "invalid UTF-8: half a character on the wire", bad: true };
  if (kind === "js" && r.broken) return { text: "lone surrogate: half an emoji, sent as U+FFFD", bad: true };
  if (r.over) return { text: `valid text, but ${r.bytes} bytes: over the limit`, bad: true };
  return { text: `valid, ${r.bytes} bytes`, bad: false };
}

function Elsewhere({ st }: { st: State }) {
  const n = st.limit;
  const rows: { lang: string; code: string; unit: string; r: OtherRun; kind: "go" | "py" | "js" }[] = [
    { lang: "Go", code: `body[:${n}]`, unit: "bytes", r: goPreview(st.text, n), kind: "go" },
    { lang: "Python", code: `body[:${n}]`, unit: "code points", r: pythonPreview(st.text, n), kind: "py" },
    { lang: "JavaScript", code: `body.slice(0, ${n})`, unit: "UTF-16 units", r: jsPreview(st.text, n), kind: "js" },
  ];
  return (
    <div className="pg-card">
      <span className="label">The same cut in other languages, live</span>
      <table className="slices-and-strings-table">
        <thead><tr><th>Code</th><th>Counts</th><th>Sends</th><th>Result</th></tr></thead>
        <tbody>
          {rows.map((x) => {
            const v = verdict(x.r, x.kind);
            return (
              <tr key={x.lang}>
                <td>{x.lang} <code>{x.code}</code></td>
                <td>{x.unit}</td>
                <td>“{x.r.shown}”</td>
                <td className={v.bad ? "bad" : "good"}>{v.text}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>None of them panics. Go and JavaScript send broken text, Python can send more bytes than the limit allows.</p>
    </div>
  );
}

function Output({ st, reduced }: { st: State; reduced: boolean }) {
  const r = st.last;
  if (!r) return <p className="muted" style={{ margin: 0 }}>Run preview() to see what Rust does at this limit.</p>;
  const fresh = reduced ? "" : " slices-and-strings-fresh";
  if (r.rust.panic) {
    return (
      <pre key={r.id} className={"slices-and-strings-panic" + fresh} role="status">
        {`thread 'push-worker' panicked at src/notify.rs:8:5:\n${r.rust.panic}`}
      </pre>
    );
  }
  return (
    <p key={r.id} className={"slices-and-strings-ok" + fresh} role="status">
      preview(&amp;body, {r.limit}) = <code>“{r.rust.text}”</code>, {plural(r.rust.end ?? 0, "byte")}
      {r.rust.back ? `, the cut moved back ${plural(r.rust.back, "byte")} to the boundary` : ""}.
      {r.rust.grapheme ? " It is valid UTF-8, but it splits what the reader sees as one character." : ""}
      {r.right === false ? " You expected a panic." : ""}
    </p>
  );
}

function Result({ st }: { st: State }) {
  const t = st.t;
  if (t.runs < 2) return null;
  const naive = t.runs - t.fixedRuns;
  const bits = [
    `You ran preview() ${plural(t.runs, "time")} at ${t.limits.length === 1 ? "limit" : "limits"} ${t.limits.join(", ")}.`,
    naive ? ` The byte slice panicked on ${t.panics} of ${plural(naive, "run")}.` : "",
    t.fixedRuns ? ` With floor_char_boundary, ${plural(t.fixedRuns, "run")} sent valid UTF-8, giving up at most ${plural(t.maxBack, "byte")}.` : "",
    ` On the same cuts Go would have sent ${plural(t.goBroken, "preview")} with broken bytes, JavaScript ${plural(t.jsBroken, "preview")} with half an emoji, and Python ${plural(t.pyOver, "preview")} over the byte limit.`,
    t.calls ? ` You called ${t.rightCalls} of ${plural(t.calls, "cut")} right.` : "",
  ];
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>{bits.join("")}</p>
      <p className="pg-takeaway">
        A byte limit is a byte count, so measure the cut in bytes and then move it back to where a character starts.
        Rust refuses to build a &amp;str that ends inside a character, and it refuses at runtime with a panic. Go and
        JavaScript send the broken text instead, and Python counts the wrong unit. The fix is the same in all four.
      </p>
    </div>
  );
}

const GUESSES: { value: Guess; label: string }[] = [
  { value: "chars", label: "Returns the first 15 chars: “Zoë sent you €2”" },
  { value: "bytes", label: "Returns the first 15 bytes, ending in part of €" },
  { value: "panic", label: "It panics" },
];

export default function SlicesAndStrings() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const setLimit = (limit: number) => dispatch({ type: "limit", limit });
  const len = analyse(st.text).reduce((a, c) => a + c.bytes.length, 0);
  return (
    <PgFrame title="Cut a push preview to N bytes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        The push service accepts at most <b>max</b> bytes of preview, so <code>preview(body, max)</code> cuts the message.
        Pick a message, move the slice end over its real UTF-8 bytes, say what you expect, and run it.
      </p>

      <PgPredict<Guess>
        question="“Zoë sent you €20” is 16 characters. preview(&body, 15) runs &body[..15]. What happens?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="Slice indexes count bytes, not characters. ë takes 2 bytes and € takes 3 (bytes 14, 15, 16), so byte 15 is in the middle of €. A &str must always be valid UTF-8, so Rust will not build one that ends there: it panics with “end byte index 15 is not a char boundary”."
      />

      <div className="pg-card">
        <span className="label">Message</span>
        <PgChoice<SampleId> label="Sample message" value={st.sample === "custom" ? ("" as SampleId) : st.sample}
          options={SAMPLES.map((s) => ({ value: s.id, label: s.label }))}
          onChange={(v) => dispatch({ type: "sample", sample: v })} />
        <label className="slices-and-strings-text">
          <span className="label">Or type one</span>
          <input type="text" value={st.text} onChange={(e) => dispatch({ type: "text", text: e.target.value })}
            aria-label={`Message text, up to ${MAX_CUSTOM_BYTES} bytes`} />
          <span className="pg-place">{len} B</span>
        </label>
      </div>

      <Memory st={st} setLimit={setLimit} />

      <div className="pg-actions" style={{ alignItems: "center" }}>
        <span className="label">preview() cuts with</span>
        <PgChoice<"naive" | "fixed"> label="Which preview() runs" value={st.fixed ? "fixed" : "naive"}
          options={[
            { value: "naive", label: "&body[..max]", note: "The original code" },
            { value: "fixed", label: "&body[..body.floor_char_boundary(max)]", note: "The fix, Rust 1.91+" },
          ]}
          onChange={(v) => dispatch({ type: "fix", fixed: v === "fixed" })} />
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run", call: "text" })}>Run · I expect text</PgButton>
        <PgButton primary onClick={() => dispatch({ type: "run", call: "panic" })}>Run · I expect a panic</PgButton>
      </div>

      <Output st={st} reduced={reduced} />

      <Elsewhere st={st} />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Runs, newest first</span>
          <PgLog entries={st.log} empty="No runs yet." reduced={reduced} />
        </div>
        <div className="pg-card">
          <span className="label">Challenges</span>
          <ul className="slices-and-strings-goals" aria-label="Challenges">
            {CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}
          </ul>
        </div>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "cheats.rs memory layout", href: "https://cheats.rs/#memory-layout" },
        { title: "The Rust Book, chapter 8.2", href: "https://doc.rust-lang.org/book/ch08-02-strings.html" },
        { title: "Derek Molloy's Rust memory virtual lab", href: "https://book.derekmolloy.ie/edge-programming/chapter7/virtual-lab-rust-memory/" },
      ]} />
    </PgFrame>
  );
}
