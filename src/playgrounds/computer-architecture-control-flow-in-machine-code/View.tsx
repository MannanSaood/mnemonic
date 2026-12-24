"use client";
import { usePrefs } from "@/components/Prefs";
import type { Lang } from "@/lib/types";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  BATCHES, CHALLENGES, KINDS,
  finishedText, fmt, hex64, init, kindsOf, linesOf, step, taken, unsigned,
  type BatchId, type Dispatch, type Flags, type Guard, type Line, type Load, type Prediction, type State,
} from "./model";

const FIX: Record<Lang, string> = {
  go: "switch msg[0]", python: "HANDLERS.get(msg[0])", typescript: "switch (msg.getUint8(0))", rust: "match msg[0]",
};

/** Handlers this batch never reaches are folded away, to keep the listing short. */
function visible(l: Line, i: number, lines: Line[], kinds: number[]) {
  const head = l.op.op === "count" ? l : i > 0 && lines[i - 1].op.op === "count" ? lines[i - 1] : null;
  return !head || head.op.op !== "count" || kinds.includes(head.op.kind);
}

function Listing({ st }: { st: State }) {
  const lines = linesOf(st);
  const kinds = kindsOf(st);
  const { pc, last, end } = st.cpu;
  const jumped = last !== null && end === "running" && pc !== last + 1;
  return (
    <div className="cfm-code" role="group" aria-label="Machine code, one instruction per line">
      {lines.map((l, i) => visible(l, i, lines, kinds) && (
        <div key={i} className={"cfm-line" + (end === "running" && i === pc ? " pc" : "") + (i === last ? (end === "wild" ? " wild" : " last") : "") + (jumped && i === pc ? " land" : "")}
          aria-current={end === "running" && i === pc ? "step" : undefined}>
          <span className="cfm-lab">{l.label ? `${l.label}:` : ""}</span>
          <code>{l.asm}</code>
          <span className="cfm-src">{l.source}</span>
        </div>
      ))}
    </div>
  );
}

function FlagRow({ flags }: { flags: Flags | null }) {
  const names: [keyof Flags, string][] = [["ZF", "zero"], ["SF", "sign"], ["CF", "carry"], ["OF", "overflow"]];
  return (
    <div className="cfm-flags" aria-label="Status flags">
      {names.map(([k, w]) => (
        <span key={k} className={flags?.[k] ? "on" : ""}><b>{k} {flags ? flags[k] : "–"}</b><small>{w}</small></span>
      ))}
    </div>
  );
}

export default function ControlFlowPlayground() {
  const { lang } = usePrefs();
  const { state: st, dispatch, reduced } = useModel(step, init);
  const c = st.cpu;
  const lines = linesOf(st);
  const lastOp = c.last === null ? null : lines[c.last].op;
  const afterGuard = lastOp?.op === "cmpRax" && c.flags && lines[c.pc].op.op === "jcc" && (lines[c.pc].asm.startsWith("jg") || lines[c.pc].asm.startsWith("ja"));
  const last = st.finished[0];
  const wild = st.finished.filter((f) => f.end === "wild").length;
  const best = (d: Dispatch) => st.finished.find((f) => f.batch === "reversals" && f.dispatch === d);
  const t = best("table"), ch = best("chain");

  return (
    <PgFrame title="Step through a dispatcher" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="The code says: if kind > 7, skip the message. A heartbeat arrives with the kind byte 0xFF, loaded as a signed number. What does jg do after cmp rax, 7?"
        options={[{ value: "skip", label: "Jumps to unknown: 255 is over 7" }, { value: "through", label: "Does not jump: goes on to the table" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="through"
        explain={<>Loaded as signed, 0xFF is −1, and −1 is not greater than 7. The subtraction gives −8, so SF = 1 and OF = 0. They differ, so jg stays put. ja reads CF, which is 0 because the same bits are a huge unsigned number, and it would have jumped.</>}
      />

      <div className="pg-req">
        <span className="label">The program</span>
        <div className="cfm-rows">
          <span className="pg-place">Messages</span>
          <PgChoice<BatchId> label="Messages" value={st.batch} onChange={(v) => dispatch({ type: "batch", value: v })} options={BATCHES.map((b) => ({ value: b.id, label: b.label }))} />
          <span className="pg-place">Load</span>
          <PgChoice<Load> label="Load" value={st.load} onChange={(v) => dispatch({ type: "load", value: v })}
            options={[{ value: "movsx", label: "movsx (signed)" }, { value: "movzx", label: "movzx (unsigned)" }]} />
          <span className="pg-place">Range check</span>
          <PgChoice<Guard> label="Range check" value={st.guard} onChange={(v) => dispatch({ type: "guard", value: v })}
            options={[{ value: "jg", label: "jg (signed)" }, { value: "ja", label: "ja (unsigned)" }]} />
          <span className="pg-place">Switch as</span>
          <PgChoice<Dispatch> label="Switch as" value={st.dispatch} onChange={(v) => dispatch({ type: "dispatch", value: v })}
            options={[{ value: "table", label: "Jump table" }, { value: "chain", label: "Compare chain" }]} />
        </div>
      </div>

      <div className="pg-grid cfm-grid">
        <div className="pg-card">
          <span className="label">Code · marked line runs next</span>
          <Listing st={st} />
        </div>
        <div className="pg-card">
          <span className="label">Registers and flags</span>
          <div className="pg-actions">
            <PgButton primary disabled={c.end !== "running"} onClick={() => dispatch({ type: "step" })}>Step</PgButton>
            <PgButton disabled={c.end !== "running"} onClick={() => dispatch({ type: "run" })}>Run to end</PgButton>
            <PgButton onClick={() => dispatch({ type: "restart" })}>Restart</PgButton>
          </div>
          <FlagRow flags={c.flags} />
          <dl className="cfm-regs">
            <div><dt>rax (kind)</dt><dd>{c.rax === null ? "–" : <>{fmt(c.rax)}<small>{hex64(c.rax)}</small>{c.rax < 0 && <small>unsigned: {unsigned(c.rax)}</small>}</>}</dd></div>
            <div><dt>rbx (i)</dt><dd>{c.rbx ?? "–"}</dd></div>
          </dl>
          <p className={"cfm-note" + (c.end === "wild" ? " bad" : "")} aria-live="polite">{c.note}</p>
          {afterGuard && c.flags && (
            <p className="cfm-both">With these flags, <b>jg</b> {taken("jg", c.flags) ? "jumps" : "does not jump"} and <b>ja</b> {taken("ja", c.flags) ? "jumps" : "does not jump"}.</p>
          )}
          <dl className="pg-stats">
            <div><dt>Instructions</dt><dd>{c.executed}</dd></div>
            <div><dt>Jumps taken</dt><dd>{c.jumps}</dd></div>
            <div><dt>Handled</dt><dd>{c.handled.reduce((a, b) => a + b, 0)}</dd></div>
            <div className={c.end === "wild" ? "bad" : ""}><dt>Skipped</dt><dd>{c.skipped}</dd></div>
          </dl>
          <p className="cfm-kinds">{c.handled.map((n, k) => (n ? `${KINDS[k]} × ${n}` : "")).filter(Boolean).join(", ") || "No handler has run yet."}</p>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Finished runs</span>
        <PgLog reduced={reduced} empty="No run has finished yet." entries={st.finished.map((f) => ({
          id: f.id, ok: f.end === "done", text: finishedText(f), path: [f.load, "cmp", f.guard, f.dispatch, f.end === "wild" ? "entry −1" : "ret"],
        }))} />
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((x) => st.done[x.id]).length} of {CHALLENGES.length}</span>
        <ul className="cfm-list">
          {CHALLENGES.map((x) => <li key={x.id} className={st.done[x.id] ? "got" : ""}><span aria-hidden="true">{st.done[x.id] ? "■" : "□"}</span> {x.text}</li>)}
        </ul>
      </div>

      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs showed</span>
          <p>
            Your last run took {last.executed} instructions and {last.end === "wild" ? "ended in a jump to an address that was never a handler" : `handled ${last.handled} and skipped ${last.skipped}`}.{" "}
            {wild > 0 ? `${wild} of your ${st.finished.length} finished ${st.finished.length === 1 ? "run" : "runs"} got past the range check with −1.` : "None of your finished runs got past the range check."}
            {t && ch && ` Three reversals cost ${t.executed} instructions through the table and ${ch.executed} through the chain.`}
          </p>
          <p className="pg-takeaway">
            An if, a loop and a switch are all a compare that sets flags and a jump that reads them. The bits do not say whether they are signed. The type picks the jump, and one unsigned compare rejects both a negative index and one that is too large. That is what <code>{FIX[lang]}</code> relies on.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Davis, an x86 debugger in the browser", href: "https://github.com/Kobzol/davis" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.cfm-rows { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; }
.cfm-code { border: 1px solid var(--line); background: var(--surface); padding: 4px 0; overflow-x: auto; }
.cfm-line { display: grid; grid-template-columns: 4.6em minmax(15em, 1fr) minmax(0, 9.5em); gap: 6px; padding: 1px 8px 1px 5px; border-left: 3px solid transparent; font-family: var(--f-code); font-size: .74rem; align-items: baseline; }
.cfm-line code { white-space: pre; font-size: inherit; background: none; padding: 0; border: 0; }
.cfm-lab { color: var(--accent); }
.cfm-src { color: var(--ink-2); font-size: .66rem; }
.cfm-line.last { background: var(--surface-2); }
.cfm-line.pc { border-left-color: var(--accent); background: var(--hl); }
.cfm-line.wild { border-left-color: var(--pain); background: var(--pain-bg); }
.cfm-flags { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
.cfm-flags span { border: 1px solid var(--line); background: var(--surface); padding: 4px 6px; display: grid; font-family: var(--f-code); font-size: .8rem; }
.cfm-flags span.on { background: color-mix(in srgb, var(--accent) 28%, var(--surface)); border-color: var(--accent); }
.cfm-flags small { font-size: .58rem; text-transform: uppercase; color: var(--ink-2); }
.cfm-regs { margin: 0; display: grid; gap: 4px; }
.cfm-regs div { display: grid; grid-template-columns: 7em minmax(0, 1fr); gap: 8px; }
.cfm-regs dt { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.cfm-regs dd { margin: 0; font-family: var(--f-code); font-size: .84rem; display: grid; }
.cfm-regs small { font-size: .66rem; color: var(--ink-2); overflow-wrap: anywhere; }
.cfm-note { margin: 0; font-size: .92rem; min-height: 4.5em; }
.cfm-note.bad { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 4px 8px; }
.cfm-both, .cfm-kinds { margin: 0; font-size: .86rem; color: var(--ink-2); }
.cfm-list { list-style: none; padding-left: 0 !important; }
.cfm-list li.got { color: var(--good); }
@media (max-width: 560px) {
  .cfm-rows { grid-template-columns: 1fr; }
  .cfm-line { grid-template-columns: 4.6em minmax(0, 1fr); }
  .cfm-src { grid-column: 2; }
}
`;
