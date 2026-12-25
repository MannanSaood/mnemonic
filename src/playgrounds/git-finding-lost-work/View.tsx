"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CommitGraph, type RefLabel } from "../git-branches-are-pointers/CommitGraph";
import { init, live, revealed, saved, step } from "./model";

const WHERE = { disk: "on your disk", hidden: "not on your disk", back: "back", gone: "gone for good" } as const;

export default function LostWorkPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const now = live(s), got = saved(s);
  const refs: RefLabel[] = [{ name: "HEAD > main", at: s.main, tone: "here" }, ...Object.entries(s.branches).map(([name, at]) => ({ name, at }))];
  const editedAt = s.stashed && s.edited === "disk" ? "in the stash" : WHERE[s.edited];
  const stagedAt = s.stashed && s.staged !== "back" ? "in the stash" : s.staged === "hidden" ? "not on your disk, never committed" : s.staged === "back" && !s.stashed ? "text is back, name unknown" : WHERE[s.staged];
  return (
    <PgFrame title="Lose it, then find it" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You have 3 commits, a staged file and an edited file that was never added. You run git reset --hard HEAD~3. What can Git give back?"
        options={[{ value: "all", label: "Everything" }, { value: "staged", label: "The commits and the text of the staged file" }, { value: "commits", label: "Only the commits" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={revealed(s)} answer="staged"
        explain="Commits are stored and the reflog has their ids. git add stored the text of the staged file, too. The edit that was never added exists nowhere in Git."
      />
      <CommitGraph commits={s.commits} refs={refs} live={now} label={`main at ${s.main}. Commits without a name: ${Object.keys(s.commits).filter((c) => !now.has(c)).join(", ") || "none"}.`} />
      <ul className="glost-files">
        <li className={s.staged === "gone" ? "bad" : s.staged === "back" ? "ok" : ""}><b>invoice.sql</b><span>staged, never committed</span><em>{stagedAt}</em></li>
        <li className={s.edited === "gone" ? "bad" : s.edited === "back" ? "ok" : ""}><b>notes.md</b><span>edited, never added</span><em>{editedAt}</em></li>
      </ul>
      <p className="pg-explain" aria-live="polite">{s.note}</p>

      {!s.reset ? (
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "hardReset" })}>git reset --hard HEAD~3</PgButton>
          <PgButton disabled={s.stashed} onClick={() => dispatch({ type: "stash" })}>git stash push -u, first</PgButton>
        </div>
      ) : (
        <div className="pg-grid">
          <div className="pg-card">
            <span className="label">git reflog</span>
            <div className="glost-log" role="radiogroup" aria-label="Reflog entry">
              {s.log.map((e, i) => <button key={i} role="radio" aria-checked={i === s.picked} onClick={() => dispatch({ type: "pick", at: i })}><code>{e.id}</code><span>{"HEAD@{" + i + "}"}</span><small>{e.why}</small></button>)}
              {s.log.length === 0 && <p className="pg-empty">The diary is empty. All entries were too old.</p>}
            </div>
            <PgButton primary disabled={s.log.length === 0} onClick={() => dispatch({ type: "rescue" })}>{"git branch rescue HEAD@{" + s.picked + "}"}</PgButton>
          </div>
          <div className="pg-card">
            <span className="label">The two files</span>
            <div className="pg-actions">
              {s.stashed ? <PgButton onClick={() => dispatch({ type: "pop" })}>git stash pop</PgButton> : <PgButton onClick={() => dispatch({ type: "fsck" })}>git fsck --lost-found</PgButton>}
            </div>
            <span className="label">Time · day {s.days}</span>
            <div className="pg-actions">
              <PgButton disabled={s.days >= 120} onClick={() => dispatch({ type: "wait", days: 40 })}>Wait 40 days</PgButton>
              <PgButton onClick={() => dispatch({ type: "gc" })}>git gc</PgButton>
            </div>
          </div>
        </div>
      )}

      {s.reset && (
        <div className="pg-result">
          <span className="label">What you have again</span>
          <p>{got.commits} of 3 commits and {got.files} of 2 files, on day {s.days}{s.stashed ? ", with a stash made before the reset" : ""}.</p>
          <p className="pg-takeaway">
            {got.lostForGood > 0 ? "The commits waited for 30 days and then the clean-up took them. Rescue first, tidy up later."
              : s.stashed && got.files === 2 ? "One stash before the risky command, and nothing at all was lost. Once something is a commit, it is hard to lose."
              : s.edited === "gone" ? "The commits are easy to bring back. notes.md is not, because Git never had it. When in doubt, commit first and tidy the history afterwards."
              : "Find the line before the reset in the reflog, and give it a name."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Pro Git, Maintenance and Data Recovery", href: "https://git-scm.com/book/en/v2/Git-Internals-Maintenance-and-Data-Recovery" },
        { title: "git reflog", href: "https://git-scm.com/docs/git-reflog" },
      ]} />
      <p className="pg-note">A small simulation with the default ages. In real life Git runs the clean-up by itself from time to time.</p>
    </PgFrame>
  );
}

const CSS = `
.glost-files { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.glost-files li { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 6px 10px; display: grid; font-size: .86rem; min-width: 0; }
.glost-files b { font-family: var(--f-code); font-size: .8rem; }
.glost-files span { color: var(--ink-2); font-size: .8rem; }
.glost-files em { font-style: normal; font-weight: 600; }
.glost-files li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.glost-files li.ok { border-left-color: var(--good); background: var(--good-bg); }
.glost-log { display: grid; gap: 3px; }
.glost-log button { display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: baseline; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; }
.glost-log button span { font-family: var(--f-code); font-size: .74rem; }
.glost-log button small { color: var(--ink-2); font-size: .8rem; }
.glost-log button[aria-checked="true"] { border-color: var(--accent); background: var(--hl); }
`;
