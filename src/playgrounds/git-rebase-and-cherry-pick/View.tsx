"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CommitGraph, type RefLabel } from "../git-branches-are-pointers/CommitGraph";
import { doubled, init, live, step } from "./model";

export default function RebasePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const refs: RefLabel[] = [
    { name: "main", at: "C3" }, { name: "you", at: s.mine, tone: "here" }, { name: "server", at: s.server, tone: "remote" },
    ...(s.sam ? [{ name: "Sam", at: s.sam, tone: "plain" as const }] : []),
  ];
  const twice = doubled(s, s.sam), work = Object.keys(s.commits).filter((id) => id.startsWith("F")).length;
  return (
    <PgFrame title="Rebase a branch that others have" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="Your branch has two commits, F1 and F2. You rebase it onto main. How many commits with your work are in the repository afterwards?"
        options={[{ value: "2", label: "2, they moved" }, { value: "4", label: "4" }, { value: "0", label: "1, they were joined" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.rebased} answer="4"
        explain="F1 and F2 are still there, and F1' and F2' are new. A parent is part of a commit, so another parent gives another commit."
      />
      <CommitGraph commits={s.commits} refs={refs} live={live(s)} marks={{ "F1'": "accent", "F2'": "accent", ...(s.lostOnServer ? { [s.lostOnServer]: "bad" as const } : {}), ...(s.samPulled ? { F1: "bad" as const, F2: "bad" as const } : {}) }}
        label={`Your branch is at ${s.mine}, the server's at ${s.server}${s.sam ? `, Sam's at ${s.sam}` : ""}, main at C3.`} />
      <p className={s.ok ? "pg-explain" : "pg-explain greb-bad"} aria-live="polite">{s.note}</p>
      <style>{CSS}</style>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">You</span>
          <div className="pg-actions">
            <PgButton primary disabled={s.rebased} onClick={() => dispatch({ type: "rebase" })}>git rebase main</PgButton>
            <PgButton disabled={!s.rebased || s.forced !== "none"} onClick={() => dispatch({ type: "push", how: "plain" })}>git push</PgButton>
            <PgButton disabled={!s.rebased || s.forced !== "none"} onClick={() => dispatch({ type: "push", how: "lease" })}>git push --force-with-lease</PgButton>
            <PgButton disabled={!s.rebased || s.forced !== "none"} onClick={() => dispatch({ type: "push", how: "force" })}>git push --force</PgButton>
          </div>
        </div>
        <div className="pg-card">
          <span className="label">Sam</span>
          <div className="pg-actions">
            <PgButton disabled={!s.sam || s.samPushed || s.forced !== "none"} onClick={() => dispatch({ type: "samPush" })}>Sam commits and pushes</PgButton>
            <PgButton disabled={!s.sam || s.samPulled || s.forced === "none"} onClick={() => dispatch({ type: "samPull" })}>Sam runs git pull</PgButton>
            <PgButton disabled={s.rebased || s.samPushed} onClick={() => dispatch({ type: "alone" })}>{s.sam ? "Nobody else has it" : "Sam has it too"}</PgButton>
          </div>
        </div>
      </div>

      {s.rebased && (
        <div className="pg-result">
          <span className="label">Your rebase</span>
          <p>2 changes, {work} commits. {s.samPulled ? `In Sam's history ${twice.length} of them appear twice.` : ""} {s.lostOnServer ? `${s.lostOnServer} is no longer on the server's branch.` : ""}</p>
          <p className="pg-takeaway">
            {s.lostOnServer ? "Force does not ask. The lease would have refused, because the server had moved since you last looked."
              : s.samPulled ? "The lease protected the server, and it could not protect Sam's copy. Once others have your commits, merge instead."
              : !s.sam && s.forced !== "none" ? "Nobody had the old commits, so nobody noticed. This is the case that rebase is made for."
              : "The old commits are still there. Whoever has them will keep them, so ask who that is before you push."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Pro Git, Rebasing", href: "https://git-scm.com/book/en/v2/Git-Branching-Rebasing" },
        { title: "Learn Git Branching", href: "https://learngitbranching.js.org/" },
      ]} />
      <p className="pg-note">A small simulation. Sam's pull merges here. With git pull --rebase, Git would notice the equal changes and leave the old ones out.</p>
    </PgFrame>
  );
}

const CSS = `.greb-bad { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 5px 10px; }`;
