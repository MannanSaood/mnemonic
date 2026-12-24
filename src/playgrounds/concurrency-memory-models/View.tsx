"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, FEE, ORDERS, OPS, P_SWAP, RUNS, allowed, blocked, count, init, memory, opText, outcome, revealed, setup, step,
  type Guess, type Machine, type Op, type Setup, type Side, type State,
} from "./model";

const CSS = `
.cmm-stage { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, .7fr) minmax(0, 1fr); gap: 10px; }
.cmm-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.cmm-name { font-family: var(--f-code); font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; font-weight: 700; }
.cmm-op { display: grid; grid-template-columns: 1.4em minmax(0, 1fr); gap: 4px; text-align: left; border: 1px solid var(--accent); background: var(--bg); color: var(--ink); padding: 6px; font-family: var(--f-code); font-size: .76rem; cursor: pointer; overflow-wrap: anywhere; }
.cmm-op b { color: var(--accent); }
.cmm-op small { grid-column: 2; color: var(--ink-2); font-size: .66rem; }
.cmm-op.held { border: 1px dashed var(--ink-2); color: var(--ink-2); }
.cmm-op.done { border-color: var(--line); background: var(--hl); cursor: default; color: var(--ink); }
.cmm-mem { border: 2px solid var(--accent); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: center; }
.cmm-mem dl { margin: 0; display: grid; gap: 4px; }
.cmm-mem dl div { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .84rem; }
.cmm-mem dd { margin: 0; font-weight: 700; }
.cmm-mem dd.new { color: var(--accent); }
.cmm-note { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 8px; background: var(--surface); }
.cmm-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cmm-note.good { border-left-color: var(--good); }
.cmm-row { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
.cmm-row > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.cmm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(70px, 1fr)); gap: 4px; }
.cmm-cell { font-family: var(--f-code); font-size: .7rem; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); padding: 4px 2px; display: grid; justify-items: center; cursor: pointer; }
.cmm-cell.right { background: var(--good-bg); border-color: var(--good); color: var(--ink); }
.cmm-cell.zero { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); font-weight: 700; }
.cmm-cell.gone { opacity: .45; text-decoration: line-through; }
.cmm-cell.cur { outline: 2px solid var(--accent); outline-offset: 1px; }
.cmm-runs { width: 100%; border-collapse: collapse; font-size: .84rem; }
.cmm-runs th, .cmm-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.cmm-runs th:first-child, .cmm-runs td:first-child { text-align: left; }
.cmm-runs th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cmm-runs td.bad { color: var(--pain); font-weight: 700; }
.cmm-fresh { animation: pg-hop .3s var(--ease) both; }
@media (max-width: 640px) {
  .cmm-stage { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .cmm-mem { grid-column: 1 / -1; order: -1; }
}
@media (prefers-reduced-motion: reduce) { .cmm-fresh { animation: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "no", label: "No, fee was written first" },
  { value: "yes", label: "Yes, even with no crash" },
  { value: "crash", label: "Only if the loader crashes" },
];
const MACHINES: { value: Machine; label: string; note: string }[] = [
  { value: "arm", label: "Arm", note: "The CPU may swap a thread's two plain accesses" },
  { value: "x86", label: "x86, code as written", note: "The compiler kept the source order, and x86 keeps the order of writes and of reads" },
  { value: "x86swap", label: "x86, compiler swapped", note: "The compiler moved ready = true above fee = 290" },
];
const MNAME: Record<Machine, string> = { arm: "Arm", x86: "x86", x86swap: "x86, swapped" };
const codeName = (s: Setup) => (s.writer === "sync" && s.reader === "sync" ? "release + acquire" : s.writer === "sync" ? "release only" : s.reader === "sync" ? "acquire only" : "plain");
const n = (x: number) => x.toLocaleString("en-US");

function OpButton({ st, op, onDo }: { st: State; op: Op; onDo: () => void }) {
  const at = st.order.indexOf(op);
  const why = blocked(st, st.order, op);
  return (
    <button className={"cmm-op" + (at >= 0 ? " done" : why ? " held" : "")} disabled={at >= 0} onClick={onDo}
      title={at >= 0 ? `Took effect ${at + 1} of 4` : why ?? "Let this access take effect now"}>
      <b>{op}</b><span>{opText(op, st)}</span>
      <small>{at >= 0 ? `took effect: ${at + 1} of 4` : why ? "must wait" : "take effect now"}</small>
    </button>
  );
}

function Orders({ st, onReplay, onShow }: { st: State; onReplay: (o: string) => void; onShow: () => void }) {
  const c = count(st);
  return (
    <div className="pg-card">
      <span className="label">All 24 orders of the four accesses</span>
      {!st.showAll ? <div><PgButton onClick={onShow}>Show all 24 orders</PgButton></div> : (
        <>
          <div className="cmm-grid">
            {ORDERS.map((o) => {
              const ok = allowed(st, o);
              const out = outcome(o);
              const text = !ok ? "can't happen" : out === "zero" ? "charged 0" : out === "right" ? "charged 290" : "try again";
              return (
                <button key={o} className={"cmm-cell" + (ok ? ` ${out}` : " gone") + (o === st.order ? " cur" : "")} onClick={() => onReplay(o)} aria-label={`Order ${o.split("").join(" ")}: ${text}`}>
                  <span>{o.split("").join(" ")}</span><span>{text}</span>
                </button>
              );
            })}
          </div>
          <p className="pg-note" aria-live="polite">
            {MNAME[st.machine]}, {codeName(st)}: {c.possible} of 24 orders can happen, and {c.zero === 0 ? "none charges" : c.zero === 1 ? "1 charges" : `${c.zero} charge`} a fee of 0. Click an order to replay it.
          </p>
        </>
      )}
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const bad = [...st.batches].reverse().find((b) => b.zero > 0);
  const pair = [...st.batches].reverse().find((b) => b.writer === "sync" && b.reader === "sync");
  const now = count(setup(st));
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {st.zeros.length > 0 && <>By hand you found {st.zeros.length} order{st.zeros.length === 1 ? "" : "s"} that charged a fee of 0. </>}
        {bad && <>In {n(RUNS)} simulated checkouts, {codeName(bad)} code on {MNAME[bad.machine]} charged 0 in {n(bad.zero)} of them, ${n((bad.zero * FEE) / 100)} in lost fees. </>}
        {pair && <>With release and acquire: {pair.zero}. </>}
        With the settings you have now, {now.zero} of {now.possible} possible orders go wrong.
      </p>
      <p className="pg-takeaway">
        Source order is a promise only to the thread that runs it. Release keeps the data ahead of the flag on the way out, and
        acquire keeps the flag ahead of the data on the way in. {now.zero > 0 ? "Turn on both and look again." : st.writer === "sync" && st.reader === "sync" ? "You need both halves: each alone leaves one order that fails." : "This setup is safe only because of the machine, not because of the code."}
      </p>
    </div>
  );
}

export default function MemoryModels() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const m = memory(st.order);
  const end = st.order.length === OPS.length ? outcome(st.order) : null;
  const sides = (rel: string): { value: Side; label: string }[] => [{ value: "plain", label: "plain" }, { value: "sync", label: rel }];
  return (
    <PgFrame title="Reorder lab" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        At start-up a loader thread writes the card fee, 290 cents, then sets <code>ready</code>. A checkout thread reads <code>ready</code>, then charges the fee.{" "}
        <b>You are the hardware: choose the order in which the four accesses take effect, and try to charge a fee of 0.</b>
      </p>

      <PgPredict<Guess>
        question="The loader writes fee = 290 first and ready = true second. A checkout sees ready = true. Can it still read fee = 0?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="The flag's write can become visible before the fee's, or the checkout can read the fee early, before it looks at the flag. Neither thread notices anything odd about itself."
      />

      <div className="cmm-row">
        <div><span className="label">Runs on</span><PgChoice<Machine> label="Machine" value={st.machine} options={MACHINES} onChange={(machine) => dispatch({ type: "set", machine })} /></div>
        <div><span className="label">Flag write</span><PgChoice<Side> label="How the loader writes ready" value={st.writer} options={sides("release")} onChange={(writer) => dispatch({ type: "set", writer })} /></div>
        <div><span className="label">Flag read</span><PgChoice<Side> label="How the checkout reads ready" value={st.reader} options={sides("acquire")} onChange={(reader) => dispatch({ type: "set", reader })} /></div>
      </div>

      <div className="cmm-stage">
        <div className="cmm-th">
          <span className="cmm-name">Loader thread</span>
          <OpButton st={st} op="1" onDo={() => dispatch({ type: "do", op: "1" })} />
          <OpButton st={st} op="2" onDo={() => dispatch({ type: "do", op: "2" })} />
        </div>
        <div className="cmm-mem">
          <span className="label">Shared memory</span>
          <dl key={st.order} className={reduced ? "" : "cmm-fresh"}>
            <div><dt>fee</dt><dd className={m.fee ? "new" : ""}>{m.fee}</dd></div>
            <div><dt>ready</dt><dd className={m.ready ? "new" : ""}>{String(m.ready)}</dd></div>
          </dl>
        </div>
        <div className="cmm-th">
          <span className="cmm-name">Checkout thread</span>
          <OpButton st={st} op="a" onDo={() => dispatch({ type: "do", op: "a" })} />
          <OpButton st={st} op="b" onDo={() => dispatch({ type: "do", op: "b" })} />
          <span className="muted">saw ready: {m.sawReady === null ? "·" : String(m.sawReady)} · saw fee: {m.sawFee ?? "·"}</span>
        </div>
      </div>

      <p className={"cmm-note" + (end === "zero" ? " bad" : end ? " good" : "")} role="status">{st.note}</p>
      {st.order.length > 0 && <div className="pg-actions"><PgButton primary={end !== null} onClick={() => dispatch({ type: "again" })}>Another checkout</PgButton></div>}

      <Orders st={st} onReplay={(order) => dispatch({ type: "replay", order })} onShow={() => dispatch({ type: "showAll" })} />

      <div className="pg-card">
        <span className="label">Let the machine choose</span>
        <div><PgButton onClick={() => dispatch({ type: "batch" })}>Run {n(RUNS)} checkouts</PgButton></div>
        {st.batches.length > 0 && (
          <table className="cmm-runs">
            <thead><tr><th scope="col">Setup</th><th scope="col">Try again</th><th scope="col">Charged 290</th><th scope="col">Charged 0</th></tr></thead>
            <tbody>
              {st.batches.map((b) => (
                <tr key={b.id}><td>{MNAME[b.machine]}, {codeName(b)}</td><td>{n(b.wait)}</td><td>{n(b.right)}</td><td className={b.zero ? "bad" : ""}>{n(b.zero)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="pg-note">
          A model. When two accesses may swap, it swaps them once in {Math.round(1 / P_SWAP)} runs; real rates depend on the chip and the code around them.
          Every checkout here races the loader, and in production few do.
        </p>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "Hardware Memory Models by Russ Cox", href: "https://research.swtch.com/hwmm" },
        { title: "Acquire and Release Semantics by Jeff Preshing", href: "https://preshing.com/20120913/acquire-and-release-semantics/" },
        { title: "the PPCMEM explorer", href: "https://www.cl.cam.ac.uk/~pes20/ppcmem/" },
      ]} />
    </PgFrame>
  );
}
