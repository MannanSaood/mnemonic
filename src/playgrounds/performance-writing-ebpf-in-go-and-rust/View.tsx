"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LAYOUTS, LAYOUT_IDS, READERS, READER_IDS, VALUES, allRight, believed, duration, init, owners, read, revealed, send, step, type Guess, type LayoutId, type Reader } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "right", label: "All three fields are right" },
  { value: "ns", label: "pid is right, the others are not" },
  { value: "error", label: "The program reports an error" },
];
const show = (name: string, v: bigint) => (name === "ns" ? duration(v) : v.toLocaleString("en-US"));

export default function TwoHalvesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const bytes = send(st.layout), own = owners(st.layout), gaps = own.filter((o) => o === null).length;
  const rows = read(st.layout, st.reader), wrong = rows.filter((r) => !r.ok), ok = allRight(st.layout, st.reader);
  const nsAt = believed(st.layout, st.reader).fields.find((f) => f.name === "ns")!.at;
  return (
    <PgFrame title="Read twenty-four bytes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">The kernel half has sent one event: <b>process 4,182 sent 512 bytes in 1.83 ms</b>. Your program gets only the bytes.</p>

      <PgPredict<Guess>
        question="The struct is a 4-byte pid, an 8-byte ns and a 4-byte bytes. You read them at offsets 0, 4 and 12. What comes out?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="ns"
        explain="C puts the 8-byte field at offset 8 and leaves four bytes unused. Nobody reports that, since any bytes make a number."
      />

      <div className="pg-card">
        <span className="label">1 · The kernel half</span>
        <PgChoice<LayoutId> label="Fields in the struct" value={st.layout} onChange={(x) => dispatch({ type: "layout", value: x })} options={LAYOUT_IDS.map((x) => ({ value: x, label: LAYOUTS[x].name }))} />
        <p className="pew-note">{LAYOUTS[st.layout].note} It sends {bytes.length} bytes{gaps ? `, ${gaps} of them unused` : ", none unused"}.</p>
        <div className="pew-bytes" role="img" aria-label={`${bytes.length} bytes: ${own.map((o) => o ?? "unused").join(", ")}`}>
          {own.map((o, i) => <span key={i} className={`${o ?? "gap"}${st.ran && i >= nsAt && i < nsAt + 8 ? " read" : ""}`}><i>{i}</i>{bytes[i].toString(16).padStart(2, "0")}</span>)}
        </div>
        <p className="pew-key"><span className="cpu">cpu</span><span className="pid">pid</span><span className="ns">ns</span><span className="bytes">bytes</span><span className="gap">unused</span>{st.ran && <em>Underlined: what your program takes for ns</em>}</p>
      </div>

      <div className="pg-card">
        <span className="label">2 · Your half</span>
        <PgChoice<Reader> label="How you read it" value={st.reader} onChange={(x) => dispatch({ type: "reader", value: x })} options={READER_IDS.map((x) => ({ value: x, label: READERS[x] }))} />
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "read" })} disabled={st.ran}>Read the event</PgButton></div>
        {st.ran && (
          <dl className="pg-stats">
            {rows.map((r) => <div key={r.name} className={r.ok ? "" : "bad"}><dt>{r.name} at {r.at}</dt><dd>{show(r.name, r.value)}</dd></div>)}
          </dl>
        )}
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your report</span>
        <p>{!st.ran ? "Read the event to see what your program makes of it."
          : ok ? `All three fields are right.${st.reader === "generated" ? "" : " Your offsets fit this struct. Try the other ones."}`
          : `${wrong.map((w) => `${w.name} is ${show(w.name, w.value)} instead of ${show(w.name, VALUES[w.name])}`).join(", and ")}. No error, no warning.`}</p>
        <p className="pg-takeaway">Two copies of a struct agree only as long as somebody takes care. Take the layout from the kernel half, and there is nothing to keep in step.</p>
      </div>

      <PgSources links={[
        { title: "ebpf-go, bpf2go", href: "https://ebpf-go.dev/guides/getting-started/" },
        { title: "Aya, sharing data", href: "https://aya-rs.dev/book/" },
        { title: "The Lost Art of Structure Packing", href: "http://www.catb.org/esr/structure-packing/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pew-note { margin: 0; font-size: .9rem; }
.pew-bytes { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; font-family: var(--f-code); font-size: .8rem; max-width: 30rem; }
.pew-bytes span { text-align: center; padding: 1px 0 3px; border: 1px solid var(--line); border-bottom-width: 3px; }
.pew-bytes i { display: block; font-style: normal; font-size: .58rem; color: var(--ink-2); }
.pew-bytes .pid, .pew-key .pid { background: var(--surface-2); }
.pew-bytes .ns, .pew-key .ns { background: var(--good-bg); }
.pew-bytes .bytes, .pew-key .bytes { background: color-mix(in srgb, var(--accent) 14%, transparent); }
.pew-bytes .cpu, .pew-key .cpu { background: var(--surface); font-weight: 700; }
.pew-bytes .gap, .pew-key .gap { background: repeating-linear-gradient(45deg, var(--pain-bg) 0 4px, transparent 4px 8px); color: var(--ink-2); }
.pew-bytes .read { border-bottom-color: var(--accent); }
.pew-key { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; font-size: .78rem; align-items: center; }
.pew-key span { border: 1px solid var(--line); padding: 0 6px; } .pew-key em { font-style: normal; color: var(--ink-2); }
`;
