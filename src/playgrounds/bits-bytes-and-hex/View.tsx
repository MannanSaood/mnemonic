"use client";
import { usePrefs } from "@/components/Prefs";
import type { Lang } from "@/lib/types";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, DUMP_LEN, FIELDS, FLAGS, MAX_FRAME, MEMORY_LIMIT, OP_LABEL, PAYLOADS,
  ascii, asWord, bin8, bytesOf, decodeField, fieldAt, flagNames, fmtNum, fmtSize, hex2, hexBytes, hexWord, init,
  payloadOf, predictionRevealed, step, tally,
  type FlagOp, type Order, type PayloadKey, type Prediction, type State,
} from "./model";

const API: Record<Lang, { be: string; le: string; host: string }> = {
  go: { be: "binary.BigEndian.Uint32(b[4:8])", le: "binary.LittleEndian.Uint32(b[4:8])", host: "binary.NativeEndian" },
  python: { be: 'struct.unpack(">I", b[4:8])', le: 'struct.unpack("<I", b[4:8])', host: 'struct.unpack("I", ...)' },
  typescript: { be: "view.getUint32(4, false)", le: "view.getUint32(4, true)", host: "new Uint32Array(...)" },
  rust: { be: "u32::from_be_bytes(..)", le: "u32::from_le_bytes(..)", host: "u32::from_ne_bytes" },
};

const OP_CODE: Record<FlagOp, string> = { test: "f & m", set: "f |= m", clear: "f &= ~m", toggle: "f ^= m", assign: "f = m" };

const ORDER_LABEL: Record<Order, string> = { le: "little-endian", be: "big-endian" };

function HexDump({ st, dispatch }: { st: State; dispatch: (a: { type: "select"; index: number }) => void }) {
  const bytes = bytesOf(st);
  const rows = [0, 16];
  return (
    <div className="bbh-dump" role="group" aria-label="Hex dump of the first 32 bytes of the frame">
      {rows.map((off) => (
        <div key={off} className="bbh-row">
          <span className="bbh-off" aria-hidden="true">{off.toString(16).padStart(8, "0")}</span>
          <span className="bbh-hex">
            {bytes.slice(off, off + 16).map((b, k) => {
              const i = off + k;
              const f = fieldAt(i);
              return (
                <button key={i} className={`bbh-byte f-${f.id}${st.selected === i ? " sel" : ""}${k === 8 ? " gap" : ""}`}
                  onClick={() => dispatch({ type: "select", index: i })} aria-pressed={st.selected === i}
                  aria-label={`offset ${i}, ${f.label}, 0x${hex2(b)}`}>
                  {hex2(b)}
                </button>
              );
            })}
          </span>
          <span className="bbh-ascii" aria-hidden="true">|{bytes.slice(off, off + 16).map(ascii).join("")}|</span>
        </div>
      ))}
      <p className="bbh-more muted">… {fmtNum(12 + payloadOf(st.payload).length - DUMP_LEN)} more payload bytes, then the next frame in the stream.</p>
    </div>
  );
}

function ByteInspector({ st }: { st: State }) {
  const bytes = bytesOf(st);
  const i = st.selected;
  const b = bytes[i];
  const f = fieldAt(i);
  const pos = i - f.start;
  const multi = f.id === "length" || f.id === "seq";
  return (
    <div className="bbh-insp" aria-live="polite">
      <dl className="pg-stats">
        <div><dt>Offset · field</dt><dd>{i} · {f.label}{f.len > 1 && f.id !== "payload" ? ` byte ${pos + 1}/${f.len}` : ""}</dd></div>
        <div><dt>Hex</dt><dd>0x{hex2(b)}</dd></div>
        <div><dt>Binary</dt><dd>{bin8(b)}</dd></div>
        <div><dt>Decimal · ASCII</dt><dd>{b} · {ascii(b) === "." ? "–" : `"${ascii(b)}"`}</dd></div>
      </dl>
      <p className="muted bbh-small">
        Each hex digit is one nibble, four bits: {hex2(b)[0]} = {bin8(b).slice(0, 4)}, {hex2(b)[1]} = {bin8(b).slice(5)}.{" "}
        {multi
          ? `In ${ORDER_LABEL[st.order]}, this byte is worth ${hex2(b)} × 256^${st.order === "be" ? f.len - 1 - pos : pos}. Byte order moves whole bytes; the bits inside this one never move.`
          : f.id === "flags"
            ? "A single byte has no byte order. Its eight bits are eight flags, read with masks below."
            : f.id === "payload" || f.id === "magic"
              ? "Text is a sequence of single bytes, so byte order does not apply to it."
              : "A single byte has no byte order: both settings read it the same."}
      </p>
    </div>
  );
}

function Decoder({ st }: { st: State }) {
  const bytes = bytesOf(st);
  const len = decodeField(st, "length");
  const seq = decodeField(st, "seq");
  const other = st.order === "be" ? "le" : "be";
  const row = (label: string, d: { bytes: number[]; value: number; other: number }, start: number, bad: boolean) => (
    <tr className={bad ? "bad" : ""}>
      <th scope="row">{label}</th>
      <td><code>{hexBytes(d.bytes)}</code></td>
      <td><code>{hexWord(readWord(bytes, start, st.order), 4)}</code><br /><b>{fmtNum(d.value)}</b></td>
      <td className="muted">{fmtNum(d.other)}</td>
    </tr>
  );
  const readWord = (b: number[], s: number, o: Order) => asWord(b, s, 4, o).reduce((v, x) => v * 256 + x, 0);
  return (
    <div className="bbh-scroll">
      <table className="bbh-table">
        <thead><tr><th>Field</th><th>Bytes</th><th>Read {ORDER_LABEL[st.order]}</th><th>If {ORDER_LABEL[other]}</th></tr></thead>
        <tbody>
          <tr><th scope="row">Magic</th><td><code>{hexBytes(bytes.slice(0, 2))}</code></td><td>"{ascii(bytes[0])}{ascii(bytes[1])}"</td><td className="muted">same</td></tr>
          <tr><th scope="row">Version</th><td><code>{hex2(bytes[2])}</code></td><td>{bytes[2]}</td><td className="muted">same</td></tr>
          <tr><th scope="row">Flags</th><td><code>{hex2(bytes[3])}</code></td><td>{flagNames(bytes[3])}</td><td className="muted">same</td></tr>
          {row("Length", len, 4, len.value !== payloadOf(st.payload).length)}
          {row("Sequence", seq, 8, seq.value !== 12345)}
        </tbody>
      </table>
    </div>
  );
}

function Flags({ st, dispatch }: { st: State; dispatch: (a: { type: "toggleBit"; bit: number } | { type: "flagSel"; index: number } | { type: "flagOp"; op: FlagOp }) => void }) {
  const names = ["COMPRESSED", "CHECKSUM", "ACK", "res", "res", "res", "res", "res"];
  const ops: FlagOp[] = ["test", "set", "clear", "toggle", "assign"];
  const mask = FLAGS[st.flagSel].mask;
  return (
    <div className="pg-card">
      <span className="label">Byte 3, the flags · 0x{hex2(st.flags)} · {bin8(st.flags)}</span>
      <div className="bbh-bits" role="group" aria-label="Flag bits, bit 7 on the left">
        {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
          const on = (st.flags >> bit) & 1;
          return (
            <button key={bit} className={`bbh-bit${on ? " on" : ""}${bit > 2 ? " res" : ""}${mask === 1 << bit ? " m" : ""}`}
              onClick={() => dispatch({ type: "toggleBit", bit })} aria-pressed={!!on} aria-label={`bit ${bit}, ${bit > 2 ? "reserved" : names[bit]}, ${on}`}>
              <b>{on}</b><small>{bit} · {names[bit]}</small>
            </button>
          );
        })}
      </div>
      <div className="bbh-ops">
        <span className="pg-place">Mask</span>
        <PgChoice<string> label="Flag mask" value={String(st.flagSel)} onChange={(v) => dispatch({ type: "flagSel", index: Number(v) })}
          options={FLAGS.map((f, i) => ({ value: String(i), label: `${f.name.replace(" (reserved)", "")} ${hexWord(f.mask, 1)}` }))} />
        <span className="pg-place">Operation</span>
        <div className="pg-actions">
          {ops.map((op) => (
            <PgButton key={op} onClick={() => dispatch({ type: "flagOp", op })}>
              {OP_LABEL[op]} <code>{OP_CODE[op]}</code>
            </PgButton>
          ))}
        </div>
      </div>
      {st.lastOp && (
        <p className={"bbh-op" + (st.lastOp.op === "assign" && (st.lastOp.before & ~st.lastOp.mask & 0xff) ? " bad" : "")} aria-live="polite">
          <code>{st.lastOp.expr}</code> {st.lastOp.note}
        </p>
      )}
    </div>
  );
}

function Result({ st, lang }: { st: State; lang: Lang }) {
  const last = st.parses[0];
  const o = last.outcome;
  const t = tally(st);
  const p = payloadOf(last.payload);
  const lenBytes = hexBytes(bytesOf({ ...st, payload: last.payload }).slice(4, 8));
  const verdict = o.kind === "ok" ? "The frame parsed." : o.kind === "huge" ? "The process crashed." : o.kind === "desync" ? "The stream fell out of step." : "The parser refused the frame.";
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your parser did</span>
      <p>
        Your last run read the length bytes <code>{lenBytes}</code> as {ORDER_LABEL[last.order]}: {fmtNum(o.length)} bytes ({fmtSize(o.length)}) for a frame that carries {fmtNum(p.length)}. {verdict}{" "}
        Over {t.total} {t.total === 1 ? "run" : "runs"}: {t.ok} parsed, {t.crashed} crashed, {t.desync} fell out of step, {t.rejected} rejected cleanly.
        {st.prediction && <> You predicted {st.prediction === "huge" ? "billions" : st.prediction === "right" ? "1,500" : "220"}.</>}
      </p>
      <p className="pg-takeaway">
        Bytes carry no byte order of their own; the format does. Decode with the format's order, <code>{API[lang].be}</code>, never the machine's ({API[lang].host}), and check a length against a limit before you allocate for it. A size guard turns the crash into a clean rejection, but a 256-byte frame read little-endian claims 64 KiB and passes it. Only the right byte order fixes both.
      </p>
    </div>
  );
}

export default function BitsBytesAndHexPlayground() {
  const { lang } = usePrefs();
  const { state: st, dispatch, reduced } = useModel(step, init);
  const revealed = predictionRevealed(st);
  const entries = st.parses.slice(0, 6).map((p) => ({
    id: p.id, ok: p.outcome.kind === "ok" || p.outcome.kind === "tooLarge" || p.outcome.kind === "unknownFlags",
    text: `${ORDER_LABEL[p.order]}, guard ${p.guard ? "on" : "off"}, ${payloadOf(p.payload).label}: ${p.outcome.text}`, path: p.outcome.path,
  }));
  const last = st.parses[0]?.outcome;

  return (
    <PgFrame title="Parse a frame from a hex dump" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A partner's frame has the length bytes 00 00 05 DC. Our parser, as shipped, reads them in x86 host order, which is little-endian. What length does it get?"
        options={[{ value: "right", label: "1,500 bytes" }, { value: "low", label: "220: only the DC byte counts" }, { value: "huge", label: "Billions of bytes" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={revealed}
        answer="huge"
        explain={<>Little-endian treats the first byte as the least significant, so 00 00 05 DC means 0xDC050000 = 3,691,315,200, about 3.44 GiB. The sender wrote 1,500 in big-endian, most significant byte first: 0x05 × 256 + 0xDC = 1,500. Same bytes, different reading.</>}
      />

      <div className="pg-card">
        <span className="label">Hex dump · click a byte</span>
        <HexDump st={st} dispatch={dispatch} />
        <p className="bbh-legend">
          {FIELDS.map((f) => (
            <button key={f.id} className={`bbh-key f-${f.id}`} onClick={() => dispatch({ type: "select", index: f.start })}>
              {f.label} {f.id === "payload" ? "12+" : f.len === 1 ? f.start : `${f.start}-${f.start + f.len - 1}`}
            </button>
          ))}
        </p>
        <ByteInspector st={st} />
      </div>

      <div className="pg-req">
        <span className="label">The parser</span>
        <div className="bbh-rows">
          <span className="pg-place">Byte order</span>
          <PgChoice<Order> label="Byte order" value={st.order} onChange={(v) => dispatch({ type: "order", value: v })}
            options={[{ value: "le", label: "Little-endian (x86 host order)" }, { value: "be", label: "Big-endian (network order)" }]} />
          <span className="pg-place">Size guard</span>
          <PgChoice<"off" | "on"> label="Size guard" value={st.guard ? "on" : "off"} onChange={(v) => dispatch({ type: "guard", value: v === "on" })}
            options={[{ value: "off", label: "Off: allocate whatever it says" }, { value: "on", label: `On: reject over ${fmtSize(MAX_FRAME)}` }]} />
          <span className="pg-place">Frame</span>
          <PgChoice<PayloadKey> label="Frame" value={st.payload} onChange={(v) => dispatch({ type: "payload", value: v })}
            options={PAYLOADS.map((p) => ({ value: p.value, label: p.label }))} />
        </div>
        <Decoder st={st} />
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "parse" })}>Parse frame</PgButton>
        </div>
        {last && (
          <dl className="pg-stats">
            <div className={last.length !== last.available ? "bad" : ""}><dt>Length decoded</dt><dd>{fmtSize(last.length)}</dd></div>
            <div><dt>Frame carries</dt><dd>{fmtSize(last.available)}</dd></div>
            <div><dt>Size guard</dt><dd>{st.parses[0].guard ? fmtSize(MAX_FRAME) : "none"}</dd></div>
            <div className={last.length > MEMORY_LIMIT && last.kind === "huge" ? "bad" : ""}><dt>Container memory</dt><dd>{fmtSize(MEMORY_LIMIT)}</dd></div>
          </dl>
        )}
        <PgLog entries={entries} empty="No frames parsed yet. Press Parse frame." reduced={reduced} />
      </div>

      <Flags st={st} dispatch={dispatch} />

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="bbh-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      {st.parses.length > 0 && <Result st={st} lang={lang} />}

      <PgSources links={[
        { title: "Kaitai Struct Web IDE", href: "https://ide.kaitai.io/" },
        { title: "The byte order fallacy (Rob Pike)", href: "https://commandcenter.blogspot.com/2012/04/byte-order-fallacy.html" },
      ]} />

      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.bbh-dump { font-family: var(--f-code); font-size: .85rem; padding: 8px; border: 1px solid var(--line); background: var(--surface); background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px); background-size: 12px 12px; display: grid; gap: 4px; overflow-x: auto; }
.bbh-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.bbh-off { color: var(--ink-2); font-size: .75rem; }
.bbh-hex { display: grid; grid-template-columns: repeat(16, 2.1em); gap: 2px; }
.bbh-byte { font-family: var(--f-code); font-size: .8rem; padding: 2px 0; border: 1px solid var(--line); border-bottom: 3px solid var(--c, var(--line)); background: var(--bg); color: var(--ink); cursor: pointer; transition: background-color .15s var(--ease); }
.bbh-byte.gap { margin-left: 6px; }
.bbh-byte.sel { background: color-mix(in srgb, var(--accent) 30%, var(--surface)); outline: 2px solid var(--accent); outline-offset: -2px; font-weight: 700; }
.bbh-byte:focus-visible, .bbh-bit:focus-visible, .bbh-key:focus-visible { outline: 2px solid var(--ink); outline-offset: -2px; }
.bbh-ascii { color: var(--ink-2); white-space: pre; font-size: .8rem; }
.f-magic { --c: var(--ink-2); } .f-version { --c: var(--good); } .f-flags { --c: var(--accent); } .f-length { --c: var(--pain); } .f-seq { --c: color-mix(in srgb, var(--accent) 50%, var(--good)); } .f-payload { --c: var(--line); }
.bbh-more { margin: 2px 0 0; font-size: .75rem; }
.bbh-legend { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0 0; }
.bbh-key { font-family: var(--f-code); font-size: .65rem; text-transform: uppercase; letter-spacing: .05em; padding: 2px 6px; border: 1px solid var(--line); border-bottom: 3px solid var(--c); background: var(--bg); color: var(--ink-2); cursor: pointer; }
.bbh-insp { margin-top: 8px; display: grid; gap: 6px; }
.bbh-small { font-size: .82rem; margin: 0; }
.bbh-rows { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.bbh-scroll { overflow-x: auto; }
.bbh-table { width: 100%; border-collapse: collapse; font-size: .85rem; font-variant-numeric: tabular-nums; }
.bbh-table th, .bbh-table td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; vertical-align: top; }
.bbh-table thead th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
.bbh-table tbody th { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; }
.bbh-table tr.bad b { color: var(--pain); }
.bbh-bits { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; margin-top: 6px; }
.bbh-bit { display: grid; justify-items: center; gap: 2px; padding: 4px 0; min-width: 0; border: 1px solid var(--line); border-bottom: 3px solid var(--accent); background: var(--bg); color: var(--ink-2); cursor: pointer; font-family: var(--f-code); transition: background-color .15s var(--ease); }
.bbh-bit.res { border-bottom-color: var(--line); }
.bbh-bit b { font-size: 1rem; }
.bbh-bit small { font-size: .55rem; text-transform: uppercase; letter-spacing: .03em; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.bbh-bit.on { background: color-mix(in srgb, var(--accent) 30%, var(--surface)); color: var(--ink); }
.bbh-bit.res.on { background: color-mix(in srgb, var(--pain) 30%, var(--surface)); }
.bbh-bit.m { outline: 1px dashed var(--accent); outline-offset: -4px; }
.bbh-ops { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; margin-top: 8px; }
.bbh-ops .pg-btn code { font-size: .75em; }
.bbh-op { margin: 8px 0 0; font-size: .88rem; }
.bbh-op.bad code { color: var(--pain); }
.bbh-list { list-style: none; padding-left: 0 !important; }
.bbh-list li.got { color: var(--good); }
@media (max-width: 560px) {
  .bbh-hex { grid-template-columns: repeat(8, 2.1em); }
  .bbh-byte.gap { margin-left: 0; }
  .bbh-ascii { display: none; }
  .bbh-rows, .bbh-ops { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) { .bbh-byte, .bbh-bit { transition: none; } }
`;
