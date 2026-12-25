"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COMMANDS, KINDS, answer, init, seconds, size, step, type Repo } from "./model";

const mb = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} GB` : `${Math.round(n)} MB`);
const time = (s: number) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`);
const INPUTS: { key: keyof Repo; label: (r: Repo) => string; min: number; max: number; step: number }[] = [
  { key: "commits", label: (r) => `Commits: ${r.commits.toLocaleString("en")}`, min: 1000, max: 500000, step: 1000 },
  { key: "files", label: (r) => `All files today: ${mb(r.files)}`, min: 10, max: 2000, step: 10 },
  { key: "big", label: (r) => `One large file: ${mb(r.big)}`, min: 0, max: 200, step: 5 },
  { key: "versions", label: (r) => `Versions of the large file: ${r.versions}`, min: 1, max: 100, step: 1 },
  { key: "share", label: (r) => `Part of the folders you work in: ${r.share}%`, min: 1, max: 100, step: 1 },
];

export default function LargeRepoPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const full = size(s.repo, "full"), mine = size(s.repo, s.kind), kind = KINDS.find((k) => k.id === s.kind)!;
  const top = Math.max(...KINDS.map((k) => size(s.repo, k.id)));
  const ran = COMMANDS.filter((c) => s.ran[c.id]), bad = ran.filter((c) => answer(s.kind, c.id).state !== "ok").length;
  return (
    <PgFrame title="Clone your own repository" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You clone with --depth 1 and run git blame on a file that ten people wrote over five years. What do you see?"
        options={[{ value: "authors", label: "The ten people" }, { value: "newest", label: "The newest commit on every line" }, { value: "error", label: "An error" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.blamedShallow} answer="newest"
        explain="In this clone, one commit is all the history there is. So everything seems to come from it, and Git does not complain."
      />
      <div className="gbig-inputs">
        {INPUTS.map((i) => <label key={i.key}>{i.label(s.repo)}<input type="range" min={i.min} max={i.max} step={i.step} value={s.repo[i.key]} onChange={(e) => dispatch({ type: "repo", key: i.key, value: Number(e.target.value) })} /></label>)}
      </div>
      <PgChoice label="Kind of clone" value={s.kind} onChange={(value) => dispatch({ type: "kind", value })} options={KINDS.map((k) => ({ value: k.id, label: k.label }))} />
      <p className="gbig-cmd"><code>{kind.command}</code></p>
      <ul className="gbig-bars" aria-live="polite">
        {KINDS.map((k) => (
          <li key={k.id} className={k.id === s.kind ? "on" : ""}>
            <span>{k.label}</span><span className="bar"><i style={{ width: `${Math.max(0.6, (size(s.repo, k.id) / top) * 100)}%` }} /></span><b>{mb(size(s.repo, k.id))}</b>
          </li>
        ))}
      </ul>
      <div className="pg-actions">{COMMANDS.map((c) => <PgButton key={c.id} primary={!s.ran[c.id]} onClick={() => dispatch({ type: "run", command: c.id })}>{c.label}</PgButton>)}</div>
      {ran.length > 0 && (
        <ul className="gbig-answers" aria-live="polite">
          {ran.map((c) => { const a = answer(s.kind, c.id); return <li key={c.id} className={a.state}><b>{c.label}</b> <span>{a.state === "ok" ? "" : a.state === "wrong" ? "Wrong. " : "Fails. "}{a.text}</span></li>; })}
        </ul>
      )}
      {ran.length > 0 && (
        <div className="pg-result">
          <span className="label">Your repository</span>
          <label className="gbig-line">Your line: {s.mbit} Mbit/s<input type="range" min={5} max={500} step={5} value={s.mbit} onChange={(e) => dispatch({ type: "mbit", value: Number(e.target.value) })} /></label>
          <p>{kind.label}: {mb(mine)}, about {time(seconds(mine, s.mbit))}. Full: {mb(full)}, about {time(seconds(full, s.mbit))}. {bad} of {ran.length} commands gave a wrong answer or none.</p>
          <p className="pg-takeaway">
            {s.kind === "shallow" ? "Fine for a build that is thrown away and asks nothing of the history. For work, take the partial clone: a little more to fetch, and blame tells the truth."
              : s.kind === "full" ? (s.repo.big * s.repo.versions > full / 2 ? "More than half of this is one file in many versions. Keep such files in a file store from the start." : "Everything is here, also on a train. If the size does not hurt, a full clone is a good choice.")
              : "All commits are here, so the daily commands work. You pay with a connection when you open something old."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Git documentation, Partial clone", href: "https://git-scm.com/docs/partial-clone" },
        { title: "Git documentation, git sparse-checkout", href: "https://git-scm.com/docs/git-sparse-checkout" },
      ]} />
      <p className="pg-note">A small simulation. Rules: 1 KB per commit with its folder lists, 4 KB of text per commit, and the large file does not shrink. It lies in a folder that you do not work in.</p>
    </PgFrame>
  );
}

const CSS = `
.gbig-inputs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 9px 16px; font-size: .9rem; }
.gbig-inputs label, .gbig-line { display: grid; gap: 3px; font-size: .9rem; }
.gbig-inputs input, .gbig-line input { width: 100%; accent-color: var(--accent); }
.gbig-cmd { margin: 0; overflow-wrap: anywhere; font-size: .88rem; }
.gbig-bars, .gbig-answers { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: .88rem; }
.gbig-bars li { display: grid; grid-template-columns: 108px 1fr 62px; gap: 8px; align-items: center; margin: 0; }
.gbig-bars li.on span:first-child { font-weight: 600; }
.gbig-bars .bar { height: 12px; background: var(--surface-2); border: 1px solid var(--line); }
.gbig-bars i { display: block; height: 100%; background: var(--ink-2); transition: width .25s; }
.gbig-bars .on i { background: var(--accent); }
.gbig-bars b { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
.gbig-answers li { margin: 0; border-left: 3px solid var(--good); background: var(--good-bg); padding: 4px 9px; }
.gbig-answers .wrong, .gbig-answers .fails { border-left-color: var(--pain); background: var(--pain-bg); }
@media (prefers-reduced-motion: reduce) { .gbig-bars i { transition: none; } }
`;
