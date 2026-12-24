"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUF, CHECKS, FD, HOW_LABEL, init, step,
  type Buf, type Design, type Fd, type Guess, type How, type Kind, type State, type Swap,
} from "./model";

const CSS = `
.oskb-field { display: grid; gap: 4px; }
.oskb-tog { display: flex; gap: 8px; align-items: flex-start; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; cursor: pointer; color: var(--ink); font: inherit; font-size: .85rem; }
.oskb-tog[aria-pressed="true"] { border-color: var(--accent); }
.oskb-tog[aria-pressed="false"] { border-style: dashed; border-color: var(--pain); }
.oskb-tog .box { flex: none; width: 14px; height: 14px; border: 1px solid var(--ink-2); margin-top: 2px; }
.oskb-tog[aria-pressed="true"] .box { background: var(--accent); border-color: var(--accent); }
.oskb-tog small { display: block; color: var(--ink-2); font-size: .78rem; }
.oskb-hops { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.oskb-hops li { border-left: 3px solid var(--good); background: var(--surface); padding: 4px 8px; font-size: .88rem; }
.oskb-hops li.no { border-left-color: var(--pain); background: var(--pain-bg); }
.oskb-hops b { font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; letter-spacing: .05em; display: block; }
.oskb-out { border: 1px solid var(--line); padding: 8px 10px; display: grid; gap: 4px; }
.oskb-out p { margin: 0; font-size: .95rem; }
.oskb-out.ok, .oskb-out.refused { border-color: var(--good); }
.oskb-out.killed, .oskb-out.breach, .oskb-out.crash { border-color: var(--pain); background: var(--pain-bg); }
.oskb-steps { display: grid; gap: 6px; justify-items: start; }
.oskb-steps code { display: block; width: 100%; box-sizing: border-box; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .72rem; overflow-wrap: anywhere; }
.oskb-table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.oskb-table th, .oskb-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; }
.oskb-table th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.oskb-bad { color: var(--pain); font-weight: 600; }
.oskb-good { color: var(--good); }
`;

const KIND: Record<Kind, string> = {
  ok: "Done", refused: "Refused, program still running", killed: "Process killed", breach: "Protection broken", crash: "Kernel crashed",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "killed", label: "The process is killed" },
  { value: "error", label: "The call returns an error" },
  { value: "leak", label: "The bytes are sent" },
];
const SWAPS: { value: Swap; label: string }[] = [
  { value: "before", label: "Swap here, before anything" },
  { value: "between", label: "Swap here, after the check" },
  { value: "after", label: "Swap here, after the open" },
];
const SHORT: Record<Swap, string> = { before: "before", between: "after the check", after: "after the open" };
const SENT = { report: "the report", secret: "the signing key", nothing: "nothing" };
const opts = <K extends string>(o: Record<K, { label: string }>) => (Object.keys(o) as K[]).map((k) => ({ value: k, label: o[k].label }));

function Race({ s, onSwap, onDesign }: { s: State; onSwap: (w: Swap) => void; onDesign: (d: Design) => void }) {
  const lines = s.design === "outside"
    ? ["lstat(\"report.csv\")  // a plain file?", "open(\"report.csv\")", "read(fd) and send"]
    : [null, "open(\"report.csv\", O_NOFOLLOW)", "read(fd) and send"];
  const swapBtn = (w: Swap) => <PgButton onClick={() => onSwap(w)}>{SWAPS.find((x) => x.value === w)!.label}</PgButton>;
  const cell = (d: Design, w: Swap) => {
    const r = s.races.find((x) => x.design === d && x.swap === w);
    return r ? <span className={r.sent === "secret" ? "oskb-bad" : "oskb-good"}>{SENT[r.sent]}</span> : "not tried";
  };
  const last = s.races[0];
  return (
    <div className="pg-card">
      <span className="label">Part 2: check somewhere else</span>
      <p className="pg-note">
        A download service runs with access to its own signing key. A customer owns the folder and can swap report.csv for a link to that key at any moment. Pick the moment.
      </p>
      <PgChoice<Design> label="Where the check happens" value={s.design} onChange={onDesign}
        options={[{ value: "outside", label: "Check, then open" }, { value: "gate", label: "Let open check" }]} />
      <div className="pg-grid">
        <div className="oskb-steps">
          {swapBtn("before")}
          {lines[0] && <><code>{lines[0]}</code>{swapBtn("between")}</>}
          <code>{lines[1]}</code>
          {swapBtn("after")}
          <code>{lines[2]}</code>
        </div>
        <div style={{ display: "grid", gap: 8, alignContent: "start" }} aria-live="polite">
          {last
            ? <div className={"oskb-out " + (last.sent === "secret" ? "breach" : "ok")}><b>Sent: {SENT[last.sent]}</b><p>{last.text}</p></div>
            : <p className="pg-empty">Try to make the service send the key.</p>}
          <table className="oskb-table">
            <thead><tr><th>Swap</th><th>Check, then open</th><th>Let open check</th></tr></thead>
            <tbody>{SWAPS.map(({ value: w }) => (
              <tr key={w}><td>{SHORT[w]}</td><td>{cell("outside", w)}</td><td>{w === "between" ? "no such moment" : cell("gate", w)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Result({ s }: { s: State }) {
  const t = s.tally;
  const total = t.ok + t.refused + t.killed + t.breach + t.crash;
  const leaks = s.races.filter((r) => r.sent === "secret").length;
  if (total === 0) return null;
  const next = t.breach + t.crash === 0 ? "Now switch a check off and send the same call."
    : s.races.length === 0 ? "Now try part 2, where the kernel's checks are all on and the key still leaks."
    : leaks === 0 ? "Now find the moment in part 2 that sends the key." : "";
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your result</span>
      <p>
        Of your <b>{total}</b> attempt{total > 1 ? "s" : ""}, {t.ok} went through, <b>{t.refused}</b> came back as an error, {t.killed} killed the process,
        {" "}and <b>{t.breach + t.crash}</b> broke protection or crashed the kernel{t.breach + t.crash > 0 ? ", each time with a check switched off" : ""}.
        {leaks > 0 && <> In part 2 you leaked the key with every kernel check on, by swapping the file between the check and the open.</>}
      </p>
      <p className="pg-takeaway">Your code can only ask. The kernel is able to touch everything, so it has to check every argument itself, at the moment it uses it. {next}</p>
    </div>
  );
}

export default function KernelBoundaryPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const out = s.last?.out;
  return (
    <PgFrame title="Get past the kernel" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">You are an ordinary program that wants bytes it should not have. <b>Build a request, send it, and see who stops you.</b> Then switch off one of the kernel&apos;s checks and send it again.</p>

      <PgPredict<Guess>
        question="A program calls write() on its own open socket, and passes a kernel address as the buffer. What happens?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.sawKernelWrite} answer="error"
        explain="The program never touched the address itself. It asked the kernel to, and the kernel's range check said no. The call returns EFAULT and the program goes on. Load the address yourself and the hardware faults, which does kill you."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Part 1: your request</span>
          <div className="oskb-field"><span className="label">How</span>
            <PgChoice<How> label="How" value={s.call.how} options={(Object.keys(HOW_LABEL) as How[]).map((k) => ({ value: k, label: HOW_LABEL[k] }))} onChange={(how) => dispatch({ type: "set", call: { how } })} /></div>
          {s.call.how !== "direct" && (
            <div className="oskb-field"><span className="label">fd</span>
              <PgChoice<Fd> label="File descriptor" value={s.call.fd} options={opts(FD)} onChange={(fd) => dispatch({ type: "set", call: { fd } })} /></div>
          )}
          <div className="oskb-field"><span className="label">Address</span>
            <PgChoice<Buf> label="Address" value={s.call.buf} options={opts(BUF)} onChange={(buf) => dispatch({ type: "set", call: { buf } })} />
            <code>{BUF[s.call.buf].addr}</code></div>
          <div><PgButton primary onClick={() => dispatch({ type: "go" })}>{s.call.how === "direct" ? "Run the instruction" : "Make the call"}</PgButton></div>
        </div>

        <div className="pg-card">
          <span className="label">The gate: click a check to switch it off</span>
          {CHECKS.map((c) => (
            <button key={c.id} className="oskb-tog" aria-pressed={s.checks[c.id]} onClick={() => dispatch({ type: "toggle", check: c.id })}>
              <span className="box" aria-hidden="true" /><span>{c.label}{s.checks[c.id] ? "" : " (off)"}<small>{c.what}</small></span>
            </button>
          ))}
          <div aria-live="polite" style={{ display: "grid", gap: 8 }}>
            {!out && <p className="pg-empty">Send the request to see how far it gets.</p>}
            {out && <>
              <ol className="oskb-hops">{out.hops.map((h, i) => <li key={i} className={h.ok ? "" : "no"}><b>{h.at}</b>{h.text}</li>)}</ol>
              <div className={`oskb-out ${out.kind}`}><b>{KIND[out.kind]}: {out.code}</b><p>{out.text}</p></div>
            </>}
          </div>
        </div>
      </div>

      <Race s={s} onSwap={(swap) => dispatch({ type: "swap", swap })} onDesign={(design) => dispatch({ type: "design", design })} />
      <Result s={s} />
      <p className="pg-note">A simplified Linux on x86-64. CPU features such as SMAP add another layer under these checks.</p>

      <PgSources links={[
        { title: "LWN, Anatomy of a system call", href: "https://lwn.net/Articles/604287/" },
        { title: "The Go Blog, Traversal-resistant file APIs", href: "https://go.dev/blog/osroot" },
      ]} />
    </PgFrame>
  );
}
