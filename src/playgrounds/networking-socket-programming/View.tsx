"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  DEADLINE_S, DRIP_BYTES, DRIP_S, LIMIT_BYTES, MESSAGES, allRight, cells, face, init, reads, results, step,
  type Deadline, type Framing, type Peer, type Result,
} from "./model";

const DOES: Record<Result["verdict"], string> = { right: "correct", wrong: "wrong amount, no error", rejected: "not a command" };
const RULE: Record<Framing, string> = {
  none: "Each read is taken as one message.",
  newline: "Bytes are collected until a newline ends the message.",
  length: "The first byte says how long the message is. Bytes are collected until that many are there.",
};
const PEER: Record<Peer, string> = {
  huge: "It announces a message of 2 GB.",
  silent: "It sends half a message and then nothing, with the connection still open.",
  drip: `It sends a ${DRIP_BYTES.toLocaleString("en")}-byte message, one byte every ${DRIP_S} seconds.`,
};

function verdict(peer: Peer, limit: boolean, deadline: Deadline): string {
  const o = face(peer, limit, deadline);
  if (peer === "huge") return o.safe ? `The length is over ${LIMIT_BYTES / 1024} KB. The server closes the connection before it reserves anything.` : "The server believes the number and sets aside 2 GB for one connection. A few of these and it is gone.";
  if (o.seconds === Infinity) return "The read waits for as long as the connection stays open. Every client that vanishes like this leaves one waiting reader behind.";
  if (o.safe) return `The server gives up ${DEADLINE_S} seconds after it began to wait for the message, and has the connection back.`;
  return deadline === "read"
    ? `Every byte arrives before the ${DEADLINE_S}-second deadline, which then starts again. One client keeps a reader busy for ${o.seconds.toLocaleString("en")} seconds.`
    : `Nothing limits it. One client keeps a reader busy for ${o.seconds.toLocaleString("en")} seconds.`;
}

export default function SocketPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const line = cells(s.framing), got = reads(s.framing, s.cuts), out = results(s), ok = allRight(s);
  const paidWrong = out.find((r) => r.verdict === "wrong");
  const o = face(s.peer, s.limit, s.deadline);
  let read = 0;

  return (
    <PgFrame title="Cut the stream" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A client writes PAY 25, PAY 900 and REF 40 with three write calls. The server handles whatever one read returns as one command. It has passed every test on a laptop. What is the worst that happens on a real network?"
        options={[{ value: "same", label: "Nothing, TCP keeps the order" }, { value: "error", label: "A parse error now and then" }, { value: "wrong", label: "A payment of the wrong amount" }]}
        value={s.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={s.revealed}
        answer="wrong"
        explain="Order is kept, but a read can end anywhere. If it ends inside 900, the server sees PAY 90. That is a valid command, so nothing reports an error."
      />

      <div className="pg-card">
        <span className="label">The stream · press a byte to end a read after it</span>
        <div className="nsp-line">
          {line.map((c) => {
            const cut = s.cuts.includes(c.id), shade = read % 2;
            if (cut) read++;
            const name = c.show === "\n" ? "newline" : c.show === " " ? "space" : c.kind === "frame" ? `length ${c.show}` : c.show;
            return (
              <button key={c.id} className={`nsp-byte s${shade}${cut ? " cut" : ""}${c.kind === "frame" ? " frame" : ""}`} aria-pressed={cut}
                aria-label={`${name}, message ${c.message + 1}: ${cut ? "a read ends here" : "end a read here"}`}
                onClick={() => dispatch({ type: "cut", id: c.id })}>{c.show === "\n" ? "\\n" : c.show === " " ? "·" : c.show}</button>
            );
          })}
        </div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "preset", preset: "local" })}>Laptop test</PgButton>
          <PgButton primary={!s.revealed} onClick={() => dispatch({ type: "preset", preset: "split" })}>Split a message</PgButton>
          <PgButton onClick={() => dispatch({ type: "preset", preset: "joined" })}>All at once</PgButton>
          <PgButton onClick={() => dispatch({ type: "preset", preset: "bytes" })}>Byte by byte</PgButton>
        </div>
        <span className="label">How the server finds a message</span>
        <PgChoice<Framing> label="Framing" value={s.framing} options={[{ value: "none", label: "One read" }, { value: "newline", label: "Newline" }, { value: "length", label: "Length first" }]} onChange={(v) => dispatch({ type: "framing", framing: v })} />
        <p className="pg-note">{RULE[s.framing]}</p>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">{got.length} {got.length === 1 ? "read" : "reads"} became {out.length} {out.length === 1 ? "command" : "commands"}, {MESSAGES.length} were sent</span>
        <ul className="nsp-out">
          {out.map((r, i) => <li key={i} className={r.verdict}><code>{r.text}</code><span>{DOES[r.verdict]}</span></li>)}
        </ul>
        <p className={"nsp-note" + (ok ? "" : " bad")}>
          {ok ? (s.framing === "none" ? "Every read happened to end where a message ended. Nothing in the code made sure of it." : "All three commands are right. Move the cuts anywhere you like.")
            : paidWrong ? `The client asked for ${MESSAGES[1]}. The server ran ${paidWrong.text} and saw no error.`
            : "The server could not make sense of what one read returned."}
        </p>
      </div>

      <div className="pg-card">
        <span className="label">Now the other side misbehaves</span>
        <PgChoice<Peer> label="Peer" value={s.peer} options={[{ value: "huge", label: "Huge length" }, { value: "silent", label: "Goes silent" }, { value: "drip", label: "Drips bytes" }]} onChange={(v) => dispatch({ type: "peer", peer: v })} />
        <p className="pg-note">{PEER[s.peer]}</p>
        <label className="nsp-check"><input type="checkbox" checked={s.limit} onChange={(e) => dispatch({ type: "limit", on: e.target.checked })} /> Refuse messages over {LIMIT_BYTES / 1024} KB</label>
        <span className="label">Deadline of {DEADLINE_S} seconds</span>
        <PgChoice<Deadline> label="Deadline" value={s.deadline} options={[{ value: "none", label: "None" }, { value: "read", label: "For each read" }, { value: "message", label: "For the whole message" }]} onChange={(v) => dispatch({ type: "deadline", deadline: v })} />
        <p className={"nsp-note" + (o.safe ? "" : " bad")} aria-live="polite">{verdict(s.peer, s.limit, s.deadline)}</p>
      </div>

      {s.revealed && (
        <div className="pg-result">
          <span className="label">What your server can take</span>
          <p>
            Your last layout delivered {MESSAGES.length} commands in {got.length} {got.length === 1 ? "read" : "reads"}, and the server got {out.filter((r) => r.verdict === "right").length} of them right.{" "}
            {s.framing === "none" ? "Keep the cuts and choose Newline or Length first." : s.brokenByReader ? "Without a rule for the end of a message, one of your layouts broke it." : "Go back to One read to see the same cuts break it."}{" "}
            {(["huge", "silent", "drip"] as const).filter((p) => face(p, s.limit, s.deadline).safe).length} of the 3 bad clients are under control.
          </p>
          <p className="pg-takeaway">TCP gives you bytes in order. Where a message ends, how large it may be and how long it may take are up to your code.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Karl Seguin on reading from TCP streams", href: "https://www.openmymind.net/2012/1/12/Reading-From-TCP-Streams/" },
        { title: "Eli Bendersky on length-prefix framing", href: "https://eli.thegreenplace.net/2011/08/02/length-prefix-framing-for-protocol-buffers" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nsp-line { display: flex; flex-wrap: wrap; gap: 4px 0; }
.nsp-byte { width: 25px; height: 32px; padding: 0; border: 1px solid var(--line); border-right-width: 0; font-family: var(--f-code); font-size: .85rem; color: var(--ink); }
.nsp-byte.s0 { background: var(--surface); } .nsp-byte.s1 { background: var(--hl); }
.nsp-byte.frame { color: var(--accent); font-weight: 700; }
.nsp-byte.cut { border-right: 3px solid var(--pain); margin-right: 5px; }
.nsp-out { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.nsp-out li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; padding: 3px 8px; border-left: 3px solid var(--good); font-size: .9rem; }
.nsp-out li.wrong { border-left-color: var(--pain); background: var(--pain-bg); }
.nsp-out li.rejected { border-left-color: var(--pain); }
.nsp-out code { white-space: pre-wrap; overflow-wrap: anywhere; }
.nsp-note { margin: 0; padding: 6px 10px; border-left: 3px solid var(--accent); font-size: .95rem; min-height: 3em; }
.nsp-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.nsp-check { display: flex; gap: 6px; align-items: flex-start; font-size: .92rem; }
.nsp-check input { margin-top: 4px; }
`;
