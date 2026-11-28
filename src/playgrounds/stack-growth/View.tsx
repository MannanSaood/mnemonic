"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  FRAME_OPTIONS, GUARD, HOT_CALLS, LEAF_FRAME, STACK_MIN, depth, hex, init, kb, statsAddr, step, used,
  type Action, type FrameSize, type Guess, type HotRun, type Mode, type State,
} from "./model";

const CSS = `
.sg-controls { display: grid; gap: 6px; }
.sg-controls > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.sg-sub { font-family: var(--f-code); font-size: .6rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.sg-board { display: grid; grid-template-columns: minmax(120px, 200px) minmax(0, 1fr); gap: 12px; align-items: start; }
@media (max-width: 520px) { .sg-board { grid-template-columns: 1fr; } }
.sg-col { position: relative; height: 300px; border: 1.5px solid var(--ink); background-color: var(--bg); display: flex; flex-direction: column;
  background-image: linear-gradient(var(--grid) 1px, transparent 1px); background-size: 100% 20px; }
.sg-col.grow { animation: pg-hop .35s var(--ease) both; }
.sg-frame { flex: none; border-bottom: 1px solid var(--line); background: var(--surface-2); overflow: hidden; display: flex; align-items: center; padding: 0 4px;
  font-family: var(--f-code); font-size: .58rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink); min-height: 0; }
.sg-frame.root { background: var(--surface); border-bottom: 1.5px solid var(--accent); }
.sg-frame.many { background-color: var(--surface-2); color: var(--ink); }
.sg-frame.top { background: var(--accent); color: var(--accent-ink); }
.sg-free { flex: 1 1 auto; min-height: 0; }
.sg-guard { flex: none; background: repeating-linear-gradient(135deg, var(--pain-bg) 0 6px, transparent 6px 12px); border-top: 1.5px dashed var(--pain);
  font-family: var(--f-code); font-size: .55rem; text-transform: uppercase; letter-spacing: .05em; color: var(--pain); display: flex; align-items: flex-end; padding: 0 4px; overflow: hidden; }
.sg-addr { font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); display: flex; justify-content: space-between; gap: 6px; }
.sg-segs { display: flex; flex-wrap: wrap; gap: 4px; align-items: flex-start; }
.sg-seg { width: 46px; height: 140px; border: 1.5px solid var(--ink); display: flex; flex-direction: column; background: var(--bg); position: relative; }
.sg-seg .sg-frame { font-size: 0; padding: 0; }
.sg-seg.new { outline: 3px solid var(--accent); outline-offset: 1px; }
.sg-seg-link { font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); align-self: center; }
.sg-hist { display: flex; flex-wrap: wrap; gap: 3px; align-items: flex-end; }
.sg-hist span { font-family: var(--f-code); font-size: .58rem; border: 1px solid var(--line); padding: 2px 4px; color: var(--ink-2); text-decoration: line-through; }
.sg-hist span.cur { border-color: var(--accent); color: var(--accent); text-decoration: none; font-weight: 700; background: var(--hl); }
.sg-flash { border-left: 3px solid var(--accent); padding: 4px 8px; font-size: .88rem; margin: 0; }
.sg-flash.split, .sg-flash.free { border-left-color: var(--pain); }
.sg-ptr { font-family: var(--f-code); font-size: .7rem; }
.sg-crash { margin: 0; padding: 8px; border: 1.5px solid var(--pain); background: var(--pain-bg); color: var(--pain); font-family: var(--f-code); font-size: .75rem; white-space: pre-wrap; }
.sg-events { margin: 0; padding-left: 1.1em; font-size: .85rem; color: var(--ink-2); display: grid; gap: 2px; max-height: 170px; overflow: auto; }
.sg-runs { width: 100%; border-collapse: collapse; font-size: .82rem; }
.sg-runs th, .sg-runs td { border: 1px solid var(--line); padding: 3px 5px; text-align: right; font-variant-numeric: tabular-nums; }
.sg-runs th:first-child, .sg-runs td:first-child { text-align: left; }
.sg-runs th { font-family: var(--f-code); font-size: .56rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.sg-runs td.bad { color: var(--pain); font-weight: 700; }
.sg-challenge { border-left: 3px solid var(--accent); padding: 4px 8px; font-size: .88rem; margin: 0; }
@media (prefers-reduced-motion: reduce) { .sg-col.grow { animation: none; } }
`;

const pct = (part: number, whole: number) => `${Math.max(0, Math.min(100, (part / whole) * 100))}%`;

/** One contiguous stack, drawn top (hi) to bottom (lo): frames, free space, guard. */
function Column({ st, reduced }: { st: State; reduced: boolean }) {
  const n = depth(st);
  const root = st.frames[0];
  const mid = Math.max(0, n - 1);
  const grew = st.flash && (st.flash.kind === "grow" || st.flash.kind === "shrink");
  return (
    <div className="sg-colwrap" style={{ display: "grid", gap: 4 }}>
      <div className="sg-addr"><span>hi {hex(st.hi)}</span><span>{kb(st.size)}</span></div>
      <div key={st.history.length} className={"sg-col" + (grew && !reduced ? " grow" : "")}
        role="img" aria-label={`Stack of ${kb(st.size)}: ${kb(used(st))} used by ${n + 1} frames, ${GUARD} byte guard at the bottom.`}>
        <div className="sg-frame root" style={{ height: pct(root.size, st.size) }} title={`exportTicket, ${root.size} B, holds st`}>exportTicket · st</div>
        {mid > 0 && (
          <div className="sg-frame many" title={`${mid} exportThread frames`}
            style={{
              height: pct(mid * st.frameSize, st.size),
              backgroundImage: (300 * st.frameSize) / st.size >= 3
                ? `repeating-linear-gradient(var(--surface-2) 0 calc(${(300 * st.frameSize) / st.size}px - 1px), var(--line) calc(${(300 * st.frameSize) / st.size}px - 1px) ${(300 * st.frameSize) / st.size}px)`
                : undefined,
            }}>
            {(300 * mid * st.frameSize) / st.size >= 12 ? `${mid} × exportThread` : ""}
          </div>
        )}
        {n > 0 && <div className="sg-frame top" style={{ height: pct(st.frameSize, st.size) }} title="the newest exportThread frame">{(300 * st.frameSize) / st.size >= 11 ? "exportThread" : ""}</div>}
        <div className="sg-free" />
        <div className="sg-guard" style={{ height: pct(GUARD, st.size) }}>{(300 * GUARD) / st.size >= 10 ? "guard 928 B" : ""}</div>
      </div>
      <div className="sg-addr"><span>lo {hex(st.hi - st.size)}</span></div>
    </div>
  );
}

/** Segmented stacks: a chain of small segments; only the last few are drawn. */
function Segments({ st }: { st: State }) {
  const SHOW = 10;
  const start = Math.max(0, st.segs.length - SHOW);
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div className="sg-addr"><span>{st.segs.length} segment{st.segs.length === 1 ? "" : "s"}, linked</span>{start > 0 && <span>+{start} earlier</span>}</div>
      <div className="sg-segs" role="img" aria-label={`${st.segs.length} linked stack segments`}>
        {st.segs.slice(start).map((size, k) => {
          const i = start + k;
          const fr = st.frames.filter((f) => f.seg === i);
          return (
            <span key={i} style={{ display: "contents" }}>
              {k > 0 && <span className="sg-seg-link" aria-hidden="true">→</span>}
              <div className={"sg-seg" + (st.flash?.kind === "split" && i === st.segs.length - 1 ? " new" : "")} title={`segment ${i + 1}: ${kb(size)}`}>
                {fr.map((f, j) => (
                  <div key={j} className={"sg-frame" + (f.fn === "exportTicket" ? " root" : j === fr.length - 1 && i === st.segs.length - 1 ? " top" : "")}
                    style={{ height: pct(f.size, size) }} />
                ))}
                <div className="sg-free" />
                <div className="sg-guard" style={{ height: pct(GUARD, size) }} />
              </div>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Stats({ st }: { st: State }) {
  const seg = st.mode === "segmented";
  return (
    <dl className="pg-stats">
      <div><dt>Depth</dt><dd>{depth(st).toLocaleString("en-US")}</dd></div>
      <div><dt>{seg ? "Segments" : "Stack size"}</dt><dd>{seg ? st.segs.length : kb(st.size)}</dd></div>
      <div><dt>Used</dt><dd>{kb(used(st))}</dd></div>
      <div className={st.m.morestack > 50 ? "bad" : ""}><dt>Runtime calls</dt><dd>{st.m.morestack.toLocaleString("en-US")}</dd></div>
      <div><dt>Copies</dt><dd>{st.m.copies}</dd></div>
      <div><dt>Bytes copied</dt><dd>{kb(st.m.bytesCopied)}</dd></div>
      <div><dt>Pointers fixed</dt><dd>{st.m.ptrsAdjusted.toLocaleString("en-US")}</dd></div>
      <div><dt>{seg ? "Seg alloc / free" : "GC shrinks"}</dt><dd>{seg ? `${st.m.segAllocs} / ${st.m.segFrees}` : st.m.shrinks}</dd></div>
    </dl>
  );
}

function FlashLine({ st }: { st: State }) {
  const f = st.flash;
  if (!f) return null;
  if (f.kind === "grow" || f.kind === "shrink") {
    return (
      <p className="sg-flash" aria-live="polite">
        <b>{f.kind === "grow" ? "Grown" : "Shrunk"} {kb(f.from)} → {kb(f.to)}.</b> Copied {kb(f.copied)} and rewrote {f.ptrs} pointer{f.ptrs === 1 ? "" : "s"}:{" "}
        <span className="sg-ptr">st {hex(f.oldHi - 0x40)} → {hex(f.newHi - 0x40)}</span>
      </p>
    );
  }
  return <p className={"sg-flash " + f.kind} aria-live="polite"><b>{f.kind === "split" ? "Split:" : "Unlinked:"}</b> {f.kind === "split" ? `a new ${kb(f.to)} segment, nothing copied.` : "the last segment was freed on return."}</p>;
}

function HotTable({ runs }: { runs: HotRun[] }) {
  if (!runs.length) return null;
  return (
    <table className="sg-runs">
      <caption className="label" style={{ textAlign: "left" }}>Your hot loops ({HOT_CALLS.toLocaleString("en-US")} × writeLine)</caption>
      <thead><tr><th>Stack</th><th>Depth</th><th>Frame</th><th>Runtime calls</th><th>Copied</th></tr></thead>
      <tbody>
        {runs.map((r, i) => (
          <tr key={i}>
            <td>{r.mode}</td>
            <td>{r.depth}</td>
            <td>{r.frame} B</td>
            <td className={r.runtimeCalls > 10 ? "bad" : ""}>{r.runtimeCalls.toLocaleString("en-US")}</td>
            <td>{kb(r.copied)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  const hotSeg = [...st.hot].reverse().find((r) => r.mode === "segmented" && r.runtimeCalls > 0);
  const hotCont = hotSeg && [...st.hot].reverse().find((r) => r.mode === "contiguous" && r.depth === hotSeg.depth && r.frame === hotSeg.frame);
  const grown = st.mode === "contiguous" && st.m.copies > 0;
  if (!grown && !hotSeg) {
    return <p className="muted" aria-live="polite">Go deeper until the stack has grown a few times; your numbers will appear here.</p>;
  }
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your result</span>
      {grown && (
        <p>
          You went <b>{st.m.maxDepth.toLocaleString("en-US")}</b> replies deep. The stack grew from {kb(STACK_MIN)} to <b>{kb(st.m.maxSize)}</b> in{" "}
          <b>{st.m.copies}</b> cop{st.m.copies === 1 ? "y" : "ies"} that moved <b>{kb(st.m.bytesCopied)}</b> in total
          {st.m.bytesCopied < st.m.maxSize ? ", less than the final stack itself" : ""}, and the runtime rewrote {st.m.ptrsAdjusted.toLocaleString("en-US")} pointers to st on the way.
        </p>
      )}
      {hotSeg && (
        <p>
          Your hot loop at depth {hotSeg.depth} made <b>{hotSeg.runtimeCalls.toLocaleString("en-US")}</b> runtime calls with segmented stacks
          {hotCont ? <>, and <b>{hotCont.runtimeCalls}</b> with a contiguous stack at the same depth.</> : ". Run the same depth with a contiguous stack to compare."}
        </p>
      )}
      <p className="pg-takeaway">Doubling makes growth rare: each copy buys as much room as everything before it, so the total copied stays below the final size. Copying is only possible because the runtime knows every pointer into the stack and can rewrite it.</p>
    </div>
  );
}

const GUESSES: { value: Guess; label: string }[] = [
  { value: "extend", label: "Adds just enough room for one more frame" },
  { value: "copy", label: "Copies everything to a bigger stack" },
  { value: "crash", label: "Stack overflow: the goroutine dies" },
];

export default function StackGrowth() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const d = (a: Action) => () => dispatch(a);
  const revealed = st.m.copies > 0 || !!st.crashed;
  const seg = st.mode === "segmented";
  const done = !!st.crashed;

  return (
    <PgFrame title="Grow the stack" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        One goroutine exports a support thread: <code>exportThread</code> calls itself once per nested reply, and every call gets <code>&amp;st</code>, a pointer
        into the first frame. <b>Go deeper and watch the stack fill, hit the guard, and move.</b>
      </p>

      <PgPredict<Guess>
        question={`The goroutine starts with a ${kb(STACK_MIN)} stack. When the next exportThread call needs more room than is left above the guard, what does the runtime do?`}
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed}
        answer="copy"
        explain="The function's first instructions compare the stack pointer with the guard and call morestack. The runtime allocates a stack twice the size, copies the used part, rewrites every pointer into the old stack, frees it, and reruns the call. Nothing crashes until the stack would pass 1 GB."
      />

      <div className="sg-controls">
        <div><span className="sg-sub">Stack</span>
          <PgChoice<Mode> label="Stack model" value={st.mode} onChange={(m) => dispatch({ type: "mode", mode: m })}
            options={[{ value: "contiguous", label: "contiguous (Go 1.3+)" }, { value: "segmented", label: "segmented (what if)" }]} />
          <span className="sg-sub">Frame</span>
          <PgChoice<"160" | "1024"> label="exportThread frame size" value={String(st.frameSize) as "160" | "1024"}
            onChange={(v) => dispatch({ type: "frame", size: Number(v) as FrameSize })}
            options={FRAME_OPTIONS.map((f) => ({ value: String(f) as "160" | "1024", label: f === 160 ? "160 B" : "1 KB" }))} />
        </div>
        <div><span className="sg-sub">Call</span>
          <PgButton primary onClick={d({ type: "call", n: 1 })} disabled={done}>Reply deeper +1</PgButton>
          <PgButton onClick={d({ type: "call", n: 10 })} disabled={done}>+10</PgButton>
          <PgButton onClick={d({ type: "call", n: 100 })} disabled={done}>+100</PgButton>
          <PgButton onClick={d({ type: "ret", n: 1 })} disabled={done || depth(st) === 0}>Return</PgButton>
          <PgButton onClick={d({ type: "ret", n: 100000 })} disabled={done || depth(st) === 0}>Return all</PgButton>
        </div>
        <div><span className="sg-sub">Runtime</span>
          <PgButton onClick={d({ type: "hot" })} disabled={done} title={`Call writeLine (a ${LEAF_FRAME} B frame) ${HOT_CALLS} times at this depth`}>Hot loop: writeLine ×{HOT_CALLS.toLocaleString("en-US")}</PgButton>
          <PgButton onClick={d({ type: "gc" })} disabled={done}>Run GC</PgButton>
          <PgButton onClick={d({ type: "runaway" })} disabled={done || seg} title="exportThread never stops">Break it: recurse forever</PgButton>
        </div>
      </div>

      <p className="sg-challenge"><b>Challenge.</b> Switch to segmented and find a depth where the hot loop makes {HOT_CALLS.toLocaleString("en-US")} runtime calls. Then run the hot loop at the same depth with a contiguous stack.</p>

      <div className="pg-card">
        <div className="sg-board">
          {seg ? <Segments st={st} /> : <Column st={st} reduced={reduced} />}
          <div style={{ display: "grid", gap: 8, alignContent: "start", minWidth: 0 }}>
            {!seg && (
              <div className="sg-hist" aria-label="Every stack this goroutine has had">
                <span className="sg-sub" style={{ border: 0, textDecoration: "none" }}>stacks</span>
                {st.history.slice(-12).map((h, i, arr) => <span key={i} className={i === arr.length - 1 ? "cur" : ""}>{kb(h)}</span>)}
              </div>
            )}
            {!seg && <p className="sg-ptr" style={{ margin: 0 }}>st lives at {hex(statsAddr(st))}; {depth(st)} frame{depth(st) === 1 ? "" : "s"} hold a pointer to it.</p>}
            <FlashLine st={st} />
            {st.crashed && <pre className="sg-crash" role="alert">{st.crashed}</pre>}
            <Stats st={st} />
          </div>
        </div>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">What happened</span>
          <ol className="sg-events" aria-live="polite">
            {st.events.slice(0, 8).map((e, i) => <li key={st.events.length - i}>{e}</li>)}
          </ol>
        </div>
        <div className="pg-card">
          <HotTable runs={st.hot} />
          <Result st={st} />
          <p className="pg-note">Frame sizes are assumptions (160 B per call, 256 B for exportTicket, 320 B for writeLine); the 2 KB start, 928-byte guard (linux/amd64), doubling, quarter-full shrink rule and 1 GB limit follow runtime/stack.go. The segmented mode is a what-if built from the same sizes; Go 1.2 used 8 KB segments.</p>
        </div>
      </div>

      <PgSources links={[
        { title: "Daniel Morsing, How stacks are handled in Go (Cloudflare blog)", href: "https://blog.cloudflare.com/how-stacks-are-handled-in-go/" },
        { title: "Keith Randall's contiguous stacks design doc", href: "https://docs.google.com/document/d/1wAaf1rYoM4S4gtnPh0zOlGzWtrZFQ5suE8qr2sD8uWQ/pub" },
        { title: "the comments in runtime/stack.go", href: "https://github.com/golang/go/blob/master/src/runtime/stack.go" },
      ]} />
    </PgFrame>
  );
}
