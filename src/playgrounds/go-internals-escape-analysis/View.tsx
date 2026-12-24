"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, build, cheapest, cost, dearest, init, key, lines, solved, step,
  type Buf, type End, type Fn, type Guess, type Item, type Make, type Rate,
} from "./model";

const CSS = `
.gea-code { border: 1px solid var(--line); background: var(--surface); overflow-x: auto; font-family: var(--f-code); font-size: .76rem; line-height: 1.5; padding: 6px 0; }
.gea-code > div { display: grid; grid-template-columns: 2.2em max-content; padding: 0 8px; min-width: max-content; }
.gea-code i { font-style: normal; color: var(--ink-2); }
.gea-code span { white-space: pre; }
.gea-code .msg { grid-column: 2; padding-left: 2ch; color: var(--good); white-space: pre; }
.gea-code .msg.heap { color: var(--pain); }
.gea-code .hot { background: var(--pain-bg); }
.gea-edit { display: grid; gap: 4px; }
.gea-edit .pg-choice { justify-self: start; max-width: 100%; }
.gea-edit .pg-choice button { font-family: var(--f-code); font-size: .72rem; text-align: left; }
.gea-mem { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.gea-mem li { border: 1px solid var(--good); padding: 5px 8px; font-size: .86rem; background: var(--surface); }
.gea-mem.heap li { border-color: var(--pain); }
.gea-mem b { display: block; }
.gea-mem p { margin: 2px 0 0; font-size: .84rem; color: var(--ink-2); }
.gea-scroll { overflow-x: auto; }
.gea-runs { width: 100%; border-collapse: collapse; font-size: .82rem; }
.gea-runs th, .gea-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.gea-runs th:first-child, .gea-runs td:first-child { text-align: left; font-family: var(--f-code); font-size: .7rem; }
.gea-runs th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.gea-runs tr.cur td { background: var(--hl); }
`;

const MAKES: { value: Make; label: string }[] = [
  { value: "value", label: "Record{...}" }, { value: "addr", label: "&Record{...}" }, { value: "ctor", label: "newRecord(...)" },
];
const BUFS: { value: Buf; label: string }[] = [
  { value: "small", label: "256" }, { value: "var", label: "size" }, { value: "big", label: "100_000" },
];
const ENDS: { value: End; label: string }[] = [
  { value: "status", label: "return the status" }, { value: "copy", label: "return the record" }, { value: "ptr", label: "return a pointer" },
  { value: "global", label: "keep it in last" }, { value: "print", label: "print the status" },
];
const GUESSES: { value: Guess; label: string }[] = [
  { value: "stack", label: "On the stack" }, { value: "heap", label: "On the heap, because of the &" },
];
const short = (f: Fn) => [MAKES.find((m) => m.value === f.make)!.label, BUFS.find((b) => b.value === f.buf)!.label, ENDS.find((e) => e.value === f.end)!.label].join(" · ");
const n = (x: number) => x.toLocaleString("en-US");
const rateOf = (b: number) => (b === 0 ? "0" : b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB/s` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB/s` : `${Math.round(b / 1e3)} KB/s`);
const cycles = (c: number) => (c === 0 ? "none" : c >= 1 ? `${c.toFixed(c >= 10 ? 0 : 1)} a second` : `one every ${Math.round(1 / c)} s`);

function Memory({ label, items, heap }: { label: string; items: Item[]; heap?: boolean }) {
  return (
    <div className="pg-side">
      <header><h4>{label}</h4><span className={"pg-status" + (heap && items.length ? "" : " done")}>{heap ? "the GC cleans up" : "gone at return"}</span></header>
      {items.length === 0 ? <p className="pg-empty">Nothing.</p> : (
        <ul className={"gea-mem" + (heap ? " heap" : "")}>
          {items.map((i) => <li key={i.name}><b>{i.name}, {n(i.bytes)} bytes</b><p>{i.why}</p></li>)}
        </ul>
      )}
    </div>
  );
}

export default function EscapeAnalysis() {
  const { state: s, dispatch } = useModel(step, init);
  const fresh = s.built !== null && key(s.built) === key(s.fn);
  const b = fresh ? build(s.fn) : null;
  const first = s.runs.length > 0;
  const lo = first ? cheapest(s.runs) : null, hi = first ? dearest(s.runs) : null;
  const edit = (patch: Partial<Fn>) => dispatch({ type: "edit", patch });
  return (
    <PgFrame title="Stack or heap" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        This function runs once per request. <b>Edit three of its lines, build it, and see what the compiler moves to the heap.</b>
      </p>

      <PgPredict<Guess>
        question="Line 2 takes the address of a Record with &. Where will that Record live?"
        options={GUESSES}
        value={s.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={first}
        answer={ANSWER}
        explain="The pointer goes down into appendTo and never outlives handle, so the first version keeps the Record in its stack frame. The & did not decide anything."
      />

      <div className="pg-card">
        <span className="label">handler.go</span>
        <div className="gea-edit"><span className="label">Line 2: create it with</span><PgChoice<Make> label="How line 2 creates the record" value={s.fn.make} options={MAKES} onChange={(make) => edit({ make })} /></div>
        <div className="gea-edit"><span className="label">Line 3: buffer size</span><PgChoice<Buf> label="Size of the buffer on line 3" value={s.fn.buf} options={BUFS} onChange={(buf) => edit({ buf })} /></div>
        <div className="gea-edit"><span className="label">Line 6: at the end</span><PgChoice<End> label="What line 6 does" value={s.fn.end} options={ENDS} onChange={(end) => edit({ end })} /></div>
        <div className="gea-code" tabIndex={0} role="group" aria-label="The function, with compiler messages under each line">
          {lines(s.fn).map((text, i) => {
            const msgs = b?.msgs.filter((m) => m.line === i + 1) ?? [];
            return (
              <div key={i} className={msgs.some((m) => m.heap) ? "hot" : ""}>
                <i>{i + 1}</i><span>{i === 0 || i === 6 ? text : `    ${text}`}</span>
                {msgs.map((m) => <span key={m.text} className={"msg" + (m.heap ? " heap" : "")}>{`    ^ ${m.text}`}</span>)}
              </div>
            );
          })}
        </div>
        {s.fn.make === "ctor" && <p className="pg-note"><code>newRecord</code> is one line: <code>{"return &Record{method, path, status}"}</code>.</p>}
        <div className="pg-actions"><PgButton primary disabled={fresh} onClick={() => dispatch({ type: "build" })}>{fresh ? "Built" : "Build with -gcflags=-m and run"}</PgButton></div>
      </div>

      {b ? (
        <div aria-live="polite">
          <div className="pg-sides">
            <Memory label="Stack" items={b.items.filter((i) => i.where === "stack")} />
            <Memory label="Heap" heap items={b.items.filter((i) => i.where === "heap")} />
          </div>
          {solved(s.fn) && <p className="pg-takeaway">The caller gets the whole record and the heap gets nothing. Returning a 40-byte copy was cheaper than sharing a pointer.</p>}
        </div>
      ) : first && <p className="pg-note">You changed the function. Build it again to see where things live now.</p>}

      {lo && hi && (
        <div className="pg-card">
          <span className="label">Your versions</span>
          <PgChoice<string> label="Requests per second" value={String(s.rate)} options={[{ value: "1000", label: "1,000 requests/s" }, { value: "20000", label: "20,000 requests/s" }]} onChange={(r) => dispatch({ type: "rate", rate: Number(r) as Rate })} />
          <div className="gea-scroll" tabIndex={0} role="group" aria-label="Table of the versions you built">
            <table className="gea-runs">
              <thead><tr><th scope="col">Version</th><th scope="col">Allocs / call</th><th scope="col">Bytes / call</th><th scope="col">Garbage</th><th scope="col">GC cycles</th></tr></thead>
              <tbody>
                {s.runs.map((r) => {
                  const x = build(r), c = cost(x.bytes, s.rate);
                  return <tr key={key(r)} className={fresh && key(r) === key(s.fn) ? "cur" : ""}><td>{short(r)}</td><td>{x.allocs}</td><td>{n(x.bytes)}</td><td>{rateOf(c.perSecond)}</td><td>{cycles(c.cycles)}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {lo && hi && (
        s.runs.length < 2 ? <p className="pg-note">Now change one line and build again. Can you make the record move?</p> : (
          <div className="pg-result" aria-live="polite">
            <span className="label">Your numbers</span>
            <p>
              You built {s.runs.length} versions. The lightest allocates {n(build(lo).bytes)} bytes per call and the heaviest {n(build(hi).bytes)}. At {n(s.rate)} requests a second the heaviest makes {rateOf(cost(build(hi).bytes, s.rate).perSecond)} of garbage, and the GC runs {cycles(cost(build(hi).bytes, s.rate).cycles)}{build(hi).bytes ? " because of it" : ""}.
            </p>
            <p className="pg-takeaway">
              {build(hi).bytes > 10_000
                ? "The compiler moves a value when something may outlive the call, or when its size is unknown or too big. Look for the big and frequent ones: a 48-byte record hardly shows beside that buffer."
                : "The compiler moves a value when something may outlive the call, or when its size is unknown or too big. One small move costs little, so measure before you rewrite code to avoid it."}
            </p>
          </div>
        )
      )}

      <p className="pg-note">
        Messages and bytes per call are from Go 1.25.1, checked for all 45 versions. The messages shown are the ones about these three lines. GC cycles assume a 50 MiB live heap and GOGC=100. The compiler&apos;s choices change between releases, so build your own code to be sure.
      </p>
      <PgSources links={[
        { title: "the Go GC guide", href: "https://go.dev/doc/gc-guide" },
        { title: "Allocating on the Stack, the Go blog", href: "https://go.dev/blog/allocation-optimizations" },
        { title: "GoLand's escape analysis view", href: "https://www.jetbrains.com/help/go/escape-analysis.html" },
      ]} />
    </PgFrame>
  );
}
