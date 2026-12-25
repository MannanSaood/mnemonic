"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NUMBERS, OLD, init, result, step, type FieldType } from "./model";

const hex = (n: number) => n.toString(16).padStart(2, "0");

export default function ProtobufPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  return (
    <PgFrame title="Read today's bytes with last month's program" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Field 3 was gift_note and was deleted. The new field door_code gets the number 3. What does last month's packing program print on the gift card?"
        options={[{ value: "nothing", label: "Nothing" }, { value: "error", label: "It stops with an error" }, { value: "code", label: "The door code" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.reused}
        answer="code"
        explain="The bytes say: field 3, a text of 9 bytes. In the old file, field 3 is the gift note. The message is valid, so there is nothing to complain about."
      />
      <div className="pg-card">
        <span className="label">Today&apos;s file · where does door_code go?</span>
        <pre className="agp-proto">{`message Order {\n${s.reserved ? "  reserved 3;\n  reserved \"gift_note\";\n" : ""}  string id = 1;\n  int64 total_cents = 2;\n  ${s.type} door_code = ${s.num};\n}`}</pre>
        <PgChoice<string> label="Number of door_code" value={String(s.num)} options={NUMBERS.map((n) => ({ value: String(n), label: `= ${n}` }))} onChange={(v) => dispatch({ type: "num", value: Number(v) })} />
        <PgChoice<FieldType> label="Type of door_code" value={s.type} options={[{ value: "string", label: "string \"Gate 4711\"" }, { value: "int64", label: "int64 4711" }]} onChange={(value) => dispatch({ type: "type", value })} />
        <label className="agp-check"><input type="checkbox" checked={s.reserved} onChange={() => dispatch({ type: "reserved" })} /> reserve number 3</label>
      </div>
      {r.refused ? (
        <div className="pg-entry fail" aria-live="polite"><p><b>The compiler stops.</b> Number 3 is reserved in this message, so door_code cannot have it. Nothing was built and nothing was sent.</p></div>
      ) : (
        <>
          <div className="pg-card">
            <span className="label">On the wire · {r.size} bytes, as JSON {r.jsonSize}</span>
            <div className="agp-bytes">
              {r.parts.map((p) => (
                <div key={p.num} className="agp-part">
                  <p><span className="tag">{p.tag.map(hex).join(" ")}</span> {p.body.map(hex).join(" ")}</p>
                  <small>{p.note}</small>
                </div>
              ))}
            </div>
            <p className="pg-note">The marked bytes are the tag: number and kind of value. No name appears anywhere.</p>
          </div>
          <div className="pg-card" aria-live="polite">
            <span className="label">Last month&apos;s program reads it</span>
            <ul className="agp-read">
              {r.read.map((x) => (
                <li key={x.num} className={x.name === "gift_note" ? "bad" : ""}><code>{x.num}</code>{x.why === "known" ? <span>{x.name}: {String(x.value)}</span> : x.why === "unknown" ? <span>not in my file, skipped</span> : <span>{x.name} should be a {OLD.find((o) => o.num === x.num)!.type}, and this is not. Treated as unknown.</span>}</li>
              ))}
            </ul>
            <div className={"agp-cardbox" + (r.card ? " bad" : "")}><span className="label">Gift card</span><p>{r.card ? `"${r.card}"` : "no card printed"}</p></div>
          </div>
        </>
      )}
      <div className="pg-result" aria-live="polite">
        <span className="label">Your number</span>
        <p>{r.refused ? "You reserved 3 and then tried to use it. The mistake cost one minute, on your own desk." : `door_code is field ${s.num}. Its tag needs ${r.tagBytes} ${r.tagBytes === 1 ? "byte" : "bytes"}, and the old program ${r.card ? "printed it on the gift card" : s.num === 3 ? "found a value it cannot use, and says nothing" : "skipped it"}.`}</p>
        <p className="pg-takeaway">{r.refused ? "One line in the file remembers what people forget."
          : r.card ? "Two programs, two meanings for one number, and no error. Reserve a number when you delete its field."
            : s.num === 3 ? "This time the types differ, so the note is just empty. It is still the same mistake, and harder to find."
              : r.tagBytes > 1 ? "Safe, and a little larger in every single message. Numbers 1 to 15 are for fields that are always there."
                : "A new number is always safe for old programs. That is why the numbers are in the file, and why they are never used twice."}</p>
      </div>
      <PgSources links={[{ title: "Protobuf encoding", href: "https://protobuf.dev/programming-guides/encoding/" }, { title: "the proto3 language guide", href: "https://protobuf.dev/programming-guides/proto3/" }]} />
      <p className="pg-note">A small encoder and decoder, written for this page, for texts and whole numbers only. The bytes follow the public format.</p>
    </PgFrame>
  );
}

const CSS = `
.agp-proto { margin: 0; padding: 8px 10px; background: var(--surface); border: 1px solid var(--line); font-size: .78rem; white-space: pre-wrap; }
.agp-check { display: inline-flex; align-items: center; gap: 6px; font-size: .92rem; }
.agp-check input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; }
.agp-bytes { display: grid; gap: 6px; }
.agp-part { border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; }
.agp-part p { margin: 0; font-family: var(--f-code); font-size: .78rem; overflow-wrap: anywhere; }
.agp-part .tag { background: var(--accent); color: var(--accent-ink); padding: 0 5px; }
.agp-part small { color: var(--ink-2); font-size: .78rem; }
.agp-read { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .92rem; }
.agp-read li { display: flex; gap: 8px; align-items: baseline; }
.agp-read li code { min-width: 3.2em; text-align: center; }
.agp-read li.bad { color: var(--pain); }
.agp-cardbox { border: 1px dashed var(--line); padding: 8px 12px; background: var(--surface); }
.agp-cardbox p { margin: 2px 0 0; font-size: 1.1rem; }
.agp-cardbox.bad { border-color: var(--pain); background: var(--pain-bg); }
`;
