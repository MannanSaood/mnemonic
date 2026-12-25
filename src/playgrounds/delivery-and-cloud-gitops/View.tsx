"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PASS, broken, equal, init, step, type Mode, type Spec, type State } from "./model";

type Guess = "stays" | "undone" | "error";
const Box = ({ title, spec, tone, note }: { title: string; spec: Spec; tone?: string; note: string }) => (
  <div className={"dgo-box " + (tone ?? "")}>
    <span className="label">{title}</span>
    <b>version {spec.version}</b>
    <span className="dgo-copies" role="img" aria-label={`${spec.copies} copies`}>{Array.from({ length: 8 }, (_, i) => <i key={i} className={i < spec.copies ? "on" : ""} />)}</span>
    <span>{spec.copies} copies</span><em>{note}</em>
  </div>
);
function takeaway(s: State): string {
  if (s.stolen === "push") return "Whoever controls the pipeline controls the cluster. The key has to be there, because the pipeline does the deploying.";
  if (s.stolen === "pull") return "The pipeline has nothing to steal. Protect the branch instead, because a commit is now the way in.";
  if (s.mode === "push" && !equal(s)) return "Git and the cluster say different things, and nobody is told. The next release overwrites your change, without a word.";
  if (s.undone) return "What is not in Git does not last. To keep a change, commit it.";
  if (s.mode === "pull" && !equal(s)) return "The agent will find this difference on its next pass, whoever made it.";
  return s.mode === "pull" ? "A commit is a deploy, and a revert is a rollback. The record writes itself." : "The pipeline acts once for each commit, and does not look again.";
}

export default function GitopsPlayground() {
  const { state: s, dispatch } = useModel(step, () => init());
  const [guess, setGuess] = useState<Guess | null>(null);
  return (
    <PgFrame title="Three ways into production" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="An agent keeps the cluster equal to Git. Git says 3 copies. During a peak you set 8 by hand, directly in the cluster. What do you find a few minutes later?"
        options={[{ value: "stays", label: "8 copies" }, { value: "undone", label: "3 copies again" }, { value: "error", label: "An error message" }]}
        value={guess} onChange={setGuess} revealed={s.undone > 0} answer="undone"
        explain="The agent does not know why there is a difference. It sees 3 in Git and 8 in the cluster, and Git wins."
      />
      <div className="pg-card">
        <span className="label">Who brings a commit into the cluster?</span>
        <PgChoice<Mode> label="Who deploys" value={s.mode} options={[{ value: "pull", label: "An agent in the cluster pulls" }, { value: "push", label: "The pipeline pushes" }]} onChange={(value) => dispatch({ type: "mode", value })} />
      </div>
      <div className="dgo-row">
        <Box title="Git" spec={s.git} note="the wanted state" />
        <div className="dgo-mid" aria-hidden="true"><span>{s.mode === "pull" ? "← the agent asks" : "the pipeline sends →"}</span><b className={equal(s) ? "same" : "diff"}>{equal(s) ? "equal" : "different"}</b><span>{s.mode === "push" ? "key: in the pipeline" : "key: stays in the cluster"}</span></div>
        <Box title="Cluster" spec={s.cluster} tone={broken(s) ? "bad" : equal(s) ? "" : "diff"} note={broken(s) ? "every tenth request fails" : "works"} />
      </div>
      <div className="dgo-acts">
        <div><span className="label">In the cluster, by hand</span><PgButton onClick={() => dispatch({ type: "handScale" })}>Set 8 copies</PgButton><PgButton onClick={() => dispatch({ type: "handBack" })} disabled={s.cluster.version === 1}>Set version 1 again</PgButton></div>
        <div><span className="label">In Git, by a commit</span><PgButton onClick={() => dispatch({ type: "release" })} disabled={s.git.version === 2}>Release version 2 (broken)</PgButton><PgButton onClick={() => dispatch({ type: "revert" })} disabled={s.git.version === 1}>Revert it</PgButton><PgButton onClick={() => dispatch({ type: "scaleInGit" })} disabled={s.git.copies === 8}>Change to 8 copies</PgButton></div>
        <div><span className="label">Time and trouble</span><PgButton primary onClick={() => dispatch({ type: "wait" })}>{PASS} minutes later</PgButton><PgButton onClick={() => dispatch({ type: "steal" })}>Take over the pipeline</PgButton></div>
      </div>
      <ul className="dgo-log" aria-live="polite">
        {!s.log.length && <li className="empty">Nothing has happened yet.</li>}
        {s.log.slice(0, 7).map((e) => <li key={e.id} className={e.recorded ? "" : "dark"}><code>{e.minute} min</code><b>{e.who}</b><span>{e.text}</span>{!e.recorded && <em>not in Git</em>}</li>)}
      </ul>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your record</span>
        <p>The cluster was changed <b>{s.changes}</b> {s.changes === 1 ? "time" : "times"}. Git explains <b>{s.explained}</b> of them. {s.undone > 0 && <>The agent undid your work <b>{s.undone}</b> {s.undone === 1 ? "time" : "times"}. </>}Git and the cluster are <b>{equal(s) ? "equal" : "different"}</b>.</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>
      <PgSources links={[{ title: "the four OpenGitOps principles", href: "https://opengitops.dev/" }, { title: "Argo CD on automatic sync", href: "https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/" }]} />
      <style>{`
        .dgo-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(90px, .8fr) minmax(0, 1fr); gap: 8px; align-items: stretch; }
        .dgo-box { border: 1px solid var(--line); border-top: 4px solid var(--good); background: var(--bg); padding: 8px 10px; display: grid; gap: 4px; align-content: start; font-size: .86rem; }
        .dgo-box.diff { border-top-color: var(--accent); }
        .dgo-box.bad { border-top-color: var(--pain); }
        .dgo-box.bad em { color: var(--pain); }
        .dgo-box em { font-style: normal; color: var(--ink-2); }
        .dgo-copies { display: flex; flex-wrap: wrap; gap: 3px; }
        .dgo-copies i { width: 12px; height: 12px; border: 1px solid var(--line); }
        .dgo-copies i.on { background: var(--accent); border-color: var(--accent); }
        .dgo-mid { display: grid; align-content: center; justify-items: center; text-align: center; gap: 6px; font-size: .78rem; color: var(--ink-2); }
        .dgo-mid b { font-family: var(--f-code); font-size: .74rem; }
        .dgo-mid .same { color: var(--good); }
        .dgo-mid .diff { color: var(--pain); }
        .dgo-acts { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); }
        .dgo-acts > div { display: flex; flex-wrap: wrap; gap: 6px; align-content: flex-start; }
        .dgo-acts .label { width: 100%; }
        .dgo-log { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .86rem; }
        .dgo-log li { display: flex; flex-wrap: wrap; gap: 4px 8px; border-left: 3px solid var(--good); background: var(--bg); padding: 4px 8px; }
        .dgo-log li.dark { border-left-color: var(--pain); }
        .dgo-log li.empty { border-left-color: var(--line); color: var(--ink-2); }
        .dgo-log em { font-style: normal; color: var(--pain); font-size: .78rem; }
      `}</style>
    </PgFrame>
  );
}
