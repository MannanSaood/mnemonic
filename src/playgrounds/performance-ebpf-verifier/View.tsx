"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CUT, LAB, init, listing, revealed, run, show, step, verify, type Bound, type Guess, type Prog } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "loads", label: "It loads, all packets were fine" },
  { value: "refused", label: "It is refused before it runs" },
  { value: "crash", label: "It loads and fails on a short packet" },
];

export default function VerifierPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const lines = listing(st.setup), v = verify(lines);
  const cur = st.loaded ? v.visits[st.at] : null;
  const seen = new Set(st.loaded ? v.visits.slice(0, st.at + 1).map((x) => x.pc) : []);
  const port = st.setup.prog === "port";
  const labOk = LAB.filter((p) => port && run(lines, p).beyond === 0).length;
  const cut = port ? run(lines, CUT).beyond : 0;
  return (
    <PgFrame title="Prove it" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">A filter drops UDP packets, except those to port 443. It first checks that the packet has 34 bytes. The port is in bytes 36 and 37. <b>All {LAB.length} packets in the lab have 60 bytes or more.</b></p>

      <PgPredict<Guess>
        question="You load this filter into the kernel. What happens?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="refused"
        explain="The verifier runs no packet. It asks whether any packet could reach the read with too few bytes. One of 34 bytes could, so the answer is no."
      />

      <div className="pg-card">
        <span className="label">1 · Program and check</span>
        <PgChoice<Prog> label="Program" value={st.setup.prog} onChange={(x) => dispatch({ type: "prog", value: x })}
          options={[{ value: "port", label: "Port filter" }, { value: "count", label: "Counter in a map" }]} />
        {port ? (
          <PgChoice label="Bounds check" value={String(st.setup.bound)} onChange={(x) => dispatch({ type: "bound", value: Number(x) as Bound })}
            options={[{ value: "0", label: "No check" }, { value: "34", label: "Check 34 bytes" }, { value: "42", label: "Check 42 bytes" }]} />
        ) : (
          <PgChoice label="Null check" value={st.setup.nullCheck ? "y" : "n"} onChange={(x) => dispatch({ type: "null", value: x === "y" })}
            options={[{ value: "n", label: "No null check" }, { value: "y", label: "Check for null" }]} />
        )}
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "load" })}>Load</PgButton></div>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">2 · What the verifier reads</span>
          <ol className="pev-list" start={0}>
            {lines.map((l, i) => (
              <li key={i} className={(cur?.pc === i ? "here" : "") + (cur?.error && cur.pc === i ? " bad" : "") + (seen.has(i) ? " seen" : "")}>
                <span>{i}</span><code>{l.text}</code>
              </li>
            ))}
          </ol>
          {port && (
            <div className="pev-bytes" role="img" aria-label={cur ? `${cur.safe} bytes proven, the port is at 36 and 37` : "the port is at bytes 36 and 37"}>
              <i className="pev-safe" style={{ width: `${((cur?.safe ?? 0) / 60) * 100}%` }} />
              <i className="pev-port" />
              <small>{cur ? `${cur.safe} bytes proven` : "nothing proven yet"} · port at 36</small>
            </div>
          )}
        </div>
        <div className="pg-card">
          <span className="label">3 · What it knows</span>
          {cur ? (
            <>
              <p className="pev-p">Path {cur.path}, line {cur.pc}</p>
              <dl className="pev-regs">
                {["r0", "r2", "r3", "r4", "r5"].filter((r) => cur.regs[r]).map((r) => <div key={r}><dt>{r}</dt><dd>{show(cur.regs[r], cur.safe)}</dd></div>)}
              </dl>
              <p className="pev-p" aria-live="polite">{cur.note}</p>
              <div className="pg-actions">
                <PgButton onClick={() => dispatch({ type: "at", value: st.at - 1 })} disabled={st.at === 0}>Back</PgButton>
                <PgButton onClick={() => dispatch({ type: "at", value: st.at + 1 })} disabled={st.at === v.visits.length - 1}>Forward</PgButton>
                <PgButton onClick={() => dispatch({ type: "at", value: 0 })}>From the start</PgButton>
              </div>
            </>
          ) : <p className="pg-empty">Press Load. Then walk through the proof, one instruction at a time.</p>}
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Verdict</span>
        {!st.loaded ? <p>Not loaded yet.</p> : (
          <>
            <p><b className={v.ok ? "pev-yes" : "pev-no"}>{v.ok ? "Accepted. " : "Refused. "}</b><code className="pev-log">{v.log}</code></p>
            {port && <p>{labOk} of {LAB.length} lab packets would have run without a bad read. {cut ? `A packet of ${CUT.bytes} bytes would have made it read ${cut} byte${cut === 1 ? "" : "s"} past the end.` : `A packet of ${CUT.bytes} bytes does no harm either.`}</p>}
            {!port && <p>{v.ok ? "One comparison was enough. The path with null skips the increment." : "You may know that the key is always there. The program does not say so."}</p>}
          </>
        )}
        <p className="pg-takeaway">A refusal means that a proof is missing. Find the read that the log names, and put the check that covers it in front.</p>
      </div>

      <PgSources links={[
        { title: "Linux kernel, eBPF verifier", href: "https://docs.kernel.org/bpf/verifier.html" },
        { title: "eBPF Docs, Verifier", href: "https://docs.ebpf.io/linux/concepts/verifier/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pev-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.pev-list li { display: grid; grid-template-columns: 1.6em minmax(0, 1fr); gap: 6px; padding: 2px 6px; border-left: 3px solid transparent; color: var(--ink-2); font-size: .82rem; }
.pev-list li code { background: none; padding: 0; overflow-wrap: anywhere; }
.pev-list li.seen { border-left-color: var(--good); color: var(--ink); }
.pev-list li.here { background: var(--surface); outline: 1px solid var(--accent); }
.pev-list li.bad { background: var(--pain-bg); outline-color: var(--pain); border-left-color: var(--pain); }
.pev-bytes { position: relative; height: 16px; border: 1px solid var(--line); margin-bottom: 20px; }
.pev-bytes i { position: absolute; top: 0; bottom: 0; }
.pev-safe { left: 0; background: var(--good-bg); border-right: 2px solid var(--good); transition: width .25s; }
.pev-port { left: 60%; width: 3.4%; background: var(--accent); }
.pev-bytes small { position: absolute; top: 18px; left: 0; font-size: .74rem; color: var(--ink-2); }
.pev-regs { margin: 0; display: grid; gap: 2px; }
.pev-regs div { display: grid; grid-template-columns: 2.4em minmax(0, 1fr); font-size: .84rem; }
.pev-regs dt { font-family: var(--f-code); color: var(--ink-2); }
.pev-regs dd { margin: 0; }
.pev-p { margin: 0; font-size: .95rem; }
.pev-yes { color: var(--good); }
.pev-no { color: var(--pain); }
.pev-log { overflow-wrap: anywhere; }
@media (prefers-reduced-motion: reduce) { .pev-safe { transition: none; } }
`;
