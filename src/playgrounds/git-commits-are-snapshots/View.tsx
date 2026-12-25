"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KEYS, diff, dirty, init, pathOf, revealed, step, textOf, totals } from "./model";

const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export default function SnapshotsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const c = s.commits[s.shown], prev = s.commits[s.shown - 1];
  const changes = prev ? diff(prev.rows, c.rows) : [];
  const t = totals(s), canCommit = dirty(s), full = s.commits.length >= 8;
  const shared = c.rows.length - c.fresh.length;

  return (
    <PgFrame title="What one commit adds" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The project has 6 files in 3 folders (the root counts). You change one line in config/pay.yaml and commit. How many new objects does Git store?"
        options={[{ value: "1", label: "1, the changed line" }, { value: "4", label: "4" }, { value: "10", label: "10, everything again" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={revealed(s)} answer="4"
        explain="The file has new content, so it has a new id. Its folder lists that id, so the folder is new. The root folder lists the folder, and the commit names the root. That makes four. Everything else kept its id."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Your files</span>
          <ul className="gsnap-files">
            {KEYS.map((k) => (
              <li key={k}>
                <span><b>{pathOf(k, s.renamed)}</b><code>{textOf(k, s.versions[k])}</code></span>
                <span className="gsnap-edit">
                  <button aria-label={`Change ${pathOf(k, s.renamed)}`} disabled={s.versions[k] === 9} onClick={() => dispatch({ type: "edit", key: k, by: 1 })}>change</button>
                  <button aria-label={`Go back in ${pathOf(k, s.renamed)}`} disabled={s.versions[k] === 0} onClick={() => dispatch({ type: "edit", key: k, by: -1 })}>back</button>
                </span>
              </li>
            ))}
          </ul>
          <div className="pg-actions">
            <PgButton primary disabled={!canCommit || full} onClick={() => dispatch({ type: "commit" })}>git commit</PgButton>
            <PgButton onClick={() => dispatch({ type: "rename" })}>{s.renamed ? "Rename back to pay.yaml" : "Rename pay.yaml"}</PgButton>
          </div>
          <p className="pg-note">{full ? "Eight commits are enough here. Reset to go on." : canCommit ? "You have changes that no commit holds yet." : "Nothing to commit. Change a file first."}</p>
        </div>

        <div className="pg-card">
          <span className="label">The commits</span>
          <div className="gsnap-commits" role="radiogroup" aria-label="Commit to look at">
            {s.commits.map((x, i) => (
              <button key={i} role="radio" aria-checked={i === s.shown} onClick={() => dispatch({ type: "show", index: i })}>
                <code>{x.id.slice(0, 7)}</code><small>+{x.fresh.length} new</small>
              </button>
            ))}
          </div>
          <span className="label">Everything {c.id.slice(0, 7)} holds</span>
          <ul className="gsnap-rows">
            {c.rows.map((r) => {
              const fresh = c.fresh.includes(r.id);
              const depth = r.kind === "commit" || r.path === "/" ? 0 : r.path.replace(/\/$/, "").split("/").length;
              const name = r.kind === "commit" ? c.message : r.path === "/" ? "root folder" : r.path.replace(/\/$/, "").split("/").at(-1)! + (r.kind === "tree" ? "/" : "");
              return (
                <li key={r.path} className={fresh ? "new" : ""}>
                  <span style={{ paddingLeft: `${depth * 12}px` }}>{name}</span>
                  <code>{r.id.slice(0, 7)}</code>
                  <small>{fresh ? "new" : "shared"}</small>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <p className="pg-explain" aria-live="polite">
        {!prev ? "The first commit has nothing to share with, so all ten objects are new."
          : `${n(c.fresh.length, "new object")}, ${shared} shared. `}
        {prev && (changes.length === 0 ? "No file differs from the commit before." : <>Compared with the commit before: {changes.map((d) => d.how === "renamed" ? `${d.from} renamed to ${d.path}` : `${d.path} ${d.how}`).join(", ")}.</>)}
        {changes.some((d) => d.how === "renamed") && " Nobody stored that rename. The same id left one name and appeared under another."}
        {prev && c.fresh.length === 1 && " The files are as they once were, so every id was there already."}
      </p>

      {s.commits.length > 1 && (
        <div className="pg-result">
          <span className="label">Your repository so far</span>
          <p>{n(s.commits.length, "full snapshot")} with {t.ifCopied} entries together, kept in {t.stored} objects.</p>
          <p className="pg-takeaway">Each commit can be read on its own, without the others, and equal parts are stored once. The list of changes above was worked out just now from two lists of ids.</p>
        </div>
      )}
      <PgSources links={[
        { title: "GitHub Blog, Commits are snapshots, not diffs", href: "https://github.blog/open-source/git/commits-are-snapshots-not-diffs/" },
        { title: "Pro Git, Git Objects", href: "https://git-scm.com/book/en/v2/Git-Internals-Git-Objects" },
      ]} />
      <p className="pg-note">The ids are computed as Git does it, with a fixed author and time. Compression and packs are left out.</p>
    </PgFrame>
  );
}

const CSS = `
.gsnap-files, .gsnap-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.gsnap-files li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 8px; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; }
.gsnap-files li > span:first-child { display: grid; min-width: 0; }
.gsnap-files b { font-family: var(--f-code); font-size: .74rem; font-weight: 600; overflow-wrap: anywhere; }
.gsnap-files code { background: none; padding: 0; font-size: .74rem; color: var(--ink-2); overflow-wrap: anywhere; }
.gsnap-edit { display: inline-flex; gap: 4px; }
.gsnap-edit button { border: 1px solid var(--line); background: var(--bg); padding: 3px 8px; font-size: .8rem; }
.gsnap-edit button:disabled { opacity: .4; cursor: default; }
.gsnap-commits { display: flex; flex-wrap: wrap; gap: 4px; }
.gsnap-commits button { border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; display: grid; justify-items: start; }
.gsnap-commits button code { background: none; padding: 0; }
.gsnap-commits button small { font-size: .72rem; color: var(--ink-2); }
.gsnap-commits button[aria-checked="true"] { border-color: var(--accent); background: var(--hl); }
.gsnap-rows li { display: grid; grid-template-columns: minmax(0, 1fr) auto 3.6em; gap: 8px; align-items: baseline; padding: 2px 8px; border-left: 3px solid var(--line); font-size: .86rem; }
.gsnap-rows li > span { overflow-wrap: anywhere; }
.gsnap-rows small { font-size: .74rem; color: var(--ink-2); }
.gsnap-rows li.new { border-left-color: var(--good); background: var(--good-bg); }
.gsnap-rows li.new small { color: var(--good); }
`;
