"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DEBUG, LINES, TEXTS, changed, cleanPick, diffs, init, leaked, step, type Line, type State, type Tree } from "./model";

const text = (i: Line, v: number) => TEXTS[i][v] || "(no line)";

function Column({ s, id, title, sub, tree, against }: { s: State; id: "files" | "index" | "head"; title: string; sub: string; tree: Tree; against: Tree | null }) {
  const hit = s.last?.touched.includes(id);
  return (
    <div className={"gtree-col" + (hit ? " hit" : "")}>
      <span className="label">{title}</span>
      <small>{sub}</small>
      {LINES.map((i) => <code key={i} className={against && tree[i] !== against[i] ? "diff" : ""}>{text(i, tree[i])}</code>)}
    </div>
  );
}

export default function ThreeTreesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const waiting = changed(s.index, s.files).length, last = s.commits.at(-1);
  return (
    <PgFrame title="Three versions of one file" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You set retries to 5 and stage it. Then you change it to 4 and run git commit. What does the commit hold?"
        options={[{ value: "added", label: "retries: 5" }, { value: "latest", label: "retries: 4" }, { value: "refused", label: "Git refuses" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.surprise !== null} answer="added"
        explain={s.surprise ? `The commit holds "${s.surprise.committed}". Your file has "${s.surprise.edited}". git add copied the line as it was then, and git commit reads only the index.` : ""}
      />

      <div className="gtree-cols">
        <Column s={s} id="files" title="Your files" sub="pay.yaml on disk" tree={s.files} against={s.index} />
        <Column s={s} id="index" title="Index" sub="the next commit" tree={s.index} against={s.head} />
        <Column s={s} id="head" title="Last commit" sub={s.commits.length ? `HEAD, commit ${s.commits.length + 1}` : "HEAD, commit 1"} tree={s.head} against={null} />
      </div>

      <div className="pg-card">
        <span className="label">Work on a line</span>
        <ul className="gtree-lines">
          {LINES.map((i) => (
            <li key={i}>
              <code>{text(i, s.files[i])}</code>
              <span>
                <PgButton onClick={() => dispatch({ type: "edit", line: i })}>edit</PgButton>
                <PgButton disabled={s.files[i] === s.index[i]} onClick={() => dispatch({ type: "add", line: i })}>add</PgButton>
                <PgButton disabled={s.index[i] === s.head[i]} onClick={() => dispatch({ type: "unstage", line: i })}>unstage</PgButton>
                <PgButton disabled={s.files[i] === s.index[i]} onClick={() => dispatch({ type: "restore", line: i })}>restore</PgButton>
              </span>
            </li>
          ))}
        </ul>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "commit", all: false })}>git commit</PgButton>
          <PgButton onClick={() => dispatch({ type: "commit", all: true })}>git commit -a</PgButton>
        </div>
        <p className="pg-explain" aria-live="polite">{s.last ? <><code>{s.last.cmd}</code> {s.last.text}</> : "Press edit on the first line to begin."}</p>
      </div>

      <div className="gtree-diffs">
        {diffs(s).map((d) => (
          <div key={d.cmd}>
            <b><code>{d.cmd}</code></b><small>{d.what}</small>
            {d.lines.length === 0 && <span className="muted">prints nothing</span>}
            {d.lines.map((l, i) => <span key={i} className="gtree-pair">{l.minus && <code className="minus">- {l.minus}</code>}{l.plus && <code className="plus">+ {l.plus}</code>}</span>)}
          </div>
        ))}
      </div>

      {last && (
        <div className="pg-result">
          <span className="label">Your last commit</span>
          <p>It took {last.changed.length} changed {last.changed.length === 1 ? "line" : "lines"}{last.all ? " with -a, straight from your files" : " from the index"}. {waiting === 0 ? "Nothing is left waiting in your files." : `${waiting} changed ${waiting === 1 ? "line is" : "lines are"} still only in your files.`}</p>
          <p className="pg-takeaway">
            {cleanPick(s) ? "The two real changes are in, and the debug line and the note never left your files. That is what the index is for."
              : leaked(s) ? `"${TEXTS[DEBUG][1]}" is now in a commit. Reading git diff --staged before the commit shows it in time.`
              : "A commit is made from the index alone. Before you commit, read git diff --staged. Next, try all four edits and commit only the first two."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Pro Git, Reset Demystified", href: "https://git-scm.com/book/en/v2/Git-Tools-Reset-Demystified" },
        { title: "Git Cheatsheet by Andrew Peterson", href: "https://ndpsoftware.com/git-cheatsheet.html" },
      ]} />
      <p className="pg-note">A small simulation. Each line can be staged alone here. Real Git may join neighbouring lines into one hunk, and you split it with <code>e</code> in <code>git add -p</code>.</p>
    </PgFrame>
  );
}

const CSS = `
.gtree-cols, .gtree-diffs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.gtree-col { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 4px; align-content: start; min-width: 0; }
.gtree-col.hit { border-color: var(--accent); box-shadow: inset 0 3px 0 var(--accent); }
.gtree-col small, .gtree-diffs small { font-size: .78rem; color: var(--ink-2); }
.gtree-col code { font-size: .74rem; overflow-wrap: anywhere; min-height: 1.6em; background: var(--bg); padding: 1px 5px; }
.gtree-col code.diff { background: var(--hl); color: var(--accent); }
.gtree-lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.gtree-lines li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 10px; border-bottom: 1px solid var(--line); padding-bottom: 4px; }
.gtree-lines code { background: none; padding: 0; overflow-wrap: anywhere; }
.gtree-lines li > span { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.gtree-lines .pg-btn { padding: 4px 8px; font-size: .8rem; }
.gtree-diffs > div { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 3px; align-content: start; min-width: 0; font-size: .86rem; }
.gtree-pair { display: grid; }
.gtree-pair code { font-size: .72rem; overflow-wrap: anywhere; }
.gtree-pair .minus { background: var(--pain-bg); color: var(--pain); }
.gtree-pair .plus { background: var(--good-bg); color: var(--good); }
@media (max-width: 620px) { .gtree-diffs { grid-template-columns: 1fr; } .gtree-cols { gap: 4px; } .gtree-col { padding: 6px; } }
`;
