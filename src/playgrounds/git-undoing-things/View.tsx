"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ACCIDENTS, COMMANDS, init, outcome, revealed, score, step, tree, type Repo } from "./model";

function Tree({ title, now, was }: { title: string; now: string[]; was: string[] }) {
  const all = [...new Set([...was, ...now])];
  const moved = all.some((x) => was.includes(x) !== now.includes(x));
  return (
    <div className={"gundo-tree" + (moved ? " moved" : "")}>
      <span className="label">{title}</span>
      {all.map((x) => <code key={x} className={!now.includes(x) ? "gone" : !was.includes(x) ? "new" : ""}>{x}</code>)}
    </div>
  );
}

function Commits({ r, was }: { r: Repo; was: Repo }) {
  const ids = [...was.commits.filter((c) => !r.commits.some((x) => x.id === c.id)).map((c) => ({ id: c.id, gone: true })), ...r.commits.map((c) => ({ id: c.id, gone: false }))].sort((a, b) => a.id.replace("-", "z").localeCompare(b.id.replace("-", "z")));
  return (
    <p className="gundo-commits">
      <span className="label">main</span>
      {ids.map((c) => <code key={c.id} className={c.gone ? "gone" : was.commits.some((x) => x.id === c.id) ? "" : "new"}>{c.id}</code>)}
      {r.side && <><span className="label">fix</span><code className="new">{r.side}</code></>}
      <span className="gundo-shared">{was.pushed === was.commits.length ? "Others have all of them." : "Others have A only."}</span>
    </p>
  );
}

export default function UndoPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const a = ACCIDENTS[s.at], out = s.shown ? outcome(a, s.shown) : null, r = out?.after ?? a.start, sc = score(s);
  const done = (id: string) => (s.tried[id] ?? []).some((c) => outcome(ACCIDENTS.find((x) => x.id === id)!, c).ok);
  return (
    <PgFrame title="Eight accidents" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="git reset HEAD~1 has three modes: soft, mixed and hard. Where does your branch end up in each?"
        options={[{ value: "same", label: "On the same commit in all three" }, { value: "further", label: "Hard goes further back" }, { value: "random", label: "Soft leaves it where it is" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={revealed(s)} answer="same"
        explain={`You have run ${s.modes.join(" and ")}. The commits looked the same after each. Soft moves the branch, mixed takes the index along, and hard takes your files along too.`}
      />
      <div className="gundo-cards" role="radiogroup" aria-label="Accident">
        {ACCIDENTS.map((x, i) => <button key={x.id} role="radio" aria-checked={i === s.at} className={done(x.id) ? "done" : ""} onClick={() => dispatch({ type: "open", at: i })}>{done(x.id) ? "✓ " : ""}{x.title}</button>)}
      </div>
      <div className="pg-card">
        <p className="pg-q">{a.story}</p>
        <div className="gundo-trees">
          <Tree title="Your files" now={r.files} was={a.start.files} />
          <Tree title="Index" now={r.index} was={a.start.index} />
          <Tree title="Last commit" now={tree(r)} was={tree(a.start)} />
        </div>
        <Commits r={r} was={a.start} />
        <div className="gundo-cmds">
          {COMMANDS.map((c) => <button key={c.cmd} aria-pressed={s.shown === c.cmd} onClick={() => dispatch({ type: "try", cmd: c.cmd })}>{c.text(a.target)}</button>)}
        </div>
        {out ? (
          <p className={"gundo-verdict " + (out.ok ? "ok" : "bad")} aria-live="polite"><b>{out.ok ? "That is it. " : out.lost.length ? "Work lost. " : "Not this one. "}</b>{out.text}</p>
        ) : <p className="pg-note">Pick a command. Each try starts again from the accident.</p>}
      </div>
      {Object.keys(s.tried).length > 0 && (
        <div className="pg-result">
          <span className="label">Your eight accidents</span>
          <p>{sc.solved} of 8 repaired, {sc.first} at the first try. Pieces of work destroyed on the way: {sc.lost}.</p>
          <p className="pg-takeaway">
            {sc.lost > 0 ? "The work you lost had one thing in common: it was in no commit. Before a command that ends in --hard, commit first."
              : sc.rewrote ? "Changing a commit that others have repairs your copy and breaks theirs. For those, add a commit with the opposite change."
              : "Two questions pick the command: which version is wrong, and has anyone else seen the commit?"}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Pro Git, Reset Demystified", href: "https://git-scm.com/book/en/v2/Git-Tools-Reset-Demystified" },
        { title: "Oh Shit, Git!?!", href: "https://ohshitgit.com/" },
      ]} />
      <p className="pg-note">A small simulation. Each word stands for one change, and conflicts are left out.</p>
    </PgFrame>
  );
}

const CSS = `
.gundo-cards, .gundo-cmds { display: flex; flex-wrap: wrap; gap: 4px; }
.gundo-cards button, .gundo-cmds button { border: 1px solid var(--line); background: var(--surface); padding: 5px 9px; font-size: .84rem; text-align: left; }
.gundo-cards button[aria-checked="true"] { border-color: var(--accent); background: var(--hl); }
.gundo-cards button.done { color: var(--good); }
.gundo-cmds button { font-family: var(--f-code); font-size: .74rem; overflow-wrap: anywhere; }
.gundo-cmds button[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
.gundo-trees { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.gundo-tree { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: flex; flex-wrap: wrap; gap: 4px; align-content: start; }
.gundo-tree .label { width: 100%; }
.gundo-tree.moved { border-color: var(--accent); }
.gundo-tree code.new, .gundo-commits code.new { background: var(--good-bg); color: var(--good); }
.gundo-tree code.gone, .gundo-commits code.gone { background: none; text-decoration: line-through; color: var(--pain); }
.gundo-commits { margin: 0; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.gundo-shared { font-size: .84rem; color: var(--ink-2); }
.gundo-verdict { margin: 0; border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 6px 10px; }
.gundo-verdict.ok { border-left-color: var(--good); background: var(--good-bg); }
`;
