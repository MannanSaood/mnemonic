"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHECKS, RULES, caught, hookSeconds, init, skipped, step, type CheckId, type Name, type Place } from "./model";

const PLACES: { value: Place; label: string }[] = [{ value: "hook", label: "Hook" }, { value: "both", label: "Both" }, { value: "server", label: "Server" }];
const WHERE = { machine: "found on your machine", server: "found on the server, after the push", nobody: "found by nobody" };

export default function HooksPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const secs = hookSeconds(s), skip = skipped(s), wait = Math.round((secs * s.perDay) / 60), missed = CHECKS.filter((c) => caught(s, c.id) === "nobody");
  const last = s.commits[0], leak = caught(s, "secrets") !== "machine";
  return (
    <PgFrame title="Pose as Ana" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question='You are Ben. You type git commit --author="Ana <ana@example.com>". What happens?'
        options={[{ value: "refused", label: "Git refuses" }, { value: "asks", label: "Git asks for Ana's password" }, { value: "ana", label: "The log shows Ana" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.tried} answer="ana"
        explain="Author and e-mail are plain text in the commit. Git has no way to check them, since it works without a server."
      />
      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Your commit</span>
          <PgChoice label="Author" value={s.name} onChange={(value) => dispatch({ type: "name", value })} options={(["Ben", "Ana"] as Name[]).map((n) => ({ value: n, label: `author: ${n}` }))} />
          <button className="pg-btn" aria-pressed={s.signed} onClick={() => dispatch({ type: "signed" })}>{s.signed ? "signed with your key" : "not signed"}</button>
        </div>
        <div className="pg-card">
          <span className="label">The server accepts it if</span>
          <PgChoice label="Rule on the server" value={s.rule} onChange={(value) => dispatch({ type: "rule", value })} options={RULES.map((r) => ({ value: r.id, label: r.label }))} />
        </div>
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "commit" })}>Commit and push</PgButton></div>
      {s.commits.length > 0 && (
        <ul className="ghook-commits" aria-live="polite">
          {s.commits.map((c) => <li key={c.id} className={c.posed ? "posed" : c.passed ? "ok" : "stopped"}><b>{c.passed ? `On main, by ${c.name}${c.posed ? "?" : ""}` : "Refused"}</b> {c.why}</li>)}
        </ul>
      )}

      <div className="pg-card">
        <span className="label">Where does each check run?</span>
        <ul className="ghook-checks">
          {CHECKS.map((c) => (
            <li key={c.id}>
              <span>{c.label}, {c.seconds} s</span>
              <PgChoice label={c.label} value={s.places[c.id]} onChange={(value) => dispatch({ type: "place", id: c.id as CheckId, value })} options={PLACES} />
              <em className={caught(s, c.id)}>{c.fault}: {WHERE[caught(s, c.id)]}</em>
            </li>
          ))}
        </ul>
        <p className={"pg-explain" + (skip ? " ghook-bad" : "")} aria-live="polite">{secs === 0 ? "No hook. Every fault is found after the push." : skip ? `The hook takes ${secs} seconds. People type --no-verify, and nothing in it runs.` : `The hook takes ${secs} ${secs === 1 ? "second" : "seconds"}. People leave it on.`}</p>
        <label className="ghook-in">Your commits per day: {s.perDay}<input type="range" min={1} max={50} value={s.perDay} onChange={(e) => dispatch({ type: "perDay", value: Number(e.target.value) })} /></label>
      </div>

      {(last || secs > 0) && (
        <div className="pg-result">
          <span className="label">Your rules</span>
          <p>{last && `Commits by "Ana" that got through: ${s.commits.filter((c) => c.posed).length} of the last ${s.commits.length}. `}{secs > 0 && `Waiting for the hook, if nobody skipped it: ${wait < 1 ? "under a minute" : `${wait} min`} per day. `}{missed.length > 0 && `Found by nobody: ${missed.map((c) => c.fault).join(", ")}.`}</p>
          <p className="pg-takeaway">
            {last?.posed ? (last.rule === "name" ? "A list of names stops nobody. Ask for a signature." : "A good signature shows that some key signed. Compare its owner with the author.")
              : skip ? "One slow check has switched off all of them. Move the tests to the server."
              : missed.length > 0 ? "A hook alone is a request. Let the server repeat it."
              : leak ? "A key that is found on the server has been pushed already, and must be replaced. Search for secrets on your machine too."
              : "Quick checks where you work, all checks on the server, and proof of who it was."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Git documentation, githooks", href: "https://git-scm.com/docs/githooks" },
        { title: "Pro Git, Signing Your Work", href: "https://git-scm.com/book/en/v2/Git-Tools-Signing-Your-Work" },
      ]} />
      <p className="pg-note">A small simulation. The seconds are examples, and so is the limit of 10 seconds at which people begin to skip the hook.</p>
    </PgFrame>
  );
}

const CSS = `
.ghook-commits, .ghook-checks { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: .9rem; }
.ghook-commits li { margin: 0; border-left: 3px solid var(--ink-2); background: var(--surface-2); padding: 5px 10px; }
.ghook-commits .ok { border-left-color: var(--good); background: var(--good-bg); }
.ghook-commits .posed { border-left-color: var(--pain); background: var(--pain-bg); }
.ghook-checks li { margin: 0; display: grid; gap: 3px; border-top: 1px solid var(--line); padding-top: 6px; }
.ghook-checks em { font-style: normal; font-size: .84rem; color: var(--ink-2); }
.ghook-checks em.nobody { color: var(--pain); font-weight: 600; }
.ghook-bad { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 5px 10px; }
.ghook-in { display: grid; gap: 4px; font-size: .92rem; }
.ghook-in input { width: 100%; accent-color: var(--accent); }
`;
