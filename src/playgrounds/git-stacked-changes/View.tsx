"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CommitGraph, type RefLabel } from "../git-branches-are-pointers/CommitGraph";
import { STACK, atOnce, byHand, done, init, live, step, synced } from "./model";

export default function StackPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const refs: RefLabel[] = [
    { name: "main", at: "M" },
    ...STACK.map((b): RefLabel => ({ name: b, at: s.local[b], tone: "here" })),
    ...STACK.filter((b) => s.server[b] !== s.local[b]).map((b): RefLabel => ({ name: `server: ${b}`, at: s.server[b], tone: "remote" })),
  ];
  const end = done(s);
  return (
    <PgFrame title="A remark on the first of three" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="screen builds on code, and code builds on table. You amend the commit of table. How many of the other two branches still contain the old version?"
        options={[{ value: "none", label: "None" }, { value: "one", label: "Only code" }, { value: "both", label: "Both" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.amended} answer="both"
        explain="An amended commit is a new commit. Everything built on the old one still stands on the old one."
      />
      <CommitGraph commits={s.commits} refs={refs} live={live(s)} marks={{ T2: "accent", ...(s.how === "hand" && s.local.code === "C1" ? { C1: "bad" as const, S1: "bad" as const } : {}) }}
        label={STACK.map((b) => `${b} at ${s.local[b]}, on the server at ${s.server[b]}`).join("; ")} />
      <p className={"pg-explain" + (s.ok ? "" : " gstk-warn")} aria-live="polite">{s.note}</p>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">By hand</span>
          <div className="pg-actions">
            <PgButton disabled={!!s.how} onClick={() => dispatch({ type: "amend" })}>Amend table</PgButton>
            <PgButton disabled={s.how !== "hand" || s.local.code === "C2"} onClick={() => dispatch({ type: "rebase", branch: "code" })}>Rebase code</PgButton>
            <PgButton disabled={s.how !== "hand" || s.local.screen === "S2"} onClick={() => dispatch({ type: "rebase", branch: "screen" })}>Rebase screen</PgButton>
            {STACK.map((b) => <PgButton key={b} disabled={s.how !== "hand" || s.local[b] === s.server[b]} onClick={() => dispatch({ type: "push", branch: b })}>Push {b}</PgButton>)}
          </div>
        </div>
        <div className="pg-card">
          <span className="label">With --update-refs</span>
          <div className="pg-actions">
            <PgButton primary disabled={!!s.how} onClick={() => dispatch({ type: "once" })}>Fixup, then one rebase</PgButton>
            <PgButton disabled={s.how !== "once" || synced(s)} onClick={() => dispatch({ type: "pushAll" })}>Push all three</PgButton>
          </div>
        </div>
      </div>
      {s.typed.length > 0 && <pre className="gstk-typed">{s.typed.map((t, i) => `${i + 1}  ${t}`).join("\n")}</pre>}

      {end && (
        <div className="pg-result">
          <span className="label">Your own stack</span>
          <p>This remark took you {s.typed.length} commands.</p>
          <label className="gstk-in">Parts in the stack: {s.parts}<input type="range" min={2} max={8} value={s.parts} onChange={(e) => dispatch({ type: "parts", value: Number(e.target.value) })} /></label>
          <label className="gstk-in">Remarks on the first part: {s.remarks}<input type="range" min={1} max={10} value={s.remarks} onChange={(e) => dispatch({ type: "remarks", value: Number(e.target.value) })} /></label>
          <p>By hand: {byHand(s.parts, s.remarks)} commands. With --update-refs: {atOnce(s.remarks)}.</p>
          <p className="pg-takeaway">{s.how === "hand" ? "Every step by hand needs the right order and the right old id. Reset and try the other way." : s.parts > 5 ? "The commands stay few. But with that many parts waiting, the first ones should have been merged long ago." : "The effort no longer depends on the height of the stack. So nothing speaks for the one large change."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "Git documentation, git rebase --update-refs", href: "https://git-scm.com/docs/git-rebase#Documentation/git-rebase.txt---update-refs" },
        { title: "Google Engineering Practices, Small CLs", href: "https://google.github.io/eng-practices/review/developer/small-cls.html" },
      ]} />
      <p className="pg-note">A small simulation without conflicts.</p>
    </PgFrame>
  );
}

const CSS = `
.gstk-warn { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 5px 10px; }
.gstk-typed { margin: 0; font-family: var(--f-code); font-size: .8rem; background: var(--surface-2); border: 1px solid var(--line); padding: 7px 10px; white-space: pre-wrap; overflow-wrap: anywhere; }
.gstk-in { display: grid; gap: 4px; font-size: .92rem; }
.gstk-in input { width: 100%; accent-color: var(--accent); }
`;
