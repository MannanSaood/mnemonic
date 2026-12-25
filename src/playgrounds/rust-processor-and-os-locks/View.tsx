"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COST, LINE, LOCK, USES, init, lineOf, slots, step, type Config, type Hold, type Layout, type Tenants } from "./model";

const NAMES = ["acme", "birch", "cedar", "delta", "elm", "fir", "gale", "heath"];
const TENANT_LABEL: Record<Tenants, string> = { same: "the same", next: "neighbours", far: "far apart" };
const num = (n: number) => n.toLocaleString("en-US");
const label = (c: Config) => `${TENANT_LABEL[c.tenants]}, ${c.layout === "packed" ? "side by side" : "a line each"}, ${c.hold === "short" ? "30 ns" : "20 µs"}`;

export default function LockPricePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config, r = st.result, [a, b] = slots(c.tenants);
  const shown = 8, perLine = c.layout === "packed" ? LINE / LOCK : 1;
  const lines = Array.from({ length: shown / perLine }, (_, i) => NAMES.slice(i * perLine, (i + 1) * perLine));
  const shared = lineOf(a, c.layout) === lineOf(b, c.layout);
  const total = r ? r.here + r.fetch + r.spin + r.sleep : 1;
  const parts = r ? [
    { k: "here", n: r.here, t: `line was here, ${COST.here} ns` },
    { k: "fetch", n: r.fetch + r.spin, t: `line came from the other core, ${COST.fetch} ns` },
    { k: "sleep", n: r.sleep, t: `slept, ${num(COST.wake)} ns to wake up` },
  ] : [];
  const other = st.runs.find((x) => x.config.layout !== c.layout && x.config.tenants === c.tenants && x.config.hold === c.hold);
  return (
    <PgFrame title="What does one lock() cost?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Every tenant has a lock of its own. Worker 1 only takes acme's lock, and worker 2 only birch's, which is next to it in memory. No lock is ever taken when somebody wants it. Do the two slow each other down?"
        options={[{ value: "no", label: "No, they never meet" }, { value: "twice", label: "Yes, each lock() gets several times slower" }, { value: "sleep", label: "Yes, they put each other to sleep" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="twice"
        explain="Taking a lock writes to it, and a core can only write to a cache line that it has for itself. Both locks are in one line, so it travels between the cores with every use."
      />

      <div className="pg-card">
        <span className="label">Quota locks in memory · {LOCK} bytes each, a line is {LINE} bytes</span>
        <div className={`rpl-mem ${c.layout}`}>
          {lines.map((l, i) => (
            <div key={i} className={"rpl-line" + (shared && lineOf(a, c.layout) === i ? " hot" : "")}>
              {l.map((name) => {
                const slot = NAMES.indexOf(name), who = [slot === a && "1", slot === b && "2"].filter(Boolean).join("+");
                return <span key={name} className={who ? "used" : ""}>{name}{who && <b>{who}</b>}</span>;
              })}
              {c.layout === "padded" && <i>48 bytes empty</i>}
            </div>
          ))}
        </div>
        <p className="pg-note">1 and 2 mark the lock that each worker takes, {num(USES)} times. A frame is one cache line{shared ? ". The marked line is needed by both" : ""}.</p>
        <div className="rpl-sets">
          <div><span className="label">Their tenants are</span><PgChoice<Tenants> label="Tenants" value={c.tenants} onChange={(tenants) => dispatch({ type: "set", value: { tenants } })}
            options={(["same", "next", "far"] as Tenants[]).map((v) => ({ value: v, label: TENANT_LABEL[v] }))} /></div>
          <div><span className="label">Locks in memory</span><PgChoice<Layout> label="Layout" value={c.layout} onChange={(layout) => dispatch({ type: "set", value: { layout } })}
            options={[{ value: "packed", label: "side by side" }, { value: "padded", label: "a line each" }]} /></div>
          <div><span className="label">Work under the lock</span><PgChoice<Hold> label="Work under the lock" value={c.hold} onChange={(hold) => dispatch({ type: "set", value: { hold } })}
            options={[{ value: "short", label: "30 ns: add a number" }, { value: "long", label: "20 µs: write a log line" }]} /></div>
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run both workers</PgButton></div>
        {r && (
          <div className="rpl-bill">
            <div className="rpl-bar" aria-hidden="true">{parts.map((p) => <i key={p.k} className={p.k} style={{ width: `${(100 * p.n) / total}%` }} />)}</div>
            <ul>{parts.map((p) => <li key={p.k}><i className={p.k} /> <b>{num(p.n)}</b> × {p.t}</li>)}</ul>
          </div>
        )}
      </div>

      {st.runs.length > 0 && (
        <div className="rpl-scroll"><table className="rpl-table">
          <thead><tr><th scope="col">Your runs</th><th scope="col">Per use, without the work</th><th scope="col">Kernel calls</th></tr></thead>
          <tbody>{st.runs.map((x) => <tr key={label(x.config)}><th scope="row">{label(x.config)}</th><td>{num(x.perUse)} ns</td><td>{num(x.calls)}</td></tr>)}</tbody>
        </table></div>
      )}

      <div className="pg-result" aria-live="polite">
        <span className="label">What you paid</span>
        {!r ? <p>Run the workers to see the price of a lock.</p> : <>
          <p>One use of a lock cost {num(r.perUse)} ns on top of its work, with {num(r.calls)} calls to the kernel.{other ? ` With the locks ${other.config.layout === "packed" ? "side by side" : "in a line each"} it was ${num(other.perUse)} ns.` : ""}</p>
          <p className="pg-takeaway">{r.sleep > 0
            ? "The second worker finds the lock taken, looks for a moment and then asks the kernel to let it sleep. No layout helps here. Only less work under the lock does."
            : c.tenants === "same" ? "Both need the same lock, so its line has to travel. A line of its own changes nothing. Fewer visits would."
            : shared ? "Nobody ever waited for a lock. The two paid for sharing a cache line, about as much as if they had shared the lock itself."
            : "Each line stays with its core. A lock that is free and close costs a few nanoseconds and no call to the kernel."}</p>
        </>}
      </div>

      <PgSources links={[
        { title: "Mara Bos, Rust Atomics and Locks, chapters 7 to 9", href: "https://marabos.nl/atomics/hardware.html" },
        { title: "Ulrich Drepper, Futexes Are Tricky", href: "https://www.akkadia.org/drepper/futex.pdf" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rpl-mem { display: grid; gap: 7px; margin: 8px 0; }
.rpl-mem.padded { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
.rpl-line { display: flex; border: 1.5px solid var(--line); min-width: 0; }
.rpl-line.hot { border-color: var(--pain); background: var(--pain-bg); }
.rpl-line span { flex: 1 1 25%; min-width: 0; padding: 6px 4px; text-align: center; font-family: var(--f-code); font-size: .76rem; border-right: 1px solid var(--line); }
.rpl-line i { flex: 3 1 60%; padding: 6px 4px; font-size: .72rem; opacity: .65; text-align: center; }
.rpl-line .used { outline: 2px solid var(--accent); outline-offset: -2px; }
.rpl-line .used b { margin-left: 5px; color: var(--accent); }
.rpl-sets { display: grid; gap: 9px; }
.rpl-sets > div { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.rpl-bill { margin-top: 10px; }
.rpl-bar { display: flex; height: 14px; border: 1px solid var(--line); }
.rpl-bill i.here { background: var(--good); } .rpl-bill i.fetch { background: var(--accent); } .rpl-bill i.sleep { background: var(--pain); }
.rpl-bill ul { list-style: none; margin: 6px 0 0; padding: 0; font-size: .86rem; }
.rpl-bill li i { display: inline-block; width: 10px; height: 10px; }
.rpl-scroll { overflow-x: auto; }
.rpl-table { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .76rem; }
.rpl-table th, .rpl-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: right; font-weight: 400; }
.rpl-table th:first-child { text-align: left; }
`;
