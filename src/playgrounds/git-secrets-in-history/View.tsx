"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NOTICED, STEPS, clock, comesBack, init, step, timeline, useful } from "./model";

export default function SecretsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const slots = timeline(s), use = useful(s), end = Math.max(60, ...slots.map((x) => x.to), s.scan + 5), replaced = slots.find((x) => x.id === "replace");
  const pct = (m: number) => `${(m / end) * 100}%`, from = Math.min(s.scan, replaced?.to ?? end);
  return (
    <PgFrame title="14:00, a key is pushed" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You delete the file with the key in a new commit and push. Who can still read the key?"
        options={[{ value: "nobody", label: "Nobody" }, { value: "admin", label: "Only the owner of the repository" }, { value: "history", label: "Everyone who can read the repository" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.order.includes("delete")} answer="history"
        explain="The new commit has no such file. The commit before it is still there, and git show prints it."
      />
      <p className="pg-explain">It is {clock(NOTICED)}, and you notice. Press the steps in the order in which you would do them.</p>
      <div className="gsec-steps">
        {STEPS.map((x) => { const n = s.order.indexOf(x.id); return <button key={x.id} disabled={n >= 0} onClick={() => dispatch({ type: "add", id: x.id })}><b>{n >= 0 ? n + 1 : "+"}</b><span>{x.label}</span><em>{x.id === "replace" ? s.swap : x.minutes} min</em></button>; })}
      </div>
      <div className="pg-actions"><PgButton disabled={!s.order.length} onClick={() => dispatch({ type: "undo" })}>Take back the last one</PgButton></div>

      <div className="gsec-line" role="img" aria-label={`A scanner finds the key at ${clock(s.scan)}. ${replaced ? `The key stops working at ${clock(replaced.to)}.` : "The key still works."}`}>
        <i className="danger" style={{ left: pct(from), width: pct(Math.max(0, (replaced?.to ?? end) - from)) }} />
        {slots.map((x) => <span key={x.id} className={"slot " + x.id} style={{ left: pct(x.from), width: pct(x.to - x.from) }}>{s.order.indexOf(x.id) + 1}</span>)}
        <u style={{ left: pct(s.scan) }} />
      </div>
      <p className="gsec-legend">{clock(0)} pushed. {clock(s.scan)} a scanner has it. {replaced ? `${clock(replaced.to)} the key is off.` : "The key still works."}</p>
      {slots.length > 0 && <ol className="gsec-effects" aria-live="polite">{slots.map((x) => <li key={x.id}><b>{clock(x.to)}</b> {STEPS.find((y) => y.id === x.id)!.effect}</li>)}</ol>}

      <div className="pg-grid">
        <div className="pg-card"><label className="gsec-in">Minutes until a scanner finds it: {s.scan}<input type="range" min={1} max={120} value={s.scan} onChange={(e) => dispatch({ type: "scan", value: Number(e.target.value) })} /></label></div>
        <div className="pg-card"><label className="gsec-in">Minutes your team needs to replace this key: {s.swap}<input type="range" min={5} max={180} step={5} value={s.swap} onChange={(e) => dispatch({ type: "swap", value: Number(e.target.value) })} /></label></div>
      </div>

      {s.order.length > 0 && (
        <div className="pg-result">
          <span className="label">Your afternoon</span>
          <p>{use === null ? "The key still works. Nothing you did so far has changed that." : use === 0 ? "The key was off before anyone could use it." : `Somebody could use the key for ${use} minutes.`} {comesBack(s) && "The history was cleaned before the others knew. The next push from an old clone brings the key back."}</p>
          <p className="pg-takeaway">
            {use === null ? "Replace the key. It is the only step that reaches the copies you do not know."
              : s.order[0] !== "replace" ? `Everything you did before replacing the key gave a thief ${replaced!.from - NOTICED} more minutes. Take it first next time.`
              : s.swap > 30 ? "Your order is right, and the time is in the replacing. Practise it once on a quiet day, and it takes minutes."
              : !s.order.includes("logs") ? "The key is dead. Now find out whether somebody used it in the meantime."
              : "The danger is over, and you know what happened. Whether the history needs cleaning can wait until tomorrow."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "GitHub Docs, Removing sensitive data from a repository", href: "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository" },
        { title: "git-filter-repo", href: "https://github.com/newren/git-filter-repo" },
      ]} />
      <p className="pg-note">A small simulation. The minutes are examples. Set the two that you know.</p>
    </PgFrame>
  );
}

const CSS = `
.gsec-steps { display: grid; gap: 5px; }
.gsec-steps button { display: grid; grid-template-columns: 24px 1fr auto; gap: 8px; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; font-size: .92rem; }
.gsec-steps button:disabled { background: var(--surface-2); color: var(--ink-2); }
.gsec-steps em { font-style: normal; color: var(--ink-2); font-size: .84rem; }
.gsec-line { position: relative; height: 54px; border: 1px solid var(--line); background: var(--surface-2); overflow: hidden; }
.gsec-line .danger { position: absolute; top: 0; height: 20px; background: var(--pain); }
.gsec-line .slot { position: absolute; bottom: 4px; height: 24px; border: 1px solid var(--ink-2); background: var(--surface); font-size: .76rem; display: grid; place-items: center; overflow: hidden; }
.gsec-line .slot.replace { background: var(--good-bg); border-color: var(--good); }
.gsec-line u { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--ink); }
.gsec-legend { margin: 0; font-size: .86rem; color: var(--ink-2); }
.gsec-effects { margin: 0; padding: 0; list-style: none; display: grid; gap: 3px; font-size: .9rem; }
.gsec-effects li { margin: 0; }
.gsec-effects b { font-variant-numeric: tabular-nums; margin-right: 5px; }
.gsec-in { display: grid; gap: 4px; font-size: .92rem; }
.gsec-in input { width: 100%; accent-color: var(--accent); }
`;
