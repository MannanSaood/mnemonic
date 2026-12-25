"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CommitGraph, type RefLabel } from "./CommitGraph";
import { MAX, headCommit, init, live, nextName, step } from "./model";

export default function BranchesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const here = "branch" in s.head ? s.head.branch : null, name = nextName(s);
  const refs: RefLabel[] = [
    ...Object.entries(s.branches).map(([n, at]) => ({ name: n === here ? `HEAD > ${n}` : n, at, tone: n === here ? "here" as const : "branch" as const })),
    ...(here ? [] : [{ name: "HEAD", at: headCommit(s), tone: "here" as const }]),
  ];
  return (
    <PgFrame title="Names on a commit graph" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You are on main. You run git branch fix, and then git commit. Which name moves to the new commit?"
        options={[{ value: "main", label: "main" }, { value: "fix", label: "fix" }, { value: "both", label: "Both" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.split !== null} answer="main"
        explain={s.split ? `${s.split.moved} moved and ${s.split.stayed} stayed. A commit moves the branch that HEAD names, and making a branch does not switch to it.` : ""}
      />
      <CommitGraph commits={s.commits} refs={refs} live={live(s)} picked={s.picked} onPick={(id) => dispatch({ type: "pick", id })}
        label={`Commit graph. ${refs.map((r) => `${r.name} at ${r.at}`).join(", ")}. Faded: ${Object.keys(s.commits).filter((id) => !live(s).has(id)).join(", ") || "none"}.`} />
      <p className="pg-explain" aria-live="polite">{s.cmd && <code>{s.cmd}</code>} {s.note}</p>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Where you are</span>
          <div className="pg-actions">
            <PgButton primary disabled={s.made >= MAX} onClick={() => dispatch({ type: "commit" })}>git commit</PgButton>
            {Object.keys(s.branches).filter((b) => b !== here).map((b) => <PgButton key={b} onClick={() => dispatch({ type: "switch", branch: b })}>git switch {b}</PgButton>)}
          </div>
          {Object.keys(s.branches).some((b) => b !== here) && (
            <>
              <span className="label">Remove a name</span>
              <div className="pg-actions">{Object.keys(s.branches).filter((b) => b !== here).map((b) => <PgButton key={b} onClick={() => dispatch({ type: "delete", branch: b })}>git branch -D {b}</PgButton>)}</div>
            </>
          )}
        </div>
        <div className="pg-card">
          <span className="label">With a selected commit</span>
          <div className="gbr-pick" role="radiogroup" aria-label="Commit">
            {Object.keys(s.commits).map((id) => <button key={id} role="radio" aria-checked={s.picked === id} className={live(s).has(id) ? "" : "gone"} onClick={() => dispatch({ type: "pick", id })}>{id}</button>)}
          </div>
          <div className="pg-actions">
            <PgButton disabled={!name} onClick={() => dispatch({ type: "branch" })}>git branch {name ?? "..."}{s.picked === headCommit(s) ? "" : ` ${s.picked}`}</PgButton>
            <PgButton onClick={() => dispatch({ type: "detach" })}>git switch --detach {s.picked}</PgButton>
          </div>
        </div>
      </div>

      {(s.split || s.lost || s.rescued) && (
        <div className="pg-result">
          <span className="label">Your history</span>
          <p>{Object.keys(s.commits).length} commits and {Object.keys(s.branches).length} {Object.keys(s.branches).length === 1 ? "branch" : "branches"}. A branch is one id of 40 characters, so your branches take {Object.keys(s.branches).length * 41} bytes.</p>
          <p className="pg-takeaway">
            {s.lost ? `${s.lost} is stored, and no name leads to it. Select it and give it a branch.`
              : s.rescued ? `${s.rescued} came back with one new name. Losing a name is easy to repair, as long as you know the id.`
              : "Names are cheap and commits do not depend on them. Now try it without a branch: switch to C1 with --detach, commit, and switch to main."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Learn Git Branching", href: "https://learngitbranching.js.org/" },
        { title: "Pro Git, Branches in a Nutshell", href: "https://git-scm.com/book/en/v2/Git-Branching-Branches-in-a-Nutshell" },
      ]} />
      <p className="pg-note">A small simulation. Real commits have long ids, and Git removes commits without a name only after some weeks.</p>
    </PgFrame>
  );
}

const CSS = `
.gbr-pick { display: flex; flex-wrap: wrap; gap: 4px; }
.gbr-pick button { border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .76rem; padding: 5px 9px; }
.gbr-pick button[aria-checked="true"] { border-color: var(--accent); background: var(--hl); }
.gbr-pick button.gone { border-style: dashed; color: var(--ink-2); }
`;
