"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CommitGraph, type RefLabel } from "../git-branches-are-pointers/CommitGraph";
import { MAX, counts, init, step, type Who } from "./model";

export default function RemotesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const refs: RefLabel[] = [
    { name: "SERVER main", at: s.server, tone: "remote" },
    { name: "you: main", at: s.you.main, tone: "here" }, { name: "you: origin/main", at: s.you.memory, tone: "here" },
    { name: "Ana: main", at: s.ana.main, tone: "branch" }, { name: "Ana: origin/main", at: s.ana.memory, tone: "branch" },
  ];
  const mine = counts(s, "you"), full = s.made >= MAX;
  return (
    <PgFrame title="Two people, one server" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Ana has just pushed a commit to main. You have not typed anything. What does origin/main on your machine show?"
        options={[{ value: "old", label: "The commit from before" }, { value: "new", label: "Ana's commit" }, { value: "error", label: "An error" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.stale} answer="old"
        explain="It is your memory of the server from the last time you asked. Nothing on your machine changes when Ana pushes."
      />
      <CommitGraph commits={s.commits} refs={refs} label={refs.map((r) => `${r.name} at ${r.at}`).join(", ")} />
      <p className={"pg-explain" + (s.ok ? "" : " grem-bad")} aria-live="polite">{s.note}</p>

      <div className="grem-people">
        {(["you", "ana"] as Who[]).map((w) => {
          const c = counts(s, w);
          return (
            <div key={w} className="pg-card">
              <span className="label">{w === "you" ? "You" : "Ana"}</span>
              <p className="grem-status"><code>git status</code> {c.ahead === 0 && c.behind === 0 ? "up to date with origin/main" : `ahead ${c.ahead}, behind ${c.behind}`}{c.really > c.behind ? <em>. The server has {c.really - c.behind} more.</em> : ""}</p>
              <div className="pg-actions">
                <PgButton disabled={full} onClick={() => dispatch({ type: "commit", who: w })}>commit</PgButton>
                <PgButton onClick={() => dispatch({ type: "push", who: w })}>push</PgButton>
                <PgButton primary={w === "you"} onClick={() => dispatch({ type: "fetch", who: w })}>fetch</PgButton>
                <PgButton onClick={() => dispatch({ type: "pull", who: w, how: "merge" })}>pull</PgButton>
                <PgButton onClick={() => dispatch({ type: "pull", who: w, how: "rebase" })}>pull --rebase</PgButton>
              </div>
            </div>
          );
        })}
      </div>

      {s.stale && (
        <div className="pg-result">
          <span className="label">Your afternoon with Ana</span>
          <p>Fetches: {s.fetched}. Refused pushes: {s.refused}. Merge commits from pulling: {s.merges}. {mine.really === 0 ? "Your main has everything the server has." : `The server has ${mine.really} ${mine.really === 1 ? "commit" : "commits"} that your main lacks.`}</p>
          <p className="pg-takeaway">
            {s.fetched === 0 ? "The status line on your side compares with a memory. Press fetch and see it change, while your branch stays where it is."
              : s.merges > 0 ? "The merge commit is correct and tells a reader nothing. For commits that you have not pushed yet, pull --rebase avoids it."
              : "Fetch first, look, then decide. A refused push only says that someone was faster."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Pro Git, Remote Branches", href: "https://git-scm.com/book/en/v2/Git-Branching-Remote-Branches" },
        { title: "Learn Git Branching", href: "https://learngitbranching.js.org/" },
      ]} />
      <p className="pg-note">A small simulation. pull stands for git pull --no-rebase. The changes never conflict here.</p>
    </PgFrame>
  );
}

const CSS = `
.grem-people { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 10px; }
.grem-status { margin: 0; font-size: .88rem; }
.grem-status em { font-style: normal; color: var(--pain); }
.grem-bad { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 5px 10px; }
`;
